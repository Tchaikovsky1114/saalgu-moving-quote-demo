import * as D from './public/domain.mjs';

import catalog from './public/catalog.json' with { type: 'json' };
const labels = new Map(catalog.items.map((i) => [i.id, i.label]));
const pageSize = 15;
export async function digest(value) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    typeof value === 'string' ? new TextEncoder().encode(value) : value,
  );
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function authorized(header, secret) {
  if (!secret || secret.length < 32 || !header.startsWith('Bearer ')) return false;
  const a = await digest(header.slice(7)),
    b = await digest(secret);
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export async function receiptHash(request) {
  const match = /^Receipt ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '');
  return match ? digest('receipt:' + match[1]) : null;
}
async function access(request, env) {
  const header = request.headers.get('Authorization') || '';
  const owner = await receiptHash(request);
  const admin = await authorized(header, env.ARCHIVE_ADMIN_KEY);
  if (header && !owner && !admin) throw Object.assign(Error('관리자 키를 확인해 주세요.'), { status: 401 });
  return { owner, admin };
}
function receipt(row, auth) {
  const p = JSON.parse(row.payload);
  const privateView = auth.admin || Boolean(auth.owner && row.owner_hash === auth.owner);
  const address = (a) => [a.label, D.floorLabel(a), D.methodLabels[a.method]].filter(Boolean).join(' · ');
  const result = {
    id: privateView ? row.id : 'SG-••••••••-' + row.id.slice(-4),
    savedAt: row.saved_at,
    move: D.moveLabel(p.moveType),
    size: D.sizeLabel(p.sizeBand),
    boxes: p.boxCount,
    amount: p.quote.amount,
    quantity: p.items.reduce((n, i) => n + (i.handling === 'move' ? i.quantity : 0), 0),
    pending: p.quote.pendingItems?.length || 0,
    photoCount: new Set(p.items.map((i) => i.photoId).filter(Boolean)).size,
    items: p.items.map((i) => ({
      name: privateView ? i.displayName : labels.get(i.baseId) || '목록에 없는 짐',
      quantity: i.quantity,
      group: D.handlingLabels[i.handling],
      actions: (i.operations || []).map((op) => D.operationLabels[op]).filter(Boolean),
      review: D.reviewReasons(i),
      ...(i.photoId ? { photoUrl: '/api/archive/' + row.idx + '/photos/' + i.photoId } : {}),
    })),
  };
  if (privateView)
    Object.assign(result, {
      origin: address(p.origin),
      destination: address(p.destination),
      contactSame: p.contactSame,
      pickup: [p.schedule.pickupDate, p.schedule.pickupTime].join(' '),
      delivery:
        p.moveType === 'storage' ? [p.schedule.deliveryDate, p.schedule.deliveryTime].join(' ') : null,
    });
  return result;
}
export async function archive(request, env, json) {
  const auth = await access(request, env);
  const url = new URL(request.url),
    search = url.searchParams.get('search')?.trim().toUpperCase();
  const clauses = ['1=1'],
    params = [];
  if (search) {
    const term = /^SG-[0-9A-F]{8}-[0-9A-F]{4}$/.test(search) ? search.slice(-4) : search;
    if (!/^[A-F0-9]{1,4}$/.test(term)) return json({ entries: [], total: 0, next: null, admin: auth.admin });
    clauses.push('substr(id,-4) LIKE ?');
    params.push('%' + term + '%');
  }
  if (url.searchParams.get('review') === '1')
    clauses.push("json_array_length(payload,'$.quote.pendingItems')>0");
  const cursor = url.searchParams.get('before');
  const count = env.DB.prepare('SELECT COUNT(*) AS n FROM applications WHERE ' + clauses.join(' AND ')).bind(
    ...params,
  );
  if (cursor !== null) {
    const [date, index, ...rest] = cursor.split('|');
    if (
      rest.length ||
      !/^\d{1,15}$/.test(index) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(date)
    )
      return json({ error: '목록 위치를 확인해 주세요.' }, 400);
    clauses.push('(saved_at,rowid) < (?,?)');
    params.push(date, Number(index));
  }
  const query =
    'SELECT rowid AS idx,id,saved_at,owner_hash,payload FROM applications WHERE ' +
    clauses.join(' AND ') +
    ' ORDER BY saved_at DESC,rowid DESC LIMIT ?';
  const [{ n }, { results }] = await Promise.all([
    count.first(),
    env.DB.prepare(query)
      .bind(...params, pageSize + 1)
      .all(),
  ]);
  const last = results[pageSize - 1];
  return json({
    total: n,
    admin: auth.admin,
    entries: results.slice(0, pageSize).map((row) => receipt(row, auth)),
    next: results.length > pageSize ? last.saved_at + '|' + last.idx : null,
  });
}
// Scope the photo to its receipt without exposing the full receipt number.
export async function viewPhoto(env, match, headers, json) {
  const missing = () => json({ error: '사진을 찾을 수 없습니다.' }, 404);
  const row = await env.DB.prepare(
    'SELECT p.jpeg FROM applications a JOIN application_photos p ON p.application_id=a.id WHERE a.rowid=? AND p.photo_id=?',
  )
    .bind(Number(match[1]), match[2])
    .first();
  if (!row) return missing();
  return new Response(new Uint8Array(row.jpeg), {
    headers: {
      ...headers,
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Robots-Tag': 'noindex, noimageindex',
    },
  });
}
