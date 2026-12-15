import * as D from './domain.mjs';

export const commonChecks = Object.freeze([
  { key: 'washing_machine', label: '세탁기', category: 'large_appliance' },
  { key: 'bed', label: '침대', category: 'furniture' },
]);
export const quantityOnly = (base) =>
  !!base && base.variants.length === 1 && !base.variants[0].specOptions.length;

// Explicit absence and actual moving rows are the only sources of completion.
// A deleted last row is unanswered, never an inferred "none".
export function inspectInventory(d) {
  const moves = D.movingItems(d),
    byBase = new Map(),
    byCategory = new Map(D.categories.map((c) => [c, []]));
  for (const row of moves) {
    if (row.baseId) {
      if (!byBase.has(row.baseId)) byBase.set(row.baseId, []);
      byBase.get(row.baseId).push(row);
    }
    byCategory.get(row.category)?.push(row);
  }
  const answers = Object.fromEntries(
    D.categories.map((c) => [
      c,
      byCategory.get(c).length ? 'selected' : d.categoryAnswers?.[c] === 'none' ? 'none' : 'unanswered',
    ]),
  );
  const pendingCategories = D.categories
    .filter((c) => answers[c] === 'unanswered')
    .map((c) => ({ category: c, key: c, label: D.categoryLabels[c] }));
  const pendingCommon = commonChecks.filter(
    (c) => answers[c.category] === 'selected' && !byBase.has(c.key) && d.omissions?.[c.key] !== true,
  );
  return {
    moves,
    byBase,
    byCategory,
    answers,
    pendingCategories,
    pendingCommon,
    pending: [...pendingCategories, ...pendingCommon],
  };
}

export function reconcileInventory(d) {
  for (const i of d.items)
    if (typeof i.quantity === 'string' && /^[1-9]\d{0,2}$/.test(i.quantity)) i.quantity = Number(i.quantity);
  d.items = d.items.filter((i) => Number(i.quantity) !== 0);
  const { answers, byBase } = inspectInventory(d);
  d.categoryAnswers = { ...d.categoryAnswers, ...answers };
  d.omissions ??= {};
  for (const { key } of commonChecks) if (byBase.has(key)) d.omissions[key] = false;
  return d;
}

export function pendingGuidance(pending, currentCategory) {
  if (!pending) return '';
  if (pending.key === pending.category)
    return (
      (pending.category === currentCategory ? '' : pending.label + ' 탭에서 ') +
      '짐을 추가하거나 없음에 체크해 주세요.'
    );
  const prefix = pending.category === currentCategory ? '' : D.categoryLabels[pending.category] + ' 탭에서 ';
  return prefix + pending.label + '를' + ' 추가하거나 없음에 체크해 주세요.';
}

const fail = (reason) => ({ changed: false, reason });
const noop = () => ({ changed: false });
// One transaction for all three inventory surfaces and extra requests.
// Work on a copy first; a rejected operation cannot partially mutate a draft.
export function mutateInventory(d, command) {
  const next = {
    ...d,
    items: d.items.map((i) => ({ ...i, operations: [...(i.operations || [])] })),
    categoryAnswers: { ...d.categoryAnswers },
    omissions: { ...d.omissions },
  };
  const moving = () => D.movingItems(next),
    idSet = (ids) => new Set(ids || []);
  const moveRows = (ids) => {
    const set = idSet(ids);
    return moving().filter((i) => set.has(i.id));
  };
  switch (command.type) {
    case 'quantity': {
      const delta = Number(command.delta);
      if (![-1, 1].includes(delta)) return noop();
      const base = command.base;
      if (base && !quantityOnly(base)) return noop();
      const rows = base ? moving().filter((i) => i.baseId === base.id) : moveRows(command.ids);
      const total = D.countItems(rows);
      if (total + delta < 0 || total + delta > 999) return noop();
      if (delta < 0) {
        const row = rows.at(-1);
        if (!row) return noop();
        if (Number(row.quantity) === 1) next.items = next.items.filter((i) => i.id !== row.id);
        else row.quantity = Number(row.quantity) - 1;
      } else {
        const row = base
          ? [...rows]
              .reverse()
              .find((i) => i.variantId === base.variants[0].id && i.specification?.state === 'not_applicable')
          : rows.at(-1);
        if (row) row.quantity = Number(row.quantity) + 1;
        else if (base && command.createRow) next.items.push(command.createRow(base));
        else return noop();
      }
      break;
    }
    case 'replace': {
      const remove = idSet(command.removeIds);
      next.items = next.items.filter((i) => !remove.has(i.id));
      next.items.push(...(command.rows || []).map((i) => ({ ...i, quantity: Number(i.quantity) })));
      break;
    }
    case 'remove': {
      const ids = idSet(command.ids);
      const rows = next.items.filter((i) => !ids.has(i.id));
      if (rows.length === next.items.length) return noop();
      next.items = rows;
      break;
    }
    case 'category-none': {
      const c = command.category;
      if (!D.categories.includes(c)) return noop();
      if (next.categoryAnswers[c] === 'none' && !command.force) {
        next.categoryAnswers[c] = 'unanswered';
        break;
      }
      if (moving().some((i) => i.category === c) && !command.force)
        return { changed: false, needsConfirmation: true };
      next.items = next.items.filter((i) => i.handling !== 'move' || i.category !== c);
      next.categoryAnswers[c] = 'none';
      break;
    }
    case 'omit': {
      if (
        !commonChecks.some((c) => c.key === command.baseId) ||
        moving().some((i) => i.baseId === command.baseId)
      )
        return noop();
      next.omissions[command.baseId] = !next.omissions[command.baseId];
      break;
    }
    case 'operation': {
      const row = moving().find((i) => i.id === command.id);
      if (!row || !Object.hasOwn(D.operationLabels, command.operation)) return noop();
      row.operations = row.operations.includes(command.operation)
        ? row.operations.filter((v) => v !== command.operation)
        : [...row.operations, command.operation];
      break;
    }
    case 'dispose': {
      const row = moving().find((i) => i.id === command.id);
      if (!row) return noop();
      D.transferToDisposal(next, row.id, 1);
      break;
    }
    case 'restore': {
      if (!next.items.some((i) => i.id === command.id && i.handling === 'origin_disposal' && i.sourceItemId))
        return noop();
      D.restoreDisposal(next, command.id);
      break;
    }
    default:
      return noop();
  }
  if (next.items.length > D.maxRows) return fail('짐 목록 최대 ' + D.maxRows + '행에 도달했어요.');
  if (new Set(next.items.map((i) => i.id)).size !== next.items.length) return fail('중복된 물품이 있어요.');
  if (next.items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 999))
    return fail('수량은 1~999개로 입력해 주세요.');
  reconcileInventory(next);
  d.items = next.items;
  d.categoryAnswers = next.categoryAnswers;
  d.omissions = next.omissions;
  return { changed: true };
}
