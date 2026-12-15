import { catalog } from './catalog.mjs';
import * as D from '../domain.mjs';
import {
  e,
  icon,
  baseIcon,
  card,
  note,
  btn,
  chip,
  stepper,
  choice,
  asQuestion,
  completedQuestion,
  actionMarkup,
} from './ui.mjs';
import * as I from '../inventory-state.mjs';
import { session } from './session.mjs';
import { photoThumbnail } from '../photo-input.mjs';
import { hasJobs } from './steps.mjs';
import { extraSummaryText } from './extras.mjs';

const baseIndex = new Map(catalog.items.map((b) => [b.id, b]));
const variantIndex = new Map(catalog.items.map((b) => [b.id, new Map(b.variants.map((v) => [v.id, v]))]));
const findBase = (id) => baseIndex.get(id);
const findVariant = (b, v) => variantIndex.get(b?.id)?.get(v);
function miniSummary(rows) {
  return rows.map((i) => `${i.displayName} ${i.quantity}개`).join(' · ');
}
// Combine only confirmed, equivalent catalog entries for presentation; never mutate the draft.
function reviewGroups(rows) {
  const groups = [],
    index = new Map();
  for (const i of rows) {
    const key =
      i.baseId &&
      i.variantId &&
      i.variantId !== 'unknown' &&
      ['confirmed', 'not_applicable'].includes(i.specification?.state) &&
      !D.reviewReasons(i).length
        ? JSON.stringify([
            i.baseId,
            i.variantId,
            i.displayName,
            i.specification.state,
            i.specification.value ?? null,
            [...i.operations].sort(),
            i.handling,
            i.dimension ?? null,
            i.carryPeople ?? null,
          ])
        : null;
    const group = key && index.get(key);
    if (group) {
      group.quantity += Number(i.quantity);
      group.groupIds.push(i.id);
    } else {
      const entry = { ...i, quantity: Number(i.quantity), groupIds: [i.id] };
      groups.push(entry);
      if (key) index.set(key, entry);
    }
  }
  return groups;
}
function line(i, actions = false) {
  const flags =
    i.operations.map((o) => `<span class="tag">${D.operationLabels[o]}</span>`).join('') +
    (D.reviewReasons(i).length ? `<span class="tag warning">확인 필요</span>` : '');
  const content =
    `<span class="row-main"><span class="compact-item-name"><strong>${e(i.displayName)}</strong>` +
    `${flags ? `<span class="tags">${flags}</span>` : ''}</span>${i.dimension ? `<small>${i.dimension.width}×${i.dimension.depth}×${i.dimension.height}cm · ${i.carryPeople === '3plus' ? '3명 이상' : i.carryPeople + '명'} 운반</small>` : ''}</span>` +
    `<span class="qty">${i.quantity}개</span>`;
  if (!actions) return `<div class="item-line compact-item-line">${content}</div>`;
  if (quantityOnly(i.baseId && findBase(i.baseId))) {
    const ids = e(JSON.stringify(i.groupIds || [i.id]));
    return (
      `<div class="item-line compact-item-line review-fixed-row" data-base-id="` +
      `${e(i.baseId)}" data-review-id="${e(i.id)}"><span class="row-main"><strong>` +
      `${e(i.displayName)}</strong></span><div class="inline-quantity" role="group" aria-label="` +
      `${e(i.displayName)} 수량"><button type="button" data-action="review-qty" data-id="` +
      `${e(i.id)}" data-ids="${ids}" data-delta="-1" aria-label="${e(i.displayName)} 줄이기">` +
      `${icon('minus')}</button><output aria-live="polite">${i.quantity}</output>` +
      `<button type="button" data-action="review-qty" data-id="${e(i.id)}" data-ids="` +
      `${ids}" data-delta="1" aria-label="${e(i.displayName)} 늘리기" ${i.quantity >= 999 ? 'disabled' : ''}>` +
      `${icon('plus')}</button></div></div>`
    );
  }
  const grouped = i.groupIds?.length > 1,
    attrs = grouped
      ? `data-action="edit-review-group" data-id="${e(i.id)}" data-ids="${e(JSON.stringify(i.groupIds))}"`
      : `data-action="edit-item" data-id="${e(i.id)}"`;
  return (
    `<button type="button" class="item-line compact-item-line review-tap-row" ` +
    `${attrs} aria-label="${e(i.displayName)} ${i.quantity}개 수정" aria-haspopup="dialog">` +
    `${content}<span class="review-row-edit" aria-hidden="true">${icon('edit')}</span></button>`
  );
}

function recentRows(x) {
  return [...D.movingItems(x)].reverse();
}
const quantityOnly = I.quantityOnly;
function catalogRow(b, rows = []) {
  const count = D.countItems(rows);
  if (quantityOnly(b))
    return (
      `<div class="catalog-row quantity-only ${count ? 'selected' : ''}" data-base-id="` +
      `${b.id}"><span class="row-icon">${icon(baseIcon[b.id])}</span><span class="row-main">` +
      `<strong>${e(b.label)}</strong></span><div class="inline-quantity" role="group" aria-label="` +
      `${e(b.label)} 수량"><button type="button" data-action="catalog-qty" data-id="` +
      `${b.id}" data-delta="-1" aria-label="${e(b.label)} 줄이기" ${count === 0 ? 'disabled' : ''}>` +
      `${icon('minus')}</button><output aria-live="polite">${count}</output><button type="button" data-action="catalog-qty" data-id="` +
      `${b.id}" data-delta="1" aria-label="${e(b.label)} 늘리기" ${count >= 999 ? 'disabled' : ''}>` +
      `${icon('plus')}</button></div></div>`
    );
  const desc = rows.length ? miniSummary(rows) : '';
  return (
    `<button type="button" class="catalog-row ${rows.length ? 'selected' : ''}" data-action="open-item" data-id="` +
    `${b.id}" aria-label="${e(b.label + (rows.length ? ', ' + count + '개 선택됨, 편집' : ', 추가'))}">` +
    `<span class="row-icon">${icon(baseIcon[b.id])}</span><span class="row-main">` +
    `<strong>${e(b.label)}</strong>${desc ? `<small title="${e(desc)}">${e(desc)}</small>` : ''}</span>` +
    `<span class="row-action ${rows.length ? 'catalog-selected-action' : ''}" aria-hidden="true">` +
    `${
      rows.length
        ? `<span class="catalog-selection-pill"><span class="catalog-check">${icon('check')}</span>` +
          `<span class="catalog-count-label"><span class="catalog-count">${count > 999 ? '999+' : count}</span>개</span></span>`
        : icon('plus')
    }</span></button>`
  );
}
function categoryItems(category = session.category) {
  return catalog.items.filter((b) => b.category === category);
}
const commonInventoryChecks = I.commonChecks.map(({ key, label, category }) => [key, label, category]);
function pendingInventory(x) {
  return I.inspectInventory(x).pending;
}
function inventoryNext(x) {
  const pending = pendingInventory(x);
  const current = pending.find((p) => p.category === session.category);
  if (current) return { ...current, mode: 'blocked', pendingLabel: current.label, label: '다음' };
  const next = pending[0];
  return next ? { ...next, mode: 'next', label: '다음' } : { mode: 'finish', label: '짐 입력 완료' };
}
function inventoryNextLabel(x) {
  return inventoryNext(x).label;
}
function catalogResults(x, items = categoryItems()) {
  const { byBase: grouped, answers, pendingCommon } = I.inspectInventory(x);
  return (
    `<div class="catalog-list">${items
      .map((b) => {
        const rows = grouped.get(b.id) || [],
          check =
            commonInventoryChecks.some(([id]) => id === b.id) &&
            !rows.length &&
            answers[session.category] !== 'none';
        return check
          ? `<div class="catalog-check-row${pendingCommon.some((p) => p.key === b.id) ? ' needs-confirmation' : ''}" data-check-item="` +
              `${b.id}">${catalogRow(b, rows)}<button type="button" role="checkbox" class="catalog-item-none ` +
              `${x.omissions[b.id] ? 'checked' : ''}" aria-checked="${!!x.omissions[b.id]}" aria-label="` +
              `${e(b.label)} 없음" data-action="omit" data-id="${b.id}">${x.omissions[b.id] ? icon('check') : ''}없음</button></div>`
          : catalogRow(b, rows);
      })
      .join('')}` + `${absenceButton(x, session.category)}</div>`
  );
}
function absenceButton(x, c, action = 'category-none') {
  const checked = I.inspectInventory(x).answers[c] === 'none';
  if (action === 'category-none')
    return (
      `<button type="button" class="catalog-row catalog-none ${checked ? 'selected' : ''}" role="checkbox" aria-checked="` +
      `${checked}" aria-label="${e(D.categoryLabels[c] + ' 없음')}" data-action="` +
      `${action}" data-id="${c}"><span class="row-icon">${icon('none')}</span>` +
      `<span class="row-main none-label"><strong>없음</strong><small>없으면 꼭 체크해주세요</small></span>` +
      `<span class="row-action"><span class="absence-box">${checked ? icon('check') : ''}</span></span></button>`
    );
  return (
    `<button class="absence-check ${checked ? 'checked' : ''}" type="button" role="checkbox" aria-checked="` +
    `${checked}" aria-label="${e(D.categoryLabels[c] + ' 없음')}" data-action="` +
    `${action}" data-id="${c}"><span class="absence-box" aria-hidden="true">` +
    `${checked ? icon('check') : ''}</span>없음</button>`
  );
}
function manualInventory(x) {
  return recentRows(x)
    .filter((i) => !i.baseId)
    .map(
      (i) =>
        `<button type="button" class="catalog-row manual-item-row selected" data-action="edit-item" data-id="` +
        `${e(i.id)}" data-item-id="${e(i.id)}" aria-label="${e(i.displayName)} 상세 수정">` +
        `<span class="row-icon">${photoThumbnail(i.photoId) || icon('box')}</span>` +
        `<span class="row-main"><strong>${e(i.displayName)}</strong><small>${i.dimension ? e(i.dimension.width + '×' + i.dimension.depth + '×' + i.dimension.height + 'cm') : '크기 미확정'} · ` +
        `${i.quantity}개</small></span><span class="row-action">${icon('chevron')}</span></button>`,
    )
    .join('');
}
function inventory(x) {
  const matches = categoryItems(),
    { answers, pending } = I.inspectInventory(x);
  const tabs = D.categories
    .map((c) => {
      const checked = answers[c] !== 'unanswered' && !pending.some((p) => p.category === c);
      return (
        `<button type="button" class="tab ${session.category === c ? 'on' : ''}" data-action="tab" data-id="` +
        `${c}" aria-pressed="${session.category === c}" aria-label="${e(D.categoryLabels[c])}` +
        `${checked ? ', 확인 완료' : ''}"><span>${D.categoryLabels[c]}</span>${checked ? `<span class="category-tab-check" aria-hidden="true">${icon('check')}</span>` : ''}</button>`
      );
    })
    .join('');
  return (
    card(
      `<div id="catalog-controls" class="catalog-controls"><div class="tabs" role="group" aria-label="짐 분류">` +
        `${tabs}</div></div><div id="catalog-results">${catalogResults(x, matches)}</div>` +
        `<div class="other-inventory" role="group" aria-label="목록에 없는 짐"><button type="button" class="catalog-row catalog-manual-add" data-action="open-manual">` +
        `<span class="row-icon">${icon('box')}</span><span class="row-main"><strong>목록에 없는 짐</strong></span>` +
        `<span class="row-action">${icon('plus')}</span></button>${manualInventory(x)}</div>`,
      'inventory-catalog',
    ) +
    (D.conflicts(x).length
      ? note(
          `<strong>이사 방식 확인</strong>${e(
            D.conflicts(x)
              .map((i) => i.displayName)
              .join(', '),
          )} · 반포장 또는 포장 필요`,
          'warning',
        )
      : '')
  );
}
function selectedRow(i) {
  const name = e(i.displayName),
    id = e(i.id),
    pending = D.reviewReasons(i).length;
  const fixed = quantityOnly(i.baseId && findBase(i.baseId));
  const detail = i.dimension
    ? `<small class="selected-detail">${i.dimension.width}×${i.dimension.depth}×${i.dimension.height}cm · ${i.carryPeople === '3plus' ? '3명 이상' : i.carryPeople + '명'} 운반</small>`
    : '';
  return (
    `<div class="selected-row" data-item-id="${id}"><${fixed ? 'div class="selected-edit quantity-only-name"' : 'button class="selected-edit" type="button" data-action="edit-item" data-id="' + id + '" aria-label="' + name + ' 규격·종류 수정"'}>` +
    `<span class="selected-icon">${photoThumbnail(i.photoId) || icon(baseIcon[i.baseId] || 'box')}</span>` +
    `<span class="selected-main"><span class="selected-name"><strong>${name}</strong></span>` +
    `${detail}${pending ? '<span class="selected-pending">확인 필요</span>' : ''}</span>` +
    `${fixed ? '' : `<span class="selected-edit-chevron" aria-hidden="true">${icon('chevron')}</span>`}</` +
    `${fixed ? 'div' : 'button'}><div class="selected-actions"><div class="summary-stepper" role="group" aria-label="` +
    `${name} 수량"><button type="button" data-action="summary-qty" data-id="${id}" data-delta="-1" aria-label="` +
    `${name} 수량 줄이기" ${i.quantity <= 0 ? 'disabled' : ''}>−</button><output class="mono">` +
    `${i.quantity}개</output><button type="button" data-action="summary-qty" data-id="` +
    `${id}" data-delta="1" aria-label="${name} 수량 늘리기" ${i.quantity >= 999 ? 'disabled' : ''}>+</button></div>` +
    `<button class="selected-delete" type="button" data-action="summary-delete" data-id="` +
    `${id}" aria-label="${name} 삭제">${icon('close')}</button></div></div>`
  );
}
function selectedList(x, ids = null) {
  const rows = recentRows(x).filter((i) => !ids || ids.includes(i.id));
  return rows.length
    ? `<div class="selected-list">${rows.map(selectedRow).join('')}</div>`
    : `<div class="selected-empty"><span>${icon('box')}</span><h3>아직 선택한 짐이 없어요.</h3></div>`;
}
function reviewFlags(x) {
  return {
    conflict: D.conflicts(x).length > 0,
    packer: x.moveType === 'packing' && x.dedicatedPacker === null,
    missing: I.inspectInventory(x).pending.length > 0,
    jobs: hasJobs(x),
  };
}
function reviewParts(x) {
  const moves = D.movingItems(x);
  const jobs = moves.filter(
    (i) =>
      i.baseId &&
      (['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(i.variantId) ||
        ['air_conditioner', 'washing_machine', 'tv', 'bed', 'wardrobe', 'hanger'].includes(i.baseId)),
  );
  const list = () =>
    card(
      `<div class="section-head"><h2>옮길 짐 ${reviewGroups(moves).length}종 · ${D.countItems(moves)}개</h2>` +
        `${btn('짐 수정', 'back-inventory', 'small soft')}</div>${
          moves.length
            ? reviewGroups(moves)
                .map((i) => line(i, true))
                .join('')
            : '<div class="empty-state">등록한 물품이 없어요. 박스만 옮길 수도 있어요.</div>'
        }`,
    );
  const missingCard = () => card('<h2>분류별 확인</h2>' + reviewMissingMarkup(x));
  const jobsCard = () =>
    jobs.length
      ? card(
          `<h2>분해·설치가 필요한 짐</h2><div class="group job-list">${jobs
            .map(
              (i) =>
                `<div class="operation-row job-row"><strong>${e(i.displayName)}</strong>` +
                `<div class="chips">${(['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(
                  i.variantId,
                )
                  ? ['detach']
                  : ['air_conditioner', 'tv', 'washing_machine'].includes(i.baseId)
                    ? ['detach', 'install']
                    : ['disassemble', 'assemble']
                )
                  .map(
                    (op) =>
                      `<button class="chip ${i.operations.includes(op) ? 'on' : ''}" type="button" data-action="operation" data-id="` +
                      `${i.id}" data-op="${op}" aria-pressed="${i.operations.includes(op)}">${D.operationLabels[op]}</button>`,
                  )
                  .join('')}</div></div>`,
            )
            .join('')}</div>`,
        )
      : '';
  const boxes = () =>
    card(
      `<div class="section-head"><h2>잔짐 박스</h2><span class="tag">${D.boxPacking(x) === 'mover' ? '당일 기사님 포장' : '고객님 직접 포장'}</span></div>` +
        `${x.sizeBand === 'under10' ? `<p class="caption">10평 이하 권장: 10~20개</p><div class="chips" style="margin:10px 0">${[0, 10, 15, 20].map((v) => chip(v + '개', 'boxCount', v, (x.boxCount ?? 0) === v)).join('')}</div>` : x.sizeBand === 'small_cargo' ? `<div class="chips" style="margin:10px 0">${[0, 5, 10].map((v) => chip(v + '개', 'boxCount', v, (x.boxCount ?? 0) === v)).join('')}</div>` : ''}` +
        `<div class="helper-row"><span>박스 개수</span>${stepper('boxCount', x.boxCount ?? 0, 0, 999)}</div>`,
    );
  const conflict = () =>
    D.conflicts(x).length
      ? card(
          `<div class="notice warning"><strong>현재 일반이사로 옮기기 어려운 짐</strong>${e(
            D.conflicts(x)
              .map((i) => i.displayName)
              .join(', '),
          )}` +
            `<p>반포장 또는 포장이사로 변경해 주세요.</p></div><div class="group"><div class="choice-grid">` +
            `${choice('반포장이사', '', 'moveType', 'half_packing', false)}${choice('포장이사', '', 'moveType', 'packing', false)}</div>` +
            `${x.moveType === 'packing' ? `<div class="chips">${chip('전담 인력 포함', 'dedicatedPacker', true, x.dedicatedPacker === true)}${chip('전담 인력 없이', 'dedicatedPacker', false, x.dedicatedPacker === false)}</div>` : ''}</div>`,
        )
      : '';
  const packer = () =>
    x.moveType === 'packing' && x.dedicatedPacker === null
      ? card(
          `<h3>포장 전담 인력 여부</h3><div class="chips" style="margin-top:10px">${chip('전담 인력 포함', 'dedicatedPacker', true, false)}${chip('전담 인력 없이', 'dedicatedPacker', false, false)}</div>`,
        )
      : '';
  return {
    get list() {
      return list();
    },
    get missing() {
      return missingCard();
    },
    get jobs() {
      return jobsCard();
    },
    get boxes() {
      return boxes();
    },
    get conflict() {
      return conflict();
    },
    get packer() {
      return packer();
    },
  };
}
function reviewFull(x) {
  const p = reviewParts(x);
  return [p.conflict, p.packer, p.missing, p.boxes, p.jobs, p.list].join('');
}
function extraSummary(x) {
  const has = x.items.some((i) => i.handling !== 'move') || !!x.note.trim();
  return (
    `<section class="card compact-extra"><div class="section-head"><div><h2>추가 요청 ` +
    `<small class="caption">(선택)</small></h2><span class="caption">${e(has ? extraSummaryText(x) : '필요한 경우에만 추가해 주세요.')}</span></div>` +
    `${btn(has ? '수정' : '추가', 'edit-section', 'small outline', 'data-section="5"')}</div></section>`
  );
}
function review(x) {
  if (session.editor?.kind === 'section') return reviewFull(x);
  const p = reviewParts(x),
    moves = D.movingItems(x);
  const summary =
    `<section class="card completed-question"><div class="completed-check">` +
    `${icon('check')}</div><div class="completed-value"><span>옮길 짐</span><strong>` +
    `${moves.length}종 · ${D.countItems(moves)}개</strong></div>${btn('수정', 'back-inventory', 'small soft')}</section>`;
  const unresolved = p.conflict || p.packer || p.missing;
  if (unresolved)
    return (
      asQuestion(unresolved, p.conflict ? 'q-conflict' : p.packer ? 'q-review-packer' : 'q-missing') + summary
    );
  if (x.boxCount == null || x.uiBoxEditing) return asQuestion(p.boxes, 'q-boxes') + summary;
  return (
    (p.jobs ? asQuestion(p.jobs, 'q-jobs') : '') +
    asQuestion(extraSummary(x), 'q-extra') +
    completedQuestion(
      '잔짐 박스',
      e(x.boxCount + '개 · ' + (D.boxPacking(x) === 'mover' ? '기사님 포장' : '직접 포장')),
      4,
    ) +
    summary +
    `<details class="card inventory-review-list"><summary>전체 짐 목록 보기</summary>${p.list}</details>`
  );
}
function reviewMissingMarkup(x) {
  const { pendingCategories, pendingCommon } = I.inspectInventory(x);
  const categories = pendingCategories.map((p) => p.category),
    common = pendingCommon.map((p) => [p.key, p.label, p.category]);
  const row = (label, actions, key) =>
    `<div class="review-confirmation needs-answer" data-check-key="${key}"><div class="review-info"><strong>${e(label)}</strong></div><div class="review-actions">${actions}</div></div>`;
  const cat = categories
    .map((c) =>
      row(
        D.categoryLabels[c] + (c === 'furniture' ? '가 있나요?' : '이 있나요?'),
        btn('추가', 'review-category-add', 'small outline', `data-id="${c}"`) +
          absenceButton(x, c, 'review-none'),
        c,
      ),
    )
    .join('');
  const main = common
    .map(([id, label]) =>
      row(
        label + '도 옮기나요?',
        btn('추가', 'open-item', 'small outline', `data-id="${id}"`) +
          `<button type="button" role="checkbox" aria-checked="false" aria-label="${label} 없음" class="absence-check" data-action="omit" data-id="${id}"><span class="absence-box"></span>없음</button>`,
        id,
      ),
    )
    .join('');
  return (
    `<div class="review-compact">${cat ? `<div class="review-unlisted"><h3>미확인 분류</h3><div class="review-confirmations">${cat}</div></div>` : ''}` +
    `${main ? `<div class="review-common"><h3>빠뜨리기 쉬운 짐</h3>${main}</div>` : ''}</div>`
  );
}
function reviewChecklist(x) {
  const moves = reviewGroups(recentRows(x)),
    pending = reviewFlags(x).missing;
  const list =
    `<details class="review-registered"><summary><span>등록한 짐 <b>${moves.length}종 · ` +
    `${D.countItems(moves)}개</b></span><span class="review-disclosure">${icon('chevron')}</span></summary>` +
    `<div class="review-item-list"><div class="review-selected sr-only"><strong>등록한 짐</strong>` +
    `<span>${moves.length}종 · ${D.countItems(moves)}개</span></div>${moves.length ? moves.map((i) => line(i, true)).join('') : '<p class="review-empty">등록된 짐이 없어요.</p>'}</div></details>` +
    `<div class="review-back">${btn(icon('plus') + ' 짐 더 추가하기', 'back-inventory', 'review-add-link')}</div>`;
  return card(
    `<h2>${pending ? '추가로 확인할 짐' : '옮길 짐 확인 완료'}</h2>${pending ? '<p class="review-guidance">아직 확인하지 않은 짐만 답해 주세요.</p>' : ''}` +
      reviewMissingMarkup(x) +
      actionMarkup('review', '짐 확인 완료', 'confirm-card') +
      list,
    'question-card q-missing',
  );
}
export {
  inventoryNext,
  findBase,
  reviewFlags,
  inventory,
  review,
  reviewParts,
  recentRows,
  reviewGroups,
  selectedList,
  line,
  miniSummary,
  inventoryNextLabel,
  reviewChecklist,
  pendingInventory,
  findVariant,
};
