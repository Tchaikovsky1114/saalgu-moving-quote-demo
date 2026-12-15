import * as D from '../domain.mjs';
import { reviewGroups } from './inventory.mjs';

const summaryKeys = {
  '이사 조건': 'condition',
  '이사 일정': 'schedule',
  출발지: 'origin',
  도착지: 'destination',
  '옮길 짐': 'inventory',
  '작업 및 잔짐': 'jobs',
  '추가 작업': 'extras',
  '기사님께 전달할 내용': 'note',
  '신청자와 현장 연락처': 'contact',
};
function summarySnapshot(x) {
  const sorted = (rows) => rows.map((v) => JSON.stringify(v)).sort();
  const address = (a) => [
    a.label,
    a.roadAddress ?? '',
    a.jibunAddress ?? '',
    a.detail,
    a.floorKind,
    a.floor,
    a.floorHalf ?? null,
    a.method,
    a.helpers?.male ?? 0,
    a.helpers?.female ?? 0,
  ];
  const item = (i) => [
    i.baseId ?? null,
    i.variantId ?? null,
    i.photoId ?? null,
    i.displayName,
    i.specification?.state ?? null,
    i.specification?.value ?? null,
    Number(i.quantity),
    i.dimension
      ? [i.dimension.width, i.dimension.depth, i.dimension.height, !!i.dimension.approximate]
      : null,
    i.carryPeople ?? null,
  ];
  const moves = D.movingItems(x);
  return Object.fromEntries(
    Object.entries({
      condition: [x.sizeBand, x.moveType, x.storagePacking, x.dedicatedPacker],
      schedule: [
        x.schedule.pickupDate,
        x.schedule.pickupTime,
        x.schedule.deliveryDate,
        x.schedule.deliveryTime,
        x.rideAlong,
      ],
      origin: address(x.origin),
      destination: address(x.destination),
      inventory: sorted(moves.map(item)),
      jobs: [
        x.boxCount,
        D.boxPacking(x),
        sorted(
          moves.filter((i) => i.operations.length).map((i) => [i.displayName, [...i.operations].sort()]),
        ),
      ],
      extras: sorted(x.items.filter((i) => i.handling !== 'move').map((i) => [i.handling, item(i)])),
      note: x.note.trim(),
      contact: [
        x.applicant.name,
        x.applicant.phone,
        x.contactSame,
        x.contactSame === false ? x.siteContact?.name : null,
        x.contactSame === false ? x.siteContact?.phone : null,
      ],
    }).map(([k, v]) => [k, JSON.stringify(v)]),
  );
}
// One semantic snapshot for the completed cards, quote rows and item editors.
function editSnapshot(x) {
  const summary = summarySnapshot(x),
    moves = D.movingItems(x),
    string = (v) => JSON.stringify(v),
    sort = (rows) => rows.map(string).sort();
  const rowShape = (i) => [
    i.baseId ?? null,
    i.variantId ?? null,
    i.photoId ?? null,
    i.displayName,
    i.specification?.state ?? null,
    i.specification?.value ?? null,
    Number(i.quantity),
    i.dimension ?? null,
    i.carryPeople ?? null,
    [...i.operations].sort(),
  ];
  const granular = {
    'q-size': x.sizeBand,
    'q-move': x.moveType,
    'q-storage': x.storagePacking,
    'q-packer': x.dedicatedPacker,
    'q-origin': summary.origin,
    'q-destination': summary.destination,
    'q-inventory': summary.inventory,
    'q-review': [
      D.categories.map((c) => x.categoryAnswers[c]),
      !!x.omissions.bed,
      !!x.omissions.washing_machine,
    ],
    'q-boxes': [x.boxCount, D.boxPacking(x)],
    'q-jobs': sort(
      moves.filter((i) => i.operations.length).map((i) => [i.displayName, [...i.operations].sort()]),
    ),
    'q-extra': [summary.extras, summary.note],
    'q-pickup': x.schedule.pickupDate,
    'q-pickup-time': x.schedule.pickupTime,
    'q-delivery': [x.schedule.deliveryDate, x.moveType === 'storage' ? x.schedule.pickupDate : null],
    'q-delivery-time': x.schedule.deliveryTime,
    'q-schedule': [
      x.schedule.pickupDate,
      x.schedule.pickupTime,
      x.schedule.deliveryDate,
      x.schedule.deliveryTime,
    ],
    'q-schedule-review': [
      x.schedule.pickupDate,
      x.schedule.pickupTime,
      x.schedule.deliveryDate,
      x.schedule.deliveryTime,
    ],
    'q-ride': x.rideAlong,
    'q-applicant': [x.applicant.name, x.applicant.phone, x.contactSame],
    'q-site': [x.contactSame, x.siteContact?.name, x.siteContact?.phone],
  };
  const result = {
    ...summary,
    ...Object.fromEntries(Object.entries(granular).map(([k, v]) => [k, string(v)])),
  };
  const byBase = new Map();
  for (const i of moves) {
    result['item:' + i.id] = string(rowShape(i));
    if (i.baseId) {
      if (!byBase.has(i.baseId)) byBase.set(i.baseId, []);
      byBase.get(i.baseId).push(rowShape(i));
    }
  }
  for (const [base, rows] of byBase) result['base:' + base] = string(sort(rows));
  for (const c of D.categories)
    result['category:' + c] = string([
      x.categoryAnswers[c],
      reviewGroups(moves.filter((i) => i.category === c)).length,
    ]);
  return result;
}
function changedEditKeys(before, after) {
  if (!before) return new Set();
  return new Set(
    [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => before[k] !== after[k]),
  );
}
export { editSnapshot, changedEditKeys, summaryKeys };
