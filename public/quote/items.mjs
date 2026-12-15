import { findBase, findVariant } from './inventory.mjs';
import * as D from '../domain.mjs';
import { e, chip, get, select, note, stepper, input } from './ui.mjs';
import { session } from './session.mjs';
import { photoField } from '../photo-input.mjs';

function itemPlan(m, direct = false) {
  const result = [],
    problems = [];
  const rows = direct
    ? m.candidates.map((c) => ({ r: c.row, b: c.row.baseId && findBase(c.row.baseId), name: c.originalText }))
    : m.rows.map((r) => ({ r, b: findBase(m.baseId) }));
  const excluded = direct ? [] : m.excluded;
  for (const { r, b, name } of rows) {
    const issue = b ? rowError(r, b) : manualError(r);
    if (issue) {
      problems.push((name ? name + ': ' : '') + issue);
      continue;
    }
    const item = b ? rowToItem(r, b) : manualToItem(r),
      dup = duplicateRows(m.target, item, excluded);
    if (dup.length && b && !['same', 'different'].includes(r.duplicateMode)) {
      problems.push('같은 실물인지 확인해 주세요.');
      continue;
    }
    if (dup.length && r.duplicateMode === 'same') continue;
    result.push(item);
  }
  if (m.target.items.length - excluded.length + result.length > D.maxRows)
    problems.push('짐 목록 최대 ' + D.maxRows + '행에 도달했어요.');
  return { rows: result, issues: problems };
}
function initialRow(b, i = null) {
  return {
    id: i?.id || D.uid(),
    baseId: b.id,
    variantId: i?.variantId || (b.variants.length === 1 ? b.variants[0].id : ''),
    spec: i?.specification?.state === 'unknown' ? 'unknown' : i?.specification?.value || '',
    quantity: i?.quantity || 1,
    operations: i?.operations || [],
    source: i?.source || 'catalog',
    originalText: i?.originalText || '',
    duplicateMode: '',
    skip: false,
  };
}
function manualRow(i = null, name = '') {
  return {
    photoId: i?.photoId,
    id: i?.id || D.uid(),
    name: i?.displayName || name,
    quantity: i?.quantity || 1,
    unknown: i ? !i.dimension : null,
    width: i?.dimension?.width ?? '',
    depth: i?.dimension?.depth ?? '',
    height: i?.dimension?.height ?? '',
    approximate: i?.dimension?.approximate ?? true,
    carryPeople: i?.carryPeople ?? '',
    originalText: i?.originalText || '',
    duplicateMode: '',
    skip: false,
  };
}
function rowToItem(r, b) {
  const v = findVariant(b, r.variantId),
    state =
      r.variantId === 'unknown' || r.spec === 'unknown'
        ? 'unknown'
        : v?.specOptions.length
          ? 'confirmed'
          : 'not_applicable';
  return {
    id: r.id,
    source: r.source === 'text' ? 'text' : 'catalog',
    baseId: b.id,
    variantId: r.variantId,
    category: b.category,
    displayName:
      r.variantId === 'unknown'
        ? b.label + ' (유형 미확정)'
        : D.itemName(b, v, state === 'confirmed' ? { value: r.spec } : null) +
          (r.spec === 'unknown' ? ' (규격 미확정)' : ''),
    originalText: r.originalText || undefined,
    specification: { state, ...(state === 'confirmed' ? { value: r.spec } : {}) },
    quantity: Number(r.quantity),
    operations: r.operations || [],
    handling: 'move',
    pricingStatus: 'demo_priced',
    reviewReasons: [],
  };
}
function manualToItem(r, kind = 'move') {
  return {
    id: r.id,
    ...(r.photoId ? { photoId: r.photoId } : {}),
    source: r.originalText ? 'text' : 'manual',
    category: 'other',
    displayName: r.name.trim(),
    originalText: r.originalText || undefined,
    specification: { state: r.unknown ? 'unknown' : 'confirmed' },
    ...(r.unknown
      ? {}
      : {
          dimension: {
            width: Number(r.width),
            depth: Number(r.depth),
            height: Number(r.height),
            approximate: !!r.approximate,
          },
          carryPeople: r.carryPeople === '3plus' ? '3plus' : Number(r.carryPeople),
        }),
    quantity: Number(r.quantity),
    operations: [],
    handling: kind,
    pricingStatus: 'needs_review',
    reviewReasons: [],
  };
}
function rowError(r, b) {
  if (!r.variantId || (!findVariant(b, r.variantId) && r.variantId !== 'unknown'))
    return '물품 유형을 선택해 주세요.';
  const v = findVariant(b, r.variantId);
  if (v?.specOptions.length && r.spec !== 'unknown' && !v.specOptions.includes(r.spec))
    return '규격을 선택해 주세요. 잘 모르겠다면 미확정으로 남길 수 있어요.';
  if (!Number.isInteger(Number(r.quantity)) || Number(r.quantity) < 1 || Number(r.quantity) > 999)
    return '수량은 1~999개로 입력해 주세요.';
  return null;
}
function manualError(r) {
  if (!r.name?.trim() || r.name.length > 100) return '물품명을 입력해 주세요.';
  if (!Number.isInteger(Number(r.quantity)) || Number(r.quantity) < 1 || Number(r.quantity) > 999)
    return '수량은 1~999개로 입력해 주세요.';
  if (typeof r.unknown !== 'boolean') return '크기를 입력하거나 크기를 모른다고 선택해 주세요.';
  if (
    !r.unknown &&
    (!['width', 'depth', 'height'].every((k) => Number(r[k]) > 0 && Number(r[k]) <= 2000) ||
      ![1, 2, '3plus'].includes(r.carryPeople))
  )
    return '가로·세로·높이와 운반 인원을 확인해 주세요.';
  return null;
}
function canonical(i) {
  const n = D.norm(i.displayName).replace('일반정수기냉장고', '정수기냉장고');
  return n;
}
function duplicateRows(target, candidate, excluded = []) {
  return D.movingItems(target).filter(
    (i) =>
      !excluded.includes(i.id) &&
      i.id !== candidate.id &&
      ((candidate.variantId &&
        i.variantId === candidate.variantId &&
        candidate.variantId !== 'unknown' &&
        i.specification?.value === candidate.specification?.value) ||
        canonical(i) === canonical(candidate)),
  );
}
function duplicateUi(r, i, target, excluded = []) {
  const dup = duplicateRows(target, i, excluded);
  return dup.length
    ? `<div class="notice warning" style="margin-top:10px"><strong>비슷한 짐이 이미 있어요</strong>` +
        `${e(dup.map((i) => i.displayName + ' ' + i.quantity + '개').join(' · '))}` +
        `<div class="chips" style="margin-top:7px">${chip('같은 실물이에요', r + '.duplicateMode', 'same', get(session.editor, r + '.duplicateMode') === 'same')}` +
        `${chip('다른 실물이에요', r + '.duplicateMode', 'different', get(session.editor, r + '.duplicateMode') === 'different')}</div></div>`
    : '';
}
function editorRow(b, r, path, index, total) {
  let v = findVariant(b, r.variantId);
  let specs = v?.specOptions || [];
  return (
    `<section class="editor-line"><div class="line-label"><span>${b.label} ` +
    `${index + 1}</span>${total > 1 ? `<button class="delete-line" data-action="remove-editor-row" data-index="${index}">행 삭제</button>` : ''}</div>` +
    `${b.variants.length > 1 ? select('종류', path + '.variantId', r.variantId, [{ value: '', label: '종류 선택' }, ...b.variants.map((v) => ({ value: v.id, label: v.label })), { value: 'unknown', label: '잘 모르겠어요' }]) : `<div class="field-title">${e(b.variants[0].label)}</div>`}` +
    `${specs.length ? `<span class="field-title">규격</span><div class="chips">${specs.map((s) => chip(s, path + '.spec', s, r.spec === s)).join('')}${chip('잘 모르겠어요', path + '.spec', 'unknown', r.spec === 'unknown')}</div>` : ''}` +
    `${r.variantId === 'unknown' || r.spec === 'unknown' ? `<div style="margin-top:10px">${note('규격 미확정 · 견적 제외', 'warning')}</div>` : ''}` +
    `<div class="editor-qty"><span class="field-title">수량</span>${stepper(path + '.quantity', r.quantity, 1, 999)}</div>` +
    `${r.variantId && !rowError({ ...r, quantity: 1 }, b) ? duplicateUi(path, rowToItem(r, b), session.editor.target, session.editor.excluded || []) : ''}</section>`
  );
}
function manualEditor(r, path) {
  return (
    `${input('물품명', path + '.name', r.name, '예: 스쿼트랙', 'text', 'maxlength="100"')}` +
    `${r.originalText ? `<div class="caption" style="margin-bottom:8px">원문: ${e(r.originalText)}</div>` : ''}` +
    `${path === 'row' ? photoField(session.editor) : ''}<div class="field-title">크기를 알고 계신가요?</div>` +
    `<div class="chips">${chip('크기 입력', path + '.unknown', false, r.unknown === false)}` +
    `${chip('크기를 몰라요', path + '.unknown', true, r.unknown === true)}</div>${
      r.unknown === false
        ? `<div class="grid3" style="margin-top:12px">${input('가로 (cm)', path + '.width', r.width, '120', 'number', 'min="1" max="2000" inputmode="decimal"')}` +
          `${input('세로 (cm)', path + '.depth', r.depth, '110', 'number', 'min="1" max="2000" inputmode="decimal"')}` +
          `${input('높이 (cm)', path + '.height', r.height, '210', 'number', 'min="1" max="2000" inputmode="decimal"')}</div>` +
          `<label class="checkbox-line"><input type="checkbox" data-bind="${path}.approximate" ` +
          `${r.approximate ? 'checked' : ''}>대략적인 크기입니다.</label><span class="field-title">몇 명이 들 수 있나요?</span>` +
          `<div class="chips">${chip('혼자', path + '.carryPeople', 1, r.carryPeople === 1)}` +
          `${chip('두 명', path + '.carryPeople', 2, r.carryPeople === 2)}${chip('3명 이상', path + '.carryPeople', '3plus', r.carryPeople === '3plus')}</div>`
        : r.unknown === true
          ? `<div style="margin-top:10px">${note('크기 미확정 · 견적 제외', 'warning')}</div>`
          : ''
    }` +
    `<div class="editor-qty"><span class="field-title">수량</span>${stepper(path + '.quantity', r.quantity, 1, 999)}</div>`
  );
}
export { rowToItem, initialRow, manualRow, itemPlan, manualError, manualToItem, editorRow, manualEditor };
