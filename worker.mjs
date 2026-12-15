import { drivingRoute, validKoreanPoint } from './route.mjs';
import catalog from './public/catalog.json' with { type: 'json' };
import { photoInsert, takePhotos } from './photos.mjs';
import { archive, digest, receiptHash, viewPhoto } from './archive.mjs';
import * as D from './public/domain.mjs';

const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://t1.kakaocdn.net https://dapi.kakao.com https://*.kakaocdn.net https://*.daumcdn.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.kakaocdn.net https://*.daumcdn.net https://*.kakao.com; connect-src 'self' https://*.kakao.com https://*.kakaocdn.net https://*.daumcdn.net; frame-src https://*.kakao.com https://*.daum.net https://*.kakaocdn.net; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { ...security, 'Cache-Control': 'no-store' } });
function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  return (
    '{' +
    Object.keys(v)
      .sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + stable(v[k]))
      .join(',') +
    '}'
  );
}
async function boundedBody(request, max = 262144) {
  if (Number(request.headers.get('Content-Length')) > max)
    throw Object.assign(new Error('요청 데이터가 너무 커요.'), { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) throw Object.assign(new Error('신청서를 입력해 주세요.'), { status: 400 });
  const decoder = new TextDecoder();
  let size = 0,
    text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw Object.assign(new Error('요청 데이터가 너무 커요.'), { status: 413 });
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    try {
      return JSON.parse(text);
    } catch {
      throw Object.assign(new Error('JSON 형식을 확인해 주세요.'), { status: 400 });
    }
  } finally {
    reader.releaseLock();
  }
}
async function submit(request, env, url) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return json({ error: '같은 웹사이트에서만 접수할 수 있어요.' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return json({ error: 'JSON 요청이 필요해요.' }, 415);
  const key = request.headers.get('Idempotency-Key');
  if (!key || !/^[-\w]{8,160}$/.test(key)) return json({ error: '신청 식별자가 올바르지 않아요.' }, 400);
  const payload = await boundedBody(request, 3100000);
  let errors;
  try {
    if (Array.isArray(payload?.items)) D.migrateCatalogRows(payload);
    errors = D.validateApplication(payload, catalog);
  } catch {
    errors = ['입력 데이터 형식을 확인해 주세요.'];
  }
  if (errors.length) return json({ errors }, 400);
  if (payload.status !== 'submitted') return json({ error: '접수 상태를 확인해 주세요.' }, 400);
  D.enrich(payload);
  payload.quote.amount = D.basePrice(payload);
  if (payload.contactSame) delete payload.siteContact;
  if (payload.moveType !== 'storage') {
    delete payload.storagePacking;
    delete payload.schedule.deliveryDate;
    delete payload.schedule.deliveryTime;
  }
  // Validate and normalize before the hash; retries with the same contents replay.
  const owner = await receiptHash(request);
  const photos = takePhotos(payload, owner);
  const normalized = stable(payload);
  if (new TextEncoder().encode(normalized).byteLength > 262144)
    return json({ error: '신청 내용이 너무 깁니다.' }, 413);
  const hashes = await Promise.all(photos.map(async (p) => [p.id, await digest(p.bytes)]));
  const hash = await digest(photos.length ? normalized + stable(hashes.sort()) + owner : normalized);
  const previous = await env.DB.prepare(
    'SELECT id,payload_hash,saved_at FROM applications WHERE idempotency_key=?',
  )
    .bind(key)
    .first();
  if (previous)
    return previous.payload_hash !== hash
      ? json({ error: '같은 신청 번호에 다른 정보가 있어요.' }, 409)
      : json({ id: previous.id, savedAt: previous.saved_at, replayed: true });
  // The rate window contains only an expiring hash, never the raw IP.
  const now = new Date(),
    minute = Math.floor(now.getTime() / 60000);
  const bucket = await digest(
    'saalgu-demo:' + minute + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown'),
  );
  const expires = new Date((minute + 2) * 60000).toISOString();
  const rate = await env.DB.prepare(
    'INSERT INTO rate_windows(bucket,hits,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
  )
    .bind(bucket, expires)
    .first();
  if (rate?.hits > 20) return json({ error: '요청이 많아요. 잠시 후 다시 시도해 주세요.' }, 429);
  const id =
      'SG-' +
      crypto.randomUUID().slice(0, 8).toUpperCase() +
      '-' +
      crypto.randomUUID().slice(0, 4).toUpperCase(),
    savedAt = now.toISOString();
  const insert = env.DB.prepare(
    'INSERT OR IGNORE INTO applications(id,idempotency_key,payload_hash,payload,saved_at,owner_hash) VALUES(?,?,?,?,?,?)',
  ).bind(id, key, hash, JSON.stringify(D.safeStoredContact(payload)), savedAt, owner);
  const [result] = await env.DB.batch([insert, ...photos.map((p) => photoInsert(env.DB, id, p))]);
  const saved = await env.DB.prepare(
    'SELECT id,payload_hash,saved_at FROM applications WHERE idempotency_key=?',
  )
    .bind(key)
    .first();
  if (!saved) throw Error('persistence verification failed');
  if (saved.payload_hash !== hash) return json({ error: '같은 신청 번호에 다른 정보가 있어요.' }, 409);
  const replayed = result.meta.changes !== 1;
  return json({ id: saved.id, savedAt: saved.saved_at, replayed }, replayed ? 200 : 201);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === 'POST' && url.pathname === '/api/route') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin)
          return json({ error: '같은 웹사이트에서만 요청할 수 있어요.' }, 403);
        if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
          return json({ error: 'JSON 요청이 필요해요.' }, 415);
        if (Number(request.headers.get('Content-Length')) > 1024)
          return json({ error: '요청이 너무 커요.' }, 413);
        const payload = await boundedBody(request, 1024);
        if (!validKoreanPoint(payload?.origin) || !validKoreanPoint(payload?.destination))
          return json({ error: '주소 위치를 확인해 주세요.' }, 400);
        const now = Date.now(),
          bucket = await digest(
            'saalgu-route:' +
              Math.floor(now / 60000) +
              ':' +
              (request.headers.get('CF-Connecting-IP') || 'unknown'),
          );
        const daily = await digest('saalgu-route-day:' + Math.floor(now / 86400000));
        for (const [key, limit, expires] of [
          [bucket, 12, now + 120000],
          [daily, 250, now + 2 * 86400000],
        ]) {
          const rate = await env.DB.prepare(
            'INSERT INTO rate_windows(bucket,hits,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
          )
            .bind(key, new Date(expires).toISOString())
            .first();
          if (rate?.hits > limit)
            return json({ error: '길찾기 요청이 많아요. 잠시 후 다시 시도해 주세요.' }, 429);
        }
        const routed = await drivingRoute(payload, env.KAKAO_ROUTE_REST_KEY);
        return json(routed.data, routed.status);
      }
      const photo = /^\/api\/archive\/([0-9]{1,15})\/photos\/([0-9a-f-]{36})$/i.exec(url.pathname);
      if (request.method === 'GET' && photo) return await viewPhoto(env, photo, security, json);
      if (request.method === 'GET' && url.pathname === '/api/archive')
        return await archive(request, env, json);
      if (request.method === 'GET' && url.pathname === '/api/map-config')
        return json({ provider: 'kakao', appKey: env.KAKAO_MAP_JS_KEY || null });
      if (request.method === 'GET' && url.pathname === '/health') {
        await env.DB.prepare('SELECT 1 FROM applications LIMIT 1').first();
        return json({
          status: 'ok',
          storage: env.LOCAL_SQLITE ? 'sqlite' : 'd1',
          mode: 'demo',
          version: '2.11.3',
        });
      }
      if (url.pathname === '/api/applications' && request.method === 'POST')
        return await submit(request, env, url);
      if (
        !['GET', 'HEAD'].includes(request.method) ||
        url.pathname.startsWith('/api/') ||
        ![
          '/application.mjs',
          '/photo-input.mjs',
          '/archive',
          '/archive.css',
          '/archive.mjs',
          '/',
          '/index.html',
          '/styles.css',
          '/app.mjs',
          '/domain.mjs',
          '/flow-motion.mjs',
          '/inventory-state.mjs',
          '/location-sdk.mjs',
          '/select-control.mjs',
          '/catalog.json',
          '/favicon.svg',
        ].includes(url.pathname)
      )
        return json({ error: '요청한 페이지가 없어요.' }, 404);
      const res = await env.ASSETS.fetch(request);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(security)) headers.set(k, v);
      headers.set('Cache-Control', 'no-cache');
      return new Response(res.body, { status: res.status, headers });
    } catch (err) {
      return json(
        {
          error: err.status
            ? err.message
            : '저장 중 오류가 발생했어요. 입력 내용을 유지하고 다시 시도해 주세요.',
        },
        err.status || 500,
      );
    }
  },
  async scheduled(controller, env) {
    const now = new Date().toISOString();
    await env.DB.prepare('DELETE FROM rate_windows WHERE expires_at < ?').bind(now).run();
  },
};
