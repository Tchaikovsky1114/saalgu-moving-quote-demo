import { session } from '../session.mjs';
import { set, get } from '../ui.mjs';
import { focusCommitted, focusTarget } from '../focus.mjs';
import { di, main } from '../dom.mjs';
import { quickSection } from '../steps.mjs';
import { sectionEditIssues } from '../validation.mjs';
export function createFieldActions({
  renderModal,
  change,
  applySection,
  replaceEditor,
  advanceChoice,
  flushDraft,
  refresh,
  topQuestion,
  revealQuestion,
}) {
  return {
    choose({ button, target }) {
      let path = button.dataset.path,
        v = JSON.parse(button.dataset.value);
      if (target === session.editor) {
        set(target, path, v);
        if (path.endsWith('.spec')) set(target, path.replace(/spec$/, 'duplicateMode'), '');
        renderModal();
        focusCommitted(di, path, target);
      } else {
        if (!session.editor) {
          for (const el of (button.closest('.question-card') || main).querySelectorAll(
            '[data-action="choose"]',
          ))
            if (el.dataset.path === path) {
              el.classList.toggle('on', el === button);
              el.setAttribute('aria-pressed', String(el === button));
            }
        }
        if (target === session.draft && path === 'boxCount') session.draft.uiBoxEditing = true;
        change(path, v, target, !session.editor);
        if (
          quickSection(session.editor) &&
          !session.editor.cancelConfirm &&
          !sectionEditIssues(session.editor).length
        ) {
          applySection();
          return;
        }
        if (session.editor?.kind === 'section' && session.editor.section === 2 && path === 'contactSame') {
          replaceEditor(false);
          focusCommitted(di, path, target);
        } else if (
          session.editor?.kind === 'section' &&
          session.editor.section === 6 &&
          !session.editor.editView &&
          ['schedule.pickupDate', 'schedule.deliveryDate'].includes(path)
        ) {
          session.editor.scheduleEditingTime = true;
          session.editor.timeField = path === 'schedule.deliveryDate' ? 'deliveryTime' : 'pickupTime';
          session.editor.hour = target.schedule[session.editor.timeField]?.slice(0, 2) || '';
          replaceEditor(false);
          focusTarget(di.querySelector('[data-action=time-minute],[data-action=time-hour]'));
        } else if (session.editor || !advanceChoice(path)) {
          if (target === session.draft) flushDraft();
          refresh();
          focusCommitted(session.editor ? di : main, path, target);
        }
      }
    },
    delta({ button, target }) {
      const previous = topQuestion();
      let p = button.dataset.path,
        n = Number(get(target, p) || 0) + Number(button.dataset.delta);
      n = Math.min(Number(button.dataset.max), Math.max(Number(button.dataset.min), n));
      if (target === session.editor) set(target, p, n);
      else {
        if (target === session.draft && p === 'boxCount' && session.draft.currentStep === 4)
          session.draft.uiBoxEditing = true;
        change(p, n, target);
      }
      refresh();
      revealQuestion(previous);
    },
  };
}
