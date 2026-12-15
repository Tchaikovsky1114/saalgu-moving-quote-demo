import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPersistInitialView, restoreDraft, sendApplication } from '../public/application.mjs';
import { fixture } from './fixture.mjs';

test('recover older drafts and ignore corrupt or submitted records', (t) => {
  let raw;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => raw } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  for (raw of ['{', '{"id":"bad","items":[null]}', JSON.stringify(fixture())]) {
    const d = restoreDraft();
    assert.equal(d.status, 'draft');
    assert.deepEqual(d.items, []);
  }
  const original = fixture();
  raw = JSON.stringify({
    id: original.id,
    items: original.items,
    origin: { label: '기존 주소' },
    schedule: null,
  });
  const d = restoreDraft();
  assert.equal(d.id, original.id);
  assert.equal(d.origin.label, '기존 주소');
  assert.equal(d.origin.helpers.male, 0);
  assert.equal(d.schedule.deliveryTime, '');
  assert.equal(d.categoryAnswers.furniture, 'selected');
  assert.equal(d.categoryAnswers.large_appliance, 'unanswered');
});

test('a timed out submission keeps its draft and uses the same key on retry', async (t) => {
  const d = fixture();
  d.status = 'draft';
  const original = structuredClone(d);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    requests.push(options);
    if (requests.length === 1)
      return new Promise((_, reject) =>
        options.signal.addEventListener('abort', () => reject(options.signal.reason)),
      );
    return Response.json({ id: 'SG-TEST', savedAt: '2026-12-15' });
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = sendApplication(d);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(30000);
  await assert.rejects(pending, /응답이 늦어/);
  assert.equal((await sendApplication(d)).id, 'SG-TEST');
  assert.equal(requests[0].headers['Idempotency-Key'], requests[1].headers['Idempotency-Key']);
  assert.equal(requests[0].body, requests[1].body);
  assert.deepEqual(d, original);
});

test('initial render cannot persist a stale snapshot after a different tab saves', (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let raw = JSON.stringify({ ...fixture(), status: 'draft' });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => raw } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const draft = restoreDraft();
  assert.equal(canPersistInitialView(), true);
  raw = JSON.stringify({ ...draft, note: '다른 탭에서 변경' });
  assert.equal(canPersistInitialView(), false);
});
