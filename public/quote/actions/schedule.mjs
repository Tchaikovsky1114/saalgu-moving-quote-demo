import { session } from '../session.mjs';
import * as D from '../../domain.mjs';
import { timeHours, timeMinutes, calMonths } from '../calendar.mjs';
import { di, main } from '../dom.mjs';
import { focusApply } from '../focus.mjs';
import { scheduleNext } from '../steps.mjs';
export function createScheduleActions({
  replaceEditor,
  goView,
  renderModal,
  persist,
  render,
  change,
  refresh,
}) {
  return {
    'open-time'({ button, draft }) {
      if (session.editor?.kind === 'section' && session.editor.section === 6) {
        session.editor.timeField =
          button.dataset.timeField === 'deliveryTime' ? 'deliveryTime' : 'pickupTime';
        session.editor.scheduleEditingTime = true;
        session.editor.hour = draft.schedule[session.editor.timeField]?.slice(0, 2) || '';
        replaceEditor(false);
      } else if (!session.editor && D.isDate(session.draft.schedule.pickupDate)) {
        goView('pickup-time');
      }
    },
    'time-hour-change'() {
      if (session.editor?.kind === 'section' && session.editor.section === 6) {
        session.editor.hour = '';
        renderModal(false);
      } else if (['pickup-time', 'delivery-time'].includes(session.view)) {
        session.draft[session.view === 'delivery-time' ? 'uiDeliveryHour' : 'uiPickupHour'] = '';
        persist();
        render(false);
      }
    },
    'time-hour'({ id }) {
      if (!timeHours.includes(id)) return;
      if (session.editor?.kind === 'section' && session.editor.section === 6) {
        session.editor.hour = id;
        renderModal(false);
        di.querySelector('[data-action="time-minute"]')?.focus({ preventScroll: true });
      } else if (!session.editor && ['pickup-time', 'delivery-time'].includes(session.view)) {
        session.draft[session.view === 'delivery-time' ? 'uiDeliveryHour' : 'uiPickupHour'] = id;
        persist();
        render(false);
        window.scrollTo({ top: 0, behavior: 'instant' });
        main.querySelector('[data-action="time-minute"]')?.focus({ preventScroll: true });
      }
    },
    'time-minute'({ id }) {
      if (!timeMinutes.includes(id)) return;
      if (
        session.editor?.kind === 'section' &&
        session.editor.section === 6 &&
        timeHours.includes(session.editor.hour)
      ) {
        const field =
          session.editor.editView === 'delivery-time'
            ? 'deliveryTime'
            : session.editor.editView === 'pickup-time'
              ? 'pickupTime'
              : session.editor.timeField || 'pickupTime';
        change('schedule.' + field, session.editor.hour + ':' + id, session.editor.buffer);
        session.editor.scheduleEditingTime = ['pickup-time', 'delivery-time'].includes(
          session.editor.editView,
        );
        replaceEditor(false);
        focusApply(di);
      } else if (!session.editor && ['pickup-time', 'delivery-time'].includes(session.view)) {
        const delivery = session.view === 'delivery-time',
          field = delivery ? 'deliveryTime' : 'pickupTime',
          key = delivery ? 'uiDeliveryHour' : 'uiPickupHour',
          hour = session.draft[key] ?? session.draft.schedule[field]?.slice(0, 2);
        if (timeHours.includes(hour)) {
          change('schedule.' + field, hour + ':' + id, session.draft);
          delete session.draft[key];
          goView(scheduleNext(session.draft));
        }
      }
    },
    month({ button }) {
      let [y, m] = button.dataset.month.split('-').map(Number);
      let dt = new Date(Date.UTC(y, m - 1 + Number(button.dataset.dir), 1));
      calMonths[button.dataset.field] = dt.toISOString().slice(0, 7);
      refresh();
    },
  };
}
