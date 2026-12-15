import { session } from './session.mjs';
import {
  btn,
  e,
  completedQuestion,
  icon,
  maskPhone,
  addCardAction,
  asQuestion,
  card,
  flowCard,
} from './ui.mjs';
import { flowKeys, flowOrder, validPickupTime, contactReady } from './steps.mjs';
import * as D from '../domain.mjs';
import { mapPreview, addressBrief, addressCard } from './address.mjs';
import {
  reviewGroups,
  recentRows,
  miniSummary,
  reviewFlags,
  inventory,
  inventoryNextLabel,
  reviewParts,
  reviewChecklist,
} from './inventory.mjs';
import { extraSummaryText } from './extras.mjs';
import { scheduleSummary, inlineTimeQuestion, scheduleQuestions } from './calendar.mjs';
import { basicQuestions, contactQuestion } from './basic.mjs';
import { finalFull } from './estimate.mjs';

const routeReturnLabels = {
  inventory: '짐 입력',
  review: '짐 확인',
  boxes: '박스 수량',
  jobs: '작업 확인',
  extras: '추가 작업',
  pickup: '이사 일정',
  'pickup-time': '이사 일정',
  delivery: '이사 일정',
  'delivery-time': '이사 일정',
  'schedule-review': '이사 일정',
  ride: '이사 일정',
  contact: '연락처',
  site: '연락처',
  quote: '견적 확인',
};
function routeConfirmMarkup() {
  const target = session.draft.uiAfterRouteView || 'inventory',
    label = session.draft.uiRouteRecheck
      ? (routeReturnLabels[target] || '이전 화면') + '으로 돌아가기'
      : '확인했어요';
  return session.view === 'route-review'
    ? `<div class="route-confirm-action" data-flow-key="q-route-confirm">${btn(e(label), 'confirm-card', 'primary block route-confirm card-cta', 'data-view="route-review"')}</div>`
    : '';
}
function completedFlow(view, title, value, section, extra = '') {
  return completedQuestion(title, value, section, extra + ' data-edit-view="' + view + '"').replace(
    '<section class="card ',
    '<section data-flow-key="' + flowKeys[view] + '" class="card ',
  );
}
function previousCards(v, x) {
  const order = flowOrder(x),
    index = order.indexOf(v);
  let out = [];
  const before = (k) => order.indexOf(k) >= 0 && order.indexOf(k) < index;
  const push = (k, title, value, s, extra = '') => {
    if (before(k)) out.push(completedFlow(k, title, value, s, extra));
  };
  if (x.sizeBand) push('size', '현재 집', e(D.sizeLabel(x.sizeBand)), 0);
  if (x.moveType) push('move', '이사 방식', e(D.moveLabel(x.moveType)), 0);
  if (x.storagePacking) push('storage-packing', '보관 포장 방식', e(D.moveLabel(x.storagePacking)), 0);
  if (x.dedicatedPacker !== null) push('packer', '전담 인력', x.dedicatedPacker ? '포함' : '미포함', 0);
  // Cards render newest-first. Insert the separate action before collecting the group, so it follows the destination card after reversal.
  if (v === 'route-review') out.push(routeConfirmMarkup());
  for (const k of ['destination', 'origin'])
    if (before(k) && x[k].label) {
      if (v === 'route-review' && k === 'origin' && before('destination') && x.destination.label)
        out.push(
          mapPreview(x, 'destination', true) ||
            (v === 'route-review'
              ? `<section class="route-card route-unavailable" data-flow-key="q-route"><span class="route-eyebrow">차량 이동 거리</span><strong>이동 거리 확인 불가</strong></section>`
              : ''),
        );
      let brief = addressBrief(x, k, v === 'route-review');
      out.push(
        brief.replace('<section class="card ', '<section data-flow-key="' + flowKeys[k] + '" class="card '),
      );
    }
  const moves = before('inventory') ? reviewGroups(recentRows(x)) : [];
  if (before('inventory') && v !== 'review')
    out.push(
      `<section class="card completed-question completed-inventory" data-flow-key="q-inventory">` +
        `<div class="completed-check">${icon('check')}</div><div class="completed-value">` +
        `<span>옮길 짐</span><strong>${moves.length}종 · ${D.countItems(moves)}개</strong>` +
        `${moves.length ? `<span class="completed-meta">${e(miniSummary(moves.slice(0, 3)))}${moves.length > 3 ? ' 외 ' + (moves.length - 3) + '종' : ''}</span>` : ''}</div>` +
        `${btn('전체 보기', 'open-list', 'small soft')}</section>`,
    );
  const reviewed = before('review') ? reviewFlags(x) : null;
  if (reviewed && !reviewed.missing && !reviewed.conflict && !reviewed.packer)
    out.push(
      `<section class="card completed-question" data-flow-key="q-review"><div class="completed-check">` +
        `${icon('check')}</div><div class="completed-value"><span>짐 분류</span><strong>확인 완료</strong></div>` +
        `${btn('수정', 'edit-section', 'small soft', 'data-section="4" data-edit-view="review"')}</section>`,
    );
  if (x.boxCount != null)
    push(
      'boxes',
      '잔짐 박스',
      e(x.boxCount + '개 · ' + (D.boxPacking(x) === 'mover' ? '기사님 포장' : '직접 포장')),
      4,
    );
  if (before('jobs'))
    push(
      'jobs',
      '분해·설치',
      e(
        moves.filter((i) => i.operations.length).length
          ? moves.filter((i) => i.operations.length).length + '종 작업'
          : '별도 작업 없음',
      ),
      4,
    );
  push('extras', '추가 요청', e(extraSummaryText(x)), 5);
  if (x.moveType === 'storage') {
    if (v !== 'schedule-review' && v !== 'pickup-time' && before('pickup') && D.isDate(x.schedule.pickupDate))
      out.push(scheduleSummary(x, { partial: !before('delivery-time') }));
  } else {
    if (D.isDate(x.schedule.pickupDate))
      push('pickup', '이사하는 날', e(D.dateLabel(x.schedule.pickupDate)), 6);
    if (validPickupTime(x)) push('pickup-time', '이사 시작 시간', e(D.timeLabel(x.schedule.pickupTime)), 6);
  }
  if (typeof x.rideAlong === 'boolean') push('ride', '트럭 동승', x.rideAlong ? '있음' : '없음', 6);
  if (typeof x.contactSame === 'boolean')
    push('contact', '신청자', e(x.applicant.name + ' · ' + x.applicant.phone), 2);
  if (x.contactSame === false && contactReady(x))
    push('site', '이사 당일 연락처', e(x.siteContact.name + ' · ' + maskPhone(x.siteContact.phone)), 2);
  return out.reverse().join('');
}
function flowBody(v, x) {
  let html = '',
    parts;
  if (['size', 'move', 'storage-packing', 'packer'].includes(v))
    html = basicQuestions(x).find((q) => q.key === flowKeys[v])?.html || '';
  else if (v === 'origin' || v === 'destination')
    html = addCardAction(
      addressCard(x, v, v === 'origin' ? '출발지' : '도착지'),
      v,
      v === 'origin' ? '출발지 저장' : '도착지 저장',
    );
  else if (v === 'inventory')
    html = addCardAction(
      inventory(x).replace(
        'class="card inventory-catalog"',
        'class="card inventory-catalog question-card q-inventory"',
      ),
      v,
      inventoryNextLabel(x),
      'confirm-card',
      D.basePrice(x),
    );
  else if (v === 'review') {
    parts = reviewParts(x);
    let unresolved = parts.conflict || parts.packer;
    html = unresolved
      ? addCardAction(
          asQuestion(unresolved, parts.conflict ? 'q-conflict' : 'q-review-packer'),
          'review',
          '짐 확인 완료',
        )
      : reviewChecklist(x);
  } else if (v === 'boxes') {
    parts = reviewParts(x);
    html = addCardAction(asQuestion(parts.boxes, 'q-boxes'), v, '박스 수량 확정');
  } else if (v === 'jobs') {
    parts = reviewParts(x);
    html = addCardAction(asQuestion(parts.jobs, 'q-jobs'), v, '분해·설치 확인');
  } else if (v === 'extras') {
    const rows = x.items.filter((i) => i.handling !== 'move');
    const rowHTML = rows
      .map(
        (i) =>
          '<div class="item-line"><span>' +
          e(D.handlingLabels[i.handling]) +
          ' · ' +
          e(i.displayName) +
          '</span><strong>' +
          i.quantity +
          '개</strong></div>',
      )
      .join('');
    const noteHTML = x.note ? '<p class="caption">' + e(x.note) + '</p>' : '';
    html = card(
      '<h2>추가 요청이 있나요?</h2><p class="caption">버릴 짐, 별도 반입, 기사님께 전달할 내용</p>' +
        (rows.length ? '<div class="group">' + rowHTML + '</div>' : '') +
        noteHTML +
        '<div class="group"><div class="choice-grid">' +
        btn(
          rows.length || x.note ? '확인했어요' : '없어요',
          'confirm-card',
          'outline',
          'data-view="extras"',
        ) +
        btn(
          rows.length || x.note ? '수정하기' : '추가할게요',
          'edit-section',
          'outline',
          'data-section="5"',
        ) +
        '</div></div>',
      'question-card q-extra compact-extra',
    );
  } else if (v === 'pickup-time')
    html = inlineTimeQuestion(x, x.uiPickupHour ?? x.schedule.pickupTime?.slice(0, 2) ?? '');
  else if (v === 'delivery-time')
    html = inlineTimeQuestion(
      x,
      x.uiDeliveryHour ?? x.schedule.deliveryTime?.slice(0, 2) ?? '',
      'deliveryTime',
    );
  else if (v === 'schedule-review') return scheduleSummary(x, { confirm: true }) + previousCards(v, x);
  else if (['pickup', 'delivery', 'ride'].includes(v)) {
    html = scheduleQuestions(x, v).find((q) => q.key === flowKeys[v])?.html || '';
  } else if (v === 'contact' || v === 'site') html = contactQuestion(x, v);
  else if (v === 'quote')
    return '<div data-flow-key="q-quote" class="quote-review">' + finalFull(x) + '</div>';
  if (!html) return previousCards(v, x);
  return flowCard(html, v) + previousCards(v, x);
}
export { flowBody };
