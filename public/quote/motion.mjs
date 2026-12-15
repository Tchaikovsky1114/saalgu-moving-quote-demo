import { di, dialog } from './dom.mjs';
import { session } from './session.mjs';
import { cloneVisual } from '../flow-motion.mjs';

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
  session.modalAnimation?.cancel();
  session.modalAnimation = null;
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
  session.modalAnimation = a;
  const settle = () => {
    if (session.modalAnimation !== a) return;
    session.modalAnimation = null;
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
  if (
    session.editor?.kind === 'address-search' ||
    (session.editor?.kind === 'section' && session.editor.section === 1)
  ) {
    session.modalAnimation?.cancel();
    session.modalAnimation = null;
    delete dialog.dataset.motion;
    return null;
  }
  if (session.modalAnimation) {
    session.modalAnimation.cancel();
    session.modalAnimation = null;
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
      : innerHeight;
  if (r.top < top + 6 || r.bottom > bottom - 6)
    scroll.scrollBy({ top: r.top - top - 6, behavior: 'instant' });
}
export {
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
};
