import { addressIssues } from './address.mjs';
import * as D from '../domain.mjs';
import { session } from './session.mjs';
import { main, di } from './dom.mjs';
import { inventoryNext, reviewFlags, pendingInventory } from './inventory.mjs';
import * as I from '../inventory-state.mjs';
import {
  boxIssues,
  completeStorageSchedule,
  basicViews,
  basicEditViews,
  needsPacker,
  validPickupTime,
  validDeliveryDate,
  validDeliveryTime,
} from './steps.mjs';
import { extraContexts, extraInputState } from './extras.mjs';
import { itemPlan, manualError } from './items.mjs';
import { catalog } from './catalog.mjs';

function cardIssues(x, view) {
  switch (view) {
    case 'origin':
      return addressIssues(x, view);
    case 'destination':
      return [...addressIssues(x, view), ...[D.addressPairIssue(x)].filter(Boolean)];
    case 'route-review': {
      if (session.modalPopPending && x.uiRouteRecheck) return ['이동 경로 준비 중이에요.'];
      const issues = [
        ...addressIssues(x, 'origin'),
        ...addressIssues(x, 'destination'),
        ...[D.addressPairIssue(x)].filter(Boolean),
      ];
      if (issues.length) return issues;
      const h = main.querySelector('.route-host');
      return h &&
        (!h.dataset.mapState ||
          h.dataset.mapState === 'loading' ||
          (h.dataset.mapState === 'ready' && (!h.dataset.routeState || h.dataset.routeState === 'loading')))
        ? ['이동 경로를 불러오는 중이에요.']
        : [];
    }

    case 'inventory': {
      const errors = sectionErrors(x, 3),
        next = inventoryNext(x);
      if (errors.length) return errors;
      if (next.mode !== 'blocked') return [];
      return [I.pendingGuidance({ ...next, label: next.pendingLabel || next.label }, session.category)];
    }
    case 'review': {
      const p = reviewFlags(x);
      if (p.conflict) return ['이사 방식과 운반 조건을 확인해 주세요.'];
      if (p.packer) return ['포장 전담 인력 여부를 선택해 주세요.'];
      const pending = I.inspectInventory(x).pending[0];
      return pending ? [I.pendingGuidance(pending, session.category)] : [];
    }
    case 'boxes':
      return boxIssues({ ...x, boxCount: x.boxCount ?? 0 });
    case 'jobs':
    case 'extras':
      return view === 'jobs' ? sectionErrors(x, 4) : [...sectionErrors(x, 4), ...sectionErrors(x, 5)];
    case 'pickup':
      return !D.isDate(x.schedule.pickupDate) ||
        x.schedule.pickupDate < D.localDate() ||
        !/^([01]\d|2[0-3]):[0-5]0$/.test(x.schedule.pickupTime) ||
        Number(x.schedule.pickupTime.slice(0, 2)) < 6 ||
        Number(x.schedule.pickupTime.slice(0, 2)) > 20
        ? ['날짜와 시작 시간을 선택해 주세요.']
        : [];
    case 'schedule-review':
      return completeStorageSchedule(x) ? [] : ['출발일과 도착일의 날짜 및 시간을 확인해 주세요.'];
    case 'contact':
      return typeof x.contactSame === 'boolean' ? [] : ['이사 당일 연락받을 분을 선택해 주세요.'];
    case 'site':
      return sectionErrors(x, 2);
    default:
      return [];
  }
}
function sectionEditIssues(m) {
  const x = m.buffer,
    v = m.editView;
  if (m.section === 0 && basicViews.includes(v)) {
    const a = [];
    for (const k of basicEditViews(m)) {
      if (k === 'size' && !D.sizeBands.some((s) => s.id === x.sizeBand))
        a.push('현재 집 크기를 선택해 주세요.');
      if (k === 'move' && x.sizeBand !== 'small_cargo' && !D.moveTypes.some((t) => t.id === x.moveType))
        a.push('이사 방식을 선택해 주세요.');
      if (
        k === 'storage-packing' &&
        x.moveType === 'storage' &&
        !['packing', 'half_packing', 'general'].includes(x.storagePacking)
      )
        a.push('보관 포장 방식을 선택해 주세요.');
      if (k === 'packer' && needsPacker(x) && typeof x.dedicatedPacker !== 'boolean')
        a.push('전담 인력 필요 여부를 선택해 주세요.');
    }
    return a;
  }
  if (m.section === 4 && v === 'boxes') return boxIssues({ ...x, boxCount: x.boxCount ?? 0 });
  if (m.section === 4 && v === 'jobs') return [];
  if (m.section === 4 && v === 'review') {
    const pending = pendingInventory(x),
      next = pending.find((p) => p.category === session.category) || pending[0];
    return [...sectionErrors(x, 3), ...(next ? [I.pendingGuidance(next, session.category)] : [])];
  }
  if (m.section === 6 && v === 'pickup')
    return D.isDate(x.schedule.pickupDate) && x.schedule.pickupDate >= D.localDate()
      ? []
      : ['이사 날짜를 선택해 주세요.'];
  if (m.section === 6 && v === 'pickup-time') return validPickupTime(x) ? [] : ['시작 시간을 선택해 주세요.'];
  if (m.section === 6 && v === 'delivery') return validDeliveryDate(x) ? [] : ['도착일을 확인해 주세요.'];
  if (m.section === 6 && v === 'delivery-time')
    return validDeliveryTime(x) ? [] : ['도착 시간을 선택해 주세요.'];
  if (m.section === 6 && v === 'ride')
    return typeof x.rideAlong === 'boolean' ? [] : ['트럭 동승 여부를 선택해 주세요.'];
  if ((m.section === 2 && v === 'site') || (m.section === 2 && v === 'contact')) return sectionErrors(x, 2);
  return m.section === 1 && session.draft.currentStep === 1
    ? [
        ...addressIssues(x, session.editLocation),
        ...(session.editLocation === 'destination'
          ? [...addressIssues(x, 'origin'), ...[D.addressPairIssue(x)].filter(Boolean)]
          : []),
      ]
    : sectionErrors(x, m.section);
}
function modalIssues(m, action) {
  if (!m || m.cancelConfirm) return [];
  if (action === 'parse-direct') {
    const parts = String(m.text || '')
      .split(/[,，\n;；]+/)
      .filter((s) => s.trim());
    return String(m.text || '').length > 2000
      ? ['2,000자까지 입력할 수 있어요.']
      : !parts.length
        ? ['옮길 짐을 입력해 주세요.']
        : parts.length > 30
          ? ['한 번에 최대 30개 항목을 입력할 수 있어요.']
          : [];
  }
  if (action !== 'modal-apply') return [];
  if (m.kind === 'section') {
    const pending =
      m.section === 5 && extraContexts.find(([k]) => k !== 'note' && extraInputState(di, k, m.buffer).name);
    return [
      ...(pending ? [pending[1] + '에 입력한 물품을 먼저 추가해 주세요.'] : []),
      ...sectionEditIssues(m),
    ];
  }
  if (m.kind === 'item') return itemPlan(m).issues;
  if (m.kind === 'direct') return m.candidates ? itemPlan(m, true).issues : ['옮길 짐을 입력해 주세요.'];
  if (m.kind === 'manual') {
    if (m.photoBusy) return ['사진을 준비하고 있어요.'];
    const err = manualError(m.row);
    return err
      ? [err]
      : m.target.items.length >= D.maxRows && !m.editId
        ? ['짐 목록 최대 ' + D.maxRows + '행에 도달했어요.']
        : [];
  }
  return [];
}
function sectionErrors(x, s) {
  const a = D.validateStep(x, s, catalog);
  if (s === 4) a.push(...D.validateStep(x, 0, catalog));
  if (s === 5 && D.countItems(D.movingItems(x)) + (x.boxCount || 0) === 0)
    a.push('운반할 짐 또는 박스를 한 개 이상 남겨 주세요.');
  return [...new Set(a)];
}
export { cardIssues, sectionErrors, modalIssues, sectionEditIssues };
