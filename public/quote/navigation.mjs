import { reviewFlags } from './inventory.mjs';
import {
  boxIssues,
  firstBasic,
  scheduleNext,
  contactReady,
  flowStages,
  flowOrder,
  validPickupTime,
  validDeliveryDate,
  validDeliveryTime,
} from './steps.mjs';
import { session } from './session.mjs';
import { addressIssues } from './address.mjs';
import * as D from '../domain.mjs';
import { sectionErrors } from './validation.mjs';

function reviewNext(x) {
  const p = reviewFlags(x);
  if (p.conflict || p.packer || p.missing) return 'review';
  if (boxIssues(x).length || x.uiBoxEditing) return 'boxes';
  return p.jobs ? 'jobs' : 'extras';
}
function legacyView(step) {
  return step === 0
    ? firstBasic(session.draft)
    : step === 1
      ? session.addressSide
      : step === 3
        ? 'inventory'
        : step === 4 || step === 5
          ? reviewNext(session.draft)
          : step === 6
            ? scheduleNext(session.draft)
            : contactReady(session.draft)
              ? 'quote'
              : 'contact';
}
function safeView(v) {
  if (!Object.hasOwn(flowStages, v)) return legacyView(session.draft.currentStep);
  const order = flowOrder(session.draft);
  if (!order.includes(v)) return firstBasic(session.draft);
  const i = order.indexOf(v),
    before = (k) => i > order.indexOf(k) && order.includes(k);
  if (before('size') && !session.draft.sizeBand) return 'size';
  if (before('move') && !session.draft.moveType) return 'move';
  if (before('storage-packing') && !session.draft.storagePacking) return 'storage-packing';
  if (before('packer') && session.draft.dedicatedPacker === null) return 'packer';
  if (before('origin') && addressIssues(session.draft, 'origin').length) return 'origin';
  if (
    before('destination') &&
    (addressIssues(session.draft, 'destination').length || D.addressPairIssue(session.draft))
  )
    return 'destination';
  if (before('route-review') && session.draft.uiRouteReviewPending) return 'route-review';
  if (before('review')) {
    const p = reviewFlags(session.draft);
    if (p.conflict || p.packer || p.missing) return 'review';
  }
  if (before('boxes') && boxIssues(session.draft).length) return 'boxes';
  if (before('extras') && sectionErrors(session.draft, 5).length) return 'extras';
  if (
    before('pickup') &&
    (!D.isDate(session.draft.schedule.pickupDate) || session.draft.schedule.pickupDate < D.localDate())
  )
    return 'pickup';
  if (before('pickup-time') && !validPickupTime(session.draft)) return 'pickup-time';
  if (before('delivery') && !validDeliveryDate(session.draft)) return 'delivery';
  if (before('delivery-time') && !validDeliveryTime(session.draft)) return 'delivery-time';
  if (before('schedule-review') && !session.draft.uiScheduleConfirmed) return 'schedule-review';
  if (before('ride') && typeof session.draft.rideAlong !== 'boolean') return 'ride';
  if (v === 'site' && session.draft.contactSame !== false) return 'contact';
  if (v === 'quote' && !contactReady(session.draft))
    return session.draft.contactSame === false ? 'site' : 'contact';
  return v;
}
function writeHistory(v, replace = false) {
  const state = { saalguFlow: true, view: v, draftId: session.draft.id, index: session.historyIndex };
  history[replace ? 'replaceState' : 'pushState'](state, '', '#' + v);
}
export { safeView, writeHistory, legacyView, reviewNext };
