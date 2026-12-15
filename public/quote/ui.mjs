import { selectMarkup } from '../select-control.mjs';
import * as D from '../domain.mjs';
import { flowKeys } from './steps.mjs';
import { session } from './session.mjs';

const e = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icons = {
  kimchi:
    '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M12 6v4M6 8h3m6 0h3M6 14h5m5 0h2"/>',
  dryer:
    '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M8 6h3m5 0h1m-9 7c1-2 3 2 4 0s3 2 4 0"/>',
  none: '<circle cx="12" cy="12" r="8"/><path d="m6.5 17.5 11-11"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  text: '<path d="M4 5h16v13H9l-5 3zM8 9h8M8 13h5"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 11h12M9 7v2M9 14v3"/>',
  washer:
    '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M7 6h2m7 0h1"/>',
  tv: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M7 20h10"/>',
  ac: '<rect x="3" y="4" width="18" height="9" rx="2"/><path d="M6 10h12M8 16v3M12 16v5M16 16v3"/>',
  microwave:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="6" y="8" width="9" height="8" rx="1"/><path d="M18 9v1m0 3v1"/>',
  small: '<rect x="7" y="3" width="10" height="18" rx="3"/><path d="M10 7h4m-4 10h4"/>',
  bed: '<path d="M3 19v-9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9M3 16h18M6 8V5h12v3M12 8v8"/>',
  sofa: '<path d="M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M5 11a2 2 0 0 0-2 2v5h18v-5a2 2 0 0 0-4 0v2H7v-2a2 2 0 0 0-2-2M5 18v2m14-2v2"/>',
  drawer:
    '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M5 9h14M5 15h14M11 6h2m-2 6h2m-2 6h2"/>',
  table: '<path d="M3 9h18M5 9v11m14-11v11M3 6h18v3H3z"/>',
  chair: '<path d="M8 3h8v9H8zM6 12h12v4H6zm2 4-1 5m9-5 1 5"/>',
  hanger: '<path d="M12 8V6a2 2 0 1 0-2-2M12 8 3 15v3h18v-3z"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  edit: '<path d="m4 16 12-12 4 4L8 20H4zM14 6l4 4"/>',
};
const icon = (n) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n] || icons.box}</svg>`;
const baseIcon = {
  refrigerator: 'fridge',
  kimchi_refrigerator: 'kimchi',
  washing_machine: 'washer',
  dryer: 'dryer',
  tv: 'tv',
  air_conditioner: 'ac',
  microwave: 'microwave',
  gas_range: 'table',
  induction: 'table',
  air_purifier: 'small',
  vacuum: 'small',
  water_purifier: 'small',
  bed: 'bed',
  sofa: 'sofa',
  wardrobe: 'drawer',
  dining_table: 'table',
  desk: 'table',
  chair: 'chair',
  drawer: 'drawer',
  bookshelf: 'drawer',
  hanger: 'hanger',
  tv_cabinet: 'drawer',
};
const btn = (label, action, cls = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const choice = (label, sub, path, val, on, cls = '') =>
  `<button type="button" class="choice ${on ? 'on' : ''} ${cls}" data-action="choose" data-path="` +
  `${path}" data-value="${e(JSON.stringify(val))}" aria-pressed="${on}"><span class="choice-text">` +
  `<strong>${e(label)}</strong>${sub ? `<small>${e(sub)}</small>` : ''}</span>` +
  `<span class="radio-dot"></span></button>`;
const chip = (label, path, val, on) =>
  `<button type="button" class="chip ${on ? 'on' : ''}" data-action="choose" data-path="${path}" data-value="${e(JSON.stringify(val))}" aria-pressed="${on}">${e(label)}</button>`;
const card = (body, cls = '') => `<section class="card ${cls}">${body}</section>`;
const input = (label, path, val, ph = '', type = 'text', attrs = '') =>
  `<label class="field"><span>${e(label)}</span><input class="input" type="` +
  `${type}" data-bind="${path}" value="${e(val)}" placeholder="${e(ph)}" enterkeyhint="` +
  `${path === 'siteContact.phone' ? 'done' : 'next'}" ${attrs}></label>`;
const select = selectMarkup;
const stepper = (path, n, min = 0, max = 999) =>
  `<div class="stepper"><button type="button" data-action="delta" data-path="` +
  `${path}" data-delta="-1" data-min="${min}" data-max="${max}" aria-label="` +
  `${e(path)} 줄이기" ${Number(n) <= min ? 'disabled' : ''}>−</button><input type="number" inputmode="numeric" min="` +
  `${min}" max="${max}" data-bind="${path}" data-num="true" aria-label="${e(path)} 수량" value="` +
  `${e(n ?? '')}"><button type="button" data-action="delta" data-path="${path}" data-delta="1" data-min="` +
  `${min}" data-max="${max}" aria-label="${e(path)} 늘리기" ${Number(n) >= max ? 'disabled' : ''}>+</button></div>`;
const note = (text, cls = '') => `<div class="notice ${cls}">${text}</div>`;
const get = (obj, path) => path.split('.').reduce((v, k) => v?.[k], obj);
function set(obj, path, val) {
  const keys = path.split('.');
  let cur = obj;
  for (const k of keys.slice(0, -1)) {
    if (!cur[k]) cur[k] = {};
    cur = cur[k];
  }
  cur[keys.at(-1)] = val;
}
const question = (key, body) => ({ key, html: card(body, 'question-card ' + key) });
function completedQuestion(
  title,
  value,
  section,
  extra = '',
  marker = `<div class="completed-check">${icon('check')}</div>`,
) {
  return (
    `<section class="card completed-question">${marker}<div class="completed-value">` +
    `<span>${e(title)}</span><strong>${value}</strong></div><button type="button" class="text-btn completed-edit" data-action="edit-section" data-section="` +
    `${section}" ${extra}>수정</button></section>`
  );
}
function inventoryListLink(x) {
  const count = D.countItems(D.movingItems(x));
  return count
    ? `<button type="button" class="inventory-list-link" data-action="open-list" aria-haspopup="dialog" aria-controls="dialog" aria-label="선택한 짐 ${count}개 목록 보기">선택한 짐 ${icon('chevron')}</button>`
    : '';
}
function asQuestion(html, key) {
  return html ? html.replace('<section class="card ', '<section class="card question-card ' + key + ' ') : '';
}
function maskPhone(p) {
  let s = String(p).replace(/\D/g, '');
  return s.length >= 10 ? `${s.slice(0, 3)}-****-${s.slice(-4)}` : '테스트 번호';
}

const flowCard = (html, view) =>
  html.replace('<section class="card ', '<section data-flow-key="' + flowKeys[view] + '" class="card ');
function actionMarkup(view, label, action = 'confirm-card', price = 0) {
  const inventoryStep = view === 'inventory' || view === 'review';
  if (inventoryStep) {
    const selected = view === 'inventory' ? inventoryListLink(session.draft) : '';
    const estimate =
      price || selected
        ? `<div class="inventory-estimate"><span class="inventory-estimate-meta">${price ? '<span>예시 견적</span>' : ''}${selected}</span>${price ? `<strong>${e(D.money(price))}</strong>` : ''}</div>`
        : '';
    return (
      `<div class="card-action inventory-completion">${estimate}${btn(`<span class="inventory-cta-label">${e(label)}</span><span class="inventory-cta-next" aria-hidden="true">${icon('chevron')}</span>`, action, 'primary block card-cta inventory-cta', `data-view="${view}"`)}` +
      `<div class="completion-hint empty" data-gate-hint role="status"></div></div>`
    );
  }
  return `<div class="card-action">${btn(label, action, 'primary block card-cta', `data-view="${view}"`)}</div>`;
}
function addCardAction(html, view, label, action = 'confirm-card', price = 0) {
  const end = html.lastIndexOf('</section>');
  return end < 0 ? html : html.slice(0, end) + actionMarkup(view, label, action, price) + html.slice(end);
}
export {
  get,
  set,
  card,
  icon,
  e,
  btn,
  flowCard,
  addCardAction,
  completedQuestion,
  chip,
  input,
  select,
  stepper,
  note,
  question,
  choice,
  baseIcon,
  asQuestion,
  actionMarkup,
  maskPhone,
};
