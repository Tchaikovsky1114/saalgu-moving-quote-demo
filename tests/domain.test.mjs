import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../public/domain.mjs';
const C = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));
import { item, fixture } from './fixture.mjs';
test('catalog canonical groups and variant/spec totals', () => {
  assert.equal(C.items.length, 22);
  assert.deepEqual(
    D.categories.map((c) => C.items.filter((i) => i.category === c).length),
    [6, 6, 10],
  );
  assert.equal(
    C.items.reduce((n, i) => n + i.variants.length, 0),
    88,
  );
  assert.equal(
    C.items.reduce((n, i) => n + i.variants.reduce((n, v) => n + v.specOptions.length, 0), 0),
    173,
  );
  assert.equal(C.items.find((i) => i.id === 'chair').variants.length, 14);
});
test('natural language keeps 3 originals, quantity, exact gaming chair', () => {
  let r = D.parseText('게이밍 의자 2개, 전자피아노 1개, 스쿼트랙 1개', C);
  assert.equal(r.length, 3);
  assert.equal(r[0].match.variantId, 'chair_3');
  assert.equal(r[0].quantity, 2);
  assert.equal(r[2].name, '스쿼트랙');
  assert.equal(r[1].originalText, '전자피아노 1개');
});
test('split disposal preserves quantities, restore full row retains operations', () => {
  let d = fixture();
  d.items[0].operations = ['disassemble'];
  D.transferToDisposal(d, 'i1', 1);
  assert.equal(D.countItems(d.items), 2);
  assert.equal(D.movingItems(d)[0].quantity, 1);
  D.transferToDisposal(d, 'i1', 1);
  assert.equal(D.movingItems(d).length, 0);
  assert.equal(d.categoryAnswers.furniture, 'unanswered');
  D.restoreDisposal(d, d.items[0].id);
  assert.equal(d.items[0].quantity, 2);
  assert.deepEqual(d.items[0].operations, ['disassemble']);
  assert.equal(d.categoryAnswers.furniture, 'selected');
});
test('unknown and unconfirmed dimensions are retained and excluded from mock price', () => {
  let d = fixture();
  let p = D.basePrice(d);
  d.items.push({
    id: 'u1',
    source: 'manual',
    category: 'other',
    displayName: '스쿼트랙',
    specification: { state: 'unknown' },
    quantity: 1,
    operations: [],
    handling: 'move',
  });
  D.enrich(d);
  assert.equal(D.basePrice(d), p);
  assert.deepEqual(d.quote.pendingItems, ['u1']);
  assert.equal(d.items[1].pricingStatus, 'excluded_pending');
  assert.deepEqual(D.validateApplication(d, C), []);
  d.items[1].specification.state = 'confirmed';
  assert.ok(D.validateApplication(d, C).length);
});
test('observed general conflict and type switch preserve box count/address/items', () => {
  let d = fixture();
  d.items.push({
    id: 'f1',
    source: 'catalog',
    category: 'large_appliance',
    baseId: 'refrigerator',
    variantId: 'ice_dispenser_fridge',
    displayName: '얼음정수기냉장고(2도어)',
    specification: { state: 'confirmed', value: '2도어' },
    quantity: 1,
    operations: ['detach'],
    handling: 'move',
  });
  d.categoryAnswers.large_appliance = 'selected';
  d.omissions.washing_machine = true;
  assert.equal(D.conflicts(d).length, 1);
  assert.ok(D.validateApplication(d, C).length);
  let old = JSON.stringify(d.items);
  D.setMove(d, 'half_packing');
  assert.equal(d.boxPackingBy, 'mover');
  assert.equal(d.boxCount, 15);
  assert.equal(JSON.stringify(d.items), old);
  assert.deepEqual(D.validateApplication(d, C), []);
});
test('storage roles, reversed date rejected, 10-minute times', () => {
  let d = fixture();
  D.setMove(d, 'storage');
  d.storagePacking = 'packing';
  d.dedicatedPacker = true;
  d.schedule.deliveryDate = d.schedule.pickupDate;
  assert.ok(D.validateStep(d, 6, C).length);
  d.schedule.deliveryDate = D.dayAdd(d.schedule.pickupDate, 3);
  assert.ok(D.validateStep(d, 6, C).some((x) => x.includes('도착 시간')));
  d.schedule.deliveryTime = '14:20';
  assert.deepEqual(D.validateStep(d, 6, C), []);
  d.schedule.pickupTime = '09:35';
  assert.ok(D.validateStep(d, 6, C).length);
});
test('none versus unanswered, missing common items, note length', () => {
  let d = fixture();
  assert.deepEqual(D.validateApplication(d, C), []);
  d.categoryAnswers.small_appliance = 'unanswered';
  assert.ok(D.validateStep(d, 4, C).length);
  d.categoryAnswers.small_appliance = 'none';
  assert.deepEqual(D.validateStep(d, 4, C), []);
  delete d.omissions.bed;
  assert.ok(D.validateStep(d, 4, C).length);
  d.note = '가'.repeat(1001);
  assert.ok(D.validateStep(d, 5, C).length);
});
test('transport hides unrelated floor requirements, packing requires dedicated staff', () => {
  let d = fixture();
  d.sizeBand = 'small_cargo';
  D.setMove(d, 'small_cargo');
  d.origin.floor = '';
  d.origin.method = '';
  assert.deepEqual(D.validateStep(d, 1, C), []);
  d.sizeBand = 'under10';
  D.setMove(d, 'packing');
  assert.ok(D.validateStep(d, 0, C).length);
  d.dedicatedPacker = false;
  assert.deepEqual(D.validateStep(d, 0, C), []);
});
test('80 rows supported, 121 rows safely rejected', () => {
  let d = fixture();
  d.items = Array.from({ length: 80 }, (_, i) => item('i' + i, 1));
  assert.deepEqual(D.validateApplication(d, C), []);
  d.items = Array.from({ length: 121 }, (_, i) => item('i' + i, 1));
  assert.ok(D.validateApplication(d, C).length);
});
test('contact choice is explicit and real contact details are redacted from demo persistence', () => {
  const d = fixture();
  d.contactSame = null;
  assert.ok(D.validateStep(d, 2, C).length);
  d.contactSame = true;
  d.applicant.phone = '010-1234-5678';
  assert.deepEqual(D.validateStep(d, 2, C), []);
  const saved = D.safeStoredContact(D.clone(d));
  assert.equal(saved.applicant.phone, '010-****-5678');
  d.contactSame = false;
  assert.ok(D.validateStep(d, 2, C).length);
  d.siteContact = { name: '연락 담당자', phone: '010-0000-1234' };
  assert.deepEqual(D.validateStep(d, 2, C), []);
});
test('restoring a disposed row after its source variant changed keeps both variants', () => {
  const d = fixture();
  D.transferToDisposal(d, 'i1', 1);
  const live = d.items.find((i) => i.id === 'i1');
  live.variantId = 'chair_1';
  live.displayName = '일반의자';
  const disposed = d.items.find((i) => i.handling === 'origin_disposal');
  D.restoreDisposal(d, disposed.id);
  assert.equal(d.items.length, 2);
  assert.equal(new Set(d.items.map((i) => i.id)).size, 2);
  assert.deepEqual(d.items.map((i) => i.variantId).sort(), ['chair_1', 'chair_3']);
  assert.equal(D.countItems(d.items), 2);
});
test('floor inference: observed rooms, explicit override, basement and ambiguous details', () => {
  const g = (floor, floorKind = 'ground', floorHalf = false) => ({ floorKind, floor, floorHalf });
  for (const [detail, expected] of [
    ['101동 1203호', g(12)],
    ['803호', g(8)],
    ['101호', g(1)],
    ['101동 1203', g(12)],
    ['지하 2층 B203호', g(2, 'basement')],
    ['B203호', g(2, 'basement')],
    ['지하 2.5층', g(2, 'basement', true)],
    ['지상 4층 1203호', g(4)],
    ['１０１동 １２０３호', g(12)],
    ['101동', null],
    ['1234', null],
    ['반지하', null],
    ['3층 4층', null],
    ['1203호 1204호', null],
    ['000호', null],
  ])
    assert.deepEqual(D.inferFloor(detail), expected, detail);
});
test('basement requires half-floor choice and forbids ladder/sky in UI and API domain', () => {
  const d = fixture();
  Object.assign(d.origin, { floorKind: 'basement', floor: '2', floorHalf: null, method: 'ladder' });
  assert.deepEqual(D.availableMethods(d.origin), ['elevator', 'stairs', 'unknown']);
  assert.equal(D.validateStep(d, 1, C).length, 2);
  d.origin.floorHalf = true;
  d.origin.method = 'stairs';
  assert.deepEqual(D.validateStep(d, 1, C), []);
  assert.equal(D.floorLabel(d.origin), '지하 2.5층');
  assert.deepEqual(Object.keys(D.methodGuides), Object.keys(D.methodLabels));
});

test('same base address requires individually distinguishable units and rejects aliases', () => {
  const d = fixture();
  d.origin.label = '예시 건물 · 서울 예시로 12-3';
  d.destination.label = '서울 예시로 12-3';
  assert.ok(D.addressPairIssue(d));
  assert.ok(D.validateStep(d, 1, C).length);
  d.origin.detail = '103동 301호';
  assert.ok(D.addressPairIssue(d));
  d.destination.detail = '103 동 301 호';
  assert.ok(D.addressPairIssue(d));
  d.destination.detail = '103동 3층 301호';
  assert.ok(D.addressPairIssue(d));
  d.destination.detail = '103동 302호';
  assert.equal(D.addressPairIssue(d), '');
  d.destination.detail = '104동 301호';
  assert.equal(D.addressPairIssue(d), '');
  d.destination.label = '다른 주소';
  d.origin.buildingCode = d.destination.buildingCode = 'fixture-code';
  d.destination.detail = '';
  assert.ok(D.addressPairIssue(d));
  delete d.destination.buildingCode;
  d.destination.label = '서울 예시로 123';
  assert.equal(D.addressPairIssue(d), '');
});
test('catalog removes duplicate appliance branches and migrates legacy quantities', () => {
  const variants = C.items.flatMap((b) => b.variants.map((v) => v.id));
  assert.equal(new Set(variants).size, variants.length);
  assert.equal(
    C.items.find((b) => b.id === 'refrigerator').variants.some((v) => v.id === 'kimchi_fridge'),
    false,
  );
  const d = fixture();
  d.items.push(
    {
      id: 'legacy-kimchi',
      baseId: 'refrigerator',
      variantId: 'kimchi_fridge',
      category: 'large_appliance',
      quantity: 2,
      specification: { state: 'confirmed', value: '뚜껑형' },
    },
    {
      id: 'legacy-purifier',
      baseId: 'water_purifier',
      variantId: 'ice_dispenser_fridge',
      category: 'small_appliance',
      quantity: 3,
      specification: { state: 'confirmed', value: '3도어' },
    },
  );
  D.migrateCatalogRows(d);
  assert.equal(d.items[1].baseId, 'kimchi_refrigerator');
  assert.equal(d.items[1].variantId, 'kimchi_fridge_lid');
  assert.equal(d.items[1].quantity, 2);
  assert.equal(d.items[2].baseId, 'refrigerator');
  assert.equal(d.items[2].quantity, 3);
});

test('absence is explicit, deleting/disposal and legacy draft migration never infer none', () => {
  const d = fixture();
  delete d.uiAbsenceVersion;
  D.upgradeAbsenceDraft(d);
  assert.equal(d.categoryAnswers.large_appliance, 'unanswered');
  assert.equal(d.categoryAnswers.small_appliance, 'unanswered');
  assert.equal(d.categoryAnswers.furniture, 'selected');
  assert.equal(d.omissions.bed, undefined);
  assert.equal(d.items.length, 1);
  d.categoryAnswers.large_appliance = 'none';
  D.upgradeAbsenceDraft(d);
  assert.equal(d.categoryAnswers.large_appliance, 'none');
  d.categoryAnswers.small_appliance = 'selected';
  assert.ok(D.validateStep(d, 4, C).some((e) => e.includes('소형 가전')));
});

test('fixed applicant is used for new and restored drafts', () => {
  const d = D.blank();
  assert.deepEqual(d.applicant, D.defaultApplicant);
  d.applicant = { name: 'changed', phone: '010-0000-0001' };
  D.upgradeContactDraft(d);
  assert.deepEqual(d.applicant, D.defaultApplicant);
});

test('mask both contacts even when the number starts with the demo prefix', () => {
  const draft = fixture();
  draft.contactSame = false;
  draft.siteContact = { name: '담당자', phone: '010-0000-1234' };
  const saved = D.safeStoredContact(draft);
  assert.deepEqual(saved.applicant, { name: '신청자', phone: '010-****-0000' });
  assert.deepEqual(saved.siteContact, { name: '별도 연락처', phone: '010-****-1234' });
});

test('invalid field types and repeated operations cannot count as confirmed answers', () => {
  for (const change of [
    (d) => (d.origin.floor = true),
    (d) => (d.omissions.bed = 'false'),
    (d) => (d.items[0].operations = ['assemble', 'assemble']),
    (d) => (d.applicant.phone = ['010-0000-1234']),
    (d) => (d.items[0] = null),
  ]) {
    const d = fixture();
    change(d);
    assert.ok(D.validateApplication(d, C).length, change.toString());
  }
});

test('storage calendar previews use the candidate pickup date for duration and weekend charges', () => {
  const draft = fixture();
  draft.moveType = 'storage';
  draft.storagePacking = 'general';
  draft.schedule.pickupDate = '2030-01-07';
  draft.schedule.deliveryDate = '2030-01-14';
  const preview = D.priceCalculator(draft);
  for (const pickupDate of ['2030-01-08', '2030-01-12', '2030-01-14']) {
    const changed = D.clone(draft);
    changed.schedule.pickupDate = pickupDate;
    if (pickupDate >= changed.schedule.deliveryDate) changed.schedule.deliveryDate = '';
    assert.equal(preview(pickupDate), D.basePrice(changed));
  }
});
