import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as I from '../public/inventory-state.mjs';
import { fixture, item } from './fixture.mjs';
const catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url)));
const base = catalog.items.find((b) => b.id === 'microwave');
const row = (b) => ({
  id: b.id,
  source: 'catalog',
  category: b.category,
  baseId: b.id,
  variantId: b.variants[0].id,
  quantity: 1,
  handling: 'move',
  operations: [],
  displayName: b.label,
  specification: { state: 'not_applicable' },
});
const quantity = (d, delta) => I.mutateInventory(d, { type: 'quantity', base, delta, createRow: row });
test('catalog and selected quantity use the same 1→0 deletion and completion rule', () => {
  const d = fixture();
  for (let i = 0; i < 20; i++) {
    assert.equal(quantity(d, 1).changed, true);
    assert.equal(I.inspectInventory(d).answers.small_appliance, 'selected');
    assert.equal(I.mutateInventory(d, { type: 'quantity', ids: [base.id], delta: -1 }).changed, true);
    assert.equal(I.inspectInventory(d).answers.small_appliance, 'unanswered');
    assert.equal(
      d.items.some((i) => i.id === base.id),
      false,
    );
    assert.equal(quantity(d, -1).changed, false);
  }
  assert.equal(I.mutateInventory(d, { type: 'category-none', category: 'small_appliance' }).changed, true);
  assert.equal(I.inspectInventory(d).answers.small_appliance, 'none');
});
test('missing bed is actionable, other categories are complete, adding or omitting resolves it', () => {
  const d = fixture();
  d.omissions.bed = false;
  let s = I.inspectInventory(d);
  assert.deepEqual(
    s.pending.map((p) => p.key),
    ['bed'],
  );
  assert.equal(I.pendingGuidance(s.pending[0], 'furniture'), '침대를 추가하거나 없음에 체크해 주세요.');
  assert.equal(
    I.pendingGuidance(s.pending[0], 'small_appliance'),
    '가구 탭에서 침대를 추가하거나 없음에 체크해 주세요.',
  );
  I.mutateInventory(d, { type: 'omit', baseId: 'bed' });
  assert.equal(I.inspectInventory(d).pending.length, 0);
  I.mutateInventory(d, { type: 'omit', baseId: 'bed' });
  assert.equal(I.inspectInventory(d).pending.length, 1);
  const bed = catalog.items.find((b) => b.id === 'bed');
  I.mutateInventory(d, { type: 'replace', rows: [row(bed)] });
  assert.equal(I.inspectInventory(d).pending.length, 0);
  I.mutateInventory(d, { type: 'remove', ids: ['bed'] });
  assert.equal(I.inspectInventory(d).pending[0].key, 'bed');
});
test('review quantity isolates selected IDs and transactions reject invalid updates', () => {
  const d = fixture();
  d.items.push(item('i2', 1));
  d.items[0].quantity = 999;
  const before = JSON.stringify(d);
  assert.equal(I.mutateInventory(d, { type: 'quantity', ids: ['i1'], delta: 1 }).changed, false);
  assert.equal(JSON.stringify(d), before);
  assert.equal(I.mutateInventory(d, { type: 'replace', rows: [item('i1', 1)] }).changed, false);
  assert.equal(JSON.stringify(d), before);
  I.mutateInventory(d, { type: 'quantity', ids: ['i2'], delta: -1 });
  assert.deepEqual(
    d.items.map((i) => [i.id, i.quantity]),
    [['i1', 999]],
  );
});
test('explicit none and legacy quantities are reconciled', () => {
  const d = fixture();
  d.items[0].quantity = '1';
  d.items.push(item('zero', 0));
  I.reconcileInventory(d);
  assert.equal(d.items[0].quantity, 1);
  assert.equal(d.items.length, 1);
  assert.equal(
    I.mutateInventory(d, { type: 'category-none', category: 'furniture' }).needsConfirmation,
    true,
  );
  assert.equal(d.items.length, 1);
  I.mutateInventory(d, { type: 'category-none', category: 'furniture', force: true });
  assert.equal(d.items.length, 0);
  assert.equal(I.inspectInventory(d).answers.furniture, 'none');
});
