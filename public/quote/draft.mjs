import { session, active } from './session.mjs';
import * as D from '../domain.mjs';
import { saveDraft } from '../application.mjs';
import { $ } from './dom.mjs';
import { get, set } from './ui.mjs';
import { updateAddressField } from './address.mjs';
let toastTimer;
let persistTimer = 0,
  persistDirty = false,
  enrichedItems = null,
  itemsDirty = true;
function persist(defer = false) {
  if (session.receipt) return;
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
  if (!persistDirty || session.receipt) return;
  persistDirty = false;
  try {
    if (itemsDirty || enrichedItems !== session.draft.items) {
      D.enrich(session.draft);
      enrichedItems = session.draft.items;
      itemsDirty = false;
    } else {
      session.draft.boxPackingBy = D.boxPacking(session.draft);
      if (!session.draft.quote) session.draft.quote = { mode: 'demo', currency: 'KRW' };
      session.draft.quote.revision = session.draft.revision;
    }
    saveDraft(session.draft);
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
  if (obj === session.draft) {
    session.draft.revision++;
    persist(defer);
  }
}
function updateTarget(obj) {
  if (obj === session.draft) {
    itemsDirty = true;
    session.draft.revision++;
    persist();
  } else D.enrich(obj);
}
export { change, persist, flushDraft, updateTarget, toast };
