import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
async function start(dir, port = 38766) {
  const p = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOST: '127.0.0.1' },
    stdio: 'pipe',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + '/health')).ok) return { p, base };
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  p.kill();
  throw Error('server failed');
}
async function stop(p) {
  if (p.exitCode !== null) return;
  await new Promise((r) => {
    p.once('exit', r);
    p.kill('SIGTERM');
  });
}
async function send(base, payload, key) {
  let r = await fetch(base + '/api/applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(payload),
  });
  return { status: r.status, data: await r.json() };
}
test('server: persisted receipt, idempotency, restart durability, validation, private storage', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'saalgu-api-'));
  let server;
  try {
    server = await start(dir);
    const { base } = server;
    assert.equal((await fetch(base + '/')).status, 200);
    let d = fixture(),
      k = d.id + '-1';
    let a = await send(base, d, k);
    assert.equal(a.status, 201);
    assert.ok(a.data.id.startsWith('SG-'));
    let replay = await send(base, d, k);
    assert.equal(replay.status, 200);
    assert.equal(replay.data.id, a.data.id);
    let diff = D.clone(d);
    diff.note = '변경';
    assert.equal((await send(base, diff, k)).status, 409);
    let invalid = D.clone(d);
    invalid.items[0].quantity = 0;
    assert.equal((await send(base, invalid, 'invalid-qty-001')).status, 400);
    let invalidPair = D.clone(d);
    invalidPair.destination.label = invalidPair.origin.label;
    assert.equal((await send(base, invalidPair, 'invalid-pair-001')).status, 400);
    let invalidDate = D.clone(d);
    invalidDate.moveType = 'storage';
    invalidDate.storagePacking = 'general';
    invalidDate.schedule.deliveryDate = invalidDate.schedule.pickupDate;
    assert.equal((await send(base, invalidDate, 'invalid-date-001')).status, 400);
    assert.equal((await send(base, { items: null }, 'invalid-body-001')).status, 400);
    assert.equal((await fetch(base + '/api/applications')).status, 404);
    assert.equal((await fetch(base + '/data/applications.sqlite')).status, 404);
    let db = new DatabaseSync(path.join(dir, 'applications.sqlite'), { readOnly: true });
    assert.equal(db.prepare('SELECT count(*) AS n FROM applications').get().n, 1);
    let row = db.prepare('SELECT id,payload FROM applications').get();
    assert.equal(row.id, a.data.id);
    assert.equal(JSON.parse(row.payload).items[0].quantity, 2);
    db.close();
    await stop(server.p);
    server = await start(dir);
    let after = await send(server.base, d, k);
    assert.equal(after.status, 200);
    assert.equal(after.data.id, a.data.id);
    let parallel = await Promise.all([
      send(server.base, d, 'parallel-key-001'),
      send(server.base, d, 'parallel-key-001'),
    ]);
    assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 201]);
    assert.equal(parallel[0].data.id, parallel[1].data.id);
    db = new DatabaseSync(path.join(dir, 'applications.sqlite'), { readOnly: true });
    assert.equal(db.prepare('SELECT count(*) AS n FROM applications').get().n, 2);
    db.close();
  } finally {
    if (server) await stop(server.p);
    await rm(dir, { recursive: true, force: true });
  }
});
