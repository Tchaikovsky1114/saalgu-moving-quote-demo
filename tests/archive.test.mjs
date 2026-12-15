import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fixture } from './fixture.mjs';
import { localServer } from './local-server.mjs';

test('archive isolates browsers, survives replays, protects administrator data and expires old records', async (t) => {
  const { base, dir, admin, close } = await localServer();
  t.after(close);
  const store = (p, cookie = '') =>
    fetch(base + '/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': p.id, cookie },
      body: JSON.stringify(p),
    });
  const view = (cookie = '', token = '', cursor = '') =>
    fetch(base + '/api/archive' + (cursor ? '?before=' + encodeURIComponent(cursor) : ''), {
      headers: { cookie, ...(token ? { authorization: 'Bearer ' + token } : {}) },
    });
  const entries = async (cookie) => (await (await view(cookie)).json()).entries;
  const p = fixture();
  p.note = 'private note';
  p.origin.detail = 'private room';
  const first = await store(p);
  assert.equal(first.status, 201);
  const id = (await first.json()).id;
  const cookie = first.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  const mine = cookie.split(';')[0];
  assert.equal((await view()).headers.get('cache-control'), 'no-store');
  assert.deepEqual(await entries(''), []);
  assert.deepEqual(await entries('sg_archive=' + 'f'.repeat(64)), []);
  const second = await store(fixture());
  const other = second.headers.get('set-cookie').split(';')[0];
  const retry = await store(p, other);
  assert.equal(retry.status, 200);
  assert.equal(retry.headers.get('set-cookie'), null);
  assert.deepEqual(
    (await entries(mine)).map((x) => x.id),
    [id],
  );
  assert.notEqual((await entries(other))[0].id, id);
  assert.equal((await view(mine, 'invalid')).status, 401);
  assert.equal((await view(mine, '', 'broken')).status, 400);
  assert.doesNotMatch(
    JSON.stringify(await entries(mine)),
    /private|idempotency|payload_hash|owner_hash|010-/,
  );
  for (let n = 0; n < 14; n++) assert.equal((await store(fixture(), other)).status, 201);
  const a = await (await view('', admin)).json();
  const b = await (await view('', admin, a.next)).json();
  assert.equal(a.entries.length, 15);
  assert.equal(b.next, null);
  assert.equal(new Set([...a.entries, ...b.entries].map((r) => r.id)).size, 16);
  const db = new DatabaseSync(dir + '/applications.sqlite');
  db.prepare("UPDATE applications SET saved_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(id);
  db.close();
  assert.deepEqual(await entries(mine), []);
  assert.equal((await (await view('', admin)).json()).entries.length, 15);
});
