import { di, main } from './dom.mjs';
import * as D from '../domain.mjs';
import { get } from './ui.mjs';
import { session } from './session.mjs';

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
    const a = session.draft[v];
    if (!a.label) return focusTarget(q?.querySelector('[data-action=search-address]'), false);
    if (!a.detail) return focusBinding(main, v + '.detail');
    return nextAddressControl(main, v, session.draft, 'detail');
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

function contextOf(el) {
  return el.closest('#dialog') && session.editor
    ? session.editor.kind === 'section'
      ? session.editor.buffer
      : session.editor
    : session.draft;
}
export {
  focusView,
  focusBinding,
  focusNewEditor,
  contextOf,
  focusCommitted,
  nextInput,
  focusTarget,
  focusApply,
};
