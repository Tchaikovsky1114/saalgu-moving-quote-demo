import * as D from '../domain.mjs';
import { e, icon, card, actionMarkup, question, choice, completedQuestion } from './ui.mjs';
import { validDeliveryDate } from './steps.mjs';
import { session } from './session.mjs';

let calMonths = { pickupDate: '', deliveryDate: '' };
function cal(x, field) {
  const selected = x.schedule[field],
    today = D.localDate(),
    min =
      field === 'deliveryDate' && D.isDate(x.schedule.pickupDate)
        ? D.dayAdd(x.schedule.pickupDate, 1)
        : today;
  let ym = calMonths[field] || selected?.slice(0, 7) || min.slice(0, 7);
  if (ym < min.slice(0, 7)) ym = min.slice(0, 7);
  let [y, m] = ym.split('-').map(Number),
    start = new Date(Date.UTC(y, m - 1, 1)),
    days = new Date(Date.UTC(y, m, 0)).getUTCDate(),
    cells = Array(start.getUTCDay()).fill('<span></span>'),
    priceAt = D.priceCalculator(x);
  for (let day = 1; day <= days; day++) {
    let date = `${ym}-${String(day).padStart(2, '0')}`,
      disabled = date < min;
    let p = field === 'deliveryDate' ? priceAt(x.schedule.pickupDate, date) : priceAt(date);
    cells.push(
      `<button type="button" class="cal-day ${date === selected ? 'on' : ''} ` +
        `${!disabled && new Date(date + 'T00:00:00Z').getUTCDay() > 0 && new Date(date + 'T00:00:00Z').getUTCDay() < 6 ? 'best' : ''}" data-action="choose" data-path="schedule.` +
        `${field}" data-value="${e(JSON.stringify(date))}" aria-label="${date}${p && !disabled ? ' 예시 ' + D.money(p) : ''}" aria-pressed="` +
        `${date === selected}" ${disabled ? 'disabled' : ''}><span>${day}</span>` +
        `${!disabled && p ? `<span class="cal-price">${(p / 10000).toFixed(1)}만</span>` : ''}</button>`,
    );
  }
  return (
    `<div class="cal"><div class="cal-header"><button class="icon-btn" data-action="month" data-field="` +
    `${field}" data-dir="-1" data-month="${ym}" aria-label="이전 달" ${ym <= min.slice(0, 7) ? 'disabled' : ''}>` +
    `${icon('left')}</button><span>${y}년 ${m}월</span><button class="icon-btn" data-action="month" data-field="` +
    `${field}" data-dir="1" data-month="${ym}" aria-label="다음 달">${icon('chevron')}</button></div>` +
    `<div class="cal-grid">${['일', '월', '화', '수', '목', '금', '토'].map((w) => `<div class="weekday">${w}</div>`).join('')}` +
    `${cells.join('')}</div><div class="cal-caption"><span>예시 견적 (만원)</span>` +
    `<span class="green">평일 요금</span></div></div>${selected ? `<div class="cal-summary"><strong>${D.dateLabel(selected)}</strong><span class="orange">선택됨</span></div>` : ''}`
  );
}
const timeHours = Array.from({ length: 15 }, (_, i) => String(i + 6).padStart(2, '0'));
const timeMinutes = Array.from({ length: 6 }, (_, i) => String(i * 10).padStart(2, '0'));
function timeTrigger(x, field = 'pickupTime') {
  return (
    `<button type="button" class="time-trigger" data-action="open-time" data-time-field="` +
    `${field}" aria-label="${field === 'deliveryTime' ? '도착 시간' : x.moveType === 'storage' ? '출발 시간' : '이사 시작 시간'} ` +
    `${x.schedule[field] ? D.timeLabel(x.schedule[field]) : '선택'}"><span>${x.schedule[field] ? e(D.timeLabel(x.schedule[field])) : '시간 선택'}</span>` +
    `${icon('chevron')}</button>`
  );
}
function timeEditor(m, inline = false) {
  const selected = m.target.schedule[m.field || 'pickupTime'],
    hour = m.hour || '';
  const hours = `<div class="time-hours" role="group" aria-label="시간대 선택">${timeHours.map((h) => `<button type="button" class="time-choice ${hour === h ? 'on' : ''}" data-action="time-hour" data-id="${h}" aria-pressed="${hour === h}">${h}시</button>`).join('')}</div>`;
  const minutes =
    `<div class="time-minute-panel"><div class="time-minutes" role="group" aria-label="시간 선택">` +
    `${timeMinutes
      .map(
        (v) =>
          `<button type="button" class="time-choice ${selected === hour + ':' + v ? 'on' : ''}" data-action="time-minute" data-id="` +
          `${v}" aria-pressed="${selected === hour + ':' + v}" aria-label="${hour}시 ` +
          `${v}분">${hour}:${v}</button>`,
      )
      .join('')}</div>` +
    `<button type="button" class="time-selected-hour" data-action="time-hour-change">시간 변경</button></div>`;
  return `<div class="time-editor ${inline ? 'inline-time-editor' : ''}">${hour ? minutes : hours}</div>`;
}
function inlineTimeQuestion(x, hour, field = 'pickupTime') {
  const destination = field === 'deliveryTime',
    title = destination ? '도착 시간' : x.moveType === 'storage' ? '출발 시간' : '이사 시작 시간',
    date = x.schedule[destination ? 'deliveryDate' : 'pickupDate'];
  return card(
    `<div class="schedule-role"><h2>${title}</h2><span class="schedule-date-context">${e(D.dateLabel(date))}</span></div>${timeEditor({ target: x, hour, field }, true)}`,
    'question-card ' + (destination ? 'q-delivery-time' : 'q-pickup-time') + ' schedule-time-question',
  );
}
// One itinerary surface; separate dates and times remain individually editable.
function scheduleSummary(x, { confirm = false, partial = false } = {}) {
  const row = (key, label, context, date, time, dateView, timeView) => {
    if (!D.isDate(date)) return '';
    const edit = (v, val, aria) =>
      `<button type="button" class="schedule-edit" data-action="edit-section" data-section="6" data-edit-view="${v}" aria-label="${aria} 수정"><strong>${e(val)}</strong>${icon('chevron')}</button>`;
    return (
      `<div class="schedule-leg ${key}"><div class="schedule-leg-title"><i></i>` +
      `<strong>${label}</strong><span>${context}</span></div><div class="schedule-leg-values">` +
      `${edit(dateView, D.dateLabel(date), label)}${D.validScheduleTime(time) ? edit(timeView, D.timeLabel(time), label + ' 시간') : ''}</div></div>`
    );
  };
  const full = validDeliveryDate(x) && !partial;
  const legs =
    row(
      'origin',
      '출발일',
      '보관 시작',
      x.schedule.pickupDate,
      x.schedule.pickupTime,
      'pickup',
      'pickup-time',
    ) +
    (full
      ? row(
          'destination',
          '도착일',
          '보관 종료',
          x.schedule.deliveryDate,
          x.schedule.deliveryTime,
          'delivery',
          'delivery-time',
        )
      : '');
  return (
    `<section class="card schedule-summary ${confirm ? 'question-card q-schedule-review' : 'completed-question'}" data-flow-key="` +
    `${confirm ? 'q-schedule-review' : 'q-schedule'}"><h2>${confirm ? '보관이사 일정 확인' : '보관이사 일정'}</h2>` +
    `${legs}${full ? `<div class="schedule-duration"><span>보관 기간</span><strong>${D.dayDiff(x.schedule.pickupDate, x.schedule.deliveryDate)}일</strong></div>` : ''}` +
    `${confirm ? actionMarkup('schedule-review', '확인했어요') : ''}</section>`
  );
}
function scheduleQuestions(x, only = null) {
  const storage = x.moveType === 'storage',
    pickupReady = D.isDate(x.schedule.pickupDate) && !!x.schedule.pickupTime,
    deliveryReady = pickupReady && D.isDate(x.schedule.deliveryDate);
  const questions =
    !only || only === 'pickup'
      ? [
          question(
            'q-pickup',
            `<div class="schedule-role schedule-role-time"><h2>${storage ? '출발일' : '이사하는 날'}</h2>` +
              `${x !== session.draft && session.editor?.kind === 'section' && session.editor.editView !== 'pickup' && D.isDate(x.schedule.pickupDate) ? timeTrigger(x) : ''}</div>` +
              `${cal(x, 'pickupDate')}`,
          ),
        ]
      : [];
  if (storage && pickupReady && (!only || only === 'delivery'))
    questions.unshift(
      question(
        'q-delivery',
        `<div class="schedule-role schedule-role-time"><h2>도착일</h2>${x !== session.draft && session.editor?.kind === 'section' && session.editor.editView !== 'delivery' && D.isDate(x.schedule.deliveryDate) ? timeTrigger(x, 'deliveryTime') : ''}</div>` +
          `${cal(x, 'deliveryDate')}`,
      ),
    );
  if (pickupReady && (!storage || deliveryReady) && (!only || only === 'ride'))
    questions.unshift(
      question(
        'q-ride',
        `<h2>트럭에 같이 타고 가실 분이 있나요?</h2><div class="group"><div class="choice-grid">` +
          `${choice('네, 같이 타요', '', 'rideAlong', true, x.rideAlong === true)}${choice('아니요', '', 'rideAlong', false, x.rideAlong === false)}</div></div>`,
      ),
    );
  return questions;
}
function scheduleFull(x) {
  const field = session.editor?.timeField || 'pickupTime',
    date = x.schedule[field === 'deliveryTime' ? 'deliveryDate' : 'pickupDate'];
  const time =
    session.editor?.scheduleEditingTime && D.isDate(date)
      ? inlineTimeQuestion(x, session.editor.hour ?? x.schedule[field]?.slice(0, 2) ?? '', field)
      : '';
  return (
    time +
    scheduleQuestions(x)
      .map((q) => q.html)
      .join('')
  );
}
function schedule(x) {
  if (session.editor?.kind === 'section') return scheduleFull(x);
  const ready = D.isDate(x.schedule.pickupDate) && !!x.schedule.pickupTime,
    storage = x.moveType === 'storage',
    delivery = ready && D.isDate(x.schedule.deliveryDate);
  const parts = scheduleQuestions(x);
  const need = !ready ? 'q-pickup' : storage && !delivery ? 'q-delivery' : 'q-ride';
  let out = parts.find((m) => m.key === need)?.html || '';
  if (storage && delivery)
    out += completedQuestion(
      '짐 받는 날',
      e(
        D.dateLabel(x.schedule.deliveryDate) +
          ' · 보관 ' +
          D.dayDiff(x.schedule.pickupDate, x.schedule.deliveryDate) +
          '일',
      ),
      6,
    );
  if (ready)
    out += completedQuestion(
      storage ? '짐 맡기는 날' : '이사 시작',
      e(D.dateLabel(x.schedule.pickupDate) + ' · ' + D.timeLabel(x.schedule.pickupTime)),
      6,
    );
  return out;
}
export {
  timeHours,
  timeMinutes,
  calMonths,
  schedule,
  inlineTimeQuestion,
  scheduleQuestions,
  timeEditor,
  scheduleSummary,
};
