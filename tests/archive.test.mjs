import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fixture } from './fixture.mjs';
import { localServer } from './local-server.mjs';

test('DB archive retains older receipts, masks private data and supports filters and pagination', async (t) => {
  const { base, dir, admin, close } = await localServer();
  t.after(close);
  const store = (p) =>
    fetch(base + '/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': p.id },
      body: JSON.stringify(p),
    });
  const view = (query = {}, token = '') =>
    fetch(base + '/api/archive?' + new URLSearchParams(query), {
      headers: token ? { authorization: 'Bearer ' + token } : {},
    });
  async function read(query, token) {
    const r = await view(query, token);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    return r.json();
  }
  assert.equal((await read()).total, 0);
  const p = fixture();
  p.note = 'private note';
  p.origin.detail = 'private room';
  p.items[0].displayName = 'private label';
  p.items.push({
    id: 'custom',
    source: 'manual',
    category: 'other',
    displayName: 'private item',
    quantity: 1,
    operations: [],
    handling: 'move',
    specification: { state: 'unknown' },
  });
  const first = await store(p);
  assert.equal(first.status, 201);
  assert.equal(first.headers.get('set-cookie'), null);
  const id = (await first.json()).id;
  const retry = await store(p);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).id, id);
  const db = new DatabaseSync(dir + '/applications.sqlite');
  try {
    db.prepare("UPDATE applications SET saved_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(id);
  } finally {
    db.close();
  }
  const redacted = await read();
  assert.equal(redacted.admin, false);
  assert.equal(redacted.total, 1);
  assert.equal(redacted.entries[0].id, 'SG-••••••••-' + id.slice(-4));
  assert.ok(redacted.entries[0].pending > 0);
  assert.doesNotMatch(
    JSON.stringify(redacted),
    /private|idempotency|payload_hash|owner_hash|010-|서울시청|송파구청|테스트 고객/,
  );
  assert.ok(!JSON.stringify(redacted).includes(id));
  for (const field of ['origin', 'destination', 'pickup', 'delivery', 'contactSame'])
    assert.ok(!Object.hasOwn(redacted.entries[0], field));
  const full = await read({}, admin);
  assert.equal(full.admin, true);
  assert.equal(full.entries[0].id, id);
  assert.ok(full.entries[0].origin.includes(p.origin.label));
  assert.equal((await view({}, 'invalid')).status, 401);
  assert.equal((await view({ before: 'broken' })).status, 400);
  assert.equal((await read({ search: id.slice(-4) })).total, 1);
  assert.equal((await read({ search: id })).total, 1);
  assert.equal((await read({ search: id + id.slice(-4) })).total, 0);
  const missing = id.endsWith('FFFF') ? '0000' : 'FFFF';
  assert.equal((await read({ search: missing })).total, 0);
  for (let n = 0; n < 15; n++) assert.equal((await store(fixture())).status, 201);
  const review = await read({ review: '1' });
  assert.equal(review.total, 1);
  assert.equal(review.entries[0].id, redacted.entries[0].id);
  const a = await read();
  assert.equal(a.total, 16);
  assert.equal(a.entries.length, 15);
  assert.ok(a.next);
  const b = await read({ before: a.next });
  assert.equal(b.next, null);
  assert.deepEqual(b.entries, redacted.entries);
  const aa = await read({}, admin);
  const ab = await read({ before: aa.next }, admin);
  assert.equal(new Set([...aa.entries, ...ab.entries].map((r) => r.id)).size, 16);
});
