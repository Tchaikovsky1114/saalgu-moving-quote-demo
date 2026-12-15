import { session } from '../session.mjs';
import { di, main, dialog } from '../dom.mjs';
import { modalIssues } from '../validation.mjs';
import { syncControls } from '../controls.mjs';
import * as D from '../../domain.mjs';
import { initialRow } from '../items.mjs';
import { findBase } from '../inventory.mjs';
export function createInventoryActions({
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
}) {
  return {
    tab({ id }) {
      if (session.category === id) return;
      session.category = id;
      refresh();
      const root = session.editor ? di : main,
        toolbar = root.querySelector('#catalog-controls'),
        heading = root.querySelector('#catalog-results');
      if (toolbar && heading) {
        const delta = heading.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom;
        if (delta < -3) {
          const sc = session.editor ? di.querySelector('.dialog-scroll') : window;
          sc.scrollBy({ top: delta - 5, behavior: 'instant' });
        }
      }
    },
    'inventory-check'({ button, id }) {
      jumpInventoryCheck(id, button.dataset.category);
    },
    'catalog-qty'({ button, id }) {
      adjustCatalogQuantity(id, Number(button.dataset.delta));
    },
    'review-qty'({ button }) {
      adjustReviewQuantity(JSON.parse(button.dataset.ids), Number(button.dataset.delta));
    },
    'open-item'({ id }) {
      openItem(id);
    },
    'edit-item'({ id }) {
      let target =
        session.editor?.kind === 'section'
          ? session.editor.buffer
          : session.editor?.kind === 'list'
            ? session.editor.target
            : session.draft;
      let i = target.items.find((r) => r.id === id);
      if (i?.baseId) openItem(i.baseId, id);
      else if (i) openManual(i);
    },
    'open-manual'() {
      openManual();
    },
    'open-direct'({ draft }) {
      openModal({
        kind: 'direct',
        parent: dialog.open ? session.editor : null,
        target: draft,
        text: '',
        candidates: null,
      });
    },
    'parse-direct'({ action }) {
      if (!modalIssues(session.editor, action).length) parseDirect();
      else syncControls(di);
    },
    'open-list'({ draft }) {
      openModal({ kind: 'list', parent: dialog.open ? session.editor : null, target: draft });
    },
    'edit-review-group'({ button, id, draft }) {
      const ids = JSON.parse(button.dataset.ids || '[]').filter((id) =>
        D.movingItems(draft).some((i) => i.id === id),
      );
      if (ids.length)
        openModal({
          kind: 'list',
          parent: dialog.open ? session.editor : null,
          target: draft,
          groupIds: ids,
        });
    },
    'summary-qty'({ button, id }) {
      listQuantity(id, Number(button.dataset.delta));
    },
    'summary-delete'({ id }) {
      const m = session.editor;
      if (m?.kind === 'list' && D.movingItems(m.target).some((i) => i.id === id))
        openModal({ kind: 'delete', parent: m, target: m.target, itemId: id });
    },
    'delete-confirm'() {
      const m = session.editor;
      if (m?.kind !== 'delete') return;
      if (commitInventory(m.target, { type: 'remove', ids: [m.itemId] }, { renderNow: false }).changed)
        finishChild();
    },
    'add-editor-row'() {
      session.editor.rows.push(initialRow(findBase(session.editor.baseId)));
      renderModal(false);
    },
    'remove-editor-row'({ button }) {
      session.editor.rows.splice(Number(button.dataset.index), 1);
      renderModal();
    },
    'delete-base'() {
      let m = session.editor;
      if (commitInventory(m.target, { type: 'remove', ids: m.excluded }, { renderNow: false }).changed)
        finishChild();
    },
    'delete-manual'() {
      let m = session.editor;
      if (commitInventory(m.target, { type: 'remove', ids: [m.editId] }, { renderNow: false }).changed)
        finishChild();
    },
    'review-category-add'({ id }) {
      if (!D.categories.includes(id)) return;
      session.category = id;
      if (session.editor?.kind === 'section') {
        session.editor.section = 3;
        renderModal(false);
      } else goView('inventory');
    },
    'review-none'({ id }) {
      const target = inventoryTarget(),
        result = commitInventory(target, { type: 'category-none', category: id });
      if (result.needsConfirmation)
        openModal({ kind: 'none', parent: dialog.open ? session.editor : null, target, category: id });
    },
    'category-none'(event) {
      return this['review-none'](event);
    },
    'none-confirm'() {
      const m = session.editor;
      if (
        commitInventory(
          m.target,
          { type: 'category-none', category: m.category, force: true },
          { renderNow: false },
        ).changed
      )
        finishChild();
    },
    omit({ id }) {
      commitInventory(inventoryTarget(), { type: 'omit', baseId: id });
    },
    operation({ button, id }) {
      commitInventory(inventoryTarget(), { type: 'operation', id, operation: button.dataset.op });
    },
    'back-inventory'() {
      if (session.editor?.kind === 'section') {
        session.editor.section = 3;
        renderModal(false);
      } else go(3);
    },
  };
}
