// Select-only combobox. The hidden form control is a data bridge, never a native popup.
const escapeHTML = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const svg = (path) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  path +
  '"/></svg>';
let active = null,
  frame = 0,
  serial = 0;
export function selectMarkup(label, path, value, options) {
  const entries = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const current = entries.find((o) => String(o.value) === String(value)) || entries[0];
  const display = current?.label || '선택';
  return (
    '<div class="field custom-select" data-select-field><span>' +
    escapeHTML(label) +
    '</span>' +
    '<button type="button" class="input custom-select-trigger" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-label="' +
    escapeHTML(label + ': ' + display) +
    '" data-select-trigger>' +
    '<span class="custom-select-value' +
    (!current?.value ? ' placeholder' : '') +
    '">' +
    escapeHTML(display) +
    '</span>' +
    svg('m6 9 6 6 6-6') +
    '</button>' +
    '<select hidden aria-hidden="true" tabindex="-1" class="custom-select-native" data-bind="' +
    escapeHTML(path) +
    '" data-render="true">' +
    entries
      .map(
        (o) =>
          '<option value="' +
          escapeHTML(o.value) +
          '"' +
          (String(current?.value) === String(o.value) ? ' selected' : '') +
          (o.disabled ? ' disabled' : '') +
          '>' +
          escapeHTML(o.label) +
          '</option>',
      )
      .join('') +
    '</select></div>'
  );
}
function schedulePosition() {
  if (!active || frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    position();
  });
}
function position() {
  const a = active;
  if (!a) return false;
  if (!a.trigger.isConnected || !a.menu.isConnected || (a.dialog && !a.dialog.open)) {
    closeSelect(false);
    return false;
  }
  const r = a.trigger.getBoundingClientRect(),
    v = window.visualViewport;
  const vw = v?.width || innerWidth,
    vh = v?.height || innerHeight,
    left = v?.offsetLeft || 0,
    top = v?.offsetTop || 0;
  const db = a.dialog?.getBoundingClientRect();
  const bar = a.dialog ? null : document.querySelector('.topbar')?.getBoundingClientRect();
  const footer = a.dialog ? null : document.querySelector('#footer:not([hidden])')?.getBoundingClientRect();
  const safeTop = Math.max(top + 8, (db?.top ?? bar?.bottom ?? top) + 6),
    safeBottom = Math.min(top + vh - 8, (db?.bottom ?? footer?.top ?? top + vh) - 6);
  if (r.bottom < safeTop || r.top > safeBottom) {
    closeSelect(false);
    return false;
  }
  const margin = 6,
    below = safeBottom - r.bottom - margin,
    above = r.top - safeTop - margin;
  const wanted = Math.min(320, a.menu.scrollHeight + 2),
    openUp = below < wanted && above > below;
  let space = Math.max(0, openUp ? above : below);
  const width = Math.min(Math.max(r.width, 152), vw - 20),
    x = Math.max(left + 10, Math.min(r.left, left + vw - 10 - width));
  // Extremely short viewports still get a scrollable, fully reachable list.
  const fallback = space < 84;
  const height = Math.min(wanted, fallback ? Math.max(44, safeBottom - safeTop) : space);
  const y = fallback ? safeTop : openUp ? r.top - margin - height : r.bottom + margin;
  a.menu.style.width = width + 'px';
  a.menu.style.maxHeight = height + 'px';
  a.menu.style.left = x + 'px';
  a.menu.style.top = y + 'px';
  a.menu.dataset.side = openUp ? 'top' : 'bottom';
  return true;
}
function highlight(index, scroll = true) {
  const a = active;
  if (!a) return;
  const nodes = a.items;
  index = Math.max(0, Math.min(index, nodes.length - 1));
  if (nodes[index]?.getAttribute('aria-disabled') === 'true') return;
  a.index = index;
  for (let i = 0; i < nodes.length; i++) nodes[i].classList.toggle('active', i === index);
  const node = nodes[index];
  if (!node) return;
  a.trigger.setAttribute('aria-activedescendant', node.id);
  if (scroll) {
    const r = node.getBoundingClientRect(),
      m = a.menu.getBoundingClientRect();
    if (r.top < m.top + 5) a.menu.scrollTop += r.top - m.top - 5;
    else if (r.bottom > m.bottom - 5) a.menu.scrollTop += r.bottom - m.bottom + 5;
  }
}
function move(direction, edge = false) {
  const a = active;
  if (!a) return;
  let i = edge ? (direction > 0 ? 0 : a.items.length - 1) : a.index + direction;
  for (; i >= 0 && i < a.items.length; i += direction) {
    if (a.items[i].getAttribute('aria-disabled') !== 'true') {
      highlight(i);
      break;
    }
  }
}
export function closeSelect(restoreFocus = false) {
  const a = active;
  if (!a) return false;
  active = null;
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  a.trigger.setAttribute('aria-expanded', 'false');
  a.trigger.removeAttribute('aria-controls');
  a.trigger.removeAttribute('aria-activedescendant');
  if (a.popover)
    try {
      a.menu.hidePopover();
    } catch {}
  a.menu.remove();
  if (restoreFocus && a.trigger.isConnected) a.trigger.focus({ preventScroll: true });
  return true;
}
function choose(index) {
  const a = active;
  if (!a || a.items[index]?.getAttribute('aria-disabled') === 'true') return;
  const option = a.native.options[Number(a.items[index]?.dataset.nativeIndex)];
  if (!option) return;
  const changed = a.native.value !== option.value;
  closeSelect(true);
  if (changed) {
    a.native.value = option.value;
    a.native.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
function open(trigger, edge = 0) {
  if (active?.trigger === trigger) {
    closeSelect(true);
    return;
  }
  closeSelect(false);
  const native = trigger.closest('[data-select-field]')?.querySelector('select');
  if (!native || native.disabled || !native.options.length) return;
  const dialog = trigger.closest('dialog[open]'),
    menu = document.createElement('div');
  menu.className = 'custom-select-menu';
  menu.id = 'select-list-' + ++serial;
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', trigger.getAttribute('aria-label') || '선택 옵션');
  menu.dataset.selectMenu = '';
  menu.style.visibility = 'hidden';
  menu.style.width = trigger.getBoundingClientRect().width + 'px';
  const items = [...native.options]
    .map((o, i) => ({ o, i }))
    .filter(({ o }) => o.value !== '')
    .map(({ o, i }, index) => {
      const item = document.createElement('div');
      item.id = menu.id + '-' + i;
      item.className = 'custom-select-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(o.selected));
      item.dataset.value = o.value;
      item.dataset.index = String(index);
      item.dataset.nativeIndex = String(i);
      if (o.disabled) item.setAttribute('aria-disabled', 'true');
      const label = document.createElement('span');
      label.textContent = o.textContent;
      item.append(label);
      const check = document.createElement('span');
      check.className = 'custom-select-check';
      check.innerHTML = svg('m5 12 4 4L19 6');
      item.append(check);
      menu.append(item);
      return item;
    });
  trigger.focus({ preventScroll: true });
  (dialog || document.body).append(menu);
  let popover = false;
  if (typeof menu.showPopover === 'function') {
    try {
      menu.setAttribute('popover', 'manual');
      menu.showPopover();
      popover = true;
    } catch {
      menu.removeAttribute('popover');
    }
  }
  active = {
    trigger,
    native,
    menu,
    items,
    dialog,
    popover,
    index: Math.max(
      0,
      items.findIndex((i) => i.getAttribute('aria-selected') === 'true'),
    ),
    search: '',
    searchAt: 0,
  };
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', menu.id);
  menu.addEventListener('pointermove', (e) => {
    const option = e.target.closest('[role="option"]');
    if (e.pointerType === 'mouse' && option) highlight(Number(option.dataset.index), false);
  });
  // The combobox owns focus via aria-activedescendant. Touching a non-focusable
  // option inside a native modal otherwise focuses the dialog before click,
  // causing our outside-focus handler to remove the option before selection.
  // Keep pointer focus on the trigger; touch-action:pan-y still permits scroll.
  menu.addEventListener('pointerdown', (e) => e.preventDefault());
  menu.addEventListener('mousedown', (e) => e.preventDefault());
  menu.addEventListener('click', (e) => {
    const option = e.target.closest('[role="option"]');
    if (option) {
      e.stopPropagation();
      choose(Number(option.dataset.index));
    }
  });
  if (!position()) return;
  menu.style.visibility = '';
  if (edge) move(edge, true);
  else highlight(active.index);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    menu.animate?.(
      [
        { opacity: 0, transform: 'translateY(' + (menu.dataset.side === 'top' ? 4 : -4) + 'px) scale(.985)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ],
      { duration: 150, easing: 'cubic-bezier(.22,.75,.25,1)' },
    );
}
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-select-trigger]');
  if (trigger) {
    e.preventDefault();
    open(trigger);
  }
});
document.addEventListener(
  'pointerdown',
  (e) => {
    if (active && !active.trigger.contains(e.target) && !active.menu.contains(e.target)) closeSelect(false);
  },
  true,
);
document.addEventListener(
  'focusin',
  (e) => {
    if (active && !active.trigger.contains(e.target) && !active.menu.contains(e.target)) closeSelect(false);
  },
  true,
);
document.addEventListener(
  'keydown',
  (e) => {
    const trigger = e.target.closest('[data-select-trigger]');
    if (!trigger || e.isComposing) return;
    const a = active?.trigger === trigger ? active : null,
      k = e.key;
    if (!a) {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Spacebar'].includes(k)) {
        e.preventDefault();
        open(trigger, k === 'Home' ? 1 : k === 'End' ? -1 : 0);
      }
      return;
    }
    if (k === 'Tab') {
      closeSelect(false);
      return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeSelect(true);
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Spacebar'].includes(k)) {
      e.preventDefault();
      if (k === 'Enter' || k === ' ' || k === 'Spacebar') choose(a.index);
      else if (k === 'Home') move(1, true);
      else if (k === 'End') move(-1, true);
      else move(k === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (k.length === 1 && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const now = performance.now();
      a.search = (now - a.searchAt < 700 ? a.search : '') + k.toLocaleLowerCase();
      a.searchAt = now;
      const i = a.items.findIndex(
        (n) =>
          n.getAttribute('aria-disabled') !== 'true' &&
          n.firstElementChild.textContent.toLocaleLowerCase().startsWith(a.search),
      );
      if (i >= 0) highlight(i);
    }
  },
  true,
);
document.addEventListener(
  'scroll',
  (e) => {
    if (active && !active.menu.contains(e.target)) schedulePosition();
  },
  true,
);
window.addEventListener('resize', schedulePosition);
window.visualViewport?.addEventListener('resize', schedulePosition);
window.visualViewport?.addEventListener('scroll', schedulePosition);
// The flow controller closes selection on genuine navigation; a delayed modal popstate must not close a new editor.
