import { session, active } from './session.mjs';
import { di, main } from './dom.mjs';
import { modalIssues, cardIssues } from './validation.mjs';
import { extraInputState } from './extras.mjs';
import * as D from '../domain.mjs';
import { catalog } from './catalog.mjs';

function gate(button, issues, hint) {
  if (!button) return;
  const disabled = issues.length > 0;
  button.dataset.runtimeGate = 'true';
  if (button.disabled !== disabled) button.disabled = disabled;
  if (button.classList.contains('card-cta')) {
    const label = [
      button.querySelector('.inventory-cta-label')?.textContent || button.textContent,
      button.querySelector('.inventory-cta-price')?.getAttribute('aria-label'),
    ]
      .filter(Boolean)
      .join(' · ');
    const reason = disabled ? issues[0] : '';
    button.setAttribute('aria-label', reason ? label + ' · ' + reason : label);
    if (reason) button.title = reason;
    else button.removeAttribute('title');
  }
  if (hint) {
    // Reserve one small row; explain the next missing input rather than showing an error.
    const message = disabled ? issues[0] : '';
    if (hint.textContent !== message) {
      hint.textContent = message;
      hint.title = message;
    }
    hint.hidden = false;
    hint.classList.toggle('empty', !disabled);
    if (!hint.id)
      hint.id = 'gate-hint-' + (button.closest('dialog') ? 'dialog' : button.dataset.view || 'submit');
    if (disabled) button.setAttribute('aria-describedby', hint.id);
    else button.removeAttribute('aria-describedby');
  }
}
function syncControls(root = session.editor ? di : main) {
  // Work only on the visible surface; input events never trigger a whole-page validation/render.
  if (root === di && session.editor) {
    const action = di.querySelector(
      '.dialog-footer [data-action="modal-apply"],.dialog-footer [data-action="parse-direct"]',
    );
    if (action) {
      gate(
        action,
        modalIssues(session.editor, action.dataset.action),
        di.querySelector('.dialog-footer [data-gate-hint]'),
      );
      if (session.editor.kind === 'item') {
        const label =
          session.editor.rows.reduce((n, r) => n + Math.max(0, Number(r.quantity) || 0), 0) + '개 적용';
        if (action.textContent !== label) action.textContent = label;
      }
    }
    for (const b of di.querySelectorAll('[data-action="extra-add"]'))
      b.disabled = !extraInputState(di, b.dataset.kind, active()).valid;
  } else if (!session.receipt) {
    for (const button of main.querySelectorAll('[data-action="confirm-card"]'))
      gate(
        button,
        cardIssues(session.draft, button.dataset.view),
        button.closest('.inventory-completion')?.querySelector('.completion-hint') || null,
      );
    const submitButton = main.querySelector('[data-action="submit-quote"]');
    if (submitButton)
      gate(
        submitButton,
        session.busy ? ['저장 중'] : D.validateApplication(session.draft, catalog),
        submitButton.closest('.quote-application')?.querySelector('.quote-apply-hint') || null,
      );
    if (session.view === 'boxes' && !D.movingItems(session.draft).length) {
      for (const b of main.querySelectorAll('[data-action="choose"][data-path="boxCount"]'))
        if (JSON.parse(b.dataset.value) === 0) b.disabled = true;
    }
  }
}
function syncStepper(root, path, val) {
  const n = Number(val);
  for (const b of root.querySelectorAll('[data-action="delta"]'))
    if (b.dataset.path === path) {
      const disabled = Number(b.dataset.delta) < 0 ? n <= Number(b.dataset.min) : n >= Number(b.dataset.max);
      if (b.disabled !== disabled) b.disabled = disabled;
    }
}
export { syncControls, syncStepper };
