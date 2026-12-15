import { session } from '../session.mjs';
export function createNavigationActions({ confirmCard, submit, navigatePrev, startNewQuote, openModal }) {
  return {
    'confirm-card'({ button }) {
      confirmCard(button.dataset.view);
    },
    async 'submit-quote'() {
      await submit();
    },
    prev() {
      navigatePrev();
    },
    reset({ button }) {
      if (session.busy) return;
      if (session.receipt && !button.closest('header')) startNewQuote();
      else openModal({ kind: 'reset', hasDraft: !session.receipt && !!session.draft.sizeBand });
    },
    'reset-confirm'() {
      startNewQuote();
    },
  };
}
