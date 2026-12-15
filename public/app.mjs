import {
  photoField,
  photoThumbnail,
  showPhotos,
  savePhoto,
  attachPhotos,
  cleanupPhotos,
} from './photo-input.mjs';
import { selectMarkup, closeSelect } from './select-control.mjs';
import * as D from './domain.mjs';
import * as I from './inventory-state.mjs';
import { mountPostcode, mapPoints, syncMaps } from './location-sdk.mjs';
import {
  patchMarkup,
  patchElementMarkup,
  cloneVisual,
  captureFlow,
  playFlow,
  cancelFlowMotion,
} from './flow-motion.mjs';
const $ = (s) => document.querySelector(s),
  main = $('#main'),
  footer = $('#footer'),
  dialog = $('#dialog'),
  di = $('#dialog-inner'),
  aside = $('#aside');
const catalog = await fetch('/catalog.json').then((r) => {
  if (!r.ok) throw Error('품목 목록을 불러올 수 없어요.');
  return r.json();
});
history.scrollRestoration = 'manual';
const STORAGE = 'saalgu-demo-draft-v1';
let d;
try {
  d = JSON.parse(localStorage.getItem(STORAGE));
} catch {}
if (!d || !d.id || !d.items || d.status === 'submitted') d = D.blank();
else {
  D.migrateCatalogRows(d);
  D.upgradeAbsenceDraft(d);
}
D.upgradeContactDraft(d);
d.schedule.deliveryTime ??= '';
I.reconcileInventory(d);
cleanupPhotos(d.items);
let tab = 'large_appliance',
  modal = null,
  errors = [],
  busy = false,
  receipt = null,
  toastTimer,
  scrollBefore = 0,
  focusBefore = null,
  suppressClose = false,
  historyModal = false;
const steps = [
  ['이사 조건', '어떤 이사를 준비하시나요?'],
  ['출발·도착지', '어디에서 어디로 가시나요?'],
  ['연락 정보', '연락받을 분을 알려주세요'],
  ['짐 목록', '옮길 짐을 알려주세요'],
  ['짐 검토', '짐 목록을 확인해 주세요'],
  ['추가 조건', '버리거나 따로 옮길 짐이 있나요?'],
  ['날짜·시간', '이사 일정을 선택해 주세요'],
  ['최종 확인', '신청 내용을 확인해 주세요'],
];
const phases = ['이사 정보', '짐 정보', '이사 일정', '견적 신청'];
const phaseOf = (s) => (s === 0 || s === 1 ? 0 : s === 3 || s === 4 || s === 5 ? 1 : s === 6 ? 2 : 3);
const route = [0, 1, 3, 4, 6, 7];
let addressSide = d.currentStep === 1 && d.uiAddressSide === 'destination' ? 'destination' : 'origin';
let editLocation = 'origin';
let flowView = '',
  historyIndex = 0,
  modalPopPending = false,
  afterModal = null,
  modalClosing = false,
  modalAnimation = null,
  modalTrigger = null,
  flowFrame = 0;
const methodGuideState = new Map();
const e = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icons = {
  kimchi:
    '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M12 6v4M6 8h3m6 0h3M6 14h5m5 0h2"/>',
  dryer:
    '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M8 6h3m5 0h1m-9 7c1-2 3 2 4 0s3 2 4 0"/>',
  none: '<circle cx="12" cy="12" r="8"/><path d="m6.5 17.5 11-11"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  text: '<path d="M4 5h16v13H9l-5 3zM8 9h8M8 13h5"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 11h12M9 7v2M9 14v3"/>',
  washer:
    '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M7 6h2m7 0h1"/>',
  tv: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M7 20h10"/>',
  ac: '<rect x="3" y="4" width="18" height="9" rx="2"/><path d="M6 10h12M8 16v3M12 16v5M16 16v3"/>',
  microwave:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="6" y="8" width="9" height="8" rx="1"/><path d="M18 9v1m0 3v1"/>',
  small: '<rect x="7" y="3" width="10" height="18" rx="3"/><path d="M10 7h4m-4 10h4"/>',
  bed: '<path d="M3 19v-9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9M3 16h18M6 8V5h12v3M12 8v8"/>',
  sofa: '<path d="M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M5 11a2 2 0 0 0-2 2v5h18v-5a2 2 0 0 0-4 0v2H7v-2a2 2 0 0 0-2-2M5 18v2m14-2v2"/>',
  drawer:
    '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M5 9h14M5 15h14M11 6h2m-2 6h2m-2 6h2"/>',
  table: '<path d="M3 9h18M5 9v11m14-11v11M3 6h18v3H3z"/>',
  chair: '<path d="M8 3h8v9H8zM6 12h12v4H6zm2 4-1 5m9-5 1 5"/>',
  hanger: '<path d="M12 8V6a2 2 0 1 0-2-2M12 8 3 15v3h18v-3z"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  edit: '<path d="m4 16 12-12 4 4L8 20H4zM14 6l4 4"/>',
};
const icon = (n) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n] || icons.box}</svg>`;
const baseIcon = {
  refrigerator: 'fridge',
  kimchi_refrigerator: 'kimchi',
  washing_machine: 'washer',
  dryer: 'dryer',
  tv: 'tv',
  air_conditioner: 'ac',
  microwave: 'microwave',
  gas_range: 'table',
  induction: 'table',
  air_purifier: 'small',
  vacuum: 'small',
  water_purifier: 'small',
  bed: 'bed',
  sofa: 'sofa',
  wardrobe: 'drawer',
  dining_table: 'table',
  desk: 'table',
  chair: 'chair',
  drawer: 'drawer',
  bookshelf: 'drawer',
  hanger: 'hanger',
  tv_cabinet: 'drawer',
};
const btn = (label, action, cls = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const choice = (label, sub, path, val, on, cls = '') =>
  `<button type="button" class="choice ${on ? 'on' : ''} ${cls}" data-action="choose" data-path="${path}" data-value="${e(JSON.stringify(val))}" aria-pressed="${on}"><span class="choice-text"><strong>${e(label)}</strong>${sub ? `<small>${e(sub)}</small>` : ''}</span><span class="radio-dot"></span></button>`;
const chip = (label, path, val, on) =>
  `<button type="button" class="chip ${on ? 'on' : ''}" data-action="choose" data-path="${path}" data-value="${e(JSON.stringify(val))}" aria-pressed="${on}">${e(label)}</button>`;
const card = (body, cls = '') => `<section class="card ${cls}">${body}</section>`;
const input = (label, path, val, ph = '', type = 'text', attrs = '') =>
  `<label class="field"><span>${e(label)}</span><input class="input" type="${type}" data-bind="${path}" value="${e(val)}" placeholder="${e(ph)}" enterkeyhint="${path === 'siteContact.phone' ? 'done' : 'next'}" ${attrs}></label>`;
const select = selectMarkup;
const stepper = (path, n, min = 0, max = 999) =>
  `<div class="stepper"><button type="button" data-action="delta" data-path="${path}" data-delta="-1" data-min="${min}" data-max="${max}" aria-label="${e(path)} 줄이기" ${Number(n) <= min ? 'disabled' : ''}>−</button><input type="number" inputmode="numeric" min="${min}" max="${max}" data-bind="${path}" data-num="true" aria-label="${e(path)} 수량" value="${e(n ?? '')}"><button type="button" data-action="delta" data-path="${path}" data-delta="1" data-min="${min}" data-max="${max}" aria-label="${e(path)} 늘리기" ${Number(n) >= max ? 'disabled' : ''}>+</button></div>`;
const note = (text, cls = '') => `<div class="notice ${cls}">${text}</div>`;
const get = (obj, path) => path.split('.').reduce((v, k) => v?.[k], obj);
function set(obj, path, val) {
  const keys = path.split('.');
  let cur = obj;
  for (const k of keys.slice(0, -1)) {
    if (!cur[k]) cur[k] = {};
    cur = cur[k];
  }
  cur[keys.at(-1)] = val;
}
const active = () => (modal?.kind === 'section' ? modal.buffer : d);
let persistTimer = 0,
  persistDirty = false,
  enrichedItems = null,
  itemsDirty = true;
function persist(defer = false) {
  if (receipt) return;
  persistDirty = true;
  clearTimeout(persistTimer);
  if (defer) {
    persistTimer = setTimeout(flushDraft, 140);
    return;
  }
  flushDraft();
}
function flushDraft() {
  clearTimeout(persistTimer);
  persistTimer = 0;
  if (!persistDirty || receipt) return;
  persistDirty = false;
  try {
    if (itemsDirty || enrichedItems !== d.items) {
      D.enrich(d);
      enrichedItems = d.items;
      itemsDirty = false;
    } else {
      d.boxPackingBy = D.boxPacking(d);
      if (!d.quote) d.quote = { mode: 'demo', currency: 'KRW' };
      d.quote.revision = d.revision;
    }
    localStorage.setItem(STORAGE, JSON.stringify(d));
  } catch {
    toast('브라우저 임시 저장에 실패했어요. 이 화면을 유지해 주세요.');
  }
}
window.addEventListener('pagehide', flushDraft);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushDraft();
});
function toast(s) {
  $('#toast').textContent = s;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2900);
}
function applyFloor(a, f, source = 'auto') {
  const same = a.floorKind === f.floorKind && Number(a.floor) === f.floor;
  a.floorKind = f.floorKind;
  a.floor = String(f.floor);
  a.floorHalf =
    f.floorKind === 'basement'
      ? f.floorHalf
        ? true
        : same && typeof a.floorHalf === 'boolean'
          ? a.floorHalf
          : null
      : null;
  a.floorSource = source;
  if (!D.availableMethods(a).includes(a.method)) a.method = '';
}
function updateAddressField(obj, path, val) {
  const m = path.match(/^(origin|destination)\.(detail|floor|floorKind)$/);
  if (!m) return;
  const a = obj[m[1]];
  if (m[2] === 'detail') {
    const f = D.inferFloor(val);
    if (a.floorSource === 'manual' || (!a.floorSource && a.floor)) return;
    if (f) applyFloor(a, f);
    else if (a.floorSource === 'auto') {
      a.floor = '';
      a.floorHalf = null;
      delete a.floorSource;
    }
  } else {
    a.floorSource = 'manual';
    a.floorHalf = null;
    if (!D.availableMethods(a).includes(a.method)) a.method = '';
  }
}
function change(path, val, obj = active(), defer = false) {
  if (Object.is(get(obj, path), val)) return;
  set(obj, path, val);
  if (path === 'contactSame' && val === true) obj.siteContact = { name: '', phone: '' };
  updateAddressField(obj, path, val);
  if (path === 'sizeBand') {
    if (val === 'small_cargo') {
      D.setMove(obj, 'small_cargo');
      obj.storagePacking = '';
    } else if (obj.moveType === 'small_cargo') D.setMove(obj, '');
  }
  if (path === 'moveType') {
    D.setMove(obj, val);
    if (val !== 'storage') {
      obj.storagePacking = '';
      obj.schedule.deliveryDate = '';
      obj.schedule.deliveryTime = '';
      delete obj.uiScheduleConfirmed;
      delete obj.uiDeliveryHour;
    }
  }
  if (path === 'storagePacking') {
    obj.boxPackingBy = D.boxPacking(obj);
    if (val !== 'packing') obj.dedicatedPacker = null;
  }
  if (path === 'schedule.pickupDate' && obj.schedule.deliveryDate && obj.schedule.deliveryDate <= val) {
    obj.schedule.deliveryDate = '';
    obj.schedule.deliveryTime = '';
    delete obj.uiDeliveryHour;
  }
  if (path.startsWith('schedule.') && obj.moveType === 'storage') delete obj.uiScheduleConfirmed;
  if (obj === d) {
    d.revision++;
    persist(defer);
  }
}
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
function reviewNext(x) {
  const p = reviewFlags(x);
  if (p.conflict || p.packer || p.missing) return 'review';
  if (boxIssues(x).length || x.uiBoxEditing) return 'boxes';
  return p.jobs ? 'jobs' : 'extras';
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
function legacyView(step) {
  return step === 0
    ? firstBasic(d)
    : step === 1
      ? addressSide
      : step === 3
        ? 'inventory'
        : step === 4 || step === 5
          ? reviewNext(d)
          : step === 6
            ? scheduleNext(d)
            : contactReady(d)
              ? 'quote'
              : 'contact';
}
function safeView(v) {
  if (!Object.hasOwn(flowStages, v)) return legacyView(d.currentStep);
  const order = flowOrder(d);
  if (!order.includes(v)) return firstBasic(d);
  const i = order.indexOf(v),
    before = (k) => i > order.indexOf(k) && order.includes(k);
  if (before('size') && !d.sizeBand) return 'size';
  if (before('move') && !d.moveType) return 'move';
  if (before('storage-packing') && !d.storagePacking) return 'storage-packing';
  if (before('packer') && d.dedicatedPacker === null) return 'packer';
  if (before('origin') && addressIssues(d, 'origin').length) return 'origin';
  if (before('destination') && (addressIssues(d, 'destination').length || D.addressPairIssue(d)))
    return 'destination';
  if (before('route-review') && d.uiRouteReviewPending) return 'route-review';
  if (before('review')) {
    const p = reviewFlags(d);
    if (p.conflict || p.packer || p.missing) return 'review';
  }
  if (before('boxes') && boxIssues(d).length) return 'boxes';
  if (before('extras') && sectionErrors(d, 5).length) return 'extras';
  if (before('pickup') && (!D.isDate(d.schedule.pickupDate) || d.schedule.pickupDate < D.localDate()))
    return 'pickup';
  if (before('pickup-time') && !validPickupTime(d)) return 'pickup-time';
  if (before('delivery') && !validDeliveryDate(d)) return 'delivery';
  if (before('delivery-time') && !validDeliveryTime(d)) return 'delivery-time';
  if (before('schedule-review') && !d.uiScheduleConfirmed) return 'schedule-review';
  if (before('ride') && typeof d.rideAlong !== 'boolean') return 'ride';
  if (v === 'site' && d.contactSame !== false) return 'contact';
  if (v === 'quote' && !contactReady(d)) return d.contactSame === false ? 'site' : 'contact';
  return v;
}
function setFlow(v) {
  flowView = v;
  d.uiFlowView = v;
  d.currentStep = flowStages[v];
  if (v === 'origin' || v === 'destination') {
    addressSide = v;
    d.uiAddressSide = v;
  }
  main.dataset.view = v;
}
function writeHistory(v, replace = false) {
  const state = { saalguFlow: true, view: v, draftId: d.id, index: historyIndex };
  history[replace ? 'replaceState' : 'pushState'](state, '', '#' + v);
}
let viewScrollTimer = 0;
function scrollViewTop() {
  if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function goView(
  request,
  { replace = false, fromHistory = false, initial = false, unchecked = false, restoreScroll = null } = {},
) {
  if (modalPopPending && !fromHistory && !initial) {
    afterModal = () => goView(request, { replace, unchecked, restoreScroll });
    return;
  }
  const v = unchecked ? request : safeView(request);
  if (flowView === 'review' && v === 'inventory') returnReviewSnapshot = editSnapshot(d);
  if (v === 'review' && returnReviewSnapshot) {
    queueEditChanges(returnReviewSnapshot, editSnapshot(d), 'review');
    returnReviewSnapshot = null;
  }
  if (!initial && v === flowView && !fromHistory && !replace) {
    render();
    return;
  }
  if (flowFrame) {
    cancelAnimationFrame(flowFrame);
    flowFrame = 0;
    delete main.dataset.motionPending;
  }
  clearTimeout(viewScrollTimer);
  const addressTransition =
    v !== flowView &&
    (['origin', 'destination', 'route-review'].includes(v) ||
      ['origin', 'destination', 'route-review'].includes(flowView));
  const before = initial || addressTransition ? null : captureFlow(main);
  if (addressTransition) cancelFlowMotion();
  if (addressTransition && main.contains(document.activeElement)) document.activeElement.blur();
  setFlow(v);
  errors = [];
  persist();
  $('#toast').classList.remove('show');
  if (!fromHistory) {
    if (!replace) historyIndex++;
    writeHistory(v, replace);
  }
  scrollViewTop();
  render(false);
  if (addressTransition) scrollViewTop();
  const q =
    main.querySelector('.question-card') ||
    (v === 'route-review' ? main.querySelector('.completed-question') : null);
  if (q) {
    q.setAttribute('tabindex', '-1');
    if (initial || fromHistory || restoreScroll !== null || !focusView(v, q))
      q.focus({ preventScroll: true });
  }
  if (addressTransition) scrollViewTop();
  const settle = () => {
    flowFrame = 0;
    delete main.dataset.motionPending;
    if (flowView !== v) return;
    if (restoreScroll !== null) {
      window.scrollTo({ top: Math.max(0, Number(restoreScroll) || 0), behavior: 'instant' });
      summaryChanges.clear();
      highlightOriginView = null;
    } else scrollViewTop();
    if (before) playFlow(main, before);
    revealSummaryChanges();
  };
  // Let the browser commit the new DOM before measuring destination bounds.
  // The first rAF happens before the next paint and batches all FLIP reads.
  if (initial || addressTransition || motionReduced()) settle();
  else {
    main.dataset.motionPending = 'true';
    flowFrame = requestAnimationFrame(settle);
  }
}
function go(step) {
  goView(legacyView(step));
}
function initFlow() {
  if (d.currentStep === 2) d.currentStep = 3;
  if (d.currentStep === 5) d.currentStep = 4;
  if (!route.includes(d.currentStep)) d.currentStep = 0;
  const hash = location.hash.slice(1),
    state = history.state;
  const requested = Object.hasOwn(flowStages, hash) ? hash : d.uiFlowView || legacyView(d.currentStep);
  // Previous versions and isolated inventory fixtures are migrated without losing fields.
  let v = !hash && !d.uiFlowView ? requested : safeView(requested);
  // Resume previously saved basic answers at the first unanswered step, not on an already-selected card.
  if (v === d.uiFlowView && ['size', 'move', 'storage-packing', 'packer'].includes(v)) v = firstBasic(d);
  if (state?.saalguFlow && state.draftId === d.id) {
    historyIndex = Number(state.index) || 0;
    goView(v, { replace: true, initial: true, unchecked: true });
  } else {
    // A resumed/deep-linked draft gets working same-document Back entries too.
    const path = flowOrder(d),
      last = path.indexOf(v),
      seed = last >= 0 ? path.slice(0, last + 1).filter((k) => k === v || safeView(k) === k) : ['size'];
    historyIndex = 0;
    writeHistory(seed[0] || v, true);
    for (const k of seed.slice(1)) {
      historyIndex++;
      writeHistory(k);
    }
    goView(v, { replace: true, initial: true, unchecked: true });
  }
}
function errBlock(a = errors) {
  return a.length
    ? `<div class="notice error error-list" role="alert"><strong>확인이 필요한 항목이 있어요.</strong><ul>${a.map((x) => `<li>${e(x)}</li>`).join('')}</ul></div>`
    : '';
}
function head(step) {
  const phase = phaseOf(step);
  return (
    '<div class="stephead flow-heading" data-flow-key="heading"><h1>' +
    (flowView === 'route-review' ? '이동 경로 확인' : phases[phase]) +
    '</h1><span class="step-count">' +
    String(phase + 1).padStart(2, '0') +
    ' / 04</span></div>'
  );
}
const question = (key, body) => ({ key, html: card(body, 'question-card ' + key) });
function basicQuestions(x) {
  const questions = [
    question(
      'q-size',
      `<div class="section-head"><h2>현재 집은 몇 평인가요?</h2></div><div class="choice-grid">${D.sizeBands.map((s) => choice(s.label, s.sub, 'sizeBand', s.id, x.sizeBand === s.id, s.id === 'small_cargo' ? 'wide' : '')).join('')}</div>`,
    ),
  ];
  if (x.sizeBand && x.sizeBand !== 'small_cargo') {
    questions.unshift(
      question(
        'q-move',
        `<div class="section-head"><h2>어떤 이사를 원하시나요?</h2></div><div class="choice-grid">${D.moveTypes.map((v) => choice(v.label, v.desc, 'moveType', v.id, x.moveType === v.id, v.id === 'storage' ? 'wide' : '')).join('')}</div>`,
      ),
    );
    if (x.moveType === 'storage')
      questions.unshift(
        question(
          'q-storage',
          `<h2>보관이사의 포장 방식</h2><div class="group"><div class="chips">${D.moveTypes
            .slice(0, 3)
            .map((v) => chip(v.label, 'storagePacking', v.id, x.storagePacking === v.id))
            .join('')}</div></div>`,
        ),
      );
    if (x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing'))
      questions.unshift(
        question(
          'q-packer',
          `<h2>주방·의류 포장 전담 인력이 필요한가요?</h2><div class="group"><div class="choice-grid">${choice('전담 인력 포함', '주방 짐과 옷 포장', 'dedicatedPacker', true, x.dedicatedPacker === true)}${choice('전담 인력 없이', '일반 포장 인력', 'dedicatedPacker', false, x.dedicatedPacker === false)}</div></div>`,
        ),
      );
  }
  return questions;
}
function basicFull(x) {
  return basicQuestions(x)
    .reverse()
    .map((q) => q.html)
    .join('');
}
function completedQuestion(
  title,
  value,
  section,
  extra = '',
  marker = `<div class="completed-check">${icon('check')}</div>`,
) {
  return `<section class="card completed-question">${marker}<div class="completed-value"><span>${e(title)}</span><strong>${value}</strong></div><button type="button" class="text-btn completed-edit" data-action="edit-section" data-section="${section}" ${extra}>수정</button></section>`;
}
function basicSummary(x) {
  return completedQuestion(
    '이사 조건',
    e(
      D.sizeLabel(x.sizeBand) +
        ' · ' +
        D.moveLabel(x.moveType) +
        (x.moveType === 'storage' ? ' · ' + D.moveLabel(x.storagePacking) : '') +
        (x.dedicatedPacker !== null ? ' · 전담 인력 ' + (x.dedicatedPacker ? '포함' : '미포함') : ''),
    ),
    0,
  );
}
function basic(x) {
  if (modal?.kind === 'section') return basicFull(x);
  // Only the next unanswered question is expanded; completed answers stay below it.
  const parts = basicQuestions(x);
  const need = !x.sizeBand
    ? 'q-size'
    : x.sizeBand === 'small_cargo'
      ? null
      : !x.moveType
        ? 'q-move'
        : x.moveType === 'storage' && !x.storagePacking
          ? 'q-storage'
          : (x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing')) &&
              x.dedicatedPacker === null
            ? 'q-packer'
            : null;
  let out = need ? parts.find((m) => m.key === need)?.html || '' : '';
  if (x.dedicatedPacker !== null && need !== 'q-packer')
    out += completedQuestion(
      '전담 인력',
      x.dedicatedPacker ? '포함' : '미포함',
      0,
      'data-edit-view="packer"',
    );
  if (x.moveType === 'storage' && x.storagePacking && need !== 'q-storage')
    out += completedQuestion(
      '보관 포장 방식',
      e(D.moveLabel(x.storagePacking)),
      0,
      'data-edit-view="storage-packing"',
    );
  if (x.moveType && need !== 'q-move')
    out += completedQuestion('이사 종류', e(D.moveLabel(x.moveType)), 0, 'data-edit-view="move"');
  if (x.sizeBand && need !== 'q-size')
    out += completedQuestion('현재 집', e(D.sizeLabel(x.sizeBand)), 0, 'data-edit-view="size"');
  return out;
}
function addressIssues(x, k) {
  const a = x[k],
    label = k === 'origin' ? '출발지' : '도착지',
    out = [];
  if (typeof a.label !== 'string' || !a.label.trim() || a.label.length > 200)
    out.push(label + ' 주소를 입력해 주세요.');
  if (typeof a.detail !== 'string' || a.detail.length > 200) out.push(label + ' 상세 주소를 확인해 주세요.');
  if (!D.isTransport(x)) {
    if (
      !['ground', 'basement'].includes(a.floorKind) ||
      !Number.isInteger(Number(a.floor)) ||
      Number(a.floor) < 1 ||
      Number(a.floor) > 200
    )
      out.push(label + ' 층수를 입력해 주세요.');
    if (a.floorKind === 'basement' && typeof a.floorHalf !== 'boolean')
      out.push(label + ' 반층 여부를 선택해 주세요.');
    if (!D.availableMethods(a).includes(a.method)) out.push(label + ' 운반 방식을 선택해 주세요.');
    if (
      !['male', 'female'].every(
        (k) => Number.isInteger(a.helpers[k]) && a.helpers[k] >= 0 && a.helpers[k] <= 20,
      )
    )
      out.push(label + ' 도움 인원을 확인해 주세요.');
  }
  return out;
}
function addressBrief(x, k, routeReview = false) {
  const a = x[k];
  if (!a.label)
    return `<section class="card completed-question"><div class="completed-value"><span>${k === 'origin' ? '출발지' : '도착지'}</span><strong>미입력</strong></div>${btn('입력', 'edit-section', 'small soft', `data-section="1" data-location="${k}"`)}</section>`;
  return completedQuestion(
    k === 'origin' ? '출발지' : '도착지',
    e(a.label) +
      (a.detail || (!D.isTransport(x) && a.floor && a.method)
        ? '<span class="completed-meta">' +
          [
            a.detail,
            !D.isTransport(x) && a.floor && a.method
              ? D.floorLabel(a) + ' · ' + D.methodLabels[a.method]
              : '',
          ]
            .filter(Boolean)
            .map(e)
            .join(' · ') +
          '</span>'
        : ''),
    1,
    `data-location="${k}"`,
    routeReview
      ? '<div class="completed-check route-endpoint-marker" aria-hidden="true"><span class="route-endpoint-dot"></span></div>'
      : undefined,
  );
}
function guideKey(k) {
  return (modal?.kind === 'section' ? 'edit:' : 'main:') + k;
}
function addressMethod(a, k) {
  const g = methodGuideState.get(guideKey(k)) || {},
    methods = D.availableMethods(a);
  return `<span class="group-title">짐은 어떻게 옮기나요?</span><div class="method-grid">${methods
    .map((v) => {
      const open = g.open && g.method === v,
        tip = 'tip-' + guideKey(k).replace(':', '-') + '-' + v;
      return `<div class="method-pair ${open ? 'tooltip-open' : ''}" data-flow-key="method-${k}-${v}">${chip(D.methodLabels[v], k + '.method', v, a.method === v)}<button type="button" class="method-info ${open ? 'active' : ''}" data-action="method-info" data-location="${k}" data-id="${v}" aria-label="${e(D.methodLabels[v])} 설명" aria-expanded="${!!open}" aria-controls="${tip}" ${open ? 'aria-describedby="' + tip + '"' : ''}><span aria-hidden="true">i</span></button><div id="${tip}" class="method-tooltip ${open ? 'is-open' : ''} ${g.method === v && g.above ? 'above' : ''}" role="tooltip" aria-hidden="${!open}"><strong>${e(D.methodLabels[v])}</strong><p>${e(D.methodGuides[v])}</p></div></div>`;
    })
    .join('')}</div>`;
}
function positionMethodTooltip() {
  for (const tip of document.querySelectorAll('.method-tooltip.is-open')) {
    tip.classList.remove('above');
    const r = tip.getBoundingClientRect(),
      scroll = tip.closest('.dialog-scroll');
    const bottom = scroll
      ? Math.min(innerHeight, scroll.getBoundingClientRect().bottom)
      : Math.min(
          innerHeight,
          document.querySelector('#footer:not([hidden])')?.getBoundingClientRect().top || innerHeight,
        );
    const above = r.bottom > bottom - 8;
    tip.classList.toggle('above', above);
    const b = tip.closest('.method-pair')?.querySelector('.method-info'),
      key = b && guideKey(b.dataset.location),
      g = key && methodGuideState.get(key);
    if (g?.open && g.method === b.dataset.id) methodGuideState.set(key, { ...g, above });
  }
}
function dismissMethodTooltips() {
  for (const [key, g] of methodGuideState) if (g?.open) methodGuideState.set(key, { ...g, open: false });
  for (const tip of document.querySelectorAll('.method-tooltip.is-open')) {
    tip.classList.remove('is-open');
    tip.setAttribute('aria-hidden', 'true');
    const wrap = tip.closest('.method-pair');
    wrap.classList.remove('tooltip-open');
    const b = wrap.querySelector('.method-info');
    b.classList.remove('active');
    b.setAttribute('aria-expanded', 'false');
    b.removeAttribute('aria-describedby');
  }
}
// Focus is transferred on committed choices and IME Next, never on partial typing.
function focusTarget(el, reveal = true) {
  if (!el || !el.isConnected || el.disabled || el.closest('[hidden],.editor-motion-ghost,.modal-exit-ghost'))
    return false;
  el.focus({ preventScroll: true });
  if (reveal) {
    const r = el.getBoundingClientRect(),
      sc = el.closest('.dialog-scroll'),
      v = window.visualViewport;
    const top = Math.max(
      (v?.offsetTop || 0) + 8,
      sc?.getBoundingClientRect().top ||
        document.querySelector('.topbar')?.getBoundingClientRect().bottom ||
        0,
    );
    const bottom = Math.min(
      (v?.offsetTop || 0) + (v?.height || innerHeight) - 8,
      sc?.getBoundingClientRect().bottom || innerHeight - 8,
    );
    if (r.bottom > bottom || r.top < top)
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  return document.activeElement === el;
}
function binding(root, path) {
  return [...root.querySelectorAll('[data-bind]')].find((el) => el.dataset.bind === path);
}
function focusBinding(root, path) {
  const el = binding(root, path);
  return focusTarget(
    el?.tagName === 'SELECT' ? el.closest('[data-select-field]')?.querySelector('[data-select-trigger]') : el,
  );
}
function choiceFor(root, path) {
  return [...root.querySelectorAll('[data-action=choose]')].find(
    (el) => el.dataset.path === path && !el.disabled,
  );
}
function focusApply(root) {
  return focusTarget(
    root.querySelector(
      root === di
        ? '[data-action=modal-apply]:not(:disabled),[data-action=parse-direct]:not(:disabled)'
        : '[data-action=confirm-card]:not(:disabled),[data-action=submit-quote]:not(:disabled)',
    ),
  );
}
function nextAddressControl(root, k, x, from) {
  const a = x[k];
  if (!a.label)
    return focusTarget(root.querySelector('[data-action=search-address][data-location=' + k + ']'));
  if (from === 'label') return focusBinding(root, k + '.detail');
  if (D.isTransport(x)) return focusApply(root);
  if (!Number.isInteger(Number(a.floor)) || Number(a.floor) < 1 || Number(a.floor) > 200)
    return focusBinding(root, k + '.floor');
  if (a.floorKind === 'basement' && typeof a.floorHalf !== 'boolean')
    return focusTarget(choiceFor(root, k + '.floorHalf'));
  if (!D.availableMethods(a).includes(a.method)) return focusTarget(choiceFor(root, k + '.method'));
  return focusApply(root);
}
function focusRowNext(root, path, obj) {
  const prefix = path.slice(0, path.lastIndexOf('.')),
    field = path.split('.').at(-1),
    r = get(obj, prefix);
  if (!r) return false;
  if (field === 'name') return r.name?.trim() ? focusTarget(choiceFor(root, prefix + '.unknown')) : false;
  if (field === 'unknown' && r.unknown === false) return focusBinding(root, prefix + '.width');
  if (['width', 'depth', 'height'].includes(field)) {
    if (!(Number(r[field]) >= 1 && Number(r[field]) <= 2000)) return false;
    const missing = ['width', 'depth', 'height'].find((k) => !(Number(r[k]) >= 1 && Number(r[k]) <= 2000));
    return missing
      ? focusBinding(root, prefix + '.' + missing)
      : focusTarget(choiceFor(root, prefix + '.carryPeople'));
  }
  // A prefilled, valid quantity is not an unanswered field. Never open the
  // numeric keyboard just because the preceding type/spec choice is complete.
  const finishRow = () => {
    if (!Number.isInteger(Number(r.quantity)) || Number(r.quantity) < 1 || Number(r.quantity) > 999)
      return focusBinding(root, prefix + '.quantity');
    const duplicate = choiceFor(root, prefix + '.duplicateMode');
    if (duplicate && !r.duplicateMode) return focusTarget(duplicate);
    return focusApply(root);
  };
  if (field === 'variantId') {
    const spec = choiceFor(root, prefix + '.spec');
    if (spec && !r.spec) return focusTarget(spec);
    return finishRow();
  }
  if (['spec', 'carryPeople', 'unknown', 'duplicateMode', 'quantity'].includes(field)) return finishRow();
  return false;
}
function focusCommitted(root, path, obj) {
  const address = path.match(/^(origin|destination)\.(floorKind|floorHalf|method)$/);
  if (address) {
    if (address[2] === 'floorKind') return focusBinding(root, address[1] + '.floor');
    return nextAddressControl(root, address[1], obj, address[2]);
  }
  if (path === 'contactSame')
    return obj.contactSame === false ? focusBinding(root, 'siteContact.name') : focusApply(root);
  if (/^(row|rows\.\d+|candidates\.\d+\.row)\./.test(path)) return focusRowNext(root, path, obj);
  return false;
}
function focusView(v, q) {
  if (v === 'origin' || v === 'destination') {
    const a = d[v];
    if (!a.label) return focusTarget(q?.querySelector('[data-action=search-address]'), false);
    if (!a.detail) return focusBinding(main, v + '.detail');
    return nextAddressControl(main, v, d, 'detail');
  }
  if (v === 'site') return focusBinding(main, 'siteContact.name');
  if (v === 'pickup-time' || v === 'delivery-time')
    return focusTarget(q?.querySelector('[data-action=time-minute],[data-action=time-hour]'), false);
  if (v === 'inventory')
    return focusTarget(
      main.querySelector('.catalog-controls [data-action=tab].on,.catalog-controls [data-action=tab]'),
      false,
    );
  return focusTarget(
    q?.querySelector('[data-action=choose]:not(:disabled),[data-action=confirm-card]:not(:disabled)'),
    false,
  );
}
function focusNewEditor(m) {
  if (m.kind === 'manual' && !m.editId) return focusBinding(di, 'row.name');
  if (m.kind === 'direct' && !m.candidates) return focusTarget(di.querySelector('textarea'));
  if (m.kind === 'item' && !m.editId && !m.excluded.length) {
    const el = di.querySelector(
      '.editor-line [data-select-trigger],.editor-line [data-action=choose],.editor-line input[data-bind]',
    );
    return el?.tagName === 'INPUT' ? focusApply(di) : focusTarget(el);
  }
  return false;
}
function nextInput(el) {
  const root = el.closest('#dialog') ? di : main,
    path = el.dataset.bind,
    obj = contextOf(el);
  const address = path?.match(/^(origin|destination)\.(detail|floor)$/);
  if (address) return nextAddressControl(root, address[1], obj, address[2]);
  if (path === 'siteContact.name' && el.value.trim()) return focusBinding(root, 'siteContact.phone');
  if (path === 'siteContact.phone') return focusApply(root);
  if (path && /^(row|rows\.\d+|candidates\.\d+\.row)\./.test(path)) return focusRowNext(root, path, obj);
  if (path === 'boxCount') return focusApply(root);
  if (el.id.startsWith('extra-qty-'))
    return focusTarget(
      root.querySelector('[data-action=extra-add][data-kind=' + el.id.slice(10) + ']:not(:disabled)'),
    );
  if (el.id.startsWith('extra-')) return focusTarget(root.querySelector('#extra-qty-' + el.id.slice(6)));
  return false;
}
function addressSearchField(a, k) {
  return `<div class="field"><span>주소</span><div class="address-search-field"><input class="input" type="text" data-bind="${k}.label" value="${e(a.label)}" placeholder="도로명, 건물명 검색" readonly tabindex="-1" aria-label="${k === 'origin' ? '출발지' : '도착지'} 주소"><button type="button" class="address-search-trigger" data-action="search-address" data-location="${k}" aria-label="${k === 'origin' ? '출발지' : '도착지'} 주소 ${a.label ? '변경' : '검색'}">${icon('search')}</button></div></div>`;
}
function mapPreview(x, k, both = false) {
  const points = mapPoints(x, k, both);
  if (!both || points.length !== 2 || D.addressPairIssue(x)) return '';
  if (D.sameBaseAddress(x.origin, x.destination))
    return `<section class="route-card same-building-route" data-flow-key="q-route"><span class="route-eyebrow">같은 건물 내 이동</span><strong>단지·건물 내 이동 <span>· 차량 거리 별도 확인</span></strong></section>`;
  const scope = 'main';
  return `<section class="route-card" data-flow-key="q-route"><div id="map-${scope}-${k}-${both ? 'summary' : 'card'}" data-map-spec="${e(JSON.stringify(points))}" data-external="map" class="map-host route-host"></div></section>`;
}
function mountSearch(m) {
  const host = di.querySelector('#postcode-host');
  mountPostcode(host, (result) => {
    if (modal !== m || modalClosing) return;
    const a = m.target[m.location],
      previous = a.roadAddress || a.jibunAddress || a.label?.split(' · ').at(-1),
      next = result.roadAddress || result.jibunAddress || result.label;
    if (previous !== next) {
      a.detail = '';
      a.floor = '';
      a.floorKind = 'ground';
      a.floorHalf = null;
      delete a.floorSource;
      a.method = '';
      a.helpers = { male: 0, female: 0 };
    }
    Object.assign(a, result);
    updateTarget(m.target);
    m.returnFocusPath = m.location + '.detail';
    finishChild();
  });
}
function floorHint(a, k) {
  const f = D.inferFloor(a.detail);
  if (!f) return '';
  const same =
    f.floorKind === a.floorKind && f.floor === Number(a.floor) && (!f.floorHalf || a.floorHalf === true);
  if (same && a.floorSource === 'auto')
    return `<div class="floor-hint floor-hint-auto" role="status"><span>자동입력되었어요</span></div>`;
  if (!same)
    return `<div class="floor-hint floor-hint-suggestion" role="status"><span>${e(D.floorLabel(f))}</span><button type="button" class="text-btn orange" data-action="infer-floor" data-location="${k}">적용</button></div>`;
  return '';
}
function pairNotice(x, k) {
  const shared = D.sameBaseAddress(x.origin, x.destination),
    issue = D.addressPairIssue(x);
  if (!shared || !issue || (k === 'origin' && !modal)) return '';
  return `<div class="address-pair-notice" role="status"><span>${e(issue)}</span>${k === 'destination' && (!x.origin.detail?.trim() || x.origin.detail === x.destination.detail) ? '<button type="button" class="text-btn orange" data-action="edit-section" data-section="1" data-location="origin">출발지 수정</button>' : ''}</div>`;
}
function addressCard(x, k, title) {
  const a = x[k];
  return card(
    `<div class="location-title address-title"><span class="pin-dot ${k === 'destination' ? 'end' : ''}"></span><h2>${title}</h2><button class="text-btn orange" type="button" data-action="example-addresses" data-location="${k}">예시 주소</button></div>${addressSearchField(a, k)}${input(D.sameBaseAddress(x.origin, x.destination) ? '상세 주소 (필수)' : '상세 주소 (선택)', k + '.detail', a.detail, '예: 101동 1203호', 'text', 'maxlength="200" autocomplete="off"')}${pairNotice(x, k)}${
      D.isTransport(x)
        ? ''
        : `<div class="divider"></div><div class="grid2 address-floor-grid">${select(
            '층 구분',
            k + '.floorKind',
            a.floorKind,
            [
              { value: 'ground', label: '지상' },
              { value: 'basement', label: '지하' },
            ],
          )}${input('층수', k + '.floor', a.floor, '예: 3', 'number', 'min="1" max="200" inputmode="numeric"')}${floorHint(a, k)}</div>${a.floorKind === 'basement' && Number(a.floor) > 0 ? `<span class="group-title">반층을 더 내려가야 하나요?</span><div class="chips half-floor-options">${chip('지하 ' + a.floor + '층', k + '.floorHalf', false, a.floorHalf === false)}${chip('지하 ' + a.floor + '.5층', k + '.floorHalf', true, a.floorHalf === true)}</div>` : ''}${addressMethod(a, k)}<details class="helper-details" ${a.helpers.male || a.helpers.female ? 'open' : ''}><summary>운반 도움 인원 <span>${a.helpers.male + a.helpers.female}명</span></summary><div class="helper-rate"><button class="text-btn" type="button" data-action="helper-info" data-location="${k}" aria-expanded="${methodGuideState.get(guideKey(k) + ':helper') === true}">요금 적용 기준 <span aria-hidden="true">ⓘ</span></button><div class="method-guide ${methodGuideState.get(guideKey(k) + ':helper') === true ? 'is-open' : ''}" aria-hidden="${methodGuideState.get(guideKey(k) + ':helper') !== true}"><div class="guide-clip"><div class="guide-copy">현장에서 남성 성인 한 분이 운반을 도우면 추가 인력 한 명을 줄일 수 있어요(장소별 한 명까지). 차량 두 대 이상이라 별도 인력 배정이 없다면 비용은 달라지지 않을 수 있어요. 인력과 비용은 상담에서 확정합니다.</div></div></div></div><div class="helper-row"><span>남성 성인</span>${stepper(k + '.helpers.male', a.helpers.male, 0, 20)}</div><div class="helper-row"><span>여성 성인</span>${stepper(k + '.helpers.female', a.helpers.female, 0, 20)}</div></details>`
    }`,
    'location-card question-card q-' + k,
  );
}

function addresses(x) {
  const k = modal?.kind === 'section' ? editLocation : addressSide,
    other = k === 'origin' ? 'destination' : 'origin';
  return (
    addressCard(x, k, k === 'origin' ? '출발지' : '도착지') +
    (modal?.kind === 'section' || k === 'destination' ? addressBrief(x, other) : '') +
    (modal?.kind === 'section' ? '' : basicSummary(x))
  );
}

function applicantCard(x) {
  return card(
    `<h2>신청자 정보</h2><dl class="fixed-applicant"><div><dt>이름</dt><dd>${e(x.applicant.name)}</dd></div><div><dt>휴대전화 번호</dt><dd>${e(x.applicant.phone)}</dd></div></dl><div class="divider"></div><h3>이사 당일 연락받을 분이 같나요?</h3><div class="group"><div class="choice-grid">${choice('신청자와 같아요', '', 'contactSame', true, x.contactSame === true)}${choice('다른 분이에요', '', 'contactSame', false, x.contactSame === false)}</div></div>`,
    'question-card q-applicant',
  );
}
function siteContactCard(x) {
  return card(
    `<h2>이사 당일 연락처</h2><div class="group">${input('이름', 'siteContact.name', x.siteContact.name, '이름을 입력해 주세요', 'text', 'maxlength="50" autocomplete="off"')}${input('휴대전화 번호', 'siteContact.phone', x.siteContact.phone, '010-0000-0000', 'tel', 'maxlength="13" autocomplete="off" inputmode="tel"')}</div>`,
    'question-card q-site',
  );
}
function contact(x) {
  return (x.contactSame === false ? siteContactCard(x) : '') + applicantCard(x);
}
const baseIndex = new Map(catalog.items.map((b) => [b.id, b]));
const variantIndex = new Map(catalog.items.map((b) => [b.id, new Map(b.variants.map((v) => [v.id, v]))]));
const findBase = (id) => baseIndex.get(id);
const findVariant = (b, v) => variantIndex.get(b?.id)?.get(v);
function miniSummary(rows) {
  return rows.map((i) => `${i.displayName} ${i.quantity}개`).join(' · ');
}
// Combine only confirmed, equivalent catalog entries for presentation; never mutate the draft.
function reviewGroups(rows) {
  const groups = [],
    index = new Map();
  for (const i of rows) {
    const key =
      i.baseId &&
      i.variantId &&
      i.variantId !== 'unknown' &&
      ['confirmed', 'not_applicable'].includes(i.specification?.state) &&
      !D.reviewReasons(i).length
        ? JSON.stringify([
            i.baseId,
            i.variantId,
            i.displayName,
            i.specification.state,
            i.specification.value ?? null,
            [...i.operations].sort(),
            i.handling,
            i.dimension ?? null,
            i.carryPeople ?? null,
          ])
        : null;
    const group = key && index.get(key);
    if (group) {
      group.quantity += Number(i.quantity);
      group.groupIds.push(i.id);
    } else {
      const entry = { ...i, quantity: Number(i.quantity), groupIds: [i.id] };
      groups.push(entry);
      if (key) index.set(key, entry);
    }
  }
  return groups;
}
function line(i, actions = false) {
  const flags =
    i.operations.map((o) => `<span class="tag">${D.operationLabels[o]}</span>`).join('') +
    (D.reviewReasons(i).length ? `<span class="tag warning">확인 필요</span>` : '');
  const content = `<span class="row-main"><span class="compact-item-name"><strong>${e(i.displayName)}</strong>${flags ? `<span class="tags">${flags}</span>` : ''}</span>${i.dimension ? `<small>${i.dimension.width}×${i.dimension.depth}×${i.dimension.height}cm · ${i.carryPeople === '3plus' ? '3명 이상' : i.carryPeople + '명'} 운반</small>` : ''}</span><span class="qty">${i.quantity}개</span>`;
  if (!actions) return `<div class="item-line compact-item-line">${content}</div>`;
  if (quantityOnly(i.baseId && findBase(i.baseId))) {
    const ids = e(JSON.stringify(i.groupIds || [i.id]));
    return `<div class="item-line compact-item-line review-fixed-row" data-base-id="${e(i.baseId)}" data-review-id="${e(i.id)}"><span class="row-main"><strong>${e(i.displayName)}</strong></span><div class="inline-quantity" role="group" aria-label="${e(i.displayName)} 수량"><button type="button" data-action="review-qty" data-id="${e(i.id)}" data-ids="${ids}" data-delta="-1" aria-label="${e(i.displayName)} 줄이기">${icon('minus')}</button><output aria-live="polite">${i.quantity}</output><button type="button" data-action="review-qty" data-id="${e(i.id)}" data-ids="${ids}" data-delta="1" aria-label="${e(i.displayName)} 늘리기" ${i.quantity >= 999 ? 'disabled' : ''}>${icon('plus')}</button></div></div>`;
  }
  const grouped = i.groupIds?.length > 1,
    attrs = grouped
      ? `data-action="edit-review-group" data-id="${e(i.id)}" data-ids="${e(JSON.stringify(i.groupIds))}"`
      : `data-action="edit-item" data-id="${e(i.id)}"`;
  return `<button type="button" class="item-line compact-item-line review-tap-row" ${attrs} aria-label="${e(i.displayName)} ${i.quantity}개 수정" aria-haspopup="dialog">${content}<span class="review-row-edit" aria-hidden="true">${icon('edit')}</span></button>`;
}

function recentRows(x) {
  return [...D.movingItems(x)].reverse();
}
const quantityOnly = I.quantityOnly;
function catalogRow(b, rows = []) {
  const count = D.countItems(rows);
  if (quantityOnly(b))
    return `<div class="catalog-row quantity-only ${count ? 'selected' : ''}" data-base-id="${b.id}"><span class="row-icon">${icon(baseIcon[b.id])}</span><span class="row-main"><strong>${e(b.label)}</strong></span><div class="inline-quantity" role="group" aria-label="${e(b.label)} 수량"><button type="button" data-action="catalog-qty" data-id="${b.id}" data-delta="-1" aria-label="${e(b.label)} 줄이기" ${count === 0 ? 'disabled' : ''}>${icon('minus')}</button><output aria-live="polite">${count}</output><button type="button" data-action="catalog-qty" data-id="${b.id}" data-delta="1" aria-label="${e(b.label)} 늘리기" ${count >= 999 ? 'disabled' : ''}>${icon('plus')}</button></div></div>`;
  const desc = rows.length ? miniSummary(rows) : '';
  return `<button type="button" class="catalog-row ${rows.length ? 'selected' : ''}" data-action="open-item" data-id="${b.id}" aria-label="${e(b.label + (rows.length ? ', ' + count + '개 선택됨, 편집' : ', 추가'))}"><span class="row-icon">${icon(baseIcon[b.id])}</span><span class="row-main"><strong>${e(b.label)}</strong>${desc ? `<small title="${e(desc)}">${e(desc)}</small>` : ''}</span><span class="row-action ${rows.length ? 'catalog-selected-action' : ''}" aria-hidden="true">${rows.length ? `<span class="catalog-selection-pill"><span class="catalog-check">${icon('check')}</span><span class="catalog-count-label"><span class="catalog-count">${count > 999 ? '999+' : count}</span>개</span></span>` : icon('plus')}</span></button>`;
}
function categoryItems(category = tab) {
  return catalog.items.filter((b) => b.category === category);
}
const commonInventoryChecks = I.commonChecks.map(({ key, label, category }) => [key, label, category]);
function pendingInventory(x) {
  return I.inspectInventory(x).pending;
}
function inventoryNext(x) {
  const pending = pendingInventory(x);
  const current = pending.find((p) => p.category === tab);
  if (current) return { ...current, mode: 'blocked', pendingLabel: current.label, label: '다음' };
  const next = pending[0];
  return next ? { ...next, mode: 'next', label: '다음' } : { mode: 'finish', label: '짐 입력 완료' };
}
function inventoryNextLabel(x) {
  return inventoryNext(x).label;
}
function catalogResults(x, items = categoryItems()) {
  const { byBase: grouped, answers, pendingCommon } = I.inspectInventory(x);
  return `<div class="catalog-list">${items
    .map((b) => {
      const rows = grouped.get(b.id) || [],
        check = commonInventoryChecks.some(([id]) => id === b.id) && !rows.length && answers[tab] !== 'none';
      return check
        ? `<div class="catalog-check-row${pendingCommon.some((p) => p.key === b.id) ? ' needs-confirmation' : ''}" data-check-item="${b.id}">${catalogRow(b, rows)}<button type="button" role="checkbox" class="catalog-item-none ${x.omissions[b.id] ? 'checked' : ''}" aria-checked="${!!x.omissions[b.id]}" aria-label="${e(b.label)} 없음" data-action="omit" data-id="${b.id}">${x.omissions[b.id] ? icon('check') : ''}없음</button></div>`
        : catalogRow(b, rows);
    })
    .join('')}${absenceButton(x, tab)}</div>`;
}
function absenceButton(x, c, action = 'category-none') {
  const checked = I.inspectInventory(x).answers[c] === 'none';
  if (action === 'category-none')
    return `<button type="button" class="catalog-row catalog-none ${checked ? 'selected' : ''}" role="checkbox" aria-checked="${checked}" aria-label="${e(D.categoryLabels[c] + ' 없음')}" data-action="${action}" data-id="${c}"><span class="row-icon">${icon('none')}</span><span class="row-main none-label"><strong>없음</strong><small>없으면 꼭 체크해주세요</small></span><span class="row-action"><span class="absence-box">${checked ? icon('check') : ''}</span></span></button>`;
  return `<button class="absence-check ${checked ? 'checked' : ''}" type="button" role="checkbox" aria-checked="${checked}" aria-label="${e(D.categoryLabels[c] + ' 없음')}" data-action="${action}" data-id="${c}"><span class="absence-box" aria-hidden="true">${checked ? icon('check') : ''}</span>없음</button>`;
}
function categoryActions(x) {
  const count = D.movingItems(x).filter((i) => i.category === tab).length,
    status = x.categoryAnswers[tab];
  return `<div class="category-status" data-category="${tab}"><span>${count ? count + '종 선택' : status === 'none' ? '없음으로 확인' : ''}</span></div>`;
}
function manualInventory(x) {
  return recentRows(x)
    .filter((i) => !i.baseId)
    .map(
      (i) =>
        `<button type="button" class="catalog-row manual-item-row selected" data-action="edit-item" data-id="${e(i.id)}" data-item-id="${e(i.id)}" aria-label="${e(i.displayName)} 상세 수정"><span class="row-icon">${photoThumbnail(i.photoId) || icon('box')}</span><span class="row-main"><strong>${e(i.displayName)}</strong><small>${i.dimension ? e(i.dimension.width + '×' + i.dimension.depth + '×' + i.dimension.height + 'cm') : '크기 미확정'} · ${i.quantity}개</small></span><span class="row-action">${icon('chevron')}</span></button>`,
    )
    .join('');
}
function inventoryListLink(x) {
  const count = D.countItems(D.movingItems(x));
  return count
    ? `<button type="button" class="inventory-list-link" data-action="open-list" aria-haspopup="dialog" aria-controls="dialog" aria-label="선택한 짐 ${count}개 목록 보기">선택한 짐 ${icon('chevron')}</button>`
    : '';
}
function inventory(x) {
  const matches = categoryItems(),
    { answers, pending } = I.inspectInventory(x);
  const tabs = D.categories
    .map((c) => {
      const checked = answers[c] !== 'unanswered' && !pending.some((p) => p.category === c);
      return `<button type="button" class="tab ${tab === c ? 'on' : ''}" data-action="tab" data-id="${c}" aria-pressed="${tab === c}" aria-label="${e(D.categoryLabels[c])}${checked ? ', 확인 완료' : ''}"><span>${D.categoryLabels[c]}</span>${checked ? `<span class="category-tab-check" aria-hidden="true">${icon('check')}</span>` : ''}</button>`;
    })
    .join('');
  return (
    card(
      `<div id="catalog-controls" class="catalog-controls"><div class="tabs" role="group" aria-label="짐 분류">${tabs}</div></div><div id="catalog-results">${catalogResults(x, matches)}</div><div class="other-inventory" role="group" aria-label="목록에 없는 짐"><button type="button" class="catalog-row catalog-manual-add" data-action="open-manual"><span class="row-icon">${icon('box')}</span><span class="row-main"><strong>목록에 없는 짐</strong></span><span class="row-action">${icon('plus')}</span></button>${manualInventory(x)}</div>`,
      'inventory-catalog',
    ) +
    (D.conflicts(x).length
      ? note(
          `<strong>이사 방식 확인</strong>${e(
            D.conflicts(x)
              .map((i) => i.displayName)
              .join(', '),
          )} · 반포장 또는 포장 필요`,
          'warning',
        )
      : '')
  );
}
function selectedRow(i) {
  const name = e(i.displayName),
    id = e(i.id),
    pending = D.reviewReasons(i).length;
  const fixed = quantityOnly(i.baseId && findBase(i.baseId));
  const detail = i.dimension
    ? `<small class="selected-detail">${i.dimension.width}×${i.dimension.depth}×${i.dimension.height}cm · ${i.carryPeople === '3plus' ? '3명 이상' : i.carryPeople + '명'} 운반</small>`
    : '';
  return `<div class="selected-row" data-item-id="${id}"><${fixed ? 'div class="selected-edit quantity-only-name"' : 'button class="selected-edit" type="button" data-action="edit-item" data-id="' + id + '" aria-label="' + name + ' 규격·종류 수정"'}><span class="selected-icon">${photoThumbnail(i.photoId) || icon(baseIcon[i.baseId] || 'box')}</span><span class="selected-main"><span class="selected-name"><strong>${name}</strong></span>${detail}${pending ? '<span class="selected-pending">확인 필요</span>' : ''}</span>${fixed ? '' : `<span class="selected-edit-chevron" aria-hidden="true">${icon('chevron')}</span>`}</${fixed ? 'div' : 'button'}><div class="selected-actions"><div class="summary-stepper" role="group" aria-label="${name} 수량"><button type="button" data-action="summary-qty" data-id="${id}" data-delta="-1" aria-label="${name} 수량 줄이기" ${i.quantity <= 0 ? 'disabled' : ''}>−</button><output class="mono">${i.quantity}개</output><button type="button" data-action="summary-qty" data-id="${id}" data-delta="1" aria-label="${name} 수량 늘리기" ${i.quantity >= 999 ? 'disabled' : ''}>+</button></div><button class="selected-delete" type="button" data-action="summary-delete" data-id="${id}" aria-label="${name} 삭제">${icon('close')}</button></div></div>`;
}
function selectedList(x, ids = null) {
  const rows = recentRows(x).filter((i) => !ids || ids.includes(i.id));
  return rows.length
    ? `<div class="selected-list">${rows.map(selectedRow).join('')}</div>`
    : `<div class="selected-empty"><span>${icon('box')}</span><h3>아직 선택한 짐이 없어요.</h3></div>`;
}
function reviewFlags(x) {
  return {
    conflict: D.conflicts(x).length > 0,
    packer: x.moveType === 'packing' && x.dedicatedPacker === null,
    missing: I.inspectInventory(x).pending.length > 0,
    jobs: hasJobs(x),
  };
}
function reviewParts(x) {
  const moves = D.movingItems(x);
  const jobs = moves.filter(
    (i) =>
      i.baseId &&
      (['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(i.variantId) ||
        ['air_conditioner', 'washing_machine', 'tv', 'bed', 'wardrobe', 'hanger'].includes(i.baseId)),
  );
  const list = () =>
    card(
      `<div class="section-head"><h2>옮길 짐 ${reviewGroups(moves).length}종 · ${D.countItems(moves)}개</h2>${btn('짐 수정', 'back-inventory', 'small soft')}</div>${
        moves.length
          ? reviewGroups(moves)
              .map((i) => line(i, true))
              .join('')
          : '<div class="empty-state">등록한 물품이 없어요. 박스만 옮길 수도 있어요.</div>'
      }`,
    );
  const missingCard = () => card('<h2>분류별 확인</h2>' + reviewMissingMarkup(x));
  const jobsCard = () =>
    jobs.length
      ? card(
          `<h2>분해·설치가 필요한 짐</h2><div class="group job-list">${jobs.map((i) => `<div class="operation-row job-row"><strong>${e(i.displayName)}</strong><div class="chips">${(['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(i.variantId) ? ['detach'] : ['air_conditioner', 'tv', 'washing_machine'].includes(i.baseId) ? ['detach', 'install'] : ['disassemble', 'assemble']).map((op) => `<button class="chip ${i.operations.includes(op) ? 'on' : ''}" type="button" data-action="operation" data-id="${i.id}" data-op="${op}" aria-pressed="${i.operations.includes(op)}">${D.operationLabels[op]}</button>`).join('')}</div></div>`).join('')}</div>`,
        )
      : '';
  const boxes = () =>
    card(
      `<div class="section-head"><h2>잔짐 박스</h2><span class="tag">${D.boxPacking(x) === 'mover' ? '당일 기사님 포장' : '고객님 직접 포장'}</span></div>${x.sizeBand === 'under10' ? `<p class="caption">10평 이하 권장: 10~20개</p><div class="chips" style="margin:10px 0">${[0, 10, 15, 20].map((v) => chip(v + '개', 'boxCount', v, (x.boxCount ?? 0) === v)).join('')}</div>` : x.sizeBand === 'small_cargo' ? `<div class="chips" style="margin:10px 0">${[0, 5, 10].map((v) => chip(v + '개', 'boxCount', v, (x.boxCount ?? 0) === v)).join('')}</div>` : ''}<div class="helper-row"><span>박스 개수</span>${stepper('boxCount', x.boxCount ?? 0, 0, 999)}</div>`,
    );
  const conflict = () =>
    D.conflicts(x).length
      ? card(
          `<div class="notice warning"><strong>현재 일반이사로 옮기기 어려운 짐</strong>${e(
            D.conflicts(x)
              .map((i) => i.displayName)
              .join(', '),
          )}<p>반포장 또는 포장이사로 변경해 주세요.</p></div><div class="group"><div class="choice-grid">${choice('반포장이사', '', 'moveType', 'half_packing', false)}${choice('포장이사', '', 'moveType', 'packing', false)}</div>${x.moveType === 'packing' ? `<div class="chips">${chip('전담 인력 포함', 'dedicatedPacker', true, x.dedicatedPacker === true)}${chip('전담 인력 없이', 'dedicatedPacker', false, x.dedicatedPacker === false)}</div>` : ''}</div>`,
        )
      : '';
  const packer = () =>
    x.moveType === 'packing' && x.dedicatedPacker === null
      ? card(
          `<h3>포장 전담 인력 여부</h3><div class="chips" style="margin-top:10px">${chip('전담 인력 포함', 'dedicatedPacker', true, false)}${chip('전담 인력 없이', 'dedicatedPacker', false, false)}</div>`,
        )
      : '';
  return {
    get list() {
      return list();
    },
    get missing() {
      return missingCard();
    },
    get jobs() {
      return jobsCard();
    },
    get boxes() {
      return boxes();
    },
    get conflict() {
      return conflict();
    },
    get packer() {
      return packer();
    },
  };
}
function reviewFull(x) {
  const p = reviewParts(x);
  return [p.conflict, p.packer, p.missing, p.boxes, p.jobs, p.list].join('');
}
function extraSummary(x) {
  const has = x.items.some((i) => i.handling !== 'move') || !!x.note.trim();
  return `<section class="card compact-extra"><div class="section-head"><div><h2>추가 요청 <small class="caption">(선택)</small></h2><span class="caption">${e(has ? extraSummaryText(x) : '필요한 경우에만 추가해 주세요.')}</span></div>${btn(has ? '수정' : '추가', 'edit-section', 'small outline', 'data-section="5"')}</div></section>`;
}
function asQuestion(html, key) {
  return html ? html.replace('<section class="card ', '<section class="card question-card ' + key + ' ') : '';
}
function review(x) {
  if (modal?.kind === 'section') return reviewFull(x);
  const p = reviewParts(x),
    moves = D.movingItems(x);
  const summary = `<section class="card completed-question"><div class="completed-check">${icon('check')}</div><div class="completed-value"><span>옮길 짐</span><strong>${moves.length}종 · ${D.countItems(moves)}개</strong></div>${btn('수정', 'back-inventory', 'small soft')}</section>`;
  const unresolved = p.conflict || p.packer || p.missing;
  if (unresolved)
    return (
      asQuestion(unresolved, p.conflict ? 'q-conflict' : p.packer ? 'q-review-packer' : 'q-missing') + summary
    );
  if (x.boxCount == null || x.uiBoxEditing) return asQuestion(p.boxes, 'q-boxes') + summary;
  return (
    (p.jobs ? asQuestion(p.jobs, 'q-jobs') : '') +
    asQuestion(extraSummary(x), 'q-extra') +
    completedQuestion(
      '잔짐 박스',
      e(x.boxCount + '개 · ' + (D.boxPacking(x) === 'mover' ? '기사님 포장' : '직접 포장')),
      4,
    ) +
    summary +
    `<details class="card inventory-review-list"><summary>전체 짐 목록 보기</summary>${p.list}</details>`
  );
}
const extraContexts = [
  ['origin_disposal', '버리고 갈 짐', '예: 책장'],
  ['destination_move_in', '새집에 따로 들일 짐', '예: 별도로 도착한 책상'],
  ['destination_disposal', '새집에서 버릴 짐', '예: 낡은 소파'],
  ['note', '기사님께 전달할 내용', ''],
];
function extraSummaryText(x) {
  const count = (k) => D.countItems(x.items.filter((i) => i.handling === k)),
    parts = [];
  if (count('origin_disposal')) parts.push('출발지 폐기 ' + count('origin_disposal') + '개');
  if (count('destination_move_in')) parts.push('도착지 반입 ' + count('destination_move_in') + '개');
  if (count('destination_disposal')) parts.push('도착지 폐기 ' + count('destination_disposal') + '개');
  if (x.note.trim()) parts.push('전달사항 있음');
  return parts.join(' · ') || '없음';
}
function extras(x) {
  const chosen = modal?.extraTab || '',
    moving = D.movingItems(x),
    showMoving = !!modal?.extraMovingOpen;
  const groups = Object.fromEntries(
    extraContexts.slice(0, 3).map(([k]) => [k, x.items.filter((i) => i.handling === k)]),
  );
  const count = (k) => (k === 'note' ? (x.note.trim() ? '입력됨' : '') : D.countItems(groups[k]));
  const rows = (k) =>
    groups[k]
      .map(
        (i) =>
          `<div class="extra-item"><span class="row-main"><strong>${e(i.displayName)}</strong></span><span class="extra-item-qty">${i.quantity}개</span>${btn(i.sourceItemId ? '운반 복구' : '삭제', i.sourceItemId ? 'restore' : 'remove-extra', 'extra-row-action', `data-id="${i.id}" aria-label="${e(i.displayName)} ${i.sourceItemId ? '운반으로 복구' : '삭제'}"`)}</div>`,
      )
      .join('');
  const fromMove = moving.length
    ? `<div class="extra-from-moving"><button type="button" class="extra-picker" data-action="extra-moving-toggle" aria-expanded="${showMoving}" aria-controls="extra-moving-list"><span>${icon('box')} 등록한 이삿짐에서 선택</span><span class="extra-picker-icon">${icon('chevron')}</span></button><div id="extra-moving-list" ${showMoving ? '' : 'hidden'}>${moving.map((i) => `<div class="operation-row"><span class="row-main"><strong>${e(i.displayName)}</strong></span><span class="extra-item-qty">${i.quantity}개</span>${btn('1개 버리기', 'dispose', 'extra-row-action', `data-id="${i.id}" aria-label="${e(i.displayName)} 1개 버리기"`)}</div>`).join('')}</div></div>`
    : '';
  const block = (k) => {
    const [, label] = extraContexts.find(([kind]) => kind === k),
      open = chosen === k,
      n = count(k),
      has = k === 'note' ? !!n : n > 0;
    const body =
      k === 'note'
        ? `<textarea class="input" aria-label="기사님께 전달할 내용" data-bind="note" maxlength="1000" placeholder="예: 주차 공간이 좁아요.">${e(x.note)}</textarea><div class="caption note-counter" id="note-count">${x.note.length} / 1000</div>`
        : `<div class="extra-added-list">${rows(k)}</div>${extraAdder(k)}${k === 'origin_disposal' ? fromMove : ''}`;
    return `<div class="extra-option ${open ? 'expanded' : ''}"><button type="button" class="extra-context-button ${open ? 'on' : ''}" data-action="extra-tab" data-id="${k}" aria-expanded="${open}" aria-controls="extra-panel-${k}"><span class="extra-option-label">${label}</span><b class="extra-value" ${has ? '' : 'hidden'}>${has ? (k === 'note' ? n : n + '개') : ''}</b><span class="extra-toggle-icon">${icon('chevron')}</span></button><div class="extra-context-panel" id="extra-panel-${k}" ${open ? '' : 'hidden'}>${body}</div></div>`;
  };
  return `<div class="extra-editor"><section class="extra-location" aria-label="출발지 추가 작업"><h3><span class="extra-location-dot origin"></span>출발지</h3>${block('origin_disposal')}</section><section class="extra-location" aria-label="도착지 추가 작업"><h3><span class="extra-location-dot destination"></span>도착지</h3><div class="extra-location-options">${block('destination_move_in')}${block('destination_disposal')}</div></section><section class="extra-location extra-note" aria-label="전달사항">${block('note')}</section></div>`;
}
function extraAdder(kind) {
  const [, label, example] = extraContexts.find(([k]) => k === kind);
  return `<div class="extra-adder"><input class="input" id="extra-${kind}" data-unbound-input aria-label="${label} 물품명" placeholder="${example}" maxlength="100" enterkeyhint="next"><label class="extra-quantity"><span class="sr-only">수량</span><input class="input" id="extra-qty-${kind}" data-unbound-input aria-label="${label} 수량" type="number" min="1" max="999" value="1" inputmode="numeric" enterkeyhint="done"><span aria-hidden="true">개</span></label>${btn('추가', 'extra-add', 'small outline', `data-kind="${kind}" disabled`)}</div>`;
}
let calMonths = { pickupDate: '', deliveryDate: '' };
function cal(x, field) {
  const selected = x.schedule[field],
    today = D.localDate(),
    min =
      field === 'deliveryDate' && D.isDate(x.schedule.pickupDate)
        ? D.dayAdd(x.schedule.pickupDate, 1)
        : today;
  let ym = calMonths[field] || selected?.slice(0, 7) || min.slice(0, 7);
  if (ym < min.slice(0, 7)) ym = min.slice(0, 7);
  let [y, m] = ym.split('-').map(Number),
    start = new Date(Date.UTC(y, m - 1, 1)),
    days = new Date(Date.UTC(y, m, 0)).getUTCDate(),
    cells = Array(start.getUTCDay()).fill('<span></span>'),
    priceAt = D.priceCalculator(x);
  for (let day = 1; day <= days; day++) {
    let date = `${ym}-${String(day).padStart(2, '0')}`,
      disabled = date < min;
    let p = field === 'deliveryDate' ? priceAt(x.schedule.pickupDate, date) : priceAt(date);
    cells.push(
      `<button type="button" class="cal-day ${date === selected ? 'on' : ''} ${!disabled && new Date(date + 'T00:00:00Z').getUTCDay() > 0 && new Date(date + 'T00:00:00Z').getUTCDay() < 6 ? 'best' : ''}" data-action="choose" data-path="schedule.${field}" data-value="${e(JSON.stringify(date))}" aria-label="${date}${p && !disabled ? ' 예시 ' + D.money(p) : ''}" aria-pressed="${date === selected}" ${disabled ? 'disabled' : ''}><span>${day}</span>${!disabled && p ? `<span class="cal-price">${(p / 10000).toFixed(1)}만</span>` : ''}</button>`,
    );
  }
  return `<div class="cal"><div class="cal-header"><button class="icon-btn" data-action="month" data-field="${field}" data-dir="-1" data-month="${ym}" aria-label="이전 달" ${ym <= min.slice(0, 7) ? 'disabled' : ''}>${icon('left')}</button><span>${y}년 ${m}월</span><button class="icon-btn" data-action="month" data-field="${field}" data-dir="1" data-month="${ym}" aria-label="다음 달">${icon('chevron')}</button></div><div class="cal-grid">${['일', '월', '화', '수', '목', '금', '토'].map((w) => `<div class="weekday">${w}</div>`).join('')}${cells.join('')}</div><div class="cal-caption"><span>예시 견적 (만원)</span><span class="green">평일 요금</span></div></div>${selected ? `<div class="cal-summary"><strong>${D.dateLabel(selected)}</strong><span class="orange">선택됨</span></div>` : ''}`;
}
const timeHours = Array.from({ length: 15 }, (_, i) => String(i + 6).padStart(2, '0'));
const timeMinutes = Array.from({ length: 6 }, (_, i) => String(i * 10).padStart(2, '0'));
function timeTrigger(x, field = 'pickupTime') {
  return `<button type="button" class="time-trigger" data-action="open-time" data-time-field="${field}" aria-label="${field === 'deliveryTime' ? '도착 시간' : x.moveType === 'storage' ? '출발 시간' : '이사 시작 시간'} ${x.schedule[field] ? D.timeLabel(x.schedule[field]) : '선택'}"><span>${x.schedule[field] ? e(D.timeLabel(x.schedule[field])) : '시간 선택'}</span>${icon('chevron')}</button>`;
}
function timeEditor(m, inline = false) {
  const selected = m.target.schedule[m.field || 'pickupTime'],
    hour = m.hour || '';
  const hours = `<div class="time-hours" role="group" aria-label="시간대 선택">${timeHours.map((h) => `<button type="button" class="time-choice ${hour === h ? 'on' : ''}" data-action="time-hour" data-id="${h}" aria-pressed="${hour === h}">${h}시</button>`).join('')}</div>`;
  const minutes = `<div class="time-minute-panel"><div class="time-minutes" role="group" aria-label="시간 선택">${timeMinutes.map((v) => `<button type="button" class="time-choice ${selected === hour + ':' + v ? 'on' : ''}" data-action="time-minute" data-id="${v}" aria-pressed="${selected === hour + ':' + v}" aria-label="${hour}시 ${v}분">${hour}:${v}</button>`).join('')}</div><button type="button" class="time-selected-hour" data-action="time-hour-change">시간 변경</button></div>`;
  return `<div class="time-editor ${inline ? 'inline-time-editor' : ''}">${hour ? minutes : hours}</div>`;
}
function inlineTimeQuestion(x, hour, field = 'pickupTime') {
  const destination = field === 'deliveryTime',
    title = destination ? '도착 시간' : x.moveType === 'storage' ? '출발 시간' : '이사 시작 시간',
    date = x.schedule[destination ? 'deliveryDate' : 'pickupDate'];
  return card(
    `<div class="schedule-role"><h2>${title}</h2><span class="schedule-date-context">${e(D.dateLabel(date))}</span></div>${timeEditor({ target: x, hour, field }, true)}`,
    'question-card ' + (destination ? 'q-delivery-time' : 'q-pickup-time') + ' schedule-time-question',
  );
}
// One itinerary surface; separate dates and times remain individually editable.
function scheduleSummary(x, { confirm = false, partial = false } = {}) {
  const row = (key, label, context, date, time, dateView, timeView) => {
    if (!D.isDate(date)) return '';
    const edit = (v, val, aria) =>
      `<button type="button" class="schedule-edit" data-action="edit-section" data-section="6" data-edit-view="${v}" aria-label="${aria} 수정"><strong>${e(val)}</strong>${icon('chevron')}</button>`;
    return `<div class="schedule-leg ${key}"><div class="schedule-leg-title"><i></i><strong>${label}</strong><span>${context}</span></div><div class="schedule-leg-values">${edit(dateView, D.dateLabel(date), label)}${D.validScheduleTime(time) ? edit(timeView, D.timeLabel(time), label + ' 시간') : ''}</div></div>`;
  };
  const full = validDeliveryDate(x) && !partial;
  const legs =
    row(
      'origin',
      '출발일',
      '보관 시작',
      x.schedule.pickupDate,
      x.schedule.pickupTime,
      'pickup',
      'pickup-time',
    ) +
    (full
      ? row(
          'destination',
          '도착일',
          '보관 종료',
          x.schedule.deliveryDate,
          x.schedule.deliveryTime,
          'delivery',
          'delivery-time',
        )
      : '');
  return `<section class="card schedule-summary ${confirm ? 'question-card q-schedule-review' : 'completed-question'}" data-flow-key="${confirm ? 'q-schedule-review' : 'q-schedule'}"><h2>${confirm ? '보관이사 일정 확인' : '보관이사 일정'}</h2>${legs}${full ? `<div class="schedule-duration"><span>보관 기간</span><strong>${D.dayDiff(x.schedule.pickupDate, x.schedule.deliveryDate)}일</strong></div>` : ''}${confirm ? actionMarkup('schedule-review', '확인했어요') : ''}</section>`;
}
function scheduleQuestions(x, only = null) {
  const storage = x.moveType === 'storage',
    pickupReady = D.isDate(x.schedule.pickupDate) && !!x.schedule.pickupTime,
    deliveryReady = pickupReady && D.isDate(x.schedule.deliveryDate);
  const questions =
    !only || only === 'pickup'
      ? [
          question(
            'q-pickup',
            `<div class="schedule-role schedule-role-time"><h2>${storage ? '출발일' : '이사하는 날'}</h2>${x !== d && modal?.kind === 'section' && modal.editView !== 'pickup' && D.isDate(x.schedule.pickupDate) ? timeTrigger(x) : ''}</div>${cal(x, 'pickupDate')}`,
          ),
        ]
      : [];
  if (storage && pickupReady && (!only || only === 'delivery'))
    questions.unshift(
      question(
        'q-delivery',
        `<div class="schedule-role schedule-role-time"><h2>도착일</h2>${x !== d && modal?.kind === 'section' && modal.editView !== 'delivery' && D.isDate(x.schedule.deliveryDate) ? timeTrigger(x, 'deliveryTime') : ''}</div>${cal(x, 'deliveryDate')}`,
      ),
    );
  if (pickupReady && (!storage || deliveryReady) && (!only || only === 'ride'))
    questions.unshift(
      question(
        'q-ride',
        `<h2>트럭에 같이 타고 가실 분이 있나요?</h2><div class="group"><div class="choice-grid">${choice('네, 같이 타요', '', 'rideAlong', true, x.rideAlong === true)}${choice('아니요', '', 'rideAlong', false, x.rideAlong === false)}</div></div>`,
      ),
    );
  return questions;
}
function scheduleFull(x) {
  const field = modal?.timeField || 'pickupTime',
    date = x.schedule[field === 'deliveryTime' ? 'deliveryDate' : 'pickupDate'];
  const time =
    modal?.scheduleEditingTime && D.isDate(date)
      ? inlineTimeQuestion(x, modal.hour ?? x.schedule[field]?.slice(0, 2) ?? '', field)
      : '';
  return (
    time +
    scheduleQuestions(x)
      .map((q) => q.html)
      .join('')
  );
}
function schedule(x) {
  if (modal?.kind === 'section') return scheduleFull(x);
  const ready = D.isDate(x.schedule.pickupDate) && !!x.schedule.pickupTime,
    storage = x.moveType === 'storage',
    delivery = ready && D.isDate(x.schedule.deliveryDate);
  const parts = scheduleQuestions(x);
  const need = !ready ? 'q-pickup' : storage && !delivery ? 'q-delivery' : 'q-ride';
  let out = parts.find((m) => m.key === need)?.html || '';
  if (storage && delivery)
    out += completedQuestion(
      '짐 받는 날',
      e(
        D.dateLabel(x.schedule.deliveryDate) +
          ' · 보관 ' +
          D.dayDiff(x.schedule.pickupDate, x.schedule.deliveryDate) +
          '일',
      ),
      6,
    );
  if (ready)
    out += completedQuestion(
      storage ? '짐 맡기는 날' : '이사 시작',
      e(D.dateLabel(x.schedule.pickupDate) + ' · ' + D.timeLabel(x.schedule.pickupTime)),
      6,
    );
  return out;
}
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
const summaryChanges = new Set();
let summaryHighlightTimer = 0,
  highlightOriginView = null,
  returnReviewSnapshot = null;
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
function queueEditChanges(before, after, view = flowView) {
  const changes = changedEditKeys(before, after);
  if (!changes.size) return;
  if (!summaryChanges.size) highlightOriginView = view;
  for (const key of changes) summaryChanges.add(key);
}
function itemHighlightRows(root, changes) {
  return [
    ...root.querySelectorAll(
      '.catalog-row[data-action="open-item"],.catalog-row[data-base-id],.manual-item-row,.selected-row,.review-tap-row,.review-fixed-row,.review-confirmation[data-category]',
    ),
  ].filter((row) => {
    if (row.classList.contains('catalog-row') || row.classList.contains('review-fixed-row'))
      return changes.has('base:' + (row.dataset.baseId || row.dataset.id));
    if (row.classList.contains('review-confirmation')) return changes.has('category:' + row.dataset.category);
    if (row.dataset.ids) {
      try {
        return JSON.parse(row.dataset.ids).some((id) => changes.has('item:' + id));
      } catch {}
    }
    return changes.has('item:' + (row.dataset.itemId || row.dataset.id));
  });
}
function revealSummaryChanges() {
  if (!summaryChanges.size || dialog.open || receipt || modalPopPending) return;
  // A route recheck is an intervening screen: preserve the feedback for the screen the user edited.
  if (
    (highlightOriginView === 'quote' && flowView !== 'quote') ||
    (flowView === 'route-review' &&
      d.uiRouteReviewPending &&
      d.uiAfterRouteView &&
      highlightOriginView !== flowView)
  )
    return;
  clearTimeout(summaryHighlightTimer);
  summaryHighlightTimer = setTimeout(
    () => {
      if (dialog.open || receipt || modalPopPending || !summaryChanges.size) return;
      if (
        (highlightOriginView === 'quote' && flowView !== 'quote') ||
        (flowView === 'route-review' &&
          d.uiRouteReviewPending &&
          d.uiAfterRouteView &&
          highlightOriginView !== flowView)
      )
        return;
      let rows = [];
      if (flowView === 'quote')
        rows = [...main.querySelectorAll('[data-summary-key]')].filter((row) =>
          summaryChanges.has(row.dataset.summaryKey),
        );
      else {
        const specific = itemHighlightRows(main, summaryChanges);
        const cards = [
          ...main.querySelectorAll('.completed-question[data-flow-key],.question-card[data-flow-key]'),
        ].filter(
          (row) => summaryChanges.has(row.dataset.flowKey) && !specific.some((el) => row.contains(el)),
        );
        rows = [...specific, ...cards];
      }
      summaryChanges.clear();
      highlightOriginView = null;
      if (!rows.length) return;
      const top = $('.topbar')?.getBoundingClientRect().bottom || 0;
      if (
        !rows.some((row) => {
          const r = row.getBoundingClientRect();
          return r.bottom > top + 24 && r.top < innerHeight - 24;
        })
      )
        rows[0].scrollIntoView({ block: 'center', behavior: 'instant' });
    },
    motionReduced() ? 0 : 210,
  );
}
// Each edit surface is one real, full-width button. The inventory disclosure
// is its sibling, so expanding the list never opens an editor.
function sumBlock(title, body, section, extra = '', disclosure = '') {
  const key = summaryKeys[title] || '',
    valueId = 'summary-value-' + key;
  const content = `<span class="summary-head"><span class="summary-label">${e(title)}</span></span><span id="${valueId}" class="summary-value${body === '없음' ? ' summary-empty' : ''}">${body}</span>`;
  return `<div class="summary-section" data-summary-key="${key}">${section !== undefined ? `<button class="summary-edit" type="button" data-action="edit-section" data-section="${section}" ${extra} aria-label="${e(title)} 수정" aria-describedby="${valueId}">${content}<span class="summary-chevron" aria-hidden="true">${icon('chevron')}</span></button>` : content}${disclosure}</div>`;
}
function addressSummary(x, k) {
  const a = x[k];
  return `<strong>${e(a.label)}</strong>${a.detail ? `<span class="summary-secondary">${e(a.detail)}</span>` : ''}${!D.isTransport(x) ? `<span class="summary-secondary">${e(D.floorLabel(a))} · ${e(D.methodLabels[a.method])}${(a.helpers?.male || 0) + (a.helpers?.female || 0) ? ' · 도움 ' + ((a.helpers?.male || 0) + (a.helpers?.female || 0)) + '명' : ''}</span>` : ''}`;
}
function finalFull(x) {
  const pending = x.items.filter((i) => D.reviewReasons(i).length),
    p = D.basePrice(x),
    moves = D.movingItems(x),
    extras = x.items.filter((i) => i.handling !== 'move'),
    jobs = moves.filter((i) => i.operations.length);
  const groupedMoves = reviewGroups(moves);
  const detailList = groupedMoves.length
    ? `<details class="final-items"><summary>전체 ${groupedMoves.length}종 보기</summary>${groupedMoves.map((i) => line(i)).join('')}</details>`
    : '';
  const compare =
    x.moveType !== 'storage' && x.sizeBand !== 'small_cargo'
      ? `<details class="card quote-details"><summary>다른 이사 방식 비교</summary><div class="group">${D.moveTypes
          .filter((v) => v.id !== x.moveType && v.id !== 'storage' && v.id !== 'transport')
          .map((v) => {
            let t = { ...x };
            D.setMove(t, v.id);
            let conflicts = D.conflicts(t);
            return `<div class="operation-row"><span><strong>${v.label}</strong><br><small>${conflicts.length ? '운반 제한 물품 확인 필요' : D.money(D.basePrice(t)) + ' · 예시'}</small></span>${btn('변경', 'compare-change', 'small outline', `data-id="${v.id}" ${conflicts.length ? 'disabled' : ''}`)}</div>`;
          })
          .join('')}</div></details>`
      : '';
  const submitCTA =
    x === d && flowView === 'quote'
      ? btn(
          `<span>${busy ? '저장 중…' : '견적 신청하기'}</span>${icon('chevron')}`,
          'submit-quote',
          'primary card-cta quote-apply',
          'data-view="quote"',
        )
      : '';
  return `<section class="quote-card quote-application"><div class="quote-banner-head"><span class="caption">예시 견적</span>${pending.length ? `<span class="quote-pending">확인 필요 ${pending.length}종 · 견적 제외</span>` : ''}</div><div class="quote-banner-main"><h2>${p ? D.money(p) : '산정 전'}</h2>${submitCTA}</div>${submitCTA ? '<div class="completion-hint empty quote-apply-hint" data-gate-hint role="status"></div>' : ''}</section><div class="summary-card compact-summary">
 ${sumBlock('이사 조건', `<strong>${D.sizeLabel(x.sizeBand)} · ${D.moveLabel(x.moveType)}${x.moveType === 'storage' ? ' · ' + D.moveLabel(x.storagePacking) : ''}${x.dedicatedPacker !== null ? ' · 전담 인력 ' + (x.dedicatedPacker ? '포함' : '미포함') : ''}</strong>`, 0)}
 ${sumBlock('이사 일정', `<strong>${x.moveType === 'storage' ? '출발: ' : ''}${D.dateLabel(x.schedule.pickupDate)} · ${D.timeLabel(x.schedule.pickupTime)}</strong>${x.moveType === 'storage' ? '<span class="summary-secondary">도착: ' + D.dateLabel(x.schedule.deliveryDate) + ' · ' + D.timeLabel(x.schedule.deliveryTime) + ' · 보관 ' + D.dayDiff(x.schedule.pickupDate, x.schedule.deliveryDate) + '일</span>' : ''}<span class="summary-secondary">동승 ${x.rideAlong ? '있음' : '없음'}</span>`, 6)}
 ${sumBlock('출발지', addressSummary(x, 'origin'), 1, 'data-location="origin"')}
 ${sumBlock('도착지', addressSummary(x, 'destination'), 1, 'data-location="destination"')}
 ${sumBlock('옮길 짐', `<strong>${groupedMoves.length}종 · ${D.countItems(moves)}개</strong>`, 3, '', detailList)}
 ${sumBlock('작업 및 잔짐', `<strong>박스 ${x.boxCount ?? 0}개 · ${D.boxPacking(x) === 'mover' ? '기사님 포장' : '직접 포장'}</strong><span class="summary-secondary">${jobs.length ? jobs.map((i) => e(i.displayName + ' · ' + i.operations.map((o) => D.operationLabels[o]).join(', '))).join(' · ') : '별도 작업 없음'}</span>`, 4)}
 ${sumBlock('추가 작업', extras.length ? extras.map((i) => `<span class="summary-secondary">${e(D.handlingLabels[i.handling])} · ${e(i.displayName)} ${i.quantity}개</span>`).join('') : '없음', 5)}
 ${sumBlock('기사님께 전달할 내용', e(x.note) || '없음', 5, 'data-extra-tab="note"')}
 ${contactReady(x) ? sumBlock('신청자와 현장 연락처', `<strong>${e(x.applicant.name)} · ${e(maskPhone(x.applicant.phone))}</strong><span class="summary-secondary">${x.contactSame ? '현장 연락 담당자 동일' : e(x.siteContact.name) + ' · ' + e(maskPhone(x.siteContact.phone))}</span>`, 2) : ''}
 </div>${pending.length ? `<details class="card quote-details"><summary>상담 시 확인할 정보 ${pending.length}종</summary>${pending.map((i) => `<div class="item-line"><div class="row-main"><strong>${e(i.displayName)} · ${i.quantity}개</strong><small>${e(D.reviewReasons(i).join(' · '))}</small></div></div>`).join('')}</details>` : ''}${compare}`;
}
function contactReady(x) {
  return !D.validateStep(x, 2, catalog).length;
}
function final(x) {
  if (modal?.kind === 'section') return finalFull(x);
  const ready = contactReady(x),
    full = finalFull(x);
  return (ready ? '' : contact(x)) + full;
}
function maskPhone(p) {
  let s = String(p).replace(/\D/g, '');
  return s.length >= 10 ? `${s.slice(0, 3)}-****-${s.slice(-4)}` : '테스트 번호';
}
const sectionBody = (s, x) => [basic, addresses, contact, inventory, review, extras, schedule, final][s](x);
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
  if (v === 'size' && x.sizeBand !== 'small_cargo' && d.sizeBand === 'small_cargo') views.push('move');
  if (views.includes('move') && x.moveType === 'storage' && d.moveType !== 'storage')
    views.push('storage-packing');
  if ((views.includes('move') || views.includes('storage-packing')) && needsPacker(x) && !needsPacker(d))
    views.push('packer');
  return views;
}
const quickSection = (m) =>
  m?.kind === 'section' &&
  !!m.editView &&
  ((m.section === 0 && basicViews.includes(m.editView)) || (m.section === 6 && m.editView === 'ride'));
function scopedSectionBody(m) {
  const x = m.buffer,
    v = m.editView;
  if (m.section === 0 && basicViews.includes(v)) {
    const qs = basicQuestions(x);
    return basicEditViews(m)
      .map((k) => qs.find((q) => q.key === flowKeys[k])?.html || '')
      .join('');
  }
  if (m.section === 4 && v === 'boxes') return reviewParts(x).boxes;
  if (m.section === 4 && v === 'jobs') return reviewParts(x).jobs;
  if (m.section === 4 && v === 'review') return inventory(x);
  if (m.section === 6 && ['pickup-time', 'delivery-time'].includes(v)) {
    const field = v === 'delivery-time' ? 'deliveryTime' : 'pickupTime';
    return inlineTimeQuestion(x, m.hour ?? x.schedule[field]?.slice(0, 2) ?? '', field);
  }
  if (m.section === 6 && ['pickup', 'delivery', 'ride'].includes(v))
    return scheduleQuestions(x, v)
      .map((q) => q.html)
      .join('');
  if (m.section === 2 && v === 'site') return siteContactCard(x);
  if (m.section === 2 && v === 'contact')
    return applicantCard(x) + (x.contactSame === false && !contactReady(x) ? siteContactCard(x) : '');
  return sectionBody(m.section, x);
}

let footerHeight = -1;
function setFooterHeight(h) {
  h = Math.ceil(h);
  if (h !== footerHeight) {
    footerHeight = h;
    document.documentElement.style.setProperty('--actual-footer', h + 'px');
  }
}
const desktopFooterMedia = matchMedia('(min-width:761px)');
function syncFooterVisibility() {
  const onlyPrice = !!footer.querySelector('.footer-context') && !footer.querySelector('button');
  footer.hidden = !footer.firstElementChild || (desktopFooterMedia.matches && onlyPrice);
}
function syncFooter() {
  setFooterHeight(footer.offsetHeight);
}
desktopFooterMedia.addEventListener?.('change', () => {
  syncFooterVisibility();
  syncFooter();
});
if (typeof ResizeObserver !== 'undefined')
  new ResizeObserver((entries) => {
    const size = entries[0]?.borderBoxSize?.[0]?.blockSize;
    setFooterHeight(size ?? footer.offsetHeight);
  }).observe(footer);
const flowCard = (html, view) =>
  html.replace('<section class="card ', '<section data-flow-key="' + flowKeys[view] + '" class="card ');
function actionMarkup(view, label, action = 'confirm-card', price = 0) {
  const inventoryStep = view === 'inventory' || view === 'review';
  if (inventoryStep) {
    const selected = view === 'inventory' ? inventoryListLink(d) : '';
    const estimate =
      price || selected
        ? `<div class="inventory-estimate"><span class="inventory-estimate-meta">${price ? '<span>예시 견적</span>' : ''}${selected}</span>${price ? `<strong>${e(D.money(price))}</strong>` : ''}</div>`
        : '';
    return `<div class="card-action inventory-completion">${estimate}${btn(`<span class="inventory-cta-label">${e(label)}</span><span class="inventory-cta-next" aria-hidden="true">${icon('chevron')}</span>`, action, 'primary block card-cta inventory-cta', `data-view="${view}"`)}<div class="completion-hint empty" data-gate-hint role="status"></div></div>`;
  }
  return `<div class="card-action">${btn(label, action, 'primary block card-cta', `data-view="${view}"`)}</div>`;
}
function addCardAction(html, view, label, action = 'confirm-card', price = 0) {
  const end = html.lastIndexOf('</section>');
  return end < 0 ? html : html.slice(0, end) + actionMarkup(view, label, action, price) + html.slice(end);
}
const routeReturnLabels = {
  inventory: '짐 입력',
  review: '짐 확인',
  boxes: '박스 수량',
  jobs: '작업 확인',
  extras: '추가 작업',
  pickup: '이사 일정',
  'pickup-time': '이사 일정',
  delivery: '이사 일정',
  'delivery-time': '이사 일정',
  'schedule-review': '이사 일정',
  ride: '이사 일정',
  contact: '연락처',
  site: '연락처',
  quote: '견적 확인',
};
function routeConfirmMarkup() {
  const target = d.uiAfterRouteView || 'inventory',
    label = d.uiRouteRecheck ? (routeReturnLabels[target] || '이전 화면') + '으로 돌아가기' : '확인했어요';
  return flowView === 'route-review'
    ? `<div class="route-confirm-action" data-flow-key="q-route-confirm">${btn(e(label), 'confirm-card', 'primary block route-confirm card-cta', 'data-view="route-review"')}</div>`
    : '';
}
function completedFlow(view, title, value, section, extra = '') {
  return completedQuestion(title, value, section, extra + ' data-edit-view="' + view + '"').replace(
    '<section class="card ',
    '<section data-flow-key="' + flowKeys[view] + '" class="card ',
  );
}
function previousCards(v, x) {
  const order = flowOrder(x),
    index = order.indexOf(v);
  let out = [];
  const before = (k) => order.indexOf(k) >= 0 && order.indexOf(k) < index;
  const push = (k, title, value, s, extra = '') => {
    if (before(k)) out.push(completedFlow(k, title, value, s, extra));
  };
  if (x.sizeBand) push('size', '현재 집', e(D.sizeLabel(x.sizeBand)), 0);
  if (x.moveType) push('move', '이사 방식', e(D.moveLabel(x.moveType)), 0);
  if (x.storagePacking) push('storage-packing', '보관 포장 방식', e(D.moveLabel(x.storagePacking)), 0);
  if (x.dedicatedPacker !== null) push('packer', '전담 인력', x.dedicatedPacker ? '포함' : '미포함', 0);
  // Cards render newest-first. Insert the separate action before collecting the group, so it follows the destination card after reversal.
  if (v === 'route-review') out.push(routeConfirmMarkup());
  for (const k of ['destination', 'origin'])
    if (before(k) && x[k].label) {
      if (v === 'route-review' && k === 'origin' && before('destination') && x.destination.label)
        out.push(
          mapPreview(x, 'destination', true) ||
            (v === 'route-review'
              ? `<section class="route-card route-unavailable" data-flow-key="q-route"><span class="route-eyebrow">차량 이동 거리</span><strong>이동 거리 확인 불가</strong></section>`
              : ''),
        );
      let brief = addressBrief(x, k, v === 'route-review');
      out.push(
        brief.replace('<section class="card ', '<section data-flow-key="' + flowKeys[k] + '" class="card '),
      );
    }
  const moves = before('inventory') ? reviewGroups(recentRows(x)) : [];
  if (before('inventory') && v !== 'review')
    out.push(
      `<section class="card completed-question completed-inventory" data-flow-key="q-inventory"><div class="completed-check">${icon('check')}</div><div class="completed-value"><span>옮길 짐</span><strong>${moves.length}종 · ${D.countItems(moves)}개</strong>${moves.length ? `<span class="completed-meta">${e(miniSummary(moves.slice(0, 3)))}${moves.length > 3 ? ' 외 ' + (moves.length - 3) + '종' : ''}</span>` : ''}</div>${btn('전체 보기', 'open-list', 'small soft')}</section>`,
    );
  const reviewed = before('review') ? reviewFlags(x) : null;
  if (reviewed && !reviewed.missing && !reviewed.conflict && !reviewed.packer)
    out.push(
      `<section class="card completed-question" data-flow-key="q-review"><div class="completed-check">${icon('check')}</div><div class="completed-value"><span>짐 분류</span><strong>확인 완료</strong></div>${btn('수정', 'edit-section', 'small soft', 'data-section="4" data-edit-view="review"')}</section>`,
    );
  if (x.boxCount != null)
    push(
      'boxes',
      '잔짐 박스',
      e(x.boxCount + '개 · ' + (D.boxPacking(x) === 'mover' ? '기사님 포장' : '직접 포장')),
      4,
    );
  if (before('jobs'))
    push(
      'jobs',
      '분해·설치',
      e(
        moves.filter((i) => i.operations.length).length
          ? moves.filter((i) => i.operations.length).length + '종 작업'
          : '별도 작업 없음',
      ),
      4,
    );
  push('extras', '추가 요청', e(extraSummaryText(x)), 5);
  if (x.moveType === 'storage') {
    if (v !== 'schedule-review' && v !== 'pickup-time' && before('pickup') && D.isDate(x.schedule.pickupDate))
      out.push(scheduleSummary(x, { partial: !before('delivery-time') }));
  } else {
    if (D.isDate(x.schedule.pickupDate))
      push('pickup', '이사하는 날', e(D.dateLabel(x.schedule.pickupDate)), 6);
    if (validPickupTime(x)) push('pickup-time', '이사 시작 시간', e(D.timeLabel(x.schedule.pickupTime)), 6);
  }
  if (typeof x.rideAlong === 'boolean') push('ride', '트럭 동승', x.rideAlong ? '있음' : '없음', 6);
  if (typeof x.contactSame === 'boolean')
    push('contact', '신청자', e(x.applicant.name + ' · ' + x.applicant.phone), 2);
  if (x.contactSame === false && contactReady(x))
    push('site', '이사 당일 연락처', e(x.siteContact.name + ' · ' + maskPhone(x.siteContact.phone)), 2);
  return out.reverse().join('');
}
function contactQuestion(x, v) {
  if (v === 'site') return addCardAction(siteContactCard(x), v, '연락처 적용');
  return applicantCard(x);
}
function reviewMissingMarkup(x) {
  const { pendingCategories, pendingCommon } = I.inspectInventory(x);
  const categories = pendingCategories.map((p) => p.category),
    common = pendingCommon.map((p) => [p.key, p.label, p.category]);
  const row = (label, actions, key) =>
    `<div class="review-confirmation needs-answer" data-check-key="${key}"><div class="review-info"><strong>${e(label)}</strong></div><div class="review-actions">${actions}</div></div>`;
  const cat = categories
    .map((c) =>
      row(
        D.categoryLabels[c] + (c === 'furniture' ? '가 있나요?' : '이 있나요?'),
        btn('추가', 'review-category-add', 'small outline', `data-id="${c}"`) +
          absenceButton(x, c, 'review-none'),
        c,
      ),
    )
    .join('');
  const main = common
    .map(([id, label]) =>
      row(
        label + '도 옮기나요?',
        btn('추가', 'open-item', 'small outline', `data-id="${id}"`) +
          `<button type="button" role="checkbox" aria-checked="false" aria-label="${label} 없음" class="absence-check" data-action="omit" data-id="${id}"><span class="absence-box"></span>없음</button>`,
        id,
      ),
    )
    .join('');
  return `<div class="review-compact">${cat ? `<div class="review-unlisted"><h3>미확인 분류</h3><div class="review-confirmations">${cat}</div></div>` : ''}${main ? `<div class="review-common"><h3>빠뜨리기 쉬운 짐</h3>${main}</div>` : ''}</div>`;
}
function reviewChecklist(x, parts) {
  const moves = reviewGroups(recentRows(x)),
    pending = reviewFlags(x).missing;
  const list = `<details class="review-registered"><summary><span>등록한 짐 <b>${moves.length}종 · ${D.countItems(moves)}개</b></span><span class="review-disclosure">${icon('chevron')}</span></summary><div class="review-item-list"><div class="review-selected sr-only"><strong>등록한 짐</strong><span>${moves.length}종 · ${D.countItems(moves)}개</span></div>${moves.length ? moves.map((i) => line(i, true)).join('') : '<p class="review-empty">등록된 짐이 없어요.</p>'}</div></details><div class="review-back">${btn(icon('plus') + ' 짐 더 추가하기', 'back-inventory', 'review-add-link')}</div>`;
  return card(
    `<h2>${pending ? '추가로 확인할 짐' : '옮길 짐 확인 완료'}</h2>${pending ? '<p class="review-guidance">아직 확인하지 않은 짐만 답해 주세요.</p>' : ''}` +
      reviewMissingMarkup(x) +
      actionMarkup('review', '짐 확인 완료', 'confirm-card') +
      list,
    'question-card q-missing',
  );
}
function flowBody(v, x) {
  let html = '',
    parts;
  if (['size', 'move', 'storage-packing', 'packer'].includes(v))
    html = basicQuestions(x).find((q) => q.key === flowKeys[v])?.html || '';
  else if (v === 'origin' || v === 'destination')
    html = addCardAction(
      addressCard(x, v, v === 'origin' ? '출발지' : '도착지'),
      v,
      v === 'origin' ? '출발지 저장' : '도착지 저장',
    );
  else if (v === 'inventory')
    html = addCardAction(
      inventory(x).replace(
        'class="card inventory-catalog"',
        'class="card inventory-catalog question-card q-inventory"',
      ),
      v,
      inventoryNextLabel(x),
      'confirm-card',
      D.basePrice(x),
    );
  else if (v === 'review') {
    parts = reviewParts(x);
    let unresolved = parts.conflict || parts.packer;
    html = unresolved
      ? addCardAction(
          asQuestion(unresolved, parts.conflict ? 'q-conflict' : 'q-review-packer'),
          'review',
          '짐 확인 완료',
        )
      : reviewChecklist(x, parts);
  } else if (v === 'boxes') {
    parts = reviewParts(x);
    html = addCardAction(asQuestion(parts.boxes, 'q-boxes'), v, '박스 수량 확정');
  } else if (v === 'jobs') {
    parts = reviewParts(x);
    html = addCardAction(asQuestion(parts.jobs, 'q-jobs'), v, '분해·설치 확인');
  } else if (v === 'extras') {
    const rows = x.items.filter((i) => i.handling !== 'move');
    const rowHTML = rows
      .map(
        (i) =>
          '<div class="item-line"><span>' +
          e(D.handlingLabels[i.handling]) +
          ' · ' +
          e(i.displayName) +
          '</span><strong>' +
          i.quantity +
          '개</strong></div>',
      )
      .join('');
    const noteHTML = x.note ? '<p class="caption">' + e(x.note) + '</p>' : '';
    html = card(
      '<h2>추가 요청이 있나요?</h2><p class="caption">버릴 짐, 별도 반입, 기사님께 전달할 내용</p>' +
        (rows.length ? '<div class="group">' + rowHTML + '</div>' : '') +
        noteHTML +
        '<div class="group"><div class="choice-grid">' +
        btn(
          rows.length || x.note ? '확인했어요' : '없어요',
          'confirm-card',
          'outline',
          'data-view="extras"',
        ) +
        btn(
          rows.length || x.note ? '수정하기' : '추가할게요',
          'edit-section',
          'outline',
          'data-section="5"',
        ) +
        '</div></div>',
      'question-card q-extra compact-extra',
    );
  } else if (v === 'pickup-time')
    html = inlineTimeQuestion(x, x.uiPickupHour ?? x.schedule.pickupTime?.slice(0, 2) ?? '');
  else if (v === 'delivery-time')
    html = inlineTimeQuestion(
      x,
      x.uiDeliveryHour ?? x.schedule.deliveryTime?.slice(0, 2) ?? '',
      'deliveryTime',
    );
  else if (v === 'schedule-review') return scheduleSummary(x, { confirm: true }) + previousCards(v, x);
  else if (['pickup', 'delivery', 'ride'].includes(v)) {
    html = scheduleQuestions(x, v).find((q) => q.key === flowKeys[v])?.html || '';
  } else if (v === 'contact' || v === 'site') html = contactQuestion(x, v);
  else if (v === 'quote')
    return '<div data-flow-key="q-quote" class="quote-review">' + finalFull(x) + '</div>';
  if (!html) return previousCards(v, x);
  return flowCard(html, v) + previousCards(v, x);
}
function showErrors(issues) {
  errors = [...new Set(issues)];
  render(false);
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function afterBoxes() {
  if (d.boxCount == null) d.boxCount = 0;
  delete d.uiBoxEditing;
  goView(hasJobs(d) ? 'jobs' : 'extras');
}
function boxIssues(x) {
  if (!Number.isInteger(x.boxCount) || x.boxCount < 0 || x.boxCount > 999)
    return ['박스 수량을 입력해 주세요.'];
  return x.boxCount === 0 && !D.movingItems(x).length ? ['옮길 짐 또는 박스가 한 개 이상 필요해요.'] : [];
}
function cardIssues(x, view) {
  switch (view) {
    case 'origin':
      return addressIssues(x, view);
    case 'destination':
      return [...addressIssues(x, view), ...[D.addressPairIssue(x)].filter(Boolean)];
    case 'route-review': {
      if (modalPopPending && x.uiRouteRecheck) return ['이동 경로 준비 중이에요.'];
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
      return [I.pendingGuidance({ ...next, label: next.pendingLabel || next.label }, tab)];
    }
    case 'review': {
      const p = reviewFlags(x);
      if (p.conflict) return ['이사 방식과 운반 조건을 확인해 주세요.'];
      if (p.packer) return ['포장 전담 인력 여부를 선택해 주세요.'];
      const pending = I.inspectInventory(x).pending[0];
      return pending ? [I.pendingGuidance(pending, tab)] : [];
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
function confirmCard(view = flowView) {
  if (view !== flowView) return;
  const issues = cardIssues(d, view);
  if (issues.length) {
    syncControls();
    return;
  }
  if (view === 'origin') return goView('destination');
  if (view === 'destination') {
    d.uiRouteReviewPending = true;
    d.uiAfterRouteView = 'inventory';
    delete d.uiRouteRecheck;
    delete d.uiRouteReturnScroll;
    delete d.uiRouteReturnTab;
    return goView('route-review');
  }
  if (view === 'route-review') {
    const recheck = !!d.uiRouteRecheck,
      requested = d.uiAfterRouteView || 'inventory',
      target = flowOrder(d).includes(requested) && requested !== 'route-review' ? requested : 'inventory',
      restoreScroll = recheck ? 0 : null;
    if (recheck && target === 'inventory' && D.categories.includes(d.uiRouteReturnTab))
      tab = d.uiRouteReturnTab;
    delete d.uiAfterRouteView;
    delete d.uiRouteRecheck;
    delete d.uiRouteReturnScroll;
    delete d.uiRouteReturnTab;
    d.uiRouteReviewPending = false;
    summaryChanges.clear();
    highlightOriginView = null;
    return goView(target, { replace: recheck, unchecked: recheck, restoreScroll });
  }

  if (view === 'inventory') {
    const next = inventoryNext(d);
    if (next.mode === 'blocked') return;
    if (next.mode === 'next') {
      tab = next.category;
      refresh();
      const panel = main.querySelector('.inventory-catalog');
      panel?.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    return goView(returnReviewSnapshot ? 'review' : reviewNext(d));
  }
  if (view === 'review') return goView(reviewNext(d));
  if (view === 'boxes') return afterBoxes();
  if (view === 'jobs') return goView('extras');
  if (view === 'extras') return goView('pickup');
  if (view === 'pickup') return goView('pickup-time');
  if (view === 'pickup-time' || view === 'delivery-time') return goView(scheduleNext(d));
  if (view === 'schedule-review') {
    d.uiScheduleConfirmed = true;
    d.revision++;
    persist();
    return goView(scheduleNext(d));
  }
  if (view === 'contact' && d.contactSame === false) return goView('site');
  if (view === 'contact' || view === 'site') return goView('quote');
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
      next = pending.find((p) => p.category === tab) || pending[0];
    return [...sectionErrors(x, 3), ...(next ? [I.pendingGuidance(next, tab)] : [])];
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
  return m.section === 1 && d.currentStep === 1
    ? [
        ...addressIssues(x, editLocation),
        ...(editLocation === 'destination'
          ? [...addressIssues(x, 'origin'), ...[D.addressPairIssue(x)].filter(Boolean)]
          : []),
      ]
    : sectionErrors(x, m.section);
}
function itemPlan(m, direct = false) {
  const result = [],
    problems = [];
  const rows = direct
    ? m.candidates.map((c) => ({ r: c.row, b: c.row.baseId && findBase(c.row.baseId), name: c.originalText }))
    : m.rows.map((r) => ({ r, b: findBase(m.baseId) }));
  const excluded = direct ? [] : m.excluded;
  for (const { r, b, name } of rows) {
    const issue = b ? rowError(r, b) : manualError(r);
    if (issue) {
      problems.push((name ? name + ': ' : '') + issue);
      continue;
    }
    const item = b ? rowToItem(r, b) : manualToItem(r),
      dup = duplicateRows(m.target, item, excluded);
    if (dup.length && b && !['same', 'different'].includes(r.duplicateMode)) {
      problems.push('같은 실물인지 확인해 주세요.');
      continue;
    }
    if (dup.length && r.duplicateMode === 'same') continue;
    result.push(item);
  }
  if (m.target.items.length - excluded.length + result.length > D.maxRows)
    problems.push('짐 목록 최대 ' + D.maxRows + '행에 도달했어요.');
  return { rows: result, issues: problems };
}
function extraInputState(root, kind, x) {
  const name = root.querySelector('#extra-' + kind)?.value || '',
    raw = root.querySelector('#extra-qty-' + kind)?.value || '',
    qty = Number(raw);
  return {
    name: name.trim(),
    qty,
    valid:
      !!name.trim() &&
      name.trim().length <= 100 &&
      Number.isInteger(qty) &&
      qty >= 1 &&
      qty <= 999 &&
      x.items.length < D.maxRows,
  };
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
function gate(button, issues, hint) {
  if (!button) return;
  const disabled = issues.length > 0;
  button.dataset.runtimeGate = 'true';
  if (button.disabled !== disabled) button.disabled = disabled;
  if (button.classList.contains('card-cta')) {
    const label = [
      button.querySelector('.inventory-cta-label')?.textContent || button.textContent,
      button.querySelector('.inventory-cta-price')?.getAttribute('aria-label'),
    ]
      .filter(Boolean)
      .join(' · ');
    const reason = disabled ? issues[0] : '';
    button.setAttribute('aria-label', reason ? label + ' · ' + reason : label);
    if (reason) button.title = reason;
    else button.removeAttribute('title');
  }
  if (hint) {
    // Reserve one small row; explain the next missing input rather than showing an error.
    const message = disabled ? issues[0] : '';
    if (hint.textContent !== message) {
      hint.textContent = message;
      hint.title = message;
    }
    hint.hidden = false;
    hint.classList.toggle('empty', !disabled);
    if (!hint.id)
      hint.id = 'gate-hint-' + (button.closest('dialog') ? 'dialog' : button.dataset.view || 'submit');
    if (disabled) button.setAttribute('aria-describedby', hint.id);
    else button.removeAttribute('aria-describedby');
  }
}
function syncControls(root = modal ? di : main) {
  // Work only on the visible surface; input events never trigger a whole-page validation/render.
  if (root === di && modal) {
    const action = di.querySelector(
      '.dialog-footer [data-action="modal-apply"],.dialog-footer [data-action="parse-direct"]',
    );
    if (action) {
      gate(
        action,
        modalIssues(modal, action.dataset.action),
        di.querySelector('.dialog-footer [data-gate-hint]'),
      );
      if (modal.kind === 'item') {
        const label = modal.rows.reduce((n, r) => n + Math.max(0, Number(r.quantity) || 0), 0) + '개 적용';
        if (action.textContent !== label) action.textContent = label;
      }
    }
    for (const b of di.querySelectorAll('[data-action="extra-add"]'))
      b.disabled = !extraInputState(di, b.dataset.kind, active()).valid;
  } else if (!receipt) {
    for (const button of main.querySelectorAll('[data-action="confirm-card"]'))
      gate(
        button,
        cardIssues(d, button.dataset.view),
        button.closest('.inventory-completion')?.querySelector('.completion-hint') || null,
      );
    const submitButton = main.querySelector('[data-action="submit-quote"]');
    if (submitButton)
      gate(
        submitButton,
        busy ? ['저장 중'] : D.validateApplication(d, catalog),
        submitButton.closest('.quote-application')?.querySelector('.quote-apply-hint') || null,
      );
    if (flowView === 'boxes' && !D.movingItems(d).length) {
      for (const b of main.querySelectorAll('[data-action="choose"][data-path="boxCount"]'))
        if (JSON.parse(b.dataset.value) === 0) b.disabled = true;
    }
  }
}
function syncStepper(root, path, val) {
  const n = Number(val);
  for (const b of root.querySelectorAll('[data-action="delta"]'))
    if (b.dataset.path === path) {
      const disabled = Number(b.dataset.delta) < 0 ? n <= Number(b.dataset.min) : n >= Number(b.dataset.max);
      if (b.disabled !== disabled) b.disabled = disabled;
    }
}
function advanceChoice(path) {
  if (modal) return false;
  const v = flowView;
  if (
    (v === 'size' && path === 'sizeBand') ||
    (v === 'move' && path === 'moveType') ||
    (v === 'storage-packing' && path === 'storagePacking') ||
    (v === 'packer' && path === 'dedicatedPacker')
  ) {
    const order = flowOrder(d),
      i = order.indexOf(v);
    goView(order[i + 1] || 'origin');
    return true;
  }
  if (v === 'review' && ['moveType', 'dedicatedPacker'].includes(path)) {
    settleReview();
    return true;
  }
  if (v === 'boxes' && path === 'boxCount') return false;
  if (v === 'pickup' && path === 'schedule.pickupDate' && D.isDate(d.schedule.pickupDate)) {
    d.uiPickupHour = d.schedule.pickupTime?.slice(0, 2) || '';
    goView('pickup-time');
    return true;
  }
  if ((v === 'pickup' || v === 'pickup-time') && path === 'schedule.pickupTime' && validPickupTime(d)) {
    goView(scheduleNext(d));
    return true;
  }
  if (v === 'delivery' && path === 'schedule.deliveryDate') {
    d.uiDeliveryHour = d.schedule.deliveryTime?.slice(0, 2) || '';
    goView('delivery-time');
    return true;
  }
  if (v === 'ride' && path === 'rideAlong') {
    goView(scheduleNext(d));
    return true;
  }
  if (v === 'contact' && path === 'contactSame') {
    goView(d.contactSame === false ? 'site' : 'quote');
    return true;
  }
  return false;
}
function settleReview() {
  render();
}
function navigatePrev() {
  if (historyIndex > 0 && history.state?.saalguFlow) {
    history.back();
    return;
  }
  const order = flowOrder(d),
    i = order.indexOf(flowView);
  if (i > 0) goView(order[i - 1], { replace: true });
}
function flowFooter() {
  return '';
}
let keyboardFrame = 0;
function syncKeyboard() {
  if (keyboardFrame) return;
  keyboardFrame = requestAnimationFrame(() => {
    keyboardFrame = 0;
    const v = window.visualViewport;
    const offset =
      v && Math.abs(v.scale - 1) < 0.05
        ? Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop))
        : 0;
    document.documentElement.style.setProperty('--keyboard-offset', offset + 'px');
  });
}
window.visualViewport?.addEventListener('resize', syncKeyboard, { passive: true });
window.visualViewport?.addEventListener('scroll', syncKeyboard, { passive: true });
function render(preserve = true) {
  closeSelect(false);
  const y = window.scrollY,
    s = d.currentStep,
    phase = phaseOf(s);
  main.dataset.stage = String(s);
  main.dataset.phase = String(phase);
  main.dataset.view = flowView;
  main.dataset.receipt = String(!!receipt);
  footer.dataset.view = receipt ? 'receipt' : flowView;
  $('#progress').style.width = `${receipt ? 100 : (phase + 1) * 25}%`;
  $('#progress').setAttribute('aria-valuenow', String(receipt ? 100 : (phase + 1) * 25));
  $('#flow-back').hidden = !!receipt || flowView === 'size';
  const header = $('.topbar');
  header.dataset.view = receipt ? 'receipt' : flowView;
  $('#mobile-step-title').textContent = receipt
    ? '신청 완료'
    : flowView === 'route-review'
      ? '이동 경로 확인'
      : phases[phase];
  let body, foot;
  const price = D.basePrice(d);
  if (receipt) {
    body = card(
      `<div class="result-mark">${icon('check')}</div><h1>신청 내용을 저장했어요.</h1><span class="caption">접수번호</span><div class="receipt-id">${e(receipt.id)}</div><p class="caption">저장 시간: ${e(new Date(receipt.savedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }))}</p><a class="archive-link receipt-link" href="/archive">접수 보관함 보기 ›</a><div class="card-action">${btn('새 견적 작성', 'reset', 'primary block')}</div>`,
      'result-card',
    );
    foot = '';
  } else {
    body = head(s) + errBlock() + flowBody(flowView, d);
    foot = flowFooter(price);
  }
  patchMarkup(main, body);
  showPhotos(main);
  patchMarkup(footer, foot);
  syncFooterVisibility();
  syncFooter();
  patchMarkup(
    aside,
    receipt
      ? ''
      : `<div class="aside-card"><div class="aside-title">견적 진행 현황</div><div class="aside-steps">${phases.map((st, i) => `<div class="aside-step ${i === phase && !receipt ? 'current' : i < phase || receipt ? 'complete' : ''}"><span class="stepdot">${i < phase || receipt ? '✓' : i + 1}</span>${st}</div>`).join('')}</div><div class="aside-divider"></div><span class="caption">예시 견적</span><div class="aside-price">${price ? D.money(price) : '—'}</div></div>`,
  );
  syncControls(main);
  syncMaps(main);
  if (typeof ResizeObserver === 'undefined' || footerHeight < 0) syncFooter();
  if (preserve && Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' });
}
function initialRow(b, i = null) {
  return {
    id: i?.id || D.uid(),
    baseId: b.id,
    variantId: i?.variantId || (b.variants.length === 1 ? b.variants[0].id : ''),
    spec: i?.specification?.state === 'unknown' ? 'unknown' : i?.specification?.value || '',
    quantity: i?.quantity || 1,
    operations: i?.operations || [],
    source: i?.source || 'catalog',
    originalText: i?.originalText || '',
    duplicateMode: '',
    skip: false,
  };
}
function manualRow(i = null, name = '') {
  return {
    photoId: i?.photoId,
    id: i?.id || D.uid(),
    name: i?.displayName || name,
    quantity: i?.quantity || 1,
    unknown: i ? !i.dimension : null,
    width: i?.dimension?.width ?? '',
    depth: i?.dimension?.depth ?? '',
    height: i?.dimension?.height ?? '',
    approximate: i?.dimension?.approximate ?? true,
    carryPeople: i?.carryPeople ?? '',
    originalText: i?.originalText || '',
    duplicateMode: '',
    skip: false,
  };
}
function rowToItem(r, b) {
  const v = findVariant(b, r.variantId),
    state =
      r.variantId === 'unknown' || r.spec === 'unknown'
        ? 'unknown'
        : v?.specOptions.length
          ? 'confirmed'
          : 'not_applicable';
  return {
    id: r.id,
    source: r.source === 'text' ? 'text' : 'catalog',
    baseId: b.id,
    variantId: r.variantId,
    category: b.category,
    displayName:
      r.variantId === 'unknown'
        ? b.label + ' (유형 미확정)'
        : D.itemName(b, v, state === 'confirmed' ? { value: r.spec } : null) +
          (r.spec === 'unknown' ? ' (규격 미확정)' : ''),
    originalText: r.originalText || undefined,
    specification: { state, ...(state === 'confirmed' ? { value: r.spec } : {}) },
    quantity: Number(r.quantity),
    operations: r.operations || [],
    handling: 'move',
    pricingStatus: 'demo_priced',
    reviewReasons: [],
  };
}
function manualToItem(r, kind = 'move') {
  return {
    id: r.id,
    ...(r.photoId ? { photoId: r.photoId } : {}),
    source: r.originalText ? 'text' : 'manual',
    category: 'other',
    displayName: r.name.trim(),
    originalText: r.originalText || undefined,
    specification: { state: r.unknown ? 'unknown' : 'confirmed' },
    ...(r.unknown
      ? {}
      : {
          dimension: {
            width: Number(r.width),
            depth: Number(r.depth),
            height: Number(r.height),
            approximate: !!r.approximate,
          },
          carryPeople: r.carryPeople === '3plus' ? '3plus' : Number(r.carryPeople),
        }),
    quantity: Number(r.quantity),
    operations: [],
    handling: kind,
    pricingStatus: 'needs_review',
    reviewReasons: [],
  };
}
function rowError(r, b) {
  if (!r.variantId || (!findVariant(b, r.variantId) && r.variantId !== 'unknown'))
    return '물품 유형을 선택해 주세요.';
  const v = findVariant(b, r.variantId);
  if (v?.specOptions.length && r.spec !== 'unknown' && !v.specOptions.includes(r.spec))
    return '규격을 선택해 주세요. 잘 모르겠다면 미확정으로 남길 수 있어요.';
  if (!Number.isInteger(Number(r.quantity)) || Number(r.quantity) < 1 || Number(r.quantity) > 999)
    return '수량은 1~999개로 입력해 주세요.';
  return null;
}
function manualError(r) {
  if (!r.name?.trim() || r.name.length > 100) return '물품명을 입력해 주세요.';
  if (!Number.isInteger(Number(r.quantity)) || Number(r.quantity) < 1 || Number(r.quantity) > 999)
    return '수량은 1~999개로 입력해 주세요.';
  if (typeof r.unknown !== 'boolean') return '크기를 입력하거나 크기를 모른다고 선택해 주세요.';
  if (
    !r.unknown &&
    (!['width', 'depth', 'height'].every((k) => Number(r[k]) > 0 && Number(r[k]) <= 2000) ||
      ![1, 2, '3plus'].includes(r.carryPeople))
  )
    return '가로·세로·높이와 운반 인원을 확인해 주세요.';
  return null;
}
function canonical(i) {
  const n = D.norm(i.displayName).replace('일반정수기냉장고', '정수기냉장고');
  return n;
}
function duplicateRows(target, candidate, excluded = []) {
  return D.movingItems(target).filter(
    (i) =>
      !excluded.includes(i.id) &&
      i.id !== candidate.id &&
      ((candidate.variantId &&
        i.variantId === candidate.variantId &&
        candidate.variantId !== 'unknown' &&
        i.specification?.value === candidate.specification?.value) ||
        canonical(i) === canonical(candidate)),
  );
}
function duplicateUi(r, i, target, excluded = []) {
  const dup = duplicateRows(target, i, excluded);
  return dup.length
    ? `<div class="notice warning" style="margin-top:10px"><strong>비슷한 짐이 이미 있어요</strong>${e(dup.map((i) => i.displayName + ' ' + i.quantity + '개').join(' · '))}<div class="chips" style="margin-top:7px">${chip('같은 실물이에요', r + '.duplicateMode', 'same', get(modal, r + '.duplicateMode') === 'same')}${chip('다른 실물이에요', r + '.duplicateMode', 'different', get(modal, r + '.duplicateMode') === 'different')}</div></div>`
    : '';
}
function editorRow(b, r, path, index, total) {
  let v = findVariant(b, r.variantId);
  let specs = v?.specOptions || [];
  return `<section class="editor-line"><div class="line-label"><span>${b.label} ${index + 1}</span>${total > 1 ? `<button class="delete-line" data-action="remove-editor-row" data-index="${index}">행 삭제</button>` : ''}</div>${b.variants.length > 1 ? select('종류', path + '.variantId', r.variantId, [{ value: '', label: '종류 선택' }, ...b.variants.map((v) => ({ value: v.id, label: v.label })), { value: 'unknown', label: '잘 모르겠어요' }]) : `<div class="field-title">${e(b.variants[0].label)}</div>`}${specs.length ? `<span class="field-title">규격</span><div class="chips">${specs.map((s) => chip(s, path + '.spec', s, r.spec === s)).join('')}${chip('잘 모르겠어요', path + '.spec', 'unknown', r.spec === 'unknown')}</div>` : ''}${r.variantId === 'unknown' || r.spec === 'unknown' ? `<div style="margin-top:10px">${note('규격 미확정 · 견적 제외', 'warning')}</div>` : ''}<div class="editor-qty"><span class="field-title">수량</span>${stepper(path + '.quantity', r.quantity, 1, 999)}</div>${r.variantId && !rowError({ ...r, quantity: 1 }, b) ? duplicateUi(path, rowToItem(r, b), modal.target, modal.excluded || []) : ''}</section>`;
}
function manualEditor(r, path) {
  return `${input('물품명', path + '.name', r.name, '예: 스쿼트랙', 'text', 'maxlength="100"')}${r.originalText ? `<div class="caption" style="margin-bottom:8px">원문: ${e(r.originalText)}</div>` : ''}${path === 'row' ? photoField(modal) : ''}<div class="field-title">크기를 알고 계신가요?</div><div class="chips">${chip('크기 입력', path + '.unknown', false, r.unknown === false)}${chip('크기를 몰라요', path + '.unknown', true, r.unknown === true)}</div>${r.unknown === false ? `<div class="grid3" style="margin-top:12px">${input('가로 (cm)', path + '.width', r.width, '120', 'number', 'min="1" max="2000" inputmode="decimal"')}${input('세로 (cm)', path + '.depth', r.depth, '110', 'number', 'min="1" max="2000" inputmode="decimal"')}${input('높이 (cm)', path + '.height', r.height, '210', 'number', 'min="1" max="2000" inputmode="decimal"')}</div><label class="checkbox-line"><input type="checkbox" data-bind="${path}.approximate" ${r.approximate ? 'checked' : ''}>대략적인 크기입니다.</label><span class="field-title">몇 명이 들 수 있나요?</span><div class="chips">${chip('혼자', path + '.carryPeople', 1, r.carryPeople === 1)}${chip('두 명', path + '.carryPeople', 2, r.carryPeople === 2)}${chip('3명 이상', path + '.carryPeople', '3plus', r.carryPeople === '3plus')}</div>` : r.unknown === true ? `<div style="margin-top:10px">${note('크기 미확정 · 견적 제외', 'warning')}</div>` : ''}<div class="editor-qty"><span class="field-title">수량</span>${stepper(path + '.quantity', r.quantity, 1, 999)}</div>`;
}
const motionReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function sourceSurface(el) {
  return (
    el?.closest(
      '.catalog-row,.manual-item-row,.quick-actions .btn,.review-confirmation,.selected-row,.review-tap-row,.completed-question,.summary-section,.inventory-dock,.question-card,.card',
    ) || el
  );
}
function rememberTrigger(el) {
  return {
    el,
    inDialog: !!el?.closest('#dialog'),
    action: el?.dataset?.action,
    id: el?.dataset?.id,
    section: el?.dataset?.section,
    location: el?.dataset?.location,
    rect: sourceSurface(el)?.getBoundingClientRect(),
  };
}
function findTrigger(ref) {
  if (
    ref?.el?.isConnected &&
    ref.el.dataset.action === ref.action &&
    ref.el.dataset.id === ref.id &&
    ref.el.dataset.location === ref.location
  )
    return ref.el;
  if (!ref?.action) return null;
  const root = ref.inDialog ? di : document;
  return [...root.querySelectorAll('[data-action]')]
    .filter((el) => ref.inDialog || !el.closest('#dialog'))
    .find(
      (el) =>
        el.dataset.action === ref.action &&
        el.dataset.id === ref.id &&
        el.dataset.section === ref.section &&
        el.dataset.location === ref.location,
    );
}
const editorMotion = { duration: 240, easing: 'cubic-bezier(.22,.75,.25,1)', fill: 'both' };
let nestedMotions = [],
  nestedGhost = null,
  exitGhost = null;
function clearNestedMotion() {
  for (const a of nestedMotions) a.cancel();
  nestedMotions = [];
  nestedGhost?.remove();
  nestedGhost = null;
  if (dialog.dataset.motion === 'nested') delete dialog.dataset.motion;
}
// A sheet is anchored to the viewport bottom, never to its invoking control.
const sheetBelow = 'translate3d(0,calc(100% + 4px),0)';
function modalMorph() {
  clearNestedMotion();
  modalAnimation?.cancel();
  modalAnimation = null;
  dialog.dataset.motion = 'opening';
  dialog.dataset.backdrop = 'shown';
  if (motionReduced() || !dialog.animate) {
    delete dialog.dataset.motion;
    return;
  }
  const popup = dialog.dataset.kind === 'reset';
  const from = popup ? { transform: 'scale(.97)', opacity: 0 } : { transform: sheetBelow, opacity: 1 };
  const to = { transform: 'none', opacity: 1 };
  const a = dialog.animate([from, to], editorMotion);
  modalAnimation = a;
  const settle = () => {
    if (modalAnimation !== a) return;
    modalAnimation = null;
    a.cancel();
    delete dialog.dataset.motion;
  };
  a.finished.then(settle, settle);
}
function clearModalExit() {
  if (!exitGhost) return;
  const old = exitGhost;
  exitGhost = null;
  old.remove();
  for (const a of old.getAnimations({ subtree: true })) a.cancel();
}
function showModalExit() {
  clearModalExit();
  if (motionReduced() || !dialog.animate) return;
  const rect = dialog.getBoundingClientRect(),
    style = getComputedStyle(dialog),
    opacity = Number(style.opacity) || 1;
  if (!rect.width || !rect.height) return;
  const popup = dialog.dataset.kind === 'reset';
  const visual = cloneVisual(di);
  visual.removeAttribute('id');
  for (const n of visual.querySelectorAll('[id]')) n.removeAttribute('id');
  const ghost = document.createElement('div');
  ghost.className = 'modal-exit-ghost';
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    left: rect.left + 'px',
    top: rect.top + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
    borderRadius: style.borderRadius,
    opacity: String(opacity),
  });
  ghost.append(visual);
  document.body.append(ghost);
  exitGhost = ghost;
  const a = ghost.animate(
    [
      { opacity, transform: 'none' },
      popup ? { opacity: 0, transform: 'scale(.97)' } : { opacity, transform: sheetBelow },
    ],
    { duration: 180, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' },
  );
  const clear = () => {
    if (exitGhost === ghost) clearModalExit();
  };
  a.finished.then(clear, clear);
  setTimeout(clear, 250);
}
function captureEditor() {
  clearNestedMotion();
  if (modal?.kind === 'address-search' || (modal?.kind === 'section' && modal.section === 1)) {
    modalAnimation?.cancel();
    modalAnimation = null;
    delete dialog.dataset.motion;
    return null;
  }
  if (modalAnimation) {
    modalAnimation.cancel();
    modalAnimation = null;
    delete dialog.dataset.motion;
  }
  if (motionReduced() || !dialog.animate) return null;
  const rect = dialog.getBoundingClientRect(),
    ghost = cloneVisual(di),
    scroll = di.querySelector('.dialog-scroll')?.scrollTop || 0;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.removeAttribute('id');
  for (const n of ghost.querySelectorAll('[id]')) n.removeAttribute('id');
  return { rect, ghost, scroll };
}
function transitionEditor(before) {
  if (!before) return;
  const next = dialog.getBoundingClientRect(),
    ghost = before.ghost;
  if (!before.rect.height || !next.height) return;
  dialog.dataset.motion = 'nested';
  ghost.classList.add('editor-motion-ghost');
  Object.assign(ghost.style, { height: before.rect.height + 'px', maxHeight: 'none' });
  dialog.append(ghost);
  nestedGhost = ghost;
  const sc = ghost.querySelector('.dialog-scroll');
  if (sc) sc.scrollTop = before.scroll;
  const shell = dialog.animate(
    [{ height: before.rect.height + 'px' }, { height: next.height + 'px' }],
    editorMotion,
  );
  const leaving = ghost.animate(
    [
      { opacity: 1, offset: 0 },
      { opacity: 0, offset: 0.65 },
      { opacity: 0, offset: 1 },
    ],
    editorMotion,
  );
  const entering = di.animate([{ opacity: 0.35 }, { opacity: 1 }], editorMotion);
  nestedMotions = [shell, leaving, entering];
  const settle = () => {
    if (nestedMotions[0] === shell) clearNestedMotion();
  };
  shell.finished.then(settle, settle);
  setTimeout(settle, 320);
}
function replaceEditor(preserve = false) {
  const before = captureEditor();
  renderModal(preserve);
  transitionEditor(before);
}
function newItemTarget(root, id) {
  return (
    id && [...root.querySelectorAll('.manual-item-row,.selected-row')].find((el) => el.dataset.itemId === id)
  );
}
function exposeItem(row, root) {
  if (!row) return;
  const scroll = root === di ? di.querySelector('.dialog-scroll') : window;
  const toolbar = root.querySelector('#catalog-controls'),
    r = row.getBoundingClientRect();
  const top =
    toolbar?.getBoundingClientRect().bottom ??
    (root === di
      ? di.querySelector('.dialog-header').getBoundingClientRect().bottom
      : document.querySelector('.topbar').getBoundingClientRect().bottom);
  const bottom =
    root === di
      ? (di.querySelector('.dialog-footer')?.getBoundingClientRect().top ?? innerHeight)
      : footer.hidden
        ? innerHeight
        : footer.getBoundingClientRect().top;
  if (r.top < top + 6 || r.bottom > bottom - 6)
    scroll.scrollBy({ top: r.top - top - 6, behavior: 'instant' });
}
function restoreParent() {
  const child = modal,
    parent = child.parent;
  if (!parent) return;
  const before = captureEditor();
  modal = parent;
  renderModal(false);
  const scroll = di.querySelector('.dialog-scroll');
  scroll.scrollTop = child.parentScroll || 0;
  const row = newItemTarget(di, child.returnItemId);
  exposeItem(row, di);
  const trigger =
    (row?.matches('button') ? row : row?.querySelector('[data-action="edit-item"]')) ||
    findTrigger(child.trigger);
  if (!child.returnFocusPath || !focusBinding(di, child.returnFocusPath))
    trigger?.focus({ preventScroll: true });
  transitionEditor(before);
}
function openModal(m) {
  closeSelect(false);
  if (modalClosing) return;
  clearModalExit();
  const trigger = modalTrigger?.isConnected ? modalTrigger : document.activeElement;
  modalTrigger = null;
  // Inventory editors must respond even while a previous dialog's browser-history
  // entry is being unwound. The native top layer is already closed.
  const immediateInventory =
    ['inventory', 'review'].includes(flowView) &&
    !dialog.open &&
    !afterModal &&
    ['item', 'manual', 'direct', 'list', 'none'].includes(m.kind);
  if (modalPopPending && !immediateInventory) {
    const ref = rememberTrigger(trigger),
      view = flowView,
      prior = afterModal;
    afterModal = () => {
      prior?.();
      if (flowView !== view || dialog.open) return;
      modalTrigger = findTrigger(ref);
      openModal(m);
    };
    return;
  }
  m.trigger = rememberTrigger(trigger);
  m.errors = [];
  m.highlightBefore = editSnapshot(dialog.open ? m.target || m.buffer || d : d);
  if (dialog.open) {
    const before = captureEditor();
    m.parentScroll = di.querySelector('.dialog-scroll')?.scrollTop || 0;
    modal = m;
    renderModal(false);
    transitionEditor(before);
    focusNewEditor(m);
    return;
  }
  focusBefore = m.trigger;
  scrollBefore = window.scrollY;
  modal = m;
  for (const k of ['edit:origin', 'edit:destination', 'edit:origin:helper', 'edit:destination:helper'])
    methodGuideState.delete(k);
  dialog.dataset.backdrop = 'hidden';
  if (m.kind !== 'address-search') renderModal(false);
  dialog.showModal();
  document.body.style.overflow = 'hidden';
  if (m.kind === 'address-search') renderModal(false);
  if (!historyModal && !modalPopPending) {
    history.pushState({ ...history.state, saalguModal: true }, '', location.href);
    historyModal = true;
  }
  focusNewEditor(m);
  modalMorph();
}
// A third-party iframe can add joint session-history entries without a
// top-level popstate. Remove it before traversing and unwind only our modal
// state; never traverse the previous question while dismissing a search.
let historyUnwindEpoch = 0;
function finishModalHistory() {
  if (!modalPopPending) return;
  modalPopPending = false;
  historyUnwindEpoch++;
  const fn = afterModal;
  afterModal = null;
  fn?.();
  revealSummaryChanges();
  // A newly opened inventory editor did not need to wait for the old popstate.
  // Install its back-button entry only once the old entry is gone.
  if (dialog.open && modal && !historyModal && !modalPopPending) {
    history.pushState({ ...history.state, saalguModal: true }, '', location.href);
    historyModal = true;
  }
}
function unwindModalHistory(epoch) {
  if (!modalPopPending || epoch !== historyUnwindEpoch) return;
  if (!history.state?.saalguModal) {
    finishModalHistory();
    return;
  }
  // A back traversal can be pending for several seconds. Never queue another traversal.
  history.back();
  setTimeout(() => {
    if (!modalPopPending || epoch !== historyUnwindEpoch) return;
    if (history.state?.saalguModal) writeHistory(flowView, true);
    finishModalHistory();
  }, 3200);
}
function closeModal(commit = false, { routeRecheck = false } = {}) {
  closeSelect(false);
  if (!modal || modalClosing) return;
  if (modal.parent) {
    restoreParent();
    return;
  }
  modalClosing = true;
  clearNestedMotion();
  // Render the committed row, counts and footer under the still-open dialog so the return target is final.
  const child = modal;
  if (!routeRecheck) {
    queueEditChanges(child.highlightBefore, editSnapshot(d));
    render();
    syncFooter();
    window.scrollTo({ top: scrollBefore, behavior: 'instant' });
  }
  const row = newItemTarget(main, child.returnItemId);
  if (row && flowView === 'inventory') exposeItem(row, main);
  const returnScroll = window.scrollY,
    returnRef = row && flowView === 'inventory' ? rememberTrigger(row) : focusBefore;
  // Clone only the visible surface for exit motion. Closing native dialog synchronously
  // releases the browser's inert top layer even if an animation is interrupted.
  try {
    showModalExit();
  } catch {
    clearModalExit();
  }
  modalAnimation?.cancel();
  modalAnimation = null;
  modal = null;
  suppressClose = true;
  dialog.close();
  suppressClose = false;
  delete dialog.dataset.kind;
  delete dialog.dataset.motion;
  delete dialog.dataset.backdrop;
  document.body.style.overflow = '';
  modalClosing = false;
  di.replaceChildren();
  syncMaps(di);
  if (routeRecheck) {
    summaryChanges.clear();
    highlightOriginView = null;
    if (historyModal) {
      historyModal = false;
      modalPopPending = true;
      afterModal = () => {
        history.replaceState(
          {
            ...history.state,
            saalguFlow: true,
            view: 'route-review',
            draftId: d.id,
            index: historyIndex,
            saalguModal: false,
          },
          '',
          '#route-review',
        );
        syncControls(main);
      };
      goView('route-review', { fromHistory: true, unchecked: true });
      unwindModalHistory(++historyUnwindEpoch);
    } else goView('route-review', { replace: true, unchecked: true });
    return;
  }
  window.scrollTo({ top: returnScroll, behavior: 'instant' });
  if (!child.returnFocusPath || !focusBinding(main, child.returnFocusPath))
    findTrigger(returnRef)?.focus({ preventScroll: true });
  if (historyModal) {
    historyModal = false;
    modalPopPending = true;
    unwindModalHistory(++historyUnwindEpoch);
  } else if (!modalPopPending) {
    const fn = afterModal;
    afterModal = null;
    fn?.();
    revealSummaryChanges();
  }
}
function cancelModal() {
  if (!modal || modalClosing) return;
  if (modal.parent) {
    restoreParent();
    return;
  }
  if (
    modal.kind === 'section' &&
    JSON.stringify(modal.buffer) !== JSON.stringify(d) &&
    !modal.cancelConfirm
  ) {
    modal.cancelConfirm = true;
    replaceEditor(true);
    return;
  }
  closeModal();
}
function renderModal(preserve = true) {
  closeSelect(false);
  if (!modal) return;
  let y = preserve ? di.querySelector('.dialog-scroll')?.scrollTop || 0 : 0;
  const oldRows = modal.kind === 'item' ? new Set(di.querySelectorAll('.editor-line')) : null;
  let m = modal,
    title = '',
    sub = '',
    body = '',
    label = '적용',
    apply = 'modal-apply';
  dialog.dataset.kind = m.kind;
  if (m.kind === 'section') {
    dialog.dataset.section = String(m.section);
    if (m.editView) dialog.dataset.editView = m.editView;
    else delete dialog.dataset.editView;
  } else {
    delete dialog.dataset.section;
    delete dialog.dataset.editView;
  }
  const quick = quickSection(m) && !m.cancelConfirm;
  dialog.dataset.quickEdit = String(quick);
  const singleFooter =
    !m.cancelConfirm && (m.kind === 'section' || ['list', 'address-search', 'time'].includes(m.kind));
  switch (m.kind) {
    case 'time':
      title = m.target.moveType === 'storage' ? '짐 맡기는 시간' : '이사 시작 시간';
      body = timeEditor(m);
      label = '닫기';
      apply = 'modal-cancel';
      break;
    case 'address-search':
      title = (m.location === 'origin' ? '출발지' : '도착지') + ' 주소 검색';
      body = '<div id="postcode-host" class="postcode-host" data-external="postcode"></div>';
      label = '닫기';
      apply = 'modal-cancel';
      break;
    case 'item': {
      let b = findBase(m.baseId);
      title = b.label + ' · 상세 편집';
      const rows = m.rows.map((r, i) => editorRow(b, r, `rows.${i}`, i, m.rows.length)).reverse();
      body =
        `<div class="editor-add">${btn(icon('plus') + ' 다른 종류·규격 추가', 'add-editor-row', 'outline block')}</div>` +
        rows.join('');
      label = `${m.rows.reduce((a, r) => a + Number(r.quantity || 0), 0)}개 적용`;
      if (m.excluded.length)
        body += `<div style="margin-top:10px">${btn(m.editId ? '이 항목 삭제' : '이 품목 모두 삭제', 'delete-base', 'danger block')}</div>`;
      break;
    }
    case 'manual':
      title = '목록에 없는 짐';
      body = manualEditor(m.row, 'row');
      label = '목록에 추가';
      if (m.editId) {
        label = '수정 적용';
        body += `<div style="margin-top:14px">${btn('이 물품 삭제', 'delete-manual', 'danger block')}</div>`;
      }
      break;
    case 'direct':
      title = '짐을 글로 한 번에 입력';
      sub = '예: 게이밍 의자 2개, 전자피아노 1개, 스쿼트랙 1개';
      if (!m.candidates) {
        body = `<label class="field"><span>옮길 짐과 수량</span><textarea class="input" data-bind="text" maxlength="2000" rows="5" placeholder="냉장고 1개, 의자 2개, 책상 1개">${e(m.text)}</textarea></label>`;
        label = '입력 내용 확인';
        apply = 'parse-direct';
      } else {
        body = m.candidates
          .map((c, i) => {
            let b = c.row.baseId ? findBase(c.row.baseId) : null;
            return `<div class="direct-candidate"><h3>${e(c.originalText)}</h3><span class="caption">${b ? '등록 후보 · 확인 필요' : '목록 외 품목'}</span><div class="field">${select('분류 또는 품목', `candidates.${i}.baseId`, c.row.baseId || 'manual', [{ value: 'manual', label: '직접 입력' }, ...catalog.items.map((b) => ({ value: b.id, label: b.label }))])}</div>${b ? editorRow(b, c.row, `candidates.${i}.row`, 0, 1) : manualEditor(c.row, `candidates.${i}.row`)}</div>`;
          })
          .join('');
        label = '확인한 짐 모두 추가';
      }
      break;
    case 'list': {
      const rows = recentRows(m.target).filter((i) => !m.groupIds || m.groupIds.includes(i.id));
      title = m.groupIds ? '등록 항목 수정' : '선택한 짐 전체';
      sub = m.groupIds
        ? `등록 ${rows.length}건 · 총 ${D.countItems(rows)}개`
        : `${reviewGroups(rows).length}종 · ${D.countItems(rows)}개`;
      body = selectedList(m.target, m.groupIds);
      label = m.groupIds ? '닫기' : '계속 짐 선택';
      apply = 'modal-cancel';
      break;
    }
    case 'section':
      title = m.section === 5 ? '추가 요청' : steps[m.section][0] + ' 수정';
      if (m.editView && editViewTitles[m.editView])
        title =
          m.editView === 'pickup' && m.buffer.moveType === 'storage'
            ? '출발일'
            : m.editView === 'pickup-time' && m.buffer.moveType === 'storage'
              ? '출발 시간'
              : editViewTitles[m.editView];
      body = scopedSectionBody(m);
      if (m.editView)
        body = body.replace('<section class="card ', '<section class="card scoped-edit-primary ');
      label = m.section === 5 ? '완료' : '적용';
      break;
    case 'reset':
      title = '새 견적을 작성할까요?';
      body = m.hasDraft ? '<p class="reset-copy">현재 작성 중인 견적이 삭제됩니다.</p>' : '';
      label = '새로 작성';
      apply = 'reset-confirm';
      break;
    case 'none':
      title = D.categoryLabels[m.category] + ' 없음으로 표시';
      body = note('이 분류에 등록된 운반 물품을 모두 지우고 없음으로 표시할까요?', 'warning');
      label = '없음으로 표시';
      apply = 'none-confirm';
      break;
    case 'delete':
      title = '이 짐을 삭제할까요?';
      body = note(
        e(m.target.items.find((i) => i.id === m.itemId)?.displayName || '선택한 물품') +
          '을 목록에서 삭제합니다.',
        'warning',
      );
      label = '삭제';
      apply = 'delete-confirm';
      break;
  }
  if (m.cancelConfirm) {
    title = '수정 내용을 취소할까요?';
    sub = '';
    body = note('적용하지 않은 변경 내용은 저장되지 않아요.');
    label = '변경 취소';
    apply = 'discard-modal';
  }
  patchMarkup(
    di,
    `<div class="dialog-header"><div><h2 id="dialog-title">${e(title)}</h2>${sub ? `<p class="caption" style="margin-top:3px">${e(sub)}</p>` : ''}</div><button class="icon-btn" type="button" data-action="modal-cancel" aria-label="닫기">${icon('close')}</button></div><div class="dialog-scroll">${errBlock(m.errors || [])}${body}</div>${m.kind === 'time' || quick ? '' : `<div class="dialog-footer ${singleFooter ? 'single' : ''}">${singleFooter ? '' : btn(m.cancelConfirm ? '계속 수정' : '취소', m.cancelConfirm ? 'continue-modal' : 'modal-cancel', 'soft')}${['modal-apply', 'parse-direct'].includes(apply) ? '<div class="gate-hint" data-gate-hint role="status"></div>' : ''}${btn(label, apply, 'primary')}</div>`}`,
  );
  showPhotos(di);
  const scroll = di.querySelector('.dialog-scroll');
  if (Math.abs(scroll.scrollTop - y) > 1) scroll.scrollTop = y;
  syncControls(di);
  syncMaps(di);
  if (m.kind === 'address-search') mountSearch(m);
  if (m.kind === 'item' && oldRows?.size && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const row of di.querySelectorAll('.editor-line'))
      if (!oldRows.has(row))
        row.animate(
          [
            { opacity: 0, transform: 'translateY(-10px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 220, easing: 'cubic-bezier(.22,.8,.25,1)' },
        );
  }
}
function updateTarget(obj) {
  if (obj === d) {
    itemsDirty = true;
    d.revision++;
    persist();
  } else D.enrich(obj);
}
function jumpInventoryCheck(key, category) {
  if (!D.categories.includes(category)) return;
  tab = category;
  refresh();
  const root = modal ? di : main;
  const el =
    key === category
      ? root.querySelector('#catalog-results .catalog-row')
      : root.querySelector('[data-check-item="' + key + '"]') ||
        root.querySelector('[data-action=open-item][data-id="' + key + '"]');
  if (el) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const target =
      el.querySelector?.('button') ||
      root.querySelector('[data-action=category-none][data-id="' + category + '"]') ||
      el;
    target.focus?.({ preventScroll: true });
  }
}
function inventoryTarget() {
  return modal?.kind === 'section' ? modal.buffer : modal?.target || d;
}
function commitInventory(target, command, { renderNow = true } = {}) {
  const result = I.mutateInventory(target, command);
  if (result.reason) {
    if (modal) failModal(result.reason);
    else toast(result.reason);
    return result;
  }
  if (result.changed) {
    updateTarget(target);
    if (renderNow) refresh();
  }
  return result;
}
function adjustCatalogQuantity(bid, delta) {
  return commitInventory(inventoryTarget(), {
    type: 'quantity',
    base: findBase(bid),
    delta,
    createRow: (b) => rowToItem(initialRow(b), b),
  });
}
function adjustReviewQuantity(ids, delta) {
  return commitInventory(inventoryTarget(), { type: 'quantity', ids, delta });
}
function openItem(bid, editId = null) {
  const b = findBase(bid);
  let target = modal?.kind === 'section' ? modal.buffer : modal?.kind === 'list' ? modal.target : d;
  const existing = D.movingItems(target).filter((i) => i.baseId === bid && (!editId || i.id === editId));
  const rows = existing.length ? existing.map((i) => initialRow(b, i)) : [initialRow(b)];
  const parent = dialog.open ? modal : null;
  openModal({ kind: 'item', target, parent, baseId: bid, rows, editId, excluded: existing.map((i) => i.id) });
}
function openManual(i = null) {
  let target = modal?.kind === 'section' ? modal.buffer : modal?.kind === 'list' ? modal.target : d;
  openModal({ kind: 'manual', target, parent: dialog.open ? modal : null, row: manualRow(i), editId: i?.id });
}
function finishChild() {
  if (modal.parent) restoreParent();
  else closeModal(true);
}
function failModal(msg) {
  modal.errors = Array.isArray(msg) ? msg : [msg];
  renderModal();
  di.querySelector('.dialog-scroll').scrollTop = 0;
}
function applyItems() {
  const m = modal,
    plan = itemPlan(m);
  if (plan.issues.length) {
    syncControls(di);
    return;
  }
  if (
    commitInventory(
      m.target,
      { type: 'replace', removeIds: m.excluded, rows: plan.rows },
      { renderNow: false },
    ).changed
  )
    finishChild();
}
function applyManual() {
  if (modal.photoBusy) return;
  const m = modal,
    r = m.row,
    err = manualError(r);
  if (err) return failModal(err);
  const item = manualToItem(r);
  m.returnItemId = item.id;
  if (
    commitInventory(
      m.target,
      { type: 'replace', removeIds: m.editId ? [m.editId] : [], rows: [item] },
      { renderNow: false },
    ).changed
  )
    finishChild();
}
function parseDirect() {
  let m = modal;
  if (!m.text?.trim()) return failModal('옮길 짐을 입력해 주세요.');
  let parts = m.text.split(/[,，\n;；]+/).filter((s) => s.trim());
  if (parts.length > 30)
    return failModal('한 번에 최대 30개 항목을 입력해 주세요. 나머지는 추가로 입력할 수 있어요.');
  m.candidates = D.parseText(m.text, catalog).map((c) => {
    let b = c.match && findBase(c.match.baseId);
    let row = b
      ? {
          ...initialRow(b),
          variantId: c.match.variantId || '',
          spec: c.match.spec || '',
          quantity: c.quantity,
          source: 'text',
          originalText: c.originalText,
        }
      : { ...manualRow(null, c.name), quantity: c.quantity, originalText: c.originalText };
    return { ...c, row };
  });
  m.errors = [];
  replaceEditor(false);
}
function applyDirect() {
  const m = modal,
    plan = itemPlan(m, true);
  if (plan.issues.length) {
    syncControls(di);
    return;
  }
  m.returnItemId = [...plan.rows].reverse().find((i) => !i.baseId)?.id;
  if (commitInventory(m.target, { type: 'replace', rows: plan.rows }, { renderNow: false }).changed)
    finishChild();
}
function sectionErrors(x, s) {
  const a = D.validateStep(x, s, catalog);
  if (s === 4) a.push(...D.validateStep(x, 0, catalog));
  if (s === 5 && D.countItems(D.movingItems(x)) + (x.boxCount || 0) === 0)
    a.push('운반할 짐 또는 박스를 한 개 이상 남겨 주세요.');
  return [...new Set(a)];
}
function applicationPayload(draft) {
  const payload = D.clone(draft);
  for (const key of Object.keys(payload)) if (/^ui[A-Z]/.test(key)) delete payload[key];
  for (const side of ['origin', 'destination']) delete payload[side].floorSource;
  D.enrich(payload);
  payload.status = 'submitted';
  return payload;
}
async function submit() {
  if (busy) return;
  const errs = D.validateApplication(d, catalog);
  if (errs.length) {
    const bad = [0, 1, 2, 3, 4, 5, 6].find((s) => sectionErrors(d, s).length);
    if (bad !== undefined) go(bad === 2 ? 7 : bad === 5 ? 4 : bad);
    errors = errs;
    render(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  busy = true;
  try {
    render();
    const payload = applicationPayload(d),
      headers = { 'Content-Type': 'application/json', 'Idempotency-Key': d.id + '-' + d.revision };
    await attachPhotos(payload, headers);
    const r = await fetch('/api/applications', { method: 'POST', headers, body: JSON.stringify(payload) });
    let data = await r.json();
    if (!r.ok) throw Error(data.errors?.join(' · ') || data.error || '저장에 실패했어요.');
    if (!data.id || !data.savedAt) throw Error('저장 결과를 확인할 수 없어요. 다시 시도해 주세요.');
    receipt = data;
    cleanupPhotos(payload.items, true);
    try {
      localStorage.removeItem(STORAGE);
    } catch {}
    errors = [];
    render(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (err) {
    errors = [String(err.message || err) + ' 입력 내용은 유지했어요. 다시 시도할 수 있어요.'];
    render(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  } finally {
    busy = false;
    render();
  }
}
function afterModalClosed(fn) {
  if (modalPopPending || modalClosing) afterModal = fn;
  else fn();
}
function startNewQuote() {
  const restart = () => {
    summaryChanges.clear();
    clearTimeout(summaryHighlightTimer);
    highlightOriginView = null;
    returnReviewSnapshot = null;
    receipt = null;
    addressSide = 'origin';
    tab = 'large_appliance';
    errors = [];
    cleanupPhotos(d.items, true);
    d = D.blank();
    persist();
    historyIndex = 0;
    goView('size', { replace: true, unchecked: true });
  };
  if (dialog.open) {
    closeModal();
    afterModalClosed(restart);
  } else restart();
}
function applySection() {
  const m = modal,
    buf = m.buffer,
    err = modalIssues(m, 'modal-apply');
  if (err.length) {
    syncControls(di);
    return;
  }
  const current = flowView,
    section = m.section;
  if (m.editView === 'boxes' && buf.boxCount == null) buf.boxCount = 0;
  const routeIdentity = (x) =>
    JSON.stringify(
      ['origin', 'destination'].map((k) =>
        String(x[k].roadAddress || x[k].jibunAddress || x[k].label?.split(' · ').at(-1) || '').trim(),
      ),
    );
  const recheck =
    section === 1 &&
    flowOrder(d).indexOf(current) > flowOrder(d).indexOf('route-review') &&
    routeIdentity(d) !== routeIdentity(buf);
  if (recheck) {
    buf.uiRouteReviewPending = true;
    buf.uiAfterRouteView = current;
    buf.uiRouteRecheck = true;
    buf.uiRouteReturnScroll = 0;
    buf.uiRouteReturnTab = tab;
  }
  if (
    section === 6 &&
    d.moveType === 'storage' &&
    d.uiScheduleConfirmed &&
    completeStorageSchedule(buf) &&
    flowOrder(d).indexOf(current) > flowOrder(d).indexOf('schedule-review')
  )
    buf.uiScheduleConfirmed = true;
  buf.currentStep = d.currentStep;
  d = buf;
  d.revision++;
  persist();
  closeModal(true, { routeRecheck: recheck });
  if (recheck) return;

  afterModalClosed(() => {
    if (section === 0 && basicViews.includes(current)) {
      goView(firstBasic(d));
      return;
    }
    if (current === 'extras' && section === 5) {
      confirmCard('extras');
      return;
    }
    if (section === 2 && ['contact', 'site'].includes(current)) {
      goView(d.contactSame === false && !contactReady(d) ? 'site' : 'quote');
      return;
    }
    if (
      section === 6 &&
      ['pickup', 'pickup-time', 'delivery', 'delivery-time', 'schedule-review', 'ride'].includes(current)
    ) {
      goView(scheduleNext(d));
      return;
    }
    const target = safeView(current);
    if (target !== current) {
      goView(target);
      return;
    }
    if (current === 'review') syncControls(main);
    revealSummaryChanges();
  });
}

function contextOf(el) {
  return el.closest('#dialog') && modal ? (modal.kind === 'section' ? modal.buffer : modal) : d;
}
function addressRenderSignature(a, k) {
  return JSON.stringify([
    a.floorKind,
    a.floorKind === 'basement' ? a.floor : '',
    a.floorHalf,
    a.method,
    floorHint(a, k),
  ]);
}
function fieldChange(el, rerender = false) {
  const path = el.dataset.bind;
  if (!path || el.readOnly || path.startsWith('applicant.')) return;
  const obj = contextOf(el),
    v =
      el.type === 'checkbox'
        ? el.checked
        : el.dataset.num === 'true'
          ? el.value === ''
            ? null
            : Number(el.value)
          : el.value;
  const locationMatch = path.match(/^(origin|destination)\.(detail|floor|floorKind)$/),
    k = locationMatch?.[1],
    before = k ? addressRenderSignature(obj[k], k) : null,
    oldFloor = k ? obj[k].floor : null,
    pairBefore = k ? D.addressPairIssue(obj) : null;
  if (obj === modal && modal.kind === 'direct' && /^candidates\.\d+\.baseId$/.test(path)) {
    const i = Number(path.split('.')[1]),
      c = modal.candidates[i],
      b = findBase(v);
    c.row = b
      ? { ...initialRow(b), quantity: c.row.quantity, source: 'text', originalText: c.originalText }
      : { ...manualRow(null, c.name), quantity: c.row.quantity, originalText: c.originalText };
    renderModal();
    return;
  }
  if (obj === d && path === 'boxCount' && d.currentStep === 4) d.uiBoxEditing = true;
  if (obj === modal) {
    set(obj, path, v);
    if (path.endsWith('.variantId')) {
      set(obj, path.replace(/variantId$/, 'spec'), '');
      set(obj, path.replace(/variantId$/, 'duplicateMode'), '');
    }
    if (path.endsWith('.spec')) set(obj, path.replace(/spec$/, 'duplicateMode'), '');
  } else change(path, v, obj, true);
  if (k) {
    if (
      pairBefore !== D.addressPairIssue(obj) ||
      before !== addressRenderSignature(obj[k], k) ||
      (oldFloor !== obj[k].floor && locationMatch[2] === 'detail')
    )
      refreshAddress(k);
    else syncControls();
    if (rerender && obj === d) flushDraft();
    if (rerender && locationMatch[2] === 'floorKind') focusCommitted(modal ? di : main, path, obj);
    return;
  }
  if (path === 'note') {
    const root = modal ? di : main,
      count = root.querySelector('#note-count');
    if (count) count.textContent = v.length + ' / 1000';
    const badge = root.querySelector('[data-action=extra-tab][data-id=note] .extra-value');
    if (badge) {
      badge.hidden = !v.trim();
      badge.textContent = v.trim() ? '입력됨' : '';
    }
  }
  if (el.dataset.num === 'true') syncStepper(modal ? di : main, path, v);
  if (rerender) {
    if (!modal && advanceChoice(path)) return;
    if (obj === d) flushDraft();
    refresh();
    if (el.tagName === 'SELECT') focusCommitted(modal ? di : main, path, obj);
  } else syncControls();
}
function topQuestion() {
  return (modal?.kind === 'section' ? di : main).querySelector('.question-card')?.className || '';
}
function revealQuestion(previous) {
  if (modal && modal.kind !== 'section') return;
  const root = modal?.kind === 'section' ? di : main,
    question = root.querySelector('.question-card');
  if (!question || question.className === previous) return;
  if (modal?.kind === 'section') di.querySelector('.dialog-scroll').scrollTop = 0;
  else window.scrollTo({ top: 0, behavior: 'instant' });
  question.setAttribute('tabindex', '-1');
  question.focus({ preventScroll: true });
}
function refresh() {
  modal ? renderModal() : render();
}
function refreshAddress(k) {
  closeSelect(false);
  const root = modal ? di : main,
    activeCard = root.querySelector('.q-' + k);
  if (!activeCard) {
    refresh();
    return;
  }
  const x = active(),
    html = addressCard(x, k, k === 'origin' ? '출발지' : '도착지');
  // Patch only the edited address card. The SDK surface, selection state and input node stay alive.
  patchElementMarkup(
    activeCard,
    modal ? html : flowCard(addCardAction(html, k, k === 'origin' ? '출발지 저장' : '도착지 저장'), k),
  );
  if (!modal) {
    const price = D.basePrice(d);
    patchMarkup(footer, flowFooter(price));
    const ap = aside.querySelector('.aside-price');
    if (ap) ap.textContent = price ? D.money(price) : '—';
  }
  syncControls(root);
}
function listQuantity(id, delta) {
  const m = modal;
  if (m?.kind !== 'list') return;
  if (!commitInventory(m.target, { type: 'quantity', ids: [id], delta }).changed) return;
  const controls = [...di.querySelectorAll('[data-action="summary-qty"]')].filter(
    (el) => el.dataset.id === id,
  );
  (
    controls.find((el) => Number(el.dataset.delta) === delta && !el.disabled) ||
    controls.find((el) => !el.disabled) ||
    di.querySelector('.selected-row .summary-stepper button:not(:disabled)') ||
    di.querySelector('.dialog-header .icon-btn')
  )?.focus({ preventScroll: true });
}
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('.address-search-field input[readonly]');
  if (el) el.nextElementSibling?.click();
});
const pointerModality = () => {
  clearTimeout(viewScrollTimer);
  document.documentElement.dataset.inputModality = 'pointer';
};
document.documentElement.dataset.inputModality = 'pointer';
for (const type of ['pointerdown', 'mousedown', 'touchstart'])
  window.addEventListener(type, pointerModality, { capture: true, passive: true });
window.addEventListener(
  'click',
  (ev) => {
    if (ev.detail > 0 || ev.pointerType === 'touch') pointerModality();
  },
  { capture: true },
);
window.addEventListener('wheel', () => clearTimeout(viewScrollTimer), { passive: true });
window.addEventListener('touchmove', () => clearTimeout(viewScrollTimer), { passive: true });
window.addEventListener(
  'keydown',
  (ev) => {
    if (
      [
        'Tab',
        'Enter',
        ' ',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Home',
        'End',
        'Escape',
      ].includes(ev.key)
    )
      document.documentElement.dataset.inputModality = 'keyboard';
  },
  { capture: true },
);
document.addEventListener(
  'pointerdown',
  (ev) => {
    if (!ev.target.closest('.method-info,.method-tooltip')) dismissMethodTooltips();
  },
  { capture: true },
);
document.addEventListener(
  'keydown',
  (ev) => {
    if (ev.key === 'Escape' && document.querySelector('.method-tooltip.is-open')) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      dismissMethodTooltips();
    }
  },
  { capture: true },
);
window.addEventListener('resize', positionMethodTooltip);
document.addEventListener('keydown', (ev) => {
  const el = ev.target;
  if (
    ev.key !== 'Enter' ||
    ev.isComposing ||
    ev.keyCode === 229 ||
    el.tagName !== 'INPUT' ||
    el.readOnly ||
    el.type === 'checkbox' ||
    el.type === 'radio'
  )
    return;
  if (nextInput(el)) ev.preventDefault();
});
let lastInput = '';
document.addEventListener('input', (ev) => {
  let el = ev.target;
  if (el.hasAttribute('data-unbound-input')) {
    syncControls(di);
    return;
  }
  if (el.dataset.bind && el.tagName !== 'SELECT' && el.type !== 'checkbox') fieldChange(el, false);
});
di.addEventListener('change', async (ev) => {
  const input = ev.target,
    m = modal;
  if (m?.kind !== 'manual' || m.photoBusy || !input.matches('#photo-camera,#photo-library')) return;
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';
  m.photoBusy = true;
  renderModal();
  let error = '';
  try {
    const id = await savePhoto(file, m.target.items, m.editId);
    if (modal === m) m.row.photoId = id;
  } catch (err) {
    error = err.message || '사진을 저장하지 못했어요.';
  } finally {
    m.photoBusy = false;
    if (modal === m) {
      renderModal();
      if (error) di.querySelector('#photo-error').textContent = error;
    }
  }
});
di.addEventListener('click', (ev) => {
  if (ev.target.closest('#photo-remove') && modal?.kind === 'manual' && !modal.photoBusy) {
    delete modal.row.photoId;
    renderModal();
  }
});
document.addEventListener('change', (ev) => {
  let el = ev.target;
  if (el.dataset.bind && (el.tagName === 'SELECT' || el.type === 'checkbox'))
    fieldChange(el, el.dataset.render === 'true');
});
if (typeof MutationObserver !== 'undefined')
  new MutationObserver((records) => {
    if (flowView === 'route-review' && records.some((r) => r.target.matches?.('.route-host')))
      syncControls(main);
  }).observe(main, {
    subtree: true,
    attributes: true,
    attributeFilter: ['data-map-state', 'data-route-state'],
  });
const detailMotions = new WeakMap();
function exposeHelperDetails(details, endHeight) {
  if (!details.classList.contains('helper-details') || !details.isConnected) return;
  const r = details.getBoundingClientRect(),
    sc = details.closest('.dialog-scroll');
  const floor = sc
    ? sc.getBoundingClientRect().bottom
    : footer.hidden
      ? innerHeight
      : footer.getBoundingClientRect().top;
  const top = sc
    ? sc.getBoundingClientRect().top
    : document.querySelector('.topbar').getBoundingClientRect().bottom;
  const delta = Math.max(0, Math.min(r.top + endHeight - floor + 8, Math.max(0, r.top - top - 4)));
  if (delta > 1) (sc || window).scrollBy({ top: delta, behavior: motionReduced() ? 'instant' : 'smooth' });
}

document.addEventListener('click', (ev) => {
  const summary = ev.target.closest('details>summary');
  if (!summary || ev.target.closest('button,a,input')) return;
  if (motionReduced()) {
    const details = summary.parentElement;
    requestAnimationFrame(() => {
      if (details.open) exposeHelperDetails(details, details.getBoundingClientRect().height);
    });
    return;
  }
  const details = summary.parentElement;
  if (!details.animate) return;
  ev.preventDefault();
  const active = detailMotions.get(details),
    start = details.getBoundingClientRect().height,
    opening = active ? !active.opening : !details.open;
  active?.animation.cancel();
  details.style.height = '';
  details.style.overflow = 'hidden';
  const natural = () => details.getBoundingClientRect().height;
  details.open = true;
  const expanded = natural();
  details.open = false;
  const collapsed = natural();
  details.open = true;
  if (opening) exposeHelperDetails(details, expanded);
  const animation = details.animate(
    [{ height: start + 'px' }, { height: (opening ? expanded : collapsed) + 'px' }],
    { duration: 260, easing: 'cubic-bezier(.22,.75,.25,1)', fill: 'both' },
  );
  detailMotions.set(details, { animation, opening });
  animation.finished.then(
    () => {
      if (detailMotions.get(details)?.animation !== animation) return;
      detailMotions.delete(details);
      details.open = opening;
      animation.cancel();
      details.style.overflow = '';
    },
    () => {},
  );
});
document.addEventListener('click', async (ev) => {
  let b = ev.target.closest('[data-action]');
  if (!b || b.disabled || modalClosing || b.closest('.modal-exit-ghost,.editor-motion-ghost')) return;
  if (!dialog.open) clearModalExit();
  modalTrigger = b;
  let a = b.dataset.action,
    x = modal?.kind === 'section' ? modal.buffer : d;
  const o = b.closest('#dialog') && modal ? (modal.kind === 'section' ? modal.buffer : modal) : d;
  const id = b.dataset.id;
  try {
    switch (a) {
      case 'choose': {
        let path = b.dataset.path,
          v = JSON.parse(b.dataset.value);
        if (o === modal) {
          set(o, path, v);
          if (path.endsWith('.spec')) set(o, path.replace(/spec$/, 'duplicateMode'), '');
          renderModal();
          focusCommitted(di, path, o);
        } else {
          const previous = topQuestion();
          if (!modal) {
            for (const el of (b.closest('.question-card') || main).querySelectorAll('[data-action="choose"]'))
              if (el.dataset.path === path) {
                el.classList.toggle('on', el === b);
                el.setAttribute('aria-pressed', String(el === b));
              }
          }
          if (o === d && path === 'boxCount') d.uiBoxEditing = true;
          change(path, v, o, !modal);
          if (quickSection(modal) && !modal.cancelConfirm && !sectionEditIssues(modal).length) {
            applySection();
            break;
          }
          if (modal?.kind === 'section' && modal.section === 2 && path === 'contactSame') {
            replaceEditor(false);
            focusCommitted(di, path, o);
          } else if (
            modal?.kind === 'section' &&
            modal.section === 6 &&
            !modal.editView &&
            ['schedule.pickupDate', 'schedule.deliveryDate'].includes(path)
          ) {
            modal.scheduleEditingTime = true;
            modal.timeField = path === 'schedule.deliveryDate' ? 'deliveryTime' : 'pickupTime';
            modal.hour = o.schedule[modal.timeField]?.slice(0, 2) || '';
            replaceEditor(false);
            focusTarget(di.querySelector('[data-action=time-minute],[data-action=time-hour]'));
          } else if (!modal && advanceChoice(path)) {
          } else {
            if (o === d) flushDraft();
            refresh();
            focusCommitted(modal ? di : main, path, o);
          }
        }
        break;
      }
      case 'delta': {
        const previous = topQuestion();
        let p = b.dataset.path,
          n = Number(get(o, p) || 0) + Number(b.dataset.delta);
        n = Math.min(Number(b.dataset.max), Math.max(Number(b.dataset.min), n));
        if (o === modal) set(o, p, n);
        else {
          if (o === d && p === 'boxCount' && d.currentStep === 4) d.uiBoxEditing = true;
          change(p, n, o);
        }
        refresh();
        revealQuestion(previous);
        break;
      }
      case 'confirm-card':
        confirmCard(b.dataset.view);
        break;
      case 'submit-quote':
        await submit();
        break;
      case 'prev':
        navigatePrev();
        break;
      case 'reset':
        if (busy) break;
        if (receipt && !b.closest('header')) startNewQuote();
        else openModal({ kind: 'reset', hasDraft: !receipt && !!d.sizeBand });
        break;
      case 'reset-confirm':
        startNewQuote();
        break;
      case 'helper-info': {
        const key = guideKey(b.dataset.location) + ':helper';
        methodGuideState.set(key, methodGuideState.get(key) !== true);
        refresh();
        break;
      }
      case 'search-address': {
        const k = b.dataset.location;
        openModal({ kind: 'address-search', parent: dialog.open ? modal : null, target: x, location: k });
        break;
      }
      case 'method-info': {
        const k = b.dataset.location,
          key = guideKey(k),
          g = methodGuideState.get(key),
          wasOpen = g?.open && g.method === id;
        dismissMethodTooltips();
        if (wasOpen) break;
        const wrap = b.closest('.method-pair'),
          tip = wrap.querySelector('.method-tooltip');
        methodGuideState.set(key, { method: id, open: true, above: false });
        tip.classList.remove('above');
        tip.classList.add('is-open');
        tip.setAttribute('aria-hidden', 'false');
        wrap.classList.add('tooltip-open');
        b.classList.add('active');
        b.setAttribute('aria-expanded', 'true');
        b.setAttribute('aria-describedby', tip.id);
        positionMethodTooltip();
        break;
      }
      case 'infer-floor': {
        const k = b.dataset.location,
          f = D.inferFloor(x[k].detail);
        if (f) {
          applyFloor(x[k], f);
          updateTarget(x);
          refreshAddress(k);
        }
        break;
      }
      case 'example-addresses': {
        const k = b.dataset.location || addressSide;
        x[k].label =
          k === 'origin' ? '서울시청 · 서울 중구 세종대로 110' : '송파구청 · 서울 송파구 올림픽로 326';
        Object.assign(x[k], {
          roadAddress: x[k].label.split(' · ')[1],
          jibunAddress: '',
          buildingName: x[k].label.split(' · ')[0],
          zonecode: '',
          buildingCode: '',
          addressSource: 'example',
        });
        if (!D.isTransport(x)) {
          x[k].floorKind = 'ground';
          x[k].floor = '3';
          x[k].floorHalf = null;
          x[k].floorSource = 'example';
          x[k].method = 'elevator';
        }
        updateTarget(x);
        refresh();
        focusBinding(modal ? di : main, k + '.detail');
        break;
      }
      case 'tab': {
        if (tab === id) break;
        tab = id;
        refresh();
        const root = modal ? di : main,
          toolbar = root.querySelector('#catalog-controls'),
          heading = root.querySelector('#catalog-results');
        if (toolbar && heading) {
          const delta = heading.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom;
          if (delta < -3) {
            const sc = modal ? di.querySelector('.dialog-scroll') : window;
            sc.scrollBy({ top: delta - 5, behavior: 'instant' });
          }
        }
        break;
      }
      case 'inventory-check':
        jumpInventoryCheck(id, b.dataset.category);
        break;
      case 'catalog-qty':
        adjustCatalogQuantity(id, Number(b.dataset.delta));
        break;
      case 'review-qty':
        adjustReviewQuantity(JSON.parse(b.dataset.ids), Number(b.dataset.delta));
        break;
      case 'open-item':
        openItem(id);
        break;
      case 'edit-item': {
        let target = modal?.kind === 'section' ? modal.buffer : modal?.kind === 'list' ? modal.target : d;
        let i = target.items.find((r) => r.id === id);
        if (i?.baseId) openItem(i.baseId, id);
        else if (i) openManual(i);
        break;
      }
      case 'open-manual':
        openManual();
        break;
      case 'open-direct':
        openModal({
          kind: 'direct',
          parent: dialog.open ? modal : null,
          target: x,
          text: '',
          candidates: null,
        });
        break;
      case 'parse-direct':
        if (!modalIssues(modal, a).length) parseDirect();
        else syncControls(di);
        break;
      case 'open-list':
        openModal({ kind: 'list', parent: dialog.open ? modal : null, target: x });
        break;
      case 'edit-review-group': {
        const ids = JSON.parse(b.dataset.ids || '[]').filter((id) =>
          D.movingItems(x).some((i) => i.id === id),
        );
        if (ids.length)
          openModal({ kind: 'list', parent: dialog.open ? modal : null, target: x, groupIds: ids });
        break;
      }
      case 'summary-qty':
        listQuantity(id, Number(b.dataset.delta));
        break;
      case 'summary-delete': {
        const m = modal;
        if (m?.kind === 'list' && D.movingItems(m.target).some((i) => i.id === id))
          openModal({ kind: 'delete', parent: m, target: m.target, itemId: id });
        break;
      }
      case 'delete-confirm': {
        const m = modal;
        if (m?.kind !== 'delete') break;
        if (commitInventory(m.target, { type: 'remove', ids: [m.itemId] }, { renderNow: false }).changed)
          finishChild();
        break;
      }
      case 'add-editor-row':
        modal.rows.push(initialRow(findBase(modal.baseId)));
        renderModal(false);
        break;
      case 'remove-editor-row':
        modal.rows.splice(Number(b.dataset.index), 1);
        renderModal();
        break;
      case 'delete-base': {
        let m = modal;
        if (commitInventory(m.target, { type: 'remove', ids: m.excluded }, { renderNow: false }).changed)
          finishChild();
        break;
      }
      case 'delete-manual': {
        let m = modal;
        if (commitInventory(m.target, { type: 'remove', ids: [m.editId] }, { renderNow: false }).changed)
          finishChild();
        break;
      }
      case 'review-category-add': {
        if (!D.categories.includes(id)) break;
        tab = id;
        if (modal?.kind === 'section') {
          modal.section = 3;
          renderModal(false);
        } else goView('inventory');
        break;
      }
      case 'category-none':
      case 'review-none': {
        const target = inventoryTarget(),
          result = commitInventory(target, { type: 'category-none', category: id });
        if (result.needsConfirmation)
          openModal({ kind: 'none', parent: dialog.open ? modal : null, target, category: id });
        break;
      }
      case 'none-confirm': {
        const m = modal;
        if (
          commitInventory(
            m.target,
            { type: 'category-none', category: m.category, force: true },
            { renderNow: false },
          ).changed
        )
          finishChild();
        break;
      }
      case 'omit':
        commitInventory(inventoryTarget(), { type: 'omit', baseId: id });
        break;
      case 'operation':
        commitInventory(inventoryTarget(), { type: 'operation', id, operation: b.dataset.op });
        break;
      case 'back-inventory':
        if (modal?.kind === 'section') {
          modal.section = 3;
          renderModal(false);
        } else go(3);
        break;
      case 'extra-tab': {
        if (modal?.kind === 'section' && modal.section === 5 && extraContexts.some(([k]) => k === id)) {
          modal.extraTab = modal.extraTab === id ? '' : id;
          renderModal(true);
        }
        break;
      }
      case 'extra-moving-toggle': {
        if (modal?.kind === 'section' && modal.section === 5) {
          modal.extraMovingOpen = !modal.extraMovingOpen;
          renderModal(true);
        }
        break;
      }
      case 'dispose':
        commitInventory(inventoryTarget(), { type: 'dispose', id });
        break;
      case 'restore':
        commitInventory(inventoryTarget(), { type: 'restore', id });
        break;
      case 'remove-extra':
        commitInventory(inventoryTarget(), { type: 'remove', ids: [id] });
        break;
      case 'extra-add': {
        let kind = b.dataset.kind,
          root = b.closest('#dialog') ? di : main,
          n = root.querySelector('#extra-' + kind).value.trim(),
          q = Number(root.querySelector('#extra-qty-' + kind).value);
        if (!n || n.length > 100 || !Number.isInteger(q) || q < 1 || q > 999)
          return toast('물품명과 1~999개 수량을 입력해 주세요.');
        if (x.items.length >= D.maxRows) return toast('짐 목록 최대 행 수에 도달했어요.');
        if (
          commitInventory(
            x,
            {
              type: 'replace',
              rows: [manualToItem({ ...manualRow(null, n), quantity: q, unknown: true }, kind)],
            },
            { renderNow: false },
          ).changed
        ) {
          root.querySelector('#extra-' + kind).value = '';
          root.querySelector('#extra-qty-' + kind).value = '1';
          refresh();
        }
        break;
      }
      case 'open-time': {
        if (modal?.kind === 'section' && modal.section === 6) {
          modal.timeField = b.dataset.timeField === 'deliveryTime' ? 'deliveryTime' : 'pickupTime';
          modal.scheduleEditingTime = true;
          modal.hour = x.schedule[modal.timeField]?.slice(0, 2) || '';
          replaceEditor(false);
        } else if (!modal && D.isDate(d.schedule.pickupDate)) {
          goView('pickup-time');
        }
        break;
      }
      case 'time-hour-change': {
        if (modal?.kind === 'section' && modal.section === 6) {
          modal.hour = '';
          renderModal(false);
        } else if (['pickup-time', 'delivery-time'].includes(flowView)) {
          d[flowView === 'delivery-time' ? 'uiDeliveryHour' : 'uiPickupHour'] = '';
          persist();
          render(false);
        }
        break;
      }
      case 'time-hour': {
        if (!timeHours.includes(id)) break;
        if (modal?.kind === 'section' && modal.section === 6) {
          modal.hour = id;
          renderModal(false);
          di.querySelector('[data-action="time-minute"]')?.focus({ preventScroll: true });
        } else if (!modal && ['pickup-time', 'delivery-time'].includes(flowView)) {
          d[flowView === 'delivery-time' ? 'uiDeliveryHour' : 'uiPickupHour'] = id;
          persist();
          render(false);
          window.scrollTo({ top: 0, behavior: 'instant' });
          main.querySelector('[data-action="time-minute"]')?.focus({ preventScroll: true });
        }
        break;
      }
      case 'time-minute': {
        if (!timeMinutes.includes(id)) break;
        if (modal?.kind === 'section' && modal.section === 6 && timeHours.includes(modal.hour)) {
          const field =
            modal.editView === 'delivery-time'
              ? 'deliveryTime'
              : modal.editView === 'pickup-time'
                ? 'pickupTime'
                : modal.timeField || 'pickupTime';
          change('schedule.' + field, modal.hour + ':' + id, modal.buffer);
          modal.scheduleEditingTime = ['pickup-time', 'delivery-time'].includes(modal.editView);
          replaceEditor(false);
          focusApply(di);
        } else if (!modal && ['pickup-time', 'delivery-time'].includes(flowView)) {
          const delivery = flowView === 'delivery-time',
            field = delivery ? 'deliveryTime' : 'pickupTime',
            key = delivery ? 'uiDeliveryHour' : 'uiPickupHour',
            hour = d[key] ?? d.schedule[field]?.slice(0, 2);
          if (timeHours.includes(hour)) {
            change('schedule.' + field, hour + ':' + id, d);
            delete d[key];
            goView(scheduleNext(d));
          }
        }
        break;
      }
      case 'month': {
        let [y, m] = b.dataset.month.split('-').map(Number);
        let dt = new Date(Date.UTC(y, m - 1 + Number(b.dataset.dir), 1));
        calMonths[b.dataset.field] = dt.toISOString().slice(0, 7);
        refresh();
        break;
      }
      case 'edit-section': {
        const section = Number(b.dataset.section);
        if (modal?.kind === 'section' && modal.section === 1 && section === 1) {
          editLocation = b.dataset.location || 'origin';
          replaceEditor(false);
          break;
        }
        if (section === 1) editLocation = b.dataset.location || 'origin';
        openModal({
          kind: 'section',
          section,
          editView: b.dataset.editView || '',
          buffer: D.clone(d),
          ...(section === 5 && b.dataset.extraTab === 'note' ? { extraTab: 'note' } : {}),
        });
        break;
      }
      case 'compare-change': {
        let buf = D.clone(d);
        D.setMove(buf, id);
        openModal({ kind: 'section', section: 0, buffer: buf });
        break;
      }
      case 'modal-apply':
        if (modalIssues(modal, a).length) {
          syncControls(di);
          break;
        }
        if (modal.kind === 'item') applyItems();
        else if (modal.kind === 'manual') applyManual();
        else if (modal.kind === 'direct') applyDirect();
        else if (modal.kind === 'section') applySection();
        break;
      case 'modal-cancel':
        cancelModal();
        break;
      case 'discard-modal':
        closeModal();
        break;
      case 'continue-modal':
        modal.cancelConfirm = false;
        replaceEditor(true);
        break;
    }
  } catch (err) {
    if (modal) failModal(err.message);
    else toast(err.message);
  }
});
dialog.addEventListener('cancel', (ev) => {
  ev.preventDefault();
  if (!closeSelect(true)) cancelModal();
});
dialog.addEventListener('click', (ev) => {
  if (ev.target === dialog) cancelModal();
});
window.addEventListener('popstate', () => {
  const state = history.state;
  if (modalPopPending) {
    if (!state?.saalguModal) finishModalHistory();
    return;
  }
  if (dialog.open && modal) {
    historyModal = false;
    cancelModal();
    if (dialog.open && !modalClosing) {
      history.pushState({ ...state, saalguModal: true }, '', location.href);
      historyModal = true;
    }
    return;
  }
  if (receipt) {
    historyIndex = 0;
    history.replaceState({ saalguFlow: true, view: 'quote', draftId: d.id, index: 0 }, '', '#quote');
    return;
  }
  if (state?.saalguFlow && state.draftId === d.id) {
    historyIndex = Number(state.index) || 0;
    const requested = state.view || location.hash.slice(1);
    const target = safeView(requested);
    goView(target, { fromHistory: true });
    if (target !== requested || state.saalguModal) writeHistory(target, true);
  } else {
    const target = state?.draftId && state.draftId !== d.id ? 'size' : safeView(location.hash.slice(1));
    historyIndex = 0;
    goView(target, { replace: true });
  }
});
initFlow();
