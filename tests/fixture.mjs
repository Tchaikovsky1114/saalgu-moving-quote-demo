import * as D from '../public/domain.mjs';
export const item = (id = 'i1', qty = 2, ops = []) => ({
  id,
  source: 'catalog',
  category: 'furniture',
  baseId: 'chair',
  variantId: 'chair_3',
  displayName: '게이밍의자',
  quantity: qty,
  operations: ops,
  handling: 'move',
  specification: { state: 'not_applicable' },
});
export function fixture() {
  const d = D.blank();
  Object.assign(d, {
    sizeBand: 'under10',
    moveType: 'general',
    categoryAnswers: { large_appliance: 'none', small_appliance: 'none', furniture: 'selected' },
    omissions: { bed: true },
    boxCount: 15,
    rideAlong: false,
    contactSame: true,
    applicant: { name: '테스트 고객', phone: '010-0000-0000' },
    origin: {
      label: '서울시청 예시',
      detail: '',
      floor: '3',
      floorKind: 'ground',
      method: 'elevator',
      helpers: { male: 0, female: 0 },
    },
    destination: {
      label: '송파구청 예시',
      detail: '',
      floor: '3',
      floorKind: 'ground',
      method: 'unknown',
      helpers: { male: 0, female: 0 },
    },
    items: [item()],
    schedule: { pickupDate: D.dayAdd(D.localDate(), 1), pickupTime: '09:30', deliveryDate: '' },
    status: 'submitted',
  });
  return D.enrich(d);
}
