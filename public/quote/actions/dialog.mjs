import { session } from '../session.mjs';
import * as D from '../../domain.mjs';
import { modalIssues } from '../validation.mjs';
import { syncControls } from '../controls.mjs';
import { di } from '../dom.mjs';
export function createDialogActions({
  replaceEditor,
  openModal,
  applyItems,
  applyManual,
  applyDirect,
  applySection,
  cancelModal,
  closeModal,
}) {
  return {
    'edit-section'({ button }) {
      const section = Number(button.dataset.section);
      if (session.editor?.kind === 'section' && session.editor.section === 1 && section === 1) {
        session.editLocation = button.dataset.location || 'origin';
        replaceEditor(false);
        return;
      }
      if (section === 1) session.editLocation = button.dataset.location || 'origin';
      openModal({
        kind: 'section',
        section,
        editView: button.dataset.editView || '',
        buffer: D.clone(session.draft),
        ...(section === 5 && button.dataset.extraTab === 'note' ? { extraTab: 'note' } : {}),
      });
    },
    'compare-change'({ id }) {
      let buf = D.clone(session.draft);
      D.setMove(buf, id);
      openModal({ kind: 'section', section: 0, buffer: buf });
    },
    'modal-apply'({ action }) {
      if (modalIssues(session.editor, action).length) {
        syncControls(di);
        return;
      }
      if (session.editor.kind === 'item') applyItems();
      else if (session.editor.kind === 'manual') applyManual();
      else if (session.editor.kind === 'direct') applyDirect();
      else if (session.editor.kind === 'section') applySection();
    },
    'modal-cancel'() {
      cancelModal();
    },
    'discard-modal'() {
      closeModal();
    },
    'continue-modal'() {
      session.editor.cancelConfirm = false;
      replaceEditor(true);
    },
  };
}
