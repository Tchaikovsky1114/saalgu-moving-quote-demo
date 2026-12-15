import { floorHint, addressCard, dismissMethodTooltips, positionMethodTooltip } from './address.mjs';
import { contextOf, focusCommitted, nextInput } from './focus.mjs';
import * as D from '../domain.mjs';
import { session, active } from './session.mjs';
import { findBase } from './inventory.mjs';
import { initialRow, manualRow } from './items.mjs';
import { set, flowCard, addCardAction } from './ui.mjs';
import { change, flushDraft } from './draft.mjs';
import { syncControls, syncStepper } from './controls.mjs';
import { di, main, aside } from './dom.mjs';
import { closeSelect } from '../select-control.mjs';
import { patchElementMarkup } from '../flow-motion.mjs';
import { savePhoto } from '../photo-input.mjs';
import { motionReduced } from './motion.mjs';
export function bindInputs({ renderModal, advanceChoice, refresh }) {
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
    if (
      obj === session.editor &&
      session.editor.kind === 'direct' &&
      /^candidates\.\d+\.baseId$/.test(path)
    ) {
      const i = Number(path.split('.')[1]),
        c = session.editor.candidates[i],
        b = findBase(v);
      c.row = b
        ? { ...initialRow(b), quantity: c.row.quantity, source: 'text', originalText: c.originalText }
        : { ...manualRow(null, c.name), quantity: c.row.quantity, originalText: c.originalText };
      renderModal();
      return;
    }
    if (obj === session.draft && path === 'boxCount' && session.draft.currentStep === 4)
      session.draft.uiBoxEditing = true;
    if (obj === session.editor) {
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
      if (rerender && obj === session.draft) flushDraft();
      if (rerender && locationMatch[2] === 'floorKind') focusCommitted(session.editor ? di : main, path, obj);
      return;
    }
    if (path === 'note') {
      const root = session.editor ? di : main,
        count = root.querySelector('#note-count');
      if (count) count.textContent = v.length + ' / 1000';
      const badge = root.querySelector('[data-action=extra-tab][data-id=note] .extra-value');
      if (badge) {
        badge.hidden = !v.trim();
        badge.textContent = v.trim() ? '입력됨' : '';
      }
    }
    if (el.dataset.num === 'true') syncStepper(session.editor ? di : main, path, v);
    if (rerender) {
      if (!session.editor && advanceChoice(path)) return;
      if (obj === session.draft) flushDraft();
      refresh();
      if (el.tagName === 'SELECT') focusCommitted(session.editor ? di : main, path, obj);
    } else syncControls();
  }
  function refreshAddress(k) {
    closeSelect(false);
    const root = session.editor ? di : main,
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
      session.editor
        ? html
        : flowCard(addCardAction(html, k, k === 'origin' ? '출발지 저장' : '도착지 저장'), k),
    );
    if (!session.editor) {
      const price = D.basePrice(session.draft);
      const ap = aside.querySelector('.aside-price');
      if (ap) ap.textContent = price ? D.money(price) : '—';
    }
    syncControls(root);
  }
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('.address-search-field input[readonly]');
    if (el) el.nextElementSibling?.click();
  });
  const pointerModality = () => {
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
      m = session.editor;
    if (m?.kind !== 'manual' || m.photoBusy || !input.matches('#photo-camera,#photo-library')) return;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    m.photoBusy = true;
    renderModal();
    let error = '';
    try {
      const id = await savePhoto(file, m.target.items, m.editId);
      if (session.editor === m) m.row.photoId = id;
    } catch (err) {
      error = err.message || '사진을 저장하지 못했어요.';
    } finally {
      m.photoBusy = false;
      if (session.editor === m) {
        renderModal();
        if (error) di.querySelector('#photo-error').textContent = error;
      }
    }
  });
  di.addEventListener('click', (ev) => {
    if (
      ev.target.closest('#photo-remove') &&
      session.editor?.kind === 'manual' &&
      !session.editor.photoBusy
    ) {
      delete session.editor.row.photoId;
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
      if (session.view === 'route-review' && records.some((r) => r.target.matches?.('.route-host')))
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
    const floor = sc ? sc.getBoundingClientRect().bottom : innerHeight;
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
  return { refreshAddress };
}
