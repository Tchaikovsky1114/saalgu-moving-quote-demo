import { summaryKeys } from './changes.mjs';
import { e, icon, btn, maskPhone } from './ui.mjs';
import * as D from '../domain.mjs';
import { reviewGroups, line } from './inventory.mjs';
import { session } from './session.mjs';
import { addressSummary } from './address.mjs';
import { contactReady } from './steps.mjs';
import { contact } from './basic.mjs';

// Each edit surface is one real, full-width button. The inventory disclosure
// is its sibling, so expanding the list never opens an editor.
function sumBlock(title, body, section, extra = '', disclosure = '') {
  const key = summaryKeys[title] || '',
    valueId = 'summary-value-' + key;
  const content = `<span class="summary-head"><span class="summary-label">${e(title)}</span></span><span id="${valueId}" class="summary-value${body === '없음' ? ' summary-empty' : ''}">${body}</span>`;
  return `<div class="summary-section" data-summary-key="${key}">${
    section !== undefined
      ? `<button class="summary-edit" type="button" data-action="edit-section" data-section="` +
        `${section}" ${extra} aria-label="${e(title)} 수정" aria-describedby="${valueId}">` +
        `${content}<span class="summary-chevron" aria-hidden="true">${icon('chevron')}</span></button>`
      : content
  }${disclosure}</div>`;
}
function finalFull(x) {
  const pending = x.items.filter((i) => D.reviewReasons(i).length),
    p = D.basePrice(x),
    moves = D.movingItems(x),
    extras = x.items.filter((i) => i.handling !== 'move'),
    jobs = moves.filter((i) => i.operations.length);
  const groupedMoves = reviewGroups(moves);
  const detailList = groupedMoves.length
    ? `<details class="final-items"><summary>전체 ${groupedMoves.length}종 보기</summary>${groupedMoves.map((i) => line(i)).join('')}</details>`
    : '';
  const compare =
    x.moveType !== 'storage' && x.sizeBand !== 'small_cargo'
      ? `<details class="card quote-details"><summary>다른 이사 방식 비교</summary><div class="group">` +
        `${D.moveTypes
          .filter((v) => v.id !== x.moveType && v.id !== 'storage' && v.id !== 'transport')
          .map((v) => {
            let t = { ...x };
            D.setMove(t, v.id);
            let conflicts = D.conflicts(t);
            return (
              `<div class="operation-row"><span><strong>${v.label}</strong><br><small>` +
              `${conflicts.length ? '운반 제한 물품 확인 필요' : D.money(D.basePrice(t)) + ' · 예시'}</small></span>` +
              `${btn('변경', 'compare-change', 'small outline', `data-id="${v.id}" ${conflicts.length ? 'disabled' : ''}`)}</div>`
            );
          })
          .join('')}</div></details>`
      : '';
  const submitCTA =
    x === session.draft && session.view === 'quote'
      ? btn(
          `<span>${session.busy ? '저장 중…' : '견적 신청하기'}</span>${icon('chevron')}`,
          'submit-quote',
          'primary card-cta quote-apply',
          'data-view="quote"',
        )
      : '';
  return (
    `<section class="quote-card quote-application"><div class="quote-banner-head">` +
    `<span class="caption">예시 견적</span>${pending.length ? `<span class="quote-pending">확인 필요 ${pending.length}종 · 견적 제외</span>` : ''}</div>` +
    `<div class="quote-banner-main"><h2>${p ? D.money(p) : '산정 전'}</h2>${submitCTA}</div>` +
    `${submitCTA ? '<div class="completion-hint empty quote-apply-hint" data-gate-hint role="status"></div>' : ''}</section>` +
    `<div class="summary-card compact-summary">
 ${sumBlock(
   '이사 조건',
   `<strong>${D.sizeLabel(x.sizeBand)} · ${D.moveLabel(x.moveType)}${x.moveType === 'storage' ? ' · ' + D.moveLabel(x.storagePacking) : ''}` +
     `${x.dedicatedPacker !== null ? ' · 전담 인력 ' + (x.dedicatedPacker ? '포함' : '미포함') : ''}</strong>`,
   0,
 )}
 ` +
    `${sumBlock(
      '이사 일정',
      `<strong>${x.moveType === 'storage' ? '출발: ' : ''}${D.dateLabel(x.schedule.pickupDate)} · ` +
        `${D.timeLabel(x.schedule.pickupTime)}</strong>${x.moveType === 'storage' ? '<span class="summary-secondary">도착: ' + D.dateLabel(x.schedule.deliveryDate) + ' · ' + D.timeLabel(x.schedule.deliveryTime) + ' · 보관 ' + D.dayDiff(x.schedule.pickupDate, x.schedule.deliveryDate) + '일</span>' : ''}` +
        `<span class="summary-secondary">동승 ${x.rideAlong ? '있음' : '없음'}</span>`,
      6,
    )}
 ` +
    `${sumBlock('출발지', addressSummary(x, 'origin'), 1, 'data-location="origin"')}
 ` +
    `${sumBlock('도착지', addressSummary(x, 'destination'), 1, 'data-location="destination"')}
 ` +
    `${sumBlock('옮길 짐', `<strong>${groupedMoves.length}종 · ${D.countItems(moves)}개</strong>`, 3, '', detailList)}
 ` +
    `${sumBlock(
      '작업 및 잔짐',
      `<strong>박스 ${x.boxCount ?? 0}개 · ${D.boxPacking(x) === 'mover' ? '기사님 포장' : '직접 포장'}</strong>` +
        `<span class="summary-secondary">${jobs.length ? jobs.map((i) => e(i.displayName + ' · ' + i.operations.map((o) => D.operationLabels[o]).join(', '))).join(' · ') : '별도 작업 없음'}</span>`,
      4,
    )}
 ` +
    `${sumBlock('추가 작업', extras.length ? extras.map((i) => `<span class="summary-secondary">${e(D.handlingLabels[i.handling])} · ${e(i.displayName)} ${i.quantity}개</span>`).join('') : '없음', 5)}
 ` +
    `${sumBlock('기사님께 전달할 내용', e(x.note) || '없음', 5, 'data-extra-tab="note"')}
 ` +
    `${
      contactReady(x)
        ? sumBlock(
            '신청자와 현장 연락처',
            `<strong>${e(x.applicant.name)} · ${e(maskPhone(x.applicant.phone))}</strong>` +
              `<span class="summary-secondary">${x.contactSame ? '현장 연락 담당자 동일' : e(x.siteContact.name) + ' · ' + e(maskPhone(x.siteContact.phone))}</span>`,
            2,
          )
        : ''
    }
 </div>` +
    `${
      pending.length
        ? `<details class="card quote-details"><summary>상담 시 확인할 정보 ${pending.length}종</summary>` +
          `${pending.map((i) => `<div class="item-line"><div class="row-main"><strong>${e(i.displayName)} · ${i.quantity}개</strong><small>${e(D.reviewReasons(i).join(' · '))}</small></div></div>`).join('')}</details>`
        : ''
    }${compare}`
  );
}
function final(x) {
  if (session.editor?.kind === 'section') return finalFull(x);
  const ready = contactReady(x),
    full = finalFull(x);
  return (ready ? '' : contact(x)) + full;
}
export { final, finalFull };
