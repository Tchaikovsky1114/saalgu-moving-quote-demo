import * as D from '../domain.mjs';
import { catalog } from './catalog.mjs';
import { session } from './session.mjs';

const sectionTitles = [
  '이사 조건',
  '출발·도착지',
  '연락 정보',
  '짐 목록',
  '짐 검토',
  '추가 요청',
  '날짜·시간',
  '최종 확인',
];
const phases = ['이사 정보', '짐 정보', '이사 일정', '견적 신청'];
const phaseOf = (s) => (s === 0 || s === 1 ? 0 : s === 3 || s === 4 || s === 5 ? 1 : s === 6 ? 2 : 3);
const route = [0, 1, 3, 4, 6, 7];
const flowStages = {
  size: 0,
  move: 0,
  'storage-packing': 0,
  packer: 0,
  origin: 1,
  destination: 1,
  'route-review': 1,
  inventory: 3,
  review: 4,
  boxes: 4,
  jobs: 4,
  extras: 4,
  pickup: 6,
  'pickup-time': 6,
  delivery: 6,
  'delivery-time': 6,
  'schedule-review': 6,
  ride: 6,
  contact: 7,
  site: 7,
  quote: 7,
};
const flowKeys = {
  size: 'q-size',
  move: 'q-move',
  'storage-packing': 'q-storage',
  packer: 'q-packer',
  origin: 'q-origin',
  destination: 'q-destination',
  'route-review': 'q-route',
  inventory: 'q-inventory',
  review: 'q-review',
  boxes: 'q-boxes',
  jobs: 'q-jobs',
  extras: 'q-extra',
  pickup: 'q-pickup',
  'pickup-time': 'q-pickup-time',
  delivery: 'q-delivery',
  'delivery-time': 'q-delivery-time',
  'schedule-review': 'q-schedule-review',
  ride: 'q-ride',
  contact: 'q-applicant',
  site: 'q-site',
  quote: 'q-quote',
};
const hasJobs = (x) =>
  D.movingItems(x).some(
    (i) =>
      i.baseId &&
      (['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(i.variantId) ||
        ['air_conditioner', 'washing_machine', 'tv', 'bed', 'wardrobe', 'hanger'].includes(i.baseId)),
  );
function flowOrder(x) {
  const a = ['size'];
  if (x.sizeBand !== 'small_cargo') {
    a.push('move');
    if (x.moveType === 'storage') a.push('storage-packing');
    if (x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing'))
      a.push('packer');
  }
  a.push('origin', 'destination', 'route-review', 'inventory', 'review', 'boxes');
  if (hasJobs(x)) a.push('jobs');
  a.push('extras', 'pickup', 'pickup-time');
  if (x.moveType === 'storage') a.push('delivery', 'delivery-time', 'schedule-review');
  a.push('ride', 'contact');
  if (x.contactSame === false) a.push('site');
  a.push('quote');
  return a;
}
function firstBasic(x) {
  return !x.sizeBand
    ? 'size'
    : x.sizeBand === 'small_cargo'
      ? 'origin'
      : !x.moveType
        ? 'move'
        : x.moveType === 'storage' && !x.storagePacking
          ? 'storage-packing'
          : (x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing')) &&
              x.dedicatedPacker === null
            ? 'packer'
            : 'origin';
}
const validPickupTime = (x) => D.validScheduleTime(x.schedule.pickupTime);
const validDeliveryTime = (x) => D.validScheduleTime(x.schedule.deliveryTime);
const validDeliveryDate = (x) =>
  D.isDate(x.schedule.deliveryDate) && x.schedule.deliveryDate > x.schedule.pickupDate;
const completeStorageSchedule = (x) =>
  D.isDate(x.schedule.pickupDate) &&
  x.schedule.pickupDate >= D.localDate() &&
  validPickupTime(x) &&
  validDeliveryDate(x) &&
  validDeliveryTime(x);
function scheduleNext(x) {
  if (!D.isDate(x.schedule.pickupDate) || x.schedule.pickupDate < D.localDate()) return 'pickup';
  if (!validPickupTime(x)) return 'pickup-time';
  if (x.moveType === 'storage') {
    if (!validDeliveryDate(x)) return 'delivery';
    if (!validDeliveryTime(x)) return 'delivery-time';
    if (!x.uiScheduleConfirmed) return 'schedule-review';
  }
  if (typeof x.rideAlong !== 'boolean') return 'ride';
  return contactReady(x) ? 'quote' : x.contactSame === false ? 'site' : 'contact';
}
function contactReady(x) {
  return !D.validateStep(x, 2, catalog).length;
}
const basicViews = ['size', 'move', 'storage-packing', 'packer'];
const needsPacker = (x) =>
  x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing');
const editViewTitles = {
  size: '현재 집 크기',
  move: '이사 방식',
  'storage-packing': '보관 포장 방식',
  packer: '주방·의류 전담 인력',
  review: '짐 분류',
  boxes: '잔짐 박스',
  jobs: '분해·설치',
  pickup: '이사 날짜',
  'pickup-time': '이사 시간',
  delivery: '도착일',
  'delivery-time': '도착 시간',
  ride: '트럭 동승',
  contact: '신청자',
  site: '이사 당일 연락처',
  extras: '추가 요청',
};
function basicEditViews(m) {
  const x = m.buffer,
    v = m.editView,
    views = [v];
  if (v === 'size' && x.sizeBand !== 'small_cargo' && session.draft.sizeBand === 'small_cargo')
    views.push('move');
  if (views.includes('move') && x.moveType === 'storage' && session.draft.moveType !== 'storage')
    views.push('storage-packing');
  if (
    (views.includes('move') || views.includes('storage-packing')) &&
    needsPacker(x) &&
    !needsPacker(session.draft)
  )
    views.push('packer');
  return views;
}
const quickSection = (m) =>
  m?.kind === 'section' &&
  !!m.editView &&
  ((m.section === 0 && basicViews.includes(m.editView)) || (m.section === 6 && m.editView === 'ride'));
function boxIssues(x) {
  if (!Number.isInteger(x.boxCount) || x.boxCount < 0 || x.boxCount > 999)
    return ['박스 수량을 입력해 주세요.'];
  return x.boxCount === 0 && !D.movingItems(x).length ? ['옮길 짐 또는 박스가 한 개 이상 필요해요.'] : [];
}
export {
  flowStages,
  route,
  firstBasic,
  flowOrder,
  hasJobs,
  scheduleNext,
  validPickupTime,
  phaseOf,
  phases,
  completeStorageSchedule,
  basicViews,
  contactReady,
  quickSection,
  flowKeys,
  boxIssues,
  validDeliveryDate,
  validDeliveryTime,
  basicEditViews,
  sectionTitles,
  editViewTitles,
  needsPacker,
};
