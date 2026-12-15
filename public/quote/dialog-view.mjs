import { session } from './session.mjs';
import { e, btn, icon, select, note } from './ui.mjs';
import { basic, contact, basicQuestions, siteContactCard, applicantCard } from './basic.mjs';
import { addresses } from './address.mjs';
import {
  inventory,
  review,
  reviewParts,
  findBase,
  recentRows,
  reviewGroups,
  selectedList,
} from './inventory.mjs';
import { extras } from './extras.mjs';
import { schedule, inlineTimeQuestion, scheduleQuestions, timeEditor } from './calendar.mjs';
import { final } from './estimate.mjs';
import {
  basicViews,
  basicEditViews,
  flowKeys,
  contactReady,
  quickSection,
  sectionTitles,
  editViewTitles,
} from './steps.mjs';
import { closeSelect } from '../select-control.mjs';
import { di, dialog } from './dom.mjs';
import { editorRow, manualEditor } from './items.mjs';
import { catalog } from './catalog.mjs';
import * as D from '../domain.mjs';
import { patchMarkup } from '../flow-motion.mjs';
import { showPhotos } from '../photo-input.mjs';
import { syncControls } from './controls.mjs';
import { syncMaps } from '../location-sdk.mjs';

function errBlock(a = session.errors) {
  return a.length
    ? `<div class="notice error error-list" role="alert"><strong>확인이 필요한 항목이 있어요.</strong><ul>${a.map((x) => `<li>${e(x)}</li>`).join('')}</ul></div>`
    : '';
}
const sectionBody = (s, x) => [basic, addresses, contact, inventory, review, extras, schedule, final][s](x);
function scopedSectionBody(m) {
  const x = m.buffer,
    v = m.editView;
  if (m.section === 0 && basicViews.includes(v)) {
    const qs = basicQuestions(x);
    return basicEditViews(m)
      .map((k) => qs.find((q) => q.key === flowKeys[k])?.html || '')
      .join('');
  }
  if (m.section === 4 && v === 'boxes') return reviewParts(x).boxes;
  if (m.section === 4 && v === 'jobs') return reviewParts(x).jobs;
  if (m.section === 4 && v === 'review') return inventory(x);
  if (m.section === 6 && ['pickup-time', 'delivery-time'].includes(v)) {
    const field = v === 'delivery-time' ? 'deliveryTime' : 'pickupTime';
    return inlineTimeQuestion(x, m.hour ?? x.schedule[field]?.slice(0, 2) ?? '', field);
  }
  if (m.section === 6 && ['pickup', 'delivery', 'ride'].includes(v))
    return scheduleQuestions(x, v)
      .map((q) => q.html)
      .join('');
  if (m.section === 2 && v === 'site') return siteContactCard(x);
  if (m.section === 2 && v === 'contact')
    return applicantCard(x) + (x.contactSame === false && !contactReady(x) ? siteContactCard(x) : '');
  return sectionBody(m.section, x);
}
function renderDialog(mountSearch, preserve) {
  closeSelect(false);
  if (!session.editor) return;
  let y = preserve ? di.querySelector('.dialog-scroll')?.scrollTop || 0 : 0;
  const oldRows = session.editor.kind === 'item' ? new Set(di.querySelectorAll('.editor-line')) : null;
  let m = session.editor,
    title = '',
    sub = '',
    body = '',
    label = '적용',
    apply = 'modal-apply';
  dialog.dataset.kind = m.kind;
  if (m.kind === 'section') {
    dialog.dataset.section = String(m.section);
    if (m.editView) dialog.dataset.editView = m.editView;
    else delete dialog.dataset.editView;
  } else {
    delete dialog.dataset.section;
    delete dialog.dataset.editView;
  }
  const quick = quickSection(m) && !m.cancelConfirm;
  dialog.dataset.quickEdit = String(quick);
  const singleFooter =
    !m.cancelConfirm && (m.kind === 'section' || ['list', 'address-search', 'time'].includes(m.kind));
  switch (m.kind) {
    case 'time':
      title = m.target.moveType === 'storage' ? '짐 맡기는 시간' : '이사 시작 시간';
      body = timeEditor(m);
      label = '닫기';
      apply = 'modal-cancel';
      break;
    case 'address-search':
      title = (m.location === 'origin' ? '출발지' : '도착지') + ' 주소 검색';
      body = '<div id="postcode-host" class="postcode-host" data-external="postcode"></div>';
      label = '닫기';
      apply = 'modal-cancel';
      break;
    case 'item': {
      let b = findBase(m.baseId);
      title = b.label + ' · 상세 편집';
      const rows = m.rows.map((r, i) => editorRow(b, r, `rows.${i}`, i, m.rows.length)).reverse();
      body =
        `<div class="editor-add">${btn(icon('plus') + ' 다른 종류·규격 추가', 'add-editor-row', 'outline block')}</div>` +
        rows.join('');
      label = `${m.rows.reduce((a, r) => a + Number(r.quantity || 0), 0)}개 적용`;
      if (m.excluded.length)
        body += `<div style="margin-top:10px">${btn(m.editId ? '이 항목 삭제' : '이 품목 모두 삭제', 'delete-base', 'danger block')}</div>`;
      break;
    }
    case 'manual':
      title = '목록에 없는 짐';
      body = manualEditor(m.row, 'row');
      label = '목록에 추가';
      if (m.editId) {
        label = '수정 적용';
        body += `<div style="margin-top:14px">${btn('이 물품 삭제', 'delete-manual', 'danger block')}</div>`;
      }
      break;
    case 'direct':
      title = '짐을 글로 한 번에 입력';
      sub = '예: 게이밍 의자 2개, 전자피아노 1개, 스쿼트랙 1개';
      if (!m.candidates) {
        body = `<label class="field"><span>옮길 짐과 수량</span><textarea class="input" data-bind="text" maxlength="2000" rows="5" placeholder="냉장고 1개, 의자 2개, 책상 1개">${e(m.text)}</textarea></label>`;
        label = '입력 내용 확인';
        apply = 'parse-direct';
      } else {
        body = m.candidates
          .map((c, i) => {
            let b = c.row.baseId ? findBase(c.row.baseId) : null;
            return (
              `<div class="direct-candidate"><h3>${e(c.originalText)}</h3><span class="caption">` +
              `${b ? '등록 후보 · 확인 필요' : '목록 외 품목'}</span><div class="field">${select('분류 또는 품목', `candidates.${i}.baseId`, c.row.baseId || 'manual', [{ value: 'manual', label: '직접 입력' }, ...catalog.items.map((b) => ({ value: b.id, label: b.label }))])}</div>` +
              `${b ? editorRow(b, c.row, `candidates.${i}.row`, 0, 1) : manualEditor(c.row, `candidates.${i}.row`)}</div>`
            );
          })
          .join('');
        label = '확인한 짐 모두 추가';
      }
      break;
    case 'list': {
      const rows = recentRows(m.target).filter((i) => !m.groupIds || m.groupIds.includes(i.id));
      title = m.groupIds ? '등록 항목 수정' : '선택한 짐 전체';
      sub = m.groupIds
        ? `등록 ${rows.length}건 · 총 ${D.countItems(rows)}개`
        : `${reviewGroups(rows).length}종 · ${D.countItems(rows)}개`;
      body = selectedList(m.target, m.groupIds);
      label = m.groupIds ? '닫기' : '계속 짐 선택';
      apply = 'modal-cancel';
      break;
    }
    case 'section':
      title = sectionTitles[m.section] + (m.section === 5 ? '' : ' 수정');
      if (m.editView && editViewTitles[m.editView])
        title =
          m.editView === 'pickup' && m.buffer.moveType === 'storage'
            ? '출발일'
            : m.editView === 'pickup-time' && m.buffer.moveType === 'storage'
              ? '출발 시간'
              : editViewTitles[m.editView];
      body = scopedSectionBody(m);
      if (m.editView)
        body = body.replace('<section class="card ', '<section class="card scoped-edit-primary ');
      label = m.section === 5 ? '완료' : '적용';
      break;
    case 'reset':
      title = '새 견적을 작성할까요?';
      body = m.hasDraft ? '<p class="reset-copy">현재 작성 중인 견적이 삭제됩니다.</p>' : '';
      label = '새로 작성';
      apply = 'reset-confirm';
      break;
    case 'none':
      title = D.categoryLabels[m.category] + ' 없음으로 표시';
      body = note('이 분류에 등록된 운반 물품을 모두 지우고 없음으로 표시할까요?', 'warning');
      label = '없음으로 표시';
      apply = 'none-confirm';
      break;
    case 'delete':
      title = '이 짐을 삭제할까요?';
      body = note(
        e(m.target.items.find((i) => i.id === m.itemId)?.displayName || '선택한 물품') +
          '을 목록에서 삭제합니다.',
        'warning',
      );
      label = '삭제';
      apply = 'delete-confirm';
      break;
  }
  if (m.cancelConfirm) {
    title = '수정 내용을 취소할까요?';
    sub = '';
    body = note('적용하지 않은 변경 내용은 저장되지 않아요.');
    label = '변경 취소';
    apply = 'discard-modal';
  }
  patchMarkup(
    di,
    `<div class="dialog-header"><div><h2 id="dialog-title">${e(title)}</h2>` +
      `${sub ? `<p class="caption" style="margin-top:3px">${e(sub)}</p>` : ''}</div>` +
      `<button class="icon-btn" type="button" data-action="modal-cancel" aria-label="닫기">` +
      `${icon('close')}</button></div><div class="dialog-scroll">${errBlock(m.errors || [])}` +
      `${body}</div>${
        m.kind === 'time' || quick
          ? ''
          : `<div class="dialog-footer ${singleFooter ? 'single' : ''}">${singleFooter ? '' : btn(m.cancelConfirm ? '계속 수정' : '취소', m.cancelConfirm ? 'continue-modal' : 'modal-cancel', 'soft')}` +
            `${['modal-apply', 'parse-direct'].includes(apply) ? '<div class="gate-hint" data-gate-hint role="status"></div>' : ''}` +
            `${btn(label, apply, 'primary')}</div>`
      }`,
  );
  showPhotos(di);
  const scroll = di.querySelector('.dialog-scroll');
  if (Math.abs(scroll.scrollTop - y) > 1) scroll.scrollTop = y;
  syncControls(di);
  syncMaps(di);
  if (m.kind === 'address-search') mountSearch(m);
  if (m.kind === 'item' && oldRows?.size && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const row of di.querySelectorAll('.editor-line'))
      if (!oldRows.has(row))
        row.animate(
          [
            { opacity: 0, transform: 'translateY(-10px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 220, easing: 'cubic-bezier(.22,.8,.25,1)' },
        );
  }
}
export { errBlock, renderDialog };
