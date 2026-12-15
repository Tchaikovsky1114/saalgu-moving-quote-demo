import { cleanupPhotos, showPhotos } from './photo-input.mjs';
import { session, methodGuideState } from './quote/session.mjs';
import {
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
} from './quote/steps.mjs';
import { main, $, di, dialog, aside } from './quote/dom.mjs';
import { safeView, writeHistory, legacyView, reviewNext } from './quote/navigation.mjs';
import { editSnapshot, changedEditKeys } from './quote/changes.mjs';
import { captureFlow, cancelFlowMotion, playFlow, patchMarkup } from './flow-motion.mjs';
import { persist, updateTarget, change, flushDraft, toast } from './quote/draft.mjs';
import { focusView, focusBinding, focusNewEditor } from './quote/focus.mjs';
import { summaryChanges, itemHighlightRows } from './quote/summary.mjs';
import {
  motionReduced,
  captureEditor,
  transitionEditor,
  newItemTarget,
  exposeItem,
  findTrigger,
  clearModalExit,
  rememberTrigger,
  modalMorph,
  clearNestedMotion,
  showModalExit,
} from './quote/motion.mjs';
import { mountPostcode, syncMaps } from './location-sdk.mjs';
import { cardIssues, sectionErrors, modalIssues } from './quote/validation.mjs';
import { syncControls } from './quote/controls.mjs';
import * as D from './domain.mjs';
import { inventoryNext } from './quote/inventory.mjs';
import { closeSelect } from './select-control.mjs';
import { card, icon, e, btn } from './quote/ui.mjs';
import { head } from './quote/basic.mjs';
import { errBlock, renderDialog } from './quote/dialog-view.mjs';
import { flowBody } from './quote/flow.mjs';
import { catalog } from './quote/catalog.mjs';
import { sendApplication, clearSubmittedDraft, canPersistInitialView } from './application.mjs';
import { createInventoryEditor } from './quote/inventory-editor.mjs';
import { bindInputs } from './quote/inputs.mjs';
import { createFieldActions } from './quote/actions/field.mjs';
import { createNavigationActions } from './quote/actions/navigation.mjs';
import { createAddressActions } from './quote/actions/address.mjs';
import { createInventoryActions } from './quote/actions/inventory.mjs';
import { createExtraActions } from './quote/actions/extra.mjs';
import { createScheduleActions } from './quote/actions/schedule.mjs';
import { createDialogActions } from './quote/actions/dialog.mjs';
history.scrollRestoration = 'manual';
cleanupPhotos(session.draft.items);
let scrollBefore = 0,
  focusBefore = null,
  historyModal = false;
let afterModal = null,
  modalClosing = false,
  modalTrigger = null,
  flowFrame = 0;

function setFlow(v) {
  session.view = v;
  session.draft.uiFlowView = v;
  session.draft.currentStep = flowStages[v];
  if (v === 'origin' || v === 'destination') {
    session.addressSide = v;
    session.draft.uiAddressSide = v;
  }
  main.dataset.view = v;
}

function scrollViewTop() {
  if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function goView(
  request,
  { replace = false, fromHistory = false, initial = false, unchecked = false, restoreScroll = null } = {},
) {
  if (session.modalPopPending && !fromHistory && !initial) {
    afterModal = () => goView(request, { replace, unchecked, restoreScroll });
    return;
  }
  const v = unchecked ? request : safeView(request);
  if (session.view === 'review' && v === 'inventory') returnReviewSnapshot = editSnapshot(session.draft);
  if (v === 'review' && returnReviewSnapshot) {
    queueEditChanges(returnReviewSnapshot, editSnapshot(session.draft), 'review');
    returnReviewSnapshot = null;
  }
  if (!initial && v === session.view && !fromHistory && !replace) {
    render();
    return;
  }
  if (flowFrame) {
    cancelAnimationFrame(flowFrame);
    flowFrame = 0;
    delete main.dataset.motionPending;
  }

  const addressTransition =
    v !== session.view &&
    (['origin', 'destination', 'route-review'].includes(v) ||
      ['origin', 'destination', 'route-review'].includes(session.view));
  const before = initial || addressTransition ? null : captureFlow(main);
  if (addressTransition) cancelFlowMotion();
  if (addressTransition && main.contains(document.activeElement)) document.activeElement.blur();
  setFlow(v);
  session.errors = [];
  if (!initial || canPersistInitialView()) persist();
  $('#toast').classList.remove('show');
  if (!fromHistory) {
    if (!replace) session.historyIndex++;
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
    if (session.view !== v) return;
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
  if (session.draft.currentStep === 2) session.draft.currentStep = 3;
  if (session.draft.currentStep === 5) session.draft.currentStep = 4;
  if (!route.includes(session.draft.currentStep)) session.draft.currentStep = 0;
  const hash = location.hash.slice(1),
    state = history.state;
  const requested = Object.hasOwn(flowStages, hash)
    ? hash
    : session.draft.uiFlowView || legacyView(session.draft.currentStep);
  // Previous versions and isolated inventory fixtures are migrated without losing fields.
  let v = !hash && !session.draft.uiFlowView ? requested : safeView(requested);
  // Resume previously saved basic answers at the first unanswered step, not on an already-selected card.
  if (v === session.draft.uiFlowView && ['size', 'move', 'storage-packing', 'packer'].includes(v))
    v = firstBasic(session.draft);
  if (state?.saalguFlow && state.draftId === session.draft.id) {
    session.historyIndex = Number(state.index) || 0;
    goView(v, { replace: true, initial: true, unchecked: true });
  } else {
    // A resumed/deep-linked draft gets working same-document Back entries too.
    const path = flowOrder(session.draft),
      last = path.indexOf(v),
      seed = last >= 0 ? path.slice(0, last + 1).filter((k) => k === v || safeView(k) === k) : ['size'];
    session.historyIndex = 0;
    writeHistory(seed[0] || v, true);
    for (const k of seed.slice(1)) {
      session.historyIndex++;
      writeHistory(k);
    }
    goView(v, { replace: true, initial: true, unchecked: true });
  }
}
function mountSearch(m) {
  const host = di.querySelector('#postcode-host');
  mountPostcode(host, (result) => {
    if (session.editor !== m || modalClosing) return;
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
let summaryHighlightTimer = 0,
  highlightOriginView = null,
  returnReviewSnapshot = null;
function queueEditChanges(before, after, view = session.view) {
  const changes = changedEditKeys(before, after);
  if (!changes.size) return;
  if (!summaryChanges.size) highlightOriginView = view;
  for (const key of changes) summaryChanges.add(key);
}
function revealSummaryChanges() {
  if (!summaryChanges.size || dialog.open || session.receipt || session.modalPopPending) return;
  // A route recheck is an intervening screen: preserve the feedback for the screen the user edited.
  if (
    (highlightOriginView === 'quote' && session.view !== 'quote') ||
    (session.view === 'route-review' &&
      session.draft.uiRouteReviewPending &&
      session.draft.uiAfterRouteView &&
      highlightOriginView !== session.view)
  )
    return;
  clearTimeout(summaryHighlightTimer);
  summaryHighlightTimer = setTimeout(
    () => {
      if (dialog.open || session.receipt || session.modalPopPending || !summaryChanges.size) return;
      if (
        (highlightOriginView === 'quote' && session.view !== 'quote') ||
        (session.view === 'route-review' &&
          session.draft.uiRouteReviewPending &&
          session.draft.uiAfterRouteView &&
          highlightOriginView !== session.view)
      )
        return;
      let rows = [];
      if (session.view === 'quote')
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
function afterBoxes() {
  if (session.draft.boxCount == null) session.draft.boxCount = 0;
  delete session.draft.uiBoxEditing;
  goView(hasJobs(session.draft) ? 'jobs' : 'extras');
}
function confirmCard(view = session.view) {
  if (view !== session.view) return;
  const issues = cardIssues(session.draft, view);
  if (issues.length) {
    syncControls();
    return;
  }
  if (view === 'origin') return goView('destination');
  if (view === 'destination') {
    session.draft.uiRouteReviewPending = true;
    session.draft.uiAfterRouteView = 'inventory';
    delete session.draft.uiRouteRecheck;
    delete session.draft.uiRouteReturnScroll;
    delete session.draft.uiRouteReturnTab;
    return goView('route-review');
  }
  if (view === 'route-review') {
    const recheck = !!session.draft.uiRouteRecheck,
      requested = session.draft.uiAfterRouteView || 'inventory',
      target =
        flowOrder(session.draft).includes(requested) && requested !== 'route-review'
          ? requested
          : 'inventory',
      restoreScroll = recheck ? 0 : null;
    if (recheck && target === 'inventory' && D.categories.includes(session.draft.uiRouteReturnTab))
      session.category = session.draft.uiRouteReturnTab;
    delete session.draft.uiAfterRouteView;
    delete session.draft.uiRouteRecheck;
    delete session.draft.uiRouteReturnScroll;
    delete session.draft.uiRouteReturnTab;
    session.draft.uiRouteReviewPending = false;
    summaryChanges.clear();
    highlightOriginView = null;
    return goView(target, { replace: recheck, unchecked: recheck, restoreScroll });
  }

  if (view === 'inventory') {
    const next = inventoryNext(session.draft);
    if (next.mode === 'blocked') return;
    if (next.mode === 'next') {
      session.category = next.category;
      refresh();
      const panel = main.querySelector('.inventory-catalog');
      panel?.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    return goView(returnReviewSnapshot ? 'review' : reviewNext(session.draft));
  }
  if (view === 'review') return goView(reviewNext(session.draft));
  if (view === 'boxes') return afterBoxes();
  if (view === 'jobs') return goView('extras');
  if (view === 'extras') return goView('pickup');
  if (view === 'pickup') return goView('pickup-time');
  if (view === 'pickup-time' || view === 'delivery-time') return goView(scheduleNext(session.draft));
  if (view === 'schedule-review') {
    session.draft.uiScheduleConfirmed = true;
    session.draft.revision++;
    persist();
    return goView(scheduleNext(session.draft));
  }
  if (view === 'contact' && session.draft.contactSame === false) return goView('site');
  if (view === 'contact' || view === 'site') return goView('quote');
}
function advanceChoice(path) {
  if (session.editor) return false;
  const v = session.view;
  if (
    (v === 'size' && path === 'sizeBand') ||
    (v === 'move' && path === 'moveType') ||
    (v === 'storage-packing' && path === 'storagePacking') ||
    (v === 'packer' && path === 'dedicatedPacker')
  ) {
    const order = flowOrder(session.draft),
      i = order.indexOf(v);
    goView(order[i + 1] || 'origin');
    return true;
  }
  if (v === 'review' && ['moveType', 'dedicatedPacker'].includes(path)) {
    render();
    return true;
  }
  if (v === 'boxes' && path === 'boxCount') return false;
  if (v === 'pickup' && path === 'schedule.pickupDate' && D.isDate(session.draft.schedule.pickupDate)) {
    session.draft.uiPickupHour = session.draft.schedule.pickupTime?.slice(0, 2) || '';
    goView('pickup-time');
    return true;
  }
  if (
    (v === 'pickup' || v === 'pickup-time') &&
    path === 'schedule.pickupTime' &&
    validPickupTime(session.draft)
  ) {
    goView(scheduleNext(session.draft));
    return true;
  }
  if (v === 'delivery' && path === 'schedule.deliveryDate') {
    session.draft.uiDeliveryHour = session.draft.schedule.deliveryTime?.slice(0, 2) || '';
    goView('delivery-time');
    return true;
  }
  if (v === 'ride' && path === 'rideAlong') {
    goView(scheduleNext(session.draft));
    return true;
  }
  if (v === 'contact' && path === 'contactSame') {
    goView(session.draft.contactSame === false ? 'site' : 'quote');
    return true;
  }
  return false;
}
function navigatePrev() {
  if (session.historyIndex > 0 && history.state?.saalguFlow) {
    history.back();
    return;
  }
  const order = flowOrder(session.draft),
    i = order.indexOf(session.view);
  if (i > 0) goView(order[i - 1], { replace: true });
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
    s = session.draft.currentStep,
    phase = phaseOf(s);
  main.dataset.stage = String(s);
  main.dataset.phase = String(phase);
  main.dataset.view = session.view;
  main.dataset.receipt = String(!!session.receipt);
  $('#progress').style.width = `${session.receipt ? 100 : (phase + 1) * 25}%`;
  $('#progress').setAttribute('aria-valuenow', String(session.receipt ? 100 : (phase + 1) * 25));
  $('#flow-back').hidden = !!session.receipt || session.view === 'size';
  const header = $('.topbar');
  header.dataset.view = session.receipt ? 'receipt' : session.view;
  $('#mobile-step-title').textContent = session.receipt
    ? '신청 완료'
    : session.view === 'route-review'
      ? '이동 경로 확인'
      : phases[phase];
  let body;
  const price = D.basePrice(session.draft);
  if (session.receipt) {
    body = card(
      `<div class="result-mark">${icon('check')}</div><h1>신청 내용을 저장했어요.</h1><span class="caption">접수번호</span><div class="receipt-id">${e(session.receipt.id)}</div><p class="caption">저장 시간: ${e(new Date(session.receipt.savedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }))}</p><a class="archive-link receipt-link" href="/archive">접수 보관함 보기 ›</a><div class="card-action">${btn('새 견적 작성', 'reset', 'primary block')}</div>`,
      'result-card',
    );
  } else {
    body = head(s) + errBlock() + flowBody(session.view, session.draft);
  }
  patchMarkup(main, body);
  showPhotos(main);
  patchMarkup(
    aside,
    session.receipt
      ? ''
      : `<div class="aside-card"><div class="aside-title">견적 진행 현황</div><div class="aside-steps">${phases.map((st, i) => `<div class="aside-step ${i === phase && !session.receipt ? 'current' : i < phase || session.receipt ? 'complete' : ''}"><span class="stepdot">${i < phase || session.receipt ? '✓' : i + 1}</span>${st}</div>`).join('')}</div><div class="aside-divider"></div><span class="caption">예시 견적</span><div class="aside-price">${price ? D.money(price) : '—'}</div></div>`,
  );
  syncControls(main);
  syncMaps(main);
  if (preserve && Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' });
}
function replaceEditor(preserve = false) {
  const before = captureEditor();
  renderModal(preserve);
  transitionEditor(before);
}
function restoreParent() {
  const child = session.editor,
    parent = child.parent;
  if (!parent) return;
  const before = captureEditor();
  session.editor = parent;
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
    ['inventory', 'review'].includes(session.view) &&
    !dialog.open &&
    !afterModal &&
    ['item', 'manual', 'direct', 'list', 'none'].includes(m.kind);
  if (session.modalPopPending && !immediateInventory) {
    const ref = rememberTrigger(trigger),
      view = session.view,
      prior = afterModal;
    afterModal = () => {
      prior?.();
      if (session.view !== view || dialog.open) return;
      modalTrigger = findTrigger(ref);
      openModal(m);
    };
    return;
  }
  m.trigger = rememberTrigger(trigger);
  m.errors = [];
  m.highlightBefore = editSnapshot(dialog.open ? m.target || m.buffer || session.draft : session.draft);
  if (dialog.open) {
    const before = captureEditor();
    m.parentScroll = di.querySelector('.dialog-scroll')?.scrollTop || 0;
    session.editor = m;
    renderModal(false);
    transitionEditor(before);
    focusNewEditor(m);
    return;
  }
  focusBefore = m.trigger;
  scrollBefore = window.scrollY;
  session.editor = m;
  for (const k of ['edit:origin', 'edit:destination', 'edit:origin:helper', 'edit:destination:helper'])
    methodGuideState.delete(k);
  dialog.dataset.backdrop = 'hidden';
  if (m.kind !== 'address-search') renderModal(false);
  dialog.showModal();
  document.body.style.overflow = 'hidden';
  if (m.kind === 'address-search') renderModal(false);
  if (!historyModal && !session.modalPopPending) {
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
  if (!session.modalPopPending) return;
  session.modalPopPending = false;
  historyUnwindEpoch++;
  const fn = afterModal;
  afterModal = null;
  fn?.();
  revealSummaryChanges();
  // A newly opened inventory editor did not need to wait for the old popstate.
  // Install its back-button entry only once the old entry is gone.
  if (dialog.open && session.editor && !historyModal && !session.modalPopPending) {
    history.pushState({ ...history.state, saalguModal: true }, '', location.href);
    historyModal = true;
  }
}
function unwindModalHistory(epoch, kind) {
  if (!session.modalPopPending || epoch !== historyUnwindEpoch) return;
  if (!history.state?.saalguModal) {
    finishModalHistory();
    return;
  }
  // Postcode iframe searches add joint history steps. Target the preceding
  // top-level entry so closing search does not leave a duplicate question.
  const nav = window.navigation;
  const previous =
    kind === 'address-search' && nav?.currentEntry && nav.traverseTo
      ? nav.entries()[nav.currentEntry.index - 1]
      : null;
  if (previous?.sameDocument && previous.url === location.href) {
    nav.traverseTo(previous.key).finished.catch(() => {
      if (session.modalPopPending && epoch === historyUnwindEpoch && history.state?.saalguModal)
        history.back();
    });
  } else history.back();
  setTimeout(() => {
    if (!session.modalPopPending || epoch !== historyUnwindEpoch) return;
    if (history.state?.saalguModal) writeHistory(session.view, true);
    finishModalHistory();
  }, 3200);
}
function closeModal({ routeRecheck = false } = {}) {
  closeSelect(false);
  if (!session.editor || modalClosing) return;
  if (session.editor.parent) {
    restoreParent();
    return;
  }
  modalClosing = true;
  clearNestedMotion();
  // Render the committed row and counts under the still-open dialog so the return target is final.
  const child = session.editor;
  if (!routeRecheck) {
    queueEditChanges(child.highlightBefore, editSnapshot(session.draft));
    render();
    window.scrollTo({ top: scrollBefore, behavior: 'instant' });
  }
  const row = newItemTarget(main, child.returnItemId);
  if (row && session.view === 'inventory') exposeItem(row, main);
  const returnScroll = window.scrollY,
    returnRef = row && session.view === 'inventory' ? rememberTrigger(row) : focusBefore;
  // Clone only the visible surface for exit motion. Closing native dialog synchronously
  // releases the browser's inert top layer even if an animation is interrupted.
  try {
    showModalExit();
  } catch {
    clearModalExit();
  }
  session.modalAnimation?.cancel();
  session.modalAnimation = null;
  session.editor = null;
  dialog.close();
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
      session.modalPopPending = true;
      afterModal = () => {
        history.replaceState(
          {
            ...history.state,
            saalguFlow: true,
            view: 'route-review',
            draftId: session.draft.id,
            index: session.historyIndex,
            saalguModal: false,
          },
          '',
          '#route-review',
        );
        syncControls(main);
      };
      goView('route-review', { fromHistory: true, unchecked: true });
      unwindModalHistory(++historyUnwindEpoch, child.kind);
    } else goView('route-review', { replace: true, unchecked: true });
    return;
  }
  window.scrollTo({ top: returnScroll, behavior: 'instant' });
  if (!child.returnFocusPath || !focusBinding(main, child.returnFocusPath))
    findTrigger(returnRef)?.focus({ preventScroll: true });
  if (historyModal) {
    historyModal = false;
    session.modalPopPending = true;
    unwindModalHistory(++historyUnwindEpoch, child.kind);
  } else if (!session.modalPopPending) {
    const fn = afterModal;
    afterModal = null;
    fn?.();
    revealSummaryChanges();
  }
}
function cancelModal() {
  if (!session.editor || modalClosing) return;
  if (session.editor.parent) {
    restoreParent();
    return;
  }
  if (
    session.editor.kind === 'section' &&
    JSON.stringify(session.editor.buffer) !== JSON.stringify(session.draft) &&
    !session.editor.cancelConfirm
  ) {
    session.editor.cancelConfirm = true;
    replaceEditor(true);
    return;
  }
  closeModal();
}

function finishChild() {
  if (session.editor.parent) restoreParent();
  else closeModal();
}
function failModal(msg) {
  session.editor.errors = Array.isArray(msg) ? msg : [msg];
  renderModal();
  di.querySelector('.dialog-scroll').scrollTop = 0;
}

async function submit() {
  if (session.busy) return;
  const errs = D.validateApplication(session.draft, catalog);
  if (errs.length) {
    const bad = [0, 1, 2, 3, 4, 5, 6].find((s) => sectionErrors(session.draft, s).length);
    if (bad !== undefined) go(bad === 2 ? 7 : bad === 5 ? 4 : bad);
    session.errors = errs;
    render(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  session.busy = true;
  main.inert = true;
  try {
    render();
    session.receipt = await sendApplication(session.draft);
    if (clearSubmittedDraft()) cleanupPhotos(session.draft.items, true);
    session.errors = [];
    render(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (err) {
    session.errors = [String(err.message || err) + ' 입력 내용은 유지했어요. 다시 시도할 수 있어요.'];
    render(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  } finally {
    session.busy = false;
    main.inert = false;
    render();
  }
}
function afterModalClosed(fn) {
  if (session.modalPopPending || modalClosing) afterModal = fn;
  else fn();
}
function startNewQuote() {
  const restart = () => {
    summaryChanges.clear();
    clearTimeout(summaryHighlightTimer);
    highlightOriginView = null;
    returnReviewSnapshot = null;
    session.receipt = null;
    session.addressSide = 'origin';
    session.category = 'large_appliance';
    session.errors = [];
    cleanupPhotos(session.draft.items, true);
    session.draft = D.blank();
    persist();
    session.historyIndex = 0;
    goView('size', { replace: true, unchecked: true });
  };
  if (dialog.open) {
    closeModal();
    afterModalClosed(restart);
  } else restart();
}
function applySection() {
  const m = session.editor,
    buf = m.buffer,
    err = modalIssues(m, 'modal-apply');
  if (err.length) {
    syncControls(di);
    return;
  }
  const current = session.view,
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
    flowOrder(session.draft).indexOf(current) > flowOrder(session.draft).indexOf('route-review') &&
    routeIdentity(session.draft) !== routeIdentity(buf);
  if (recheck) {
    buf.uiRouteReviewPending = true;
    buf.uiAfterRouteView = current;
    buf.uiRouteRecheck = true;
    buf.uiRouteReturnScroll = 0;
    buf.uiRouteReturnTab = session.category;
  }
  if (
    section === 6 &&
    session.draft.moveType === 'storage' &&
    session.draft.uiScheduleConfirmed &&
    completeStorageSchedule(buf) &&
    flowOrder(session.draft).indexOf(current) > flowOrder(session.draft).indexOf('schedule-review')
  )
    buf.uiScheduleConfirmed = true;
  buf.currentStep = session.draft.currentStep;
  session.draft = buf;
  session.draft.revision++;
  persist();
  closeModal({ routeRecheck: recheck });
  if (recheck) return;

  afterModalClosed(() => {
    if (section === 0 && basicViews.includes(current)) {
      goView(firstBasic(session.draft));
      return;
    }
    if (current === 'extras' && section === 5) {
      confirmCard('extras');
      return;
    }
    if (section === 2 && ['contact', 'site'].includes(current)) {
      goView(session.draft.contactSame === false && !contactReady(session.draft) ? 'site' : 'quote');
      return;
    }
    if (
      section === 6 &&
      ['pickup', 'pickup-time', 'delivery', 'delivery-time', 'schedule-review', 'ride'].includes(current)
    ) {
      goView(scheduleNext(session.draft));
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

function topQuestion() {
  return (session.editor?.kind === 'section' ? di : main).querySelector('.question-card')?.className || '';
}
function revealQuestion(previous) {
  if (session.editor && session.editor.kind !== 'section') return;
  const root = session.editor?.kind === 'section' ? di : main,
    question = root.querySelector('.question-card');
  if (!question || question.className === previous) return;
  if (session.editor?.kind === 'section') di.querySelector('.dialog-scroll').scrollTop = 0;
  else window.scrollTo({ top: 0, behavior: 'instant' });
  question.setAttribute('tabindex', '-1');
  question.focus({ preventScroll: true });
}
function refresh() {
  session.editor ? renderModal() : render();
}

const {
  jumpInventoryCheck,
  inventoryTarget,
  commitInventory,
  adjustCatalogQuantity,
  adjustReviewQuantity,
  openItem,
  openManual,
  applyItems,
  applyManual,
  parseDirect,
  applyDirect,
  listQuantity,
} = createInventoryEditor({ refresh, failModal, openModal, finishChild, replaceEditor });
const { refreshAddress } = bindInputs({ renderModal, advanceChoice, refresh });
const actions = {
  ...createFieldActions({
    renderModal,
    change,
    applySection,
    replaceEditor,
    advanceChoice,
    flushDraft,
    refresh,
    topQuestion,
    revealQuestion,
  }),
  ...createNavigationActions({ confirmCard, submit, navigatePrev, startNewQuote, openModal }),
  ...createAddressActions({ refresh, openModal, updateTarget, refreshAddress }),
  ...createInventoryActions({
    refresh,
    jumpInventoryCheck,
    adjustCatalogQuantity,
    adjustReviewQuantity,
    openItem,
    openManual,
    openModal,
    parseDirect,
    listQuantity,
    commitInventory,
    finishChild,
    renderModal,
    goView,
    inventoryTarget,
    go,
  }),
  ...createExtraActions({ renderModal, commitInventory, inventoryTarget, toast, refresh }),
  ...createScheduleActions({ replaceEditor, goView, renderModal, persist, render, change, refresh }),
  ...createDialogActions({
    replaceEditor,
    openModal,
    applyItems,
    applyManual,
    applyDirect,
    applySection,
    cancelModal,
    closeModal,
  }),
};
document.addEventListener('click', async (ev) => {
  let button = ev.target.closest('[data-action]');
  if (!button || button.disabled || modalClosing || button.closest('.modal-exit-ghost,.editor-motion-ghost'))
    return;
  if (!dialog.open) clearModalExit();
  modalTrigger = button;
  let action = button.dataset.action,
    draft = session.editor?.kind === 'section' ? session.editor.buffer : session.draft;
  const target =
    button.closest('#dialog') && session.editor
      ? session.editor.kind === 'section'
        ? session.editor.buffer
        : session.editor
      : session.draft;
  const id = button.dataset.id;
  try {
    if (Object.hasOwn(actions, action)) await actions[action]({ button, id, draft, target, action });
  } catch (err) {
    if (session.editor) failModal(err.message);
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
  if (session.modalPopPending) {
    if (!state?.saalguModal) finishModalHistory();
    return;
  }
  if (dialog.open && session.editor) {
    historyModal = false;
    cancelModal();
    if (dialog.open && !modalClosing) {
      history.pushState({ ...state, saalguModal: true }, '', location.href);
      historyModal = true;
    }
    return;
  }
  if (session.receipt) {
    session.historyIndex = 0;
    history.replaceState(
      { saalguFlow: true, view: 'quote', draftId: session.draft.id, index: 0 },
      '',
      '#quote',
    );
    return;
  }
  if (state?.saalguFlow && state.draftId === session.draft.id) {
    session.historyIndex = Number(state.index) || 0;
    const requested = state.view || location.hash.slice(1);
    const target = safeView(requested);
    goView(target, { fromHistory: true });
    if (target !== requested || state.saalguModal) writeHistory(target, true);
  } else {
    const target =
      state?.draftId && state.draftId !== session.draft.id ? 'size' : safeView(location.hash.slice(1));
    session.historyIndex = 0;
    goView(target, { replace: true });
  }
});
initFlow();
function renderModal(preserve = true) {
  renderDialog(mountSearch, preserve);
}
