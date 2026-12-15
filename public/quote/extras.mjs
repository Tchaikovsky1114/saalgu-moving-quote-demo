import * as D from '../domain.mjs';
import { session } from './session.mjs';
import { e, btn, icon } from './ui.mjs';

const extraContexts = [
  ['origin_disposal', '버리고 갈 짐', '예: 책장'],
  ['destination_move_in', '새집에 따로 들일 짐', '예: 별도로 도착한 책상'],
  ['destination_disposal', '새집에서 버릴 짐', '예: 낡은 소파'],
  ['note', '기사님께 전달할 내용', ''],
];
function extraSummaryText(x) {
  const count = (k) => D.countItems(x.items.filter((i) => i.handling === k)),
    parts = [];
  if (count('origin_disposal')) parts.push('출발지 폐기 ' + count('origin_disposal') + '개');
  if (count('destination_move_in')) parts.push('도착지 반입 ' + count('destination_move_in') + '개');
  if (count('destination_disposal')) parts.push('도착지 폐기 ' + count('destination_disposal') + '개');
  if (x.note.trim()) parts.push('전달사항 있음');
  return parts.join(' · ') || '없음';
}
function extras(x) {
  const chosen = session.editor?.extraTab || '',
    moving = D.movingItems(x),
    showMoving = !!session.editor?.extraMovingOpen;
  const groups = Object.fromEntries(
    extraContexts.slice(0, 3).map(([k]) => [k, x.items.filter((i) => i.handling === k)]),
  );
  const count = (k) => (k === 'note' ? (x.note.trim() ? '입력됨' : '') : D.countItems(groups[k]));
  const rows = (k) =>
    groups[k]
      .map(
        (i) =>
          `<div class="extra-item"><span class="row-main"><strong>${e(i.displayName)}</strong></span>` +
          `<span class="extra-item-qty">${i.quantity}개</span>${btn(i.sourceItemId ? '운반 복구' : '삭제', i.sourceItemId ? 'restore' : 'remove-extra', 'extra-row-action', `data-id="${i.id}" aria-label="${e(i.displayName)} ${i.sourceItemId ? '운반으로 복구' : '삭제'}"`)}</div>`,
      )
      .join('');
  const fromMove = moving.length
    ? `<div class="extra-from-moving"><button type="button" class="extra-picker" data-action="extra-moving-toggle" aria-expanded="` +
      `${showMoving}" aria-controls="extra-moving-list"><span>${icon('box')} 등록한 이삿짐에서 선택</span>` +
      `<span class="extra-picker-icon">${icon('chevron')}</span></button><div id="extra-moving-list" ` +
      `${showMoving ? '' : 'hidden'}>${moving
        .map(
          (i) =>
            `<div class="operation-row"><span class="row-main"><strong>${e(i.displayName)}</strong></span>` +
            `<span class="extra-item-qty">${i.quantity}개</span>${btn('1개 버리기', 'dispose', 'extra-row-action', `data-id="${i.id}" aria-label="${e(i.displayName)} 1개 버리기"`)}</div>`,
        )
        .join('')}</div></div>`
    : '';
  const block = (k) => {
    const [, label] = extraContexts.find(([kind]) => kind === k),
      open = chosen === k,
      n = count(k),
      has = k === 'note' ? !!n : n > 0;
    const body =
      k === 'note'
        ? `<textarea class="input" aria-label="기사님께 전달할 내용" data-bind="note" maxlength="1000" placeholder="예: 주차 공간이 좁아요.">` +
          `${e(x.note)}</textarea><div class="caption note-counter" id="note-count">` +
          `${x.note.length} / 1000</div>`
        : `<div class="extra-added-list">${rows(k)}</div>${extraAdder(k)}${k === 'origin_disposal' ? fromMove : ''}`;
    return (
      `<div class="extra-option ${open ? 'expanded' : ''}"><button type="button" class="extra-context-button ` +
      `${open ? 'on' : ''}" data-action="extra-tab" data-id="${k}" aria-expanded="` +
      `${open}" aria-controls="extra-panel-${k}"><span class="extra-option-label">` +
      `${label}</span><b class="extra-value" ${has ? '' : 'hidden'}>${has ? (k === 'note' ? n : n + '개') : ''}</b>` +
      `<span class="extra-toggle-icon">${icon('chevron')}</span></button><div class="extra-context-panel" id="extra-panel-` +
      `${k}" ${open ? '' : 'hidden'}>${body}</div></div>`
    );
  };
  return (
    `<div class="extra-editor"><section class="extra-location" aria-label="출발지 추가 작업"><h3>` +
    `<span class="extra-location-dot origin"></span>출발지</h3>${block('origin_disposal')}</section>` +
    `<section class="extra-location" aria-label="도착지 추가 작업"><h3><span class="extra-location-dot destination"></span>도착지</h3>` +
    `<div class="extra-location-options">${block('destination_move_in')}${block('destination_disposal')}</div></section>` +
    `<section class="extra-location extra-note" aria-label="전달사항">${block('note')}</section></div>`
  );
}
function extraAdder(kind) {
  const [, label, example] = extraContexts.find(([k]) => k === kind);
  return (
    `<div class="extra-adder"><input class="input" id="extra-${kind}" data-unbound-input aria-label="` +
    `${label} 물품명" placeholder="${example}" maxlength="100" enterkeyhint="next">` +
    `<label class="extra-quantity"><span class="sr-only">수량</span><input class="input" id="extra-qty-` +
    `${kind}" data-unbound-input aria-label="${label} 수량" type="number" min="1" max="999" value="1" inputmode="numeric" enterkeyhint="done">` +
    `<span aria-hidden="true">개</span></label>${btn('추가', 'extra-add', 'small outline', `data-kind="${kind}" disabled`)}</div>`
  );
}
function extraInputState(root, kind, x) {
  const name = root.querySelector('#extra-' + kind)?.value || '',
    raw = root.querySelector('#extra-qty-' + kind)?.value || '',
    qty = Number(raw);
  return {
    name: name.trim(),
    qty,
    valid:
      !!name.trim() &&
      name.trim().length <= 100 &&
      Number.isInteger(qty) &&
      qty >= 1 &&
      qty <= 999 &&
      x.items.length < D.maxRows,
  };
}
export { extraContexts, extras, extraSummaryText, extraInputState };
