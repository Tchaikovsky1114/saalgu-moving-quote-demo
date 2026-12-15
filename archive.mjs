import * as D from './public/domain.mjs';

export const retention = 14 * 86400;
const pageSize = 15;
export async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function browserKey(request) {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)sg_archive=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export async function owner(request) {
  const key =
    browserKey(request) ||
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return {
    hash: await digest(key),
    cookie: 'sg_archive=' + key + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + retention + secure,
  };
}

async function authorized(header, secret) {
  if (!secret || secret.length < 32 || !header.startsWith('Bearer ')) return false;
  const a = await digest(header.slice(7)),
    b = await digest(secret);
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

// Do not expose the raw submission, contact details, coordinates or private keys.
function receipt(row) {
  const p = JSON.parse(row.payload);
  const address = (a) => [a.label, D.floorLabel(a), D.methodLabels[a.method]].filter(Boolean).join(' · ');
  return {
    id: row.id,
    savedAt: row.saved_at,
    move: D.moveLabel(p.moveType),
    size: D.sizeLabel(p.sizeBand),
    origin: address(p.origin),
    destination: address(p.destination),
    pickup: [p.schedule.pickupDate, p.schedule.pickupTime].join(' '),
    delivery: p.moveType === 'storage' ? [p.schedule.deliveryDate, p.schedule.deliveryTime].join(' ') : null,
    boxes: p.boxCount,
    amount: p.quote.amount,
    contactSame: p.contactSame,
    items: p.items.map((i) => ({
      name: i.displayName,
      quantity: i.quantity,
      group: D.handlingLabels[i.handling],
      actions: i.operations.map((op) => D.operationLabels[op]).filter(Boolean),
      review: D.reviewReasons(i),
    })),
  };
}

export async function archive(request, env, json) {
  const token = request.headers.get('Authorization');
  const key = browserKey(request);
  if (token && !(await authorized(token, env.ARCHIVE_ADMIN_KEY)))
    return json({ error: '관리자 키를 확인해 주세요.' }, 401);
  if (!token && !key) return json({ entries: [], next: null });
  const clauses = ['saved_at >= ?'],
    params = [new Date(Date.now() - retention * 1000).toISOString()];
  if (!token) {
    clauses.push('owner_hash = ?');
    params.push(await digest(key));
  }
  const cursor = new URL(request.url).searchParams.get('before');
  if (cursor !== null) {
    const [date, id, ...rest] = cursor.split('|');
    if (
      rest.length ||
      !/^SG-[A-F0-9]{8}-[A-F0-9]{4}$/.test(id) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(date)
    )
      return json({ error: '목록 위치를 확인해 주세요.' }, 400);
    clauses.push('(saved_at,id) < (?,?)');
    params.push(date, id);
  }
  const query =
    'SELECT id,saved_at,payload FROM applications WHERE ' +
    clauses.join(' AND ') +
    ' ORDER BY saved_at DESC,id DESC LIMIT ?';
  const { results } = await env.DB.prepare(query)
    .bind(...params, pageSize + 1)
    .all();
  const last = results[pageSize - 1];
  return json({
    entries: results.slice(0, pageSize).map(receipt),
    next: results.length > pageSize ? last.saved_at + '|' + last.id : null,
  });
}
