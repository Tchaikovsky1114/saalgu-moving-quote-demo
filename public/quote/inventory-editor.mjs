import * as D from '../domain.mjs';
import { session } from './session.mjs';
import { di, main, dialog } from './dom.mjs';
import * as I from '../inventory-state.mjs';
import { toast, updateTarget } from './draft.mjs';
import { findBase } from './inventory.mjs';
import { rowToItem, initialRow, manualRow, itemPlan, manualError, manualToItem } from './items.mjs';
import { syncControls } from './controls.mjs';
import { catalog } from './catalog.mjs';
export function createInventoryEditor({ refresh, failModal, openModal, finishChild, replaceEditor }) {
  function jumpInventoryCheck(key, category) {
    if (!D.categories.includes(category)) return;
    session.category = category;
    refresh();
    const root = session.editor ? di : main;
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
    return session.editor?.kind === 'section'
      ? session.editor.buffer
      : session.editor?.target || session.draft;
  }
  function commitInventory(target, command, { renderNow = true } = {}) {
    const result = I.mutateInventory(target, command);
    if (result.reason) {
      if (session.editor) failModal(result.reason);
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
    let target =
      session.editor?.kind === 'section'
        ? session.editor.buffer
        : session.editor?.kind === 'list'
          ? session.editor.target
          : session.draft;
    const existing = D.movingItems(target).filter((i) => i.baseId === bid && (!editId || i.id === editId));
    const rows = existing.length ? existing.map((i) => initialRow(b, i)) : [initialRow(b)];
    const parent = dialog.open ? session.editor : null;
    openModal({
      kind: 'item',
      target,
      parent,
      baseId: bid,
      rows,
      editId,
      excluded: existing.map((i) => i.id),
    });
  }
  function openManual(i = null) {
    let target =
      session.editor?.kind === 'section'
        ? session.editor.buffer
        : session.editor?.kind === 'list'
          ? session.editor.target
          : session.draft;
    openModal({
      kind: 'manual',
      target,
      parent: dialog.open ? session.editor : null,
      row: manualRow(i),
      editId: i?.id,
    });
  }
  function applyItems() {
    const m = session.editor,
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
    if (session.editor.photoBusy) return;
    const m = session.editor,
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
    let m = session.editor;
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
    const m = session.editor,
      plan = itemPlan(m, true);
    if (plan.issues.length) {
      syncControls(di);
      return;
    }
    m.returnItemId = [...plan.rows].reverse().find((i) => !i.baseId)?.id;
    if (commitInventory(m.target, { type: 'replace', rows: plan.rows }, { renderNow: false }).changed)
      finishChild();
  }
  function listQuantity(id, delta) {
    const m = session.editor;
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
  return {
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
  };
}
