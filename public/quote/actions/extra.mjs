import { session } from '../session.mjs';
import { extraContexts } from '../extras.mjs';
import { di, main } from '../dom.mjs';
import * as D from '../../domain.mjs';
import { manualToItem, manualRow } from '../items.mjs';
export function createExtraActions({ renderModal, commitInventory, inventoryTarget, toast, refresh }) {
  return {
    'extra-tab'({ id }) {
      if (
        session.editor?.kind === 'section' &&
        session.editor.section === 5 &&
        extraContexts.some(([k]) => k === id)
      ) {
        session.editor.extraTab = session.editor.extraTab === id ? '' : id;
        renderModal(true);
      }
    },
    'extra-moving-toggle'() {
      if (session.editor?.kind === 'section' && session.editor.section === 5) {
        session.editor.extraMovingOpen = !session.editor.extraMovingOpen;
        renderModal(true);
      }
    },
    dispose({ id }) {
      commitInventory(inventoryTarget(), { type: 'dispose', id });
    },
    restore({ id }) {
      commitInventory(inventoryTarget(), { type: 'restore', id });
    },
    'remove-extra'({ id }) {
      commitInventory(inventoryTarget(), { type: 'remove', ids: [id] });
    },
    'extra-add'({ button, draft }) {
      let kind = button.dataset.kind,
        root = button.closest('#dialog') ? di : main,
        n = root.querySelector('#extra-' + kind).value.trim(),
        q = Number(root.querySelector('#extra-qty-' + kind).value);
      if (!n || n.length > 100 || !Number.isInteger(q) || q < 1 || q > 999)
        return toast('물품명과 1~999개 수량을 입력해 주세요.');
      if (draft.items.length >= D.maxRows) return toast('짐 목록 최대 행 수에 도달했어요.');
      if (
        commitInventory(
          draft,
          {
            type: 'replace',
            rows: [manualToItem({ ...manualRow(null, n), quantity: q, unknown: true }, kind)],
          },
          { renderNow: false },
        ).changed
      ) {
        root.querySelector('#extra-' + kind).value = '';
        root.querySelector('#extra-qty-' + kind).value = '1';
        refresh();
      }
    },
  };
}
