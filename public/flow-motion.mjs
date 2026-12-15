// Keyed, linear reconciliation; SDK-owned DOM is opaque. Preserve focused input, selection and scroll.
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function key(n) {
  if (n.nodeType !== 1) return '';
  const d = n.dataset;
  if (d.flowKey) return 'flow:' + d.flowKey;
  if (n.id) return 'id:' + n.id;
  if (d.itemId) return 'item:' + d.itemId;
  if (d.reviewId) return 'review:' + d.reviewId;
  if (d.baseId) return 'base:' + d.baseId;
  if (d.checkItem) return 'check:' + d.checkItem;
  if (d.bind) return 'bind:' + d.bind;
  if (d.action)
    return [
      'action',
      d.action,
      d.id,
      d.path,
      d.value,
      d.delta,
      d.location,
      d.section,
      d.editView,
      d.timeField,
      d.op,
      d.kind,
      d.index,
      d.field,
      d.dir,
    ].join(':');
  if (n.classList.contains('editor-line'))
    return 'editor:' + (n.querySelector('[data-bind]')?.dataset.bind?.split('.').slice(0, 2).join('.') || '');
  if (n.classList.contains('field'))
    return (
      'field:' +
      (n.querySelector('[data-bind]')?.dataset.bind || n.querySelector('input,select,textarea')?.id || '')
    );
  return '';
}
const type = (n) => (n.nodeType === 1 ? n.tagName : String(n.nodeType));
const bucket = (n, k) => type(n) + '|' + k;
function patch(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  if (
    ((a.classList?.contains('completed-question') && b.classList?.contains('completed-question')) ||
      a.namespaceURI === 'http://www.w3.org/2000/svg') &&
    a.isEqualNode(b)
  )
    return;
  if (b.hasAttribute('data-external')) {
    for (const attr of b.attributes)
      if (a.getAttribute(attr.name) !== attr.value) a.setAttribute(attr.name, attr.value);
    return;
  }
  if (a.hasAttribute('data-gate-hint') && b.hasAttribute('data-gate-hint')) return;
  const preserveOpen = a.tagName === 'DETAILS' && a.open;
  const gate =
    a.tagName === 'BUTTON' &&
    a.hasAttribute('data-runtime-gate') &&
    a.dataset.action === b.dataset.action &&
    a.dataset.view === b.dataset.view;
  const runtimeAttr = (name) => gate && ['disabled', 'data-runtime-gate', 'aria-describedby'].includes(name);
  for (const attr of [...a.attributes])
    if (!b.hasAttribute(attr.name) && !runtimeAttr(attr.name) && !(attr.name === 'open' && preserveOpen))
      a.removeAttribute(attr.name);
  for (const attr of b.attributes)
    if (!runtimeAttr(attr.name) && a.getAttribute(attr.name) !== attr.value)
      a.setAttribute(attr.name, attr.value);
  if (a instanceof HTMLInputElement) {
    if (a.type === 'checkbox' || a.type === 'radio') {
      if (a.checked !== b.checked) a.checked = b.checked;
    }
    if (!a.hasAttribute('data-unbound-input') && a.value !== b.value && document.activeElement !== a)
      a.value = b.value;
    return;
  }
  if (a instanceof HTMLTextAreaElement) {
    if (a.value !== b.value && document.activeElement !== a) a.value = b.value;
    return;
  }
  patchChildren(a, b);
  if (a instanceof HTMLSelectElement && a.value !== b.value) a.value = b.value;
}
function patchChildren(root, source) {
  const previous = [...root.childNodes],
    incoming = [...source.childNodes];
  // Most component subtrees retain their structure. Don't allocate maps/sets in
  // those hot paths, or reconcile the large static SVG/control subtree twice.
  if (!previous.length) {
    for (const n of incoming) root.appendChild(n.cloneNode(true));
    return;
  }
  if (!incoming.length) {
    root.replaceChildren();
    return;
  }
  const oldKeys = previous.map(key),
    newKeys = incoming.map(key);
  if (
    previous.length === incoming.length &&
    previous.every((n, i) => type(n) === type(incoming[i]) && oldKeys[i] === newKeys[i])
  ) {
    for (let i = 0; i < incoming.length; i++) patch(previous[i], incoming[i]);
    return;
  }
  if (previous.length <= 8 && incoming.length <= 8) {
    const used = new Set();
    let at = root.firstChild;
    for (let i = 0; i < incoming.length; i++) {
      const n = incoming[i],
        k = newKeys[i];
      let j = !k ? previous.indexOf(at) : -1;
      if (j < 0 || used.has(j) || type(previous[j]) !== type(n) || oldKeys[j] !== k)
        j = previous.findIndex((old, j) => !used.has(j) && type(old) === type(n) && oldKeys[j] === k);
      if (j >= 0) {
        const old = previous[j];
        used.add(j);
        if (old !== at) root.insertBefore(old, at);
        patch(old, n);
        at = old.nextSibling;
      } else {
        const clone = n.cloneNode(true);
        root.insertBefore(clone, at);
        at = clone.nextSibling;
      }
    }
    previous.forEach((n, i) => {
      if (!used.has(i)) n.remove();
    });
    return;
  }
  const used = new Set(),
    groups = new Map(),
    keys = new Map(),
    original = new Set(previous);
  previous.forEach((n, i) => {
    const k = oldKeys[i],
      b = bucket(n, k);
    keys.set(n, k);
    let g = groups.get(b);
    if (!g) {
      g = { nodes: [], cursor: 0 };
      groups.set(b, g);
    }
    g.nodes.push(n);
  });
  let at = root.firstChild;
  for (let i = 0; i < incoming.length; i++) {
    const n = incoming[i],
      k = newKeys[i],
      b = bucket(n, k);
    let old = null;
    if (!k && at && original.has(at) && !used.has(at) && type(at) === type(n) && keys.get(at) === '')
      old = at;
    else {
      const g = groups.get(b);
      if (g) {
        while (g.cursor < g.nodes.length && used.has(g.nodes[g.cursor])) g.cursor++;
        old = g.nodes[g.cursor++] || null;
      }
    }
    if (old) {
      used.add(old);
      if (old !== at) root.insertBefore(old, at);
      patch(old, n);
      at = old.nextSibling;
    } else {
      const clone = n.cloneNode(true);
      root.insertBefore(clone, at);
      at = clone.nextSibling;
    }
  }
  for (const n of previous) if (!used.has(n)) n.remove();
}
const rendered = new WeakMap();
const template = document.createElement('template');
export function patchMarkup(root, html) {
  // Avoid parsing markup or walking unchanged trees on a repeated render.
  if (rendered.get(root) === html && (!html || root.hasChildNodes())) return;
  template.innerHTML = html;
  patchChildren(root, template.content);
  template.replaceChildren();
  rendered.set(root, html);
}
export function patchElementMarkup(element, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const next = tpl.content.firstElementChild;
  if (!next || next.tagName !== element.tagName) return;
  patch(element, next);
  for (let n = element; n; n = n.parentElement) rendered.delete(n);
}
// Never clone thousands of tile/iframe nodes only to discard them.
export function cloneVisual(node) {
  if (node.nodeType !== 1) return node.cloneNode(true);
  const excluded = new Set(node.querySelectorAll('[data-external],iframe,video,canvas'));
  if (node.matches('[data-external],iframe,video,canvas')) return node.cloneNode(false);
  if (!excluded.size) return node.cloneNode(true);
  const path = new Set();
  for (const el of excluded)
    for (let p = el.parentNode; p; p = p.parentNode) {
      path.add(p);
      if (p === node) break;
    }
  function copy(n) {
    if (excluded.has(n)) return n.cloneNode(false);
    if (!path.has(n)) return n.cloneNode(true);
    const c = n.cloneNode(false);
    for (const child of n.childNodes) c.appendChild(copy(child));
    return c;
  }
  return copy(node);
}
const activeAnimations = new Set(),
  ghosts = new Set();
function animate(node, frames, opts) {
  if (!node.animate || reduced()) return;
  const a = node.animate(frames, { duration: 220, easing: 'cubic-bezier(.22,.8,.25,1)', ...opts });
  activeAnimations.add(a);
  a.finished.catch(() => {}).finally(() => activeAnimations.delete(a));
  return a;
}
export function cancelFlowMotion() {
  for (const a of activeAnimations) a.cancel();
  activeAnimations.clear();
  for (const ghost of ghosts) ghost.remove();
  ghosts.clear();
}
export function captureFlow(root) {
  cancelFlowMotion();
  const entries = new Map();
  if (reduced()) return entries;
  const nodes = [...root.querySelectorAll(':scope > [data-flow-key]')],
    topbar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  // Read all geometry first; only one visible active card needs a visual clone.
  for (const node of nodes) {
    const rect = node.getBoundingClientRect(),
      active = node.classList.contains('question-card');
    entries.set(node.dataset.flowKey, {
      rect,
      active,
      html: active && rect.bottom > topbar && rect.top < innerHeight ? cloneVisual(node) : null,
    });
  }
  return entries;
}
export function playFlow(root, before) {
  if (reduced() || !before?.size) return;
  const topbar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  const frames = [...root.querySelectorAll(':scope > [data-flow-key]')].map((node) => ({
    node,
    old: before.get(node.dataset.flowKey),
    now: node.getBoundingClientRect(),
    isActive: node.classList.contains('question-card'),
  }));
  // Batch geometry reads above, then only compositor-friendly transforms and opacity.
  for (const { node, old, now, isActive } of frames) {
    if (!old) {
      if (isActive)
        animate(node, [
          { opacity: 0, transform: 'translateY(-12px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ]);
      continue;
    }
    const dy = old.rect.top - now.top,
      dx = old.rect.left - now.left;
    if (old.active && !isActive && old.html && old.rect.bottom > topbar && old.rect.top < innerHeight) {
      const ghost = old.html;
      ghost.classList.add('flow-motion-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id');
      Object.assign(ghost.style, {
        position: 'fixed',
        left: old.rect.left + 'px',
        top: old.rect.top + 'px',
        width: old.rect.width + 'px',
        height: old.rect.height + 'px',
        margin: '0',
        overflow: 'hidden',
        zIndex: '8',
        pointerEvents: 'none',
        transformOrigin: 'top left',
      });
      document.body.append(ghost);
      ghosts.add(ghost);
      const shrink = Math.max(0.08, now.height / Math.max(1, old.rect.height));
      const a = animate(
        ghost,
        [
          { transform: 'translate(0,0) scaleY(1)', opacity: 0.9 },
          { transform: 'translate(' + -dx + 'px,' + -dy + 'px) scaleY(' + shrink + ')', opacity: 0 },
        ],
        { duration: 210 },
      );
      const remove = () => {
        ghost.remove();
        ghosts.delete(ghost);
      };
      if (a) a.finished.catch(() => {}).finally(remove);
      else remove();
      animate(node, [
        { transform: 'translateY(' + Math.max(-100, Math.min(100, dy)) + 'px)', opacity: 0.2 },
        { transform: 'translateY(0)', opacity: 1 },
      ]);
    } else if (isActive && !old.active) {
      animate(node, [
        { opacity: 0.5, transform: 'translateY(' + Math.min(40, Math.max(-24, dy)) + 'px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ]);
    } else if (
      Math.abs(dy) > 2 &&
      Math.abs(dy) < innerHeight &&
      now.bottom > topbar &&
      now.top < innerHeight
    ) {
      animate(node, [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(0,0)' }]);
    }
  }
}
