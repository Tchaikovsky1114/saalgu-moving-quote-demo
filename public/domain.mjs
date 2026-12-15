export const categories = ['large_appliance', 'small_appliance', 'furniture'];
export const categoryLabels = {
  large_appliance: '대형 가전',
  small_appliance: '소형 가전',
  furniture: '가구',
  other: '기타 물품',
};
export const sizeBands = [
  { id: 'under10', label: '10평 이하', sub: '~33㎡' },
  { id: '11to20', label: '11~20평', sub: '36~66㎡' },
  { id: '21to45', label: '21~45평', sub: '69~149㎡' },
  { id: 'over46', label: '46평 이상', sub: '152㎡~' },
  { id: 'small_cargo', label: '용달 (작은 짐)', sub: '가구·가전 몇 개' },
];
export const moveTypes = [
  { id: 'packing', label: '포장이사', desc: '포장부터 운반, 정리까지' },
  { id: 'half_packing', label: '반포장이사', desc: '큰 짐은 맡기고, 잔짐은 함께 준비' },
  { id: 'general', label: '일반이사', desc: '포장은 직접, 운반은 맡기기' },
  { id: 'transport', label: '단순 운송', desc: '짐의 이동만 필요한 경우' },
  { id: 'storage', label: '보관이사', desc: '짐을 맡긴 후 다른 날에 받기' },
];
export const methodLabels = {
  elevator: '엘리베이터',
  stairs: '계단',
  ladder: '사다리차',
  sky: '스카이차',
  unknown: '모르겠어요',
};
// Floor inference is intentionally conservative: explicit floor > unambiguous room.
export function inferFloor(detail) {
  const text = String(detail ?? '')
    .normalize('NFKC')
    .trim();
  if (/반지하|옥탑|복층|층\s*\/|층\s*~/.test(text)) return null;
  const explicit = [...text.matchAll(/(지하|지상|[bB])?\s*(\d{1,3})(\.5)?\s*층/g)].map((m) => ({
    floorKind: m[1] === '지하' || /^[bB]$/.test(m[1] || '') ? 'basement' : 'ground',
    floor: Number(m[2]),
    floorHalf: !!m[3],
  }));
  const valid = (a) => a.floor >= 1 && a.floor <= 200 && (!a.floorHalf || a.floorKind === 'basement');
  if (explicit.length) {
    const a = explicit[0];
    return valid(a) && explicit.every((x) => JSON.stringify(x) === JSON.stringify(a)) ? a : null;
  }
  const rooms = [...text.matchAll(/(?:^|[^\d])([bB])?(\d{3,5})\s*호(?:실)?/g)];
  // A room number after a building number may omit 호; never infer from building alone.
  if (!rooms.length) {
    const m = text.match(/\d+\s*동\s*([bB])?(\d{3,5})\s*$/);
    if (m) rooms.push(m);
  }
  if (rooms.length !== 1) return null;
  const [, basement, room] = rooms[0];
  const a = {
    floorKind: basement ? 'basement' : 'ground',
    floor: Number(room.slice(0, -2)),
    floorHalf: false,
  };
  return valid(a) ? a : null;
}
export const availableMethods = (a) =>
  a?.floorKind === 'basement' ? ['elevator', 'stairs', 'unknown'] : Object.keys(methodLabels);
export const floorLabel = (a) =>
  a?.floor
    ? `${a.floorKind === 'basement' ? '지하' : '지상'} ${a.floor}${a.floorKind === 'basement' && a.floorHalf ? '.5' : ''}층`
    : '층수 미입력';
export const methodGuides = {
  elevator:
    '건물의 엘리베이터로 짐을 옮겨요. 이사 당일 사용 가능한지, 관리사무소 예약이 필요한지 확인해 주세요.',
  stairs:
    '작업자가 계단으로 짐을 나릅니다. 층수가 높거나 큰 짐이 있으면 작업 시간과 인력이 늘어날 수 있어요.',
  ladder:
    '차량에 설치된 사다리와 운반대를 이용해 창문이나 베란다로 짐을 옮겨요. 차량이 설 공간과 반입구가 필요하며 날씨에 따라 이용이 어려울 수 있어요.',
  sky: '굴절되는 붐과 작업대를 이용해 짐을 옮기는 방식이에요. 사다리차 접근이 어려운 곳에서도 가능할 수 있지만 현장 공간과 반입구 확인이 필요해요.',
  unknown:
    '운반 환경을 아직 모르는 경우 선택하세요. 상담에서 건물 조건을 확인한 뒤 운반 방식과 비용을 확정합니다.',
};
export const handlingLabels = {
  move: '옮길 짐',
  origin_disposal: '출발지에서 버릴 짐',
  destination_move_in: '도착지에서 집 안으로 옮길 짐',
  destination_disposal: '도착지에서 버릴 짐',
};
export const operationLabels = { disassemble: '분해', assemble: '조립', detach: '분리', install: '설치' };
export const maxRows = 120;
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const localDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const dayAdd = (d, n) => {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const dayDiff = (a, b) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const isDate = (d) =>
  typeof d === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  !isNaN(Date.parse(d + 'T00:00:00Z')) &&
  new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const timeLabel = (t) =>
  t
    ? `${Number(t.split(':')[0]) < 12 ? '오전' : '오후'} ${Number(t.split(':')[0]) % 12 || 12}시 ${t.split(':')[1]}분`
    : '미정';
export const dateLabel = (d) =>
  isDate(d)
    ? new Intl.DateTimeFormat('ko-KR', {
        month: 'long',
        day: 'numeric',
        weekday: 'short',
        timeZone: 'UTC',
      }).format(new Date(d + 'T00:00:00Z'))
    : '미정';
export const moveLabel = (d) =>
  d === 'small_cargo' ? '용달 (작은 짐)' : moveTypes.find((v) => v.id === d)?.label || '미선택';
export const sizeLabel = (s) => sizeBands.find((v) => v.id === s)?.label || '미선택';
export const money = (n) => new Intl.NumberFormat('ko-KR').format(n) + '원';
export const isTransport = (d) => ['transport', 'small_cargo'].includes(d.moveType);
export const boxPacking = (d) =>
  ['packing', 'half_packing'].includes(d.moveType) ||
  (d.moveType === 'storage' && ['packing', 'half_packing'].includes(d.storagePacking))
    ? 'mover'
    : d.moveType
      ? 'customer'
      : 'unknown';
export const defaultApplicant = Object.freeze({ name: '테스터', phone: '010-1234-5678' });
export const phoneDigits = (p) => String(p ?? '').replace(/[-\s]/g, '');
export const validPhone = (p) => typeof p === 'string' && /^010\d{8}$/.test(phoneDigits(p));
export function upgradeContactDraft(d) {
  if (d.uiContactVersion !== 1) {
    if (d.demoConsent !== true && d.contactSame !== false) d.contactSame = null;
    d.uiContactVersion = 1;
  }
  d.applicant = { ...defaultApplicant };
  d.siteContact ??= { name: '', phone: '' };
  delete d.demoConsent;
  return d;
}
export function safeStoredContact(payload) {
  for (const k of ['applicant', 'siteContact']) {
    const c = payload[k];
    if (c && validPhone(c.phone)) {
      payload[k] = {
        name: k === 'applicant' ? '신청자' : '별도 연락처',
        phone: '010-****-' + phoneDigits(c.phone).slice(-4),
      };
    }
  }
  delete payload.demoConsent;
  delete payload.uiContactVersion;
  return payload;
}
export function blank() {
  return {
    id: uid(),
    revision: 0,
    currentStep: 0,
    status: 'draft',
    sizeBand: '',
    moveType: '',
    storagePacking: '',
    dedicatedPacker: null,
    origin: {
      label: '',
      detail: '',
      floorKind: 'ground',
      floor: '',
      floorHalf: null,
      method: '',
      helpers: { male: 0, female: 0 },
    },
    destination: {
      label: '',
      detail: '',
      floorKind: 'ground',
      floor: '',
      floorHalf: null,
      method: '',
      helpers: { male: 0, female: 0 },
    },
    applicant: { ...defaultApplicant },
    contactSame: null,
    siteContact: { name: '', phone: '' },
    uiContactVersion: 1,
    uiAbsenceVersion: 2,
    categoryAnswers: Object.fromEntries(categories.map((c) => [c, 'unanswered'])),
    items: [],
    omissions: {},
    boxCount: null,
    boxPackingBy: 'unknown',
    rideAlong: null,
    schedule: { pickupDate: '', pickupTime: '', deliveryDate: '', deliveryTime: '' },
    note: '',
    quote: { mode: 'demo', currency: 'KRW', revision: 0 },
  };
}
export function setMove(d, type) {
  d.moveType = type;
  d.boxPackingBy = boxPacking(d);
  if (type !== 'packing' && !(type === 'storage' && d.storagePacking === 'packing')) d.dedicatedPacker = null;
}
export const movingItems = (d) => d.items.filter((i) => i.handling === 'move');
export const countItems = (rows) => rows.reduce((a, i) => a + Number(i.quantity || 0), 0);
export const conflicts = (d) =>
  d.moveType === 'general'
    ? movingItems(d).filter(
        (i) =>
          ['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(i.variantId) &&
          i.specification?.value === '2도어',
      )
    : [];
export function reviewReasons(i) {
  const r = [];
  if (i.source !== 'catalog' && !i.baseId)
    r.push(i.dimension ? '직접 입력 규격 확인' : '크기 또는 운반 조건 확인');
  if (i.variantId === 'unknown' || i.specification?.state === 'unknown') r.push('품목 유형·규격 확인');
  if (
    i.baseId &&
    ['recliner_bed', 'folding_bed', 'couch', 'combo', 'air_purifier_shared'].includes(i.variantId)
  )
    r.push('세부 규격 확인');
  return [...new Set(r)];
}
/** Old drafts cannot distinguish explicit absence from the former bulk-inference UI. */
export function upgradeAbsenceDraft(d) {
  if (d.uiAbsenceVersion === 2) return d;
  for (const c of categories)
    d.categoryAnswers[c] = movingItems(d).some((i) => i.category === c) ? 'selected' : 'unanswered';
  for (const id of ['washing_machine', 'bed']) delete d.omissions[id];
  d.uiAbsenceVersion = 2;
  return d;
}
export function migrateCatalogRows(d) {
  for (const i of d.items || []) {
    if (i.baseId === 'refrigerator' && i.variantId === 'kimchi_fridge') {
      const v = i.specification?.value;
      i.baseId = 'kimchi_refrigerator';
      i.category = 'large_appliance';
      i.variantId =
        v === '뚜껑형' ? 'kimchi_fridge_lid' : v === '스탠드형' ? 'kimchi_fridge_standing' : 'unknown';
      i.displayName = '김치냉장고' + (i.variantId === 'unknown' ? '' : ' ' + v);
      i.specification = { state: i.variantId === 'unknown' ? 'unknown' : 'not_applicable' };
    } else if (
      i.baseId === 'water_purifier' &&
      ['ice_dispenser_fridge', 'water_dispenser_fridge'].includes(i.variantId)
    ) {
      i.baseId = 'refrigerator';
      i.category = 'large_appliance';
      if (d.categoryAnswers && i.handling === 'move') {
        d.categoryAnswers.large_appliance = 'selected';
        if (!d.items.some((j) => j !== i && j.category === 'small_appliance' && j.handling === 'move'))
          d.categoryAnswers.small_appliance = 'unanswered';
      }
    }
  }
  return d;
}
export function enrich(d) {
  d.boxPackingBy = boxPacking(d);
  for (const i of d.items) {
    i.reviewReasons = reviewReasons(i);
    i.pricingStatus = i.reviewReasons.length
      ? i.dimension
        ? 'needs_review'
        : 'excluded_pending'
      : 'demo_priced';
  }
  d.quote = {
    mode: 'demo',
    currency: 'KRW',
    revision: d.revision,
    pendingItems: d.items.filter((i) => i.reviewReasons.length).map((i) => i.id),
  };
  return d;
}
export function priceCalculator(d) {
  if (!d.moveType) return () => null;
  let base =
    {
      packing: 210000,
      half_packing: 145000,
      general: 90000,
      transport: 55000,
      small_cargo: 50000,
      storage: 175000,
    }[d.moveType] || 90000;
  for (const i of d.items) {
    if (reviewReasons(i).length) continue;
    const rate =
      { large_appliance: 24000, small_appliance: 7000, furniture: 17000, other: 9000 }[i.category] || 9000;
    base += rate * i.quantity * (i.handling === 'move' ? 1 : 0.65) + i.operations.length * 10000 * i.quantity;
  }
  base += (d.boxCount || 0) * 2000;
  if (d.dedicatedPacker) base += 50000;
  if (d.rideAlong) base += 10000;
  return (date = d.schedule.pickupDate, delivery = d.schedule.deliveryDate) => {
    let amount = base;
    if (d.moveType === 'storage' && isDate(d.schedule.pickupDate) && isDate(delivery))
      amount += Math.max(0, dayDiff(d.schedule.pickupDate, delivery)) * 4000;
    if (isDate(date)) {
      const w = new Date(date + 'T00:00:00Z').getUTCDay();
      if (w === 0 || w === 6) amount *= 1.08;
    }
    return Math.round(amount / 1000) * 1000;
  };
}
export function basePrice(d, date = d.schedule.pickupDate) {
  return priceCalculator(d)(date);
}
export function itemName(base, variant, spec) {
  const label = variant?.label || base?.label || '직접 입력';
  if (['kimchi_refrigerator', 'air_purifier'].includes(base?.id) && variant && variant.id !== 'unknown')
    return `${base.label}(${label})`;
  return spec?.value ? `${label}(${spec.value})` : label;
}
export const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[\s·()\-_/]/g, '')
    .replace(/티비/g, 'tv');
export function parseText(text, catalog) {
  return String(text)
    .split(/[,，\n;；]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((original) => {
      let m = original.match(/\s*(\d+)\s*(개|대|장|세트|점|개입)?\s*$/);
      let q = 1,
        name = original;
      if (m && (m[2] || /\s\d+$/.test(original))) {
        q = Number(m[1]);
        name = original.slice(0, m.index).trim();
      }
      const n = norm(name);
      let choices = [];
      for (const b of catalog.items) {
        for (const v of b.variants) {
          const vl = norm(v.label),
            bl = norm(b.label);
          for (const s of [null, ...v.specOptions]) {
            let label = s ? vl + norm(s) : vl;
            let score =
              n === label
                ? 100 + (s ? 5 : 0)
                : n === bl
                  ? b.variants.length === 1
                    ? 92
                    : 65
                  : n.includes(label) && label.length >= 3
                    ? 75
                    : 0;
            if (n === bl + label) score = Math.max(score, 99);
            if (score)
              choices.push({
                baseId: b.id,
                variantId: n === bl && b.variants.length > 1 ? '' : v.id,
                spec: s || '',
                score,
              });
          }
        }
      }
      choices.sort((a, b) => b.score - a.score);
      let top = choices[0];
      return {
        id: uid(),
        originalText: original,
        name: name || original,
        quantity: q,
        match: top?.score >= 65 ? top : null,
        score: top?.score || 0,
      };
    });
}
const sameInventory = (a, b) =>
  JSON.stringify([
    a.baseId ?? null,
    a.variantId ?? null,
    a.photoId ?? null,
    a.displayName,
    a.specification,
    a.dimension ?? null,
    a.carryPeople ?? null,
    [...(a.handling === 'origin_disposal' ? a.sourceOperations || [] : a.operations || [])].sort(),
  ]) ===
  JSON.stringify([
    b.baseId ?? null,
    b.variantId ?? null,
    b.photoId ?? null,
    b.displayName,
    b.specification,
    b.dimension ?? null,
    b.carryPeople ?? null,
    [...(b.handling === 'origin_disposal' ? b.sourceOperations || [] : b.operations || [])].sort(),
  ]);
export function transferToDisposal(d, id, quantity) {
  const row = d.items.find((i) => i.id === id && i.handling === 'move');
  if (!row || !Number.isInteger(quantity) || quantity < 1 || quantity > row.quantity)
    throw Error('폐기 수량을 확인해 주세요.');
  const existing = d.items.find(
    (i) => i.sourceItemId === id && i.handling === 'origin_disposal' && sameInventory(i, row),
  );
  if (existing) existing.quantity += quantity;
  else
    d.items.push({
      ...clone(row),
      id: uid(),
      sourceItemId: id,
      sourceOperations: clone(row.operations || []),
      quantity,
      handling: 'origin_disposal',
      operations: [],
    });
  row.quantity -= quantity;
  if (row.quantity === 0) {
    d.items = d.items.filter((i) => i.id !== id);
    if (categories.includes(row.category) && !movingItems(d).some((i) => i.category === row.category))
      d.categoryAnswers[row.category] = 'unanswered';
    if (
      ['washing_machine', 'bed'].includes(row.baseId) &&
      !movingItems(d).some((i) => i.baseId === row.baseId)
    )
      d.omissions[row.baseId] = true;
  }
}
export function restoreDisposal(d, id) {
  const row = d.items.find((i) => i.id === id && i.handling === 'origin_disposal');
  if (!row || !row.sourceItemId) return;
  const target = d.items.find(
    (i) => i.id === row.sourceItemId && i.handling === 'move' && sameInventory(i, row),
  );
  if (target) target.quantity += row.quantity;
  else {
    const restored = {
      ...clone(row),
      id: d.items.some((i) => i.id === row.sourceItemId) ? uid() : row.sourceItemId,
      operations: clone(row.sourceOperations || []),
      handling: 'move',
    };
    delete restored.sourceItemId;
    delete restored.sourceOperations;
    d.items.push(restored);
  }
  d.items = d.items.filter((i) => i.id !== id);
  if (categories.includes(row.category)) d.categoryAnswers[row.category] = 'selected';
  if (row.baseId) d.omissions[row.baseId] = false;
}
const str = (x, max = 200) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const int = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
// Road/jibun aliases and postcode building IDs identify a shared base address.
const addressKey = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/[\s.,·]/g, '')
    .trim();
function baseKeys(a) {
  return [a?.roadAddress, a?.jibunAddress, a?.label?.split(' · ').at(-1)].map(addressKey).filter(Boolean);
}
export function sameBaseAddress(a, b) {
  const keys = baseKeys(a),
    other = baseKeys(b);
  return !!(
    keys.length &&
    other.length &&
    ((a?.buildingCode && b?.buildingCode && a.buildingCode === b.buildingCode) ||
      keys.some((k) => other.includes(k)))
  );
}
const unitKey = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.,·()]/g, '')
    .replace(/[‐‑‒–—−]/g, '-');
function detailParts(value) {
  const text = unitKey(value);
  return { text, dong: text.match(/([a-z0-9-]+)동/)?.[1], unit: text.match(/([a-z0-9-]+)호/)?.[1] };
}
export function addressPairIssue(d) {
  if (!sameBaseAddress(d?.origin, d?.destination)) return '';
  const a = detailParts(d.origin.detail),
    b = detailParts(d.destination.detail);
  if (!a.text && !b.text) return '같은 건물 내 이동은 출발지와 도착지 상세 주소를 각각 입력해 주세요.';
  if (!a.text) return '같은 건물 내 이동은 출발지 상세 주소를 입력해 주세요.';
  if (!b.text) return '같은 건물 내 이동은 도착지 상세 주소를 입력해 주세요.';
  if (a.text === b.text || (a.unit && a.unit === b.unit && (!a.dong || !b.dong || a.dong === b.dong)))
    return '출발지와 도착지의 상세 주소가 같아요. 다른 주소를 입력해 주세요.';
  return '';
}
export function validScheduleTime(v) {
  return (
    typeof v === 'string' &&
    /^([01]\d|2[0-3]):[0-5]0$/.test(v) &&
    Number(v.slice(0, 2)) >= 6 &&
    Number(v.slice(0, 2)) <= 20
  );
}
export function validateStep(d, step, catalog) {
  let e = [];
  if (step === 0) {
    if (!sizeBands.some((x) => x.id === d.sizeBand)) e.push('현재 집 크기를 선택해 주세요.');
    if (![...moveTypes.map((x) => x.id), 'small_cargo'].includes(d.moveType))
      e.push('이사 방식을 선택해 주세요.');
    if (
      (d.sizeBand === 'small_cargo' && d.moveType !== 'small_cargo') ||
      (d.sizeBand !== 'small_cargo' && d.moveType === 'small_cargo')
    )
      e.push('집 크기와 이사 방식을 확인해 주세요.');
    if (d.moveType === 'storage' && !['packing', 'half_packing', 'general'].includes(d.storagePacking))
      e.push('보관이사의 포장 방식을 선택해 주세요.');
    if (
      (d.moveType === 'packing' || (d.moveType === 'storage' && d.storagePacking === 'packing')) &&
      typeof d.dedicatedPacker !== 'boolean'
    )
      e.push('전담 인력 필요 여부를 선택해 주세요.');
  }
  if (step === 1) {
    for (const [k, label] of [
      ['origin', '출발지'],
      ['destination', '도착지'],
    ]) {
      const a = d[k] || {};
      if (!str(a.label, 200)) e.push(`${label} 주소를 입력해 주세요.`);
      if (typeof a.detail !== 'string' || a.detail.length > 200)
        e.push(`${label} 상세 주소를 확인해 주세요.`);
      if (!isTransport(d)) {
        if (
          !['ground', 'basement'].includes(a.floorKind) ||
          !['string', 'number'].includes(typeof a.floor) ||
          !int(Number(a.floor), 1, 200)
        )
          e.push(`${label} 층수를 입력해 주세요.`);
        if (a.floorKind === 'basement' && typeof a.floorHalf !== 'boolean')
          e.push(`${label} 반층 여부를 선택해 주세요.`);
        if (!availableMethods(a).includes(a.method)) e.push(`${label} 운반 방식을 선택해 주세요.`);
        if (!int(a.helpers?.male, 0, 20) || !int(a.helpers?.female, 0, 20))
          e.push(`${label} 도움 인원을 확인해 주세요.`);
      }
    }
    const issue = addressPairIssue(d);
    if (issue) e.push(issue);
  }
  if (step === 2) {
    if (typeof d.contactSame !== 'boolean') e.push('이사 당일 연락받을 분을 선택해 주세요.');
    for (const [c, l] of [
      [d.applicant, '신청자'],
      ...(d.contactSame === false ? [[d.siteContact, '당일 연락받을 분']] : []),
    ]) {
      if (!str(c?.name, 50) || !validPhone(c?.phone)) e.push(l + ' 이름과 휴대전화 번호를 확인해 주세요.');
    }
  }
  if (step === 3 || step === 4 || step === 5) {
    if (!Array.isArray(d.items) || d.items.length > maxRows)
      e.push(`짐 목록은 최대 ${maxRows}행까지 저장할 수 있어요.`);
    else {
      let ids = new Set();
      for (const i of d.items) {
        if (
          !str(i.id, 100) ||
          ids.has(i.id) ||
          !str(i.displayName, 100) ||
          !int(i.quantity, 1, 999) ||
          !Object.hasOwn(handlingLabels, i.handling) ||
          !['catalog', 'manual', 'text'].includes(i.source) ||
          !['confirmed', 'unknown', 'not_applicable'].includes(i.specification?.state) ||
          !Array.isArray(i.operations) ||
          new Set(i.operations).size !== i.operations.length ||
          i.operations.some((o) => !Object.hasOwn(operationLabels, o))
        ) {
          e.push('품목의 이름, 수량, 상태를 확인해 주세요.');
          break;
        }
        ids.add(i.id);
        if (i.baseId) {
          let b = catalog.items.find((b) => b.id === i.baseId),
            v = b?.variants.find((v) => v.id === i.variantId);
          if (
            !b ||
            i.category !== b.category ||
            (!v && i.variantId !== 'unknown') ||
            (i.variantId === 'unknown' && i.specification.state !== 'unknown') ||
            (v && i.specification.state === 'confirmed' && !v.specOptions.includes(i.specification.value)) ||
            (v && v.specOptions.length && i.specification.state === 'not_applicable')
          ) {
            e.push('카탈로그 유형 또는 규격이 유효하지 않아요.');
            break;
          }
        } else if (
          i.source === 'catalog' ||
          i.category !== 'other' ||
          i.specification.state === 'not_applicable' ||
          (i.specification.state === 'confirmed' && !i.dimension)
        ) {
          e.push('직접 입력 품목의 분류와 규격 상태가 올바르지 않아요.');
          break;
        }
        if (
          i.originalText !== undefined &&
          (typeof i.originalText !== 'string' || i.originalText.length > 2000)
        ) {
          e.push('직접 입력 원문의 길이를 확인해 주세요.');
          break;
        }
        if (
          i.sourceItemId !== undefined &&
          (!str(i.sourceItemId, 100) || i.handling !== 'origin_disposal' || i.sourceItemId === i.id)
        ) {
          e.push('폐기 물품의 연결 정보를 확인해 주세요.');
          break;
        }
        if (
          i.dimension &&
          (!['width', 'depth', 'height'].every(
            (k) => Number.isFinite(i.dimension[k]) && i.dimension[k] > 0 && i.dimension[k] <= 2000,
          ) ||
            ![1, 2, '3plus'].includes(i.carryPeople))
        ) {
          e.push('직접 입력 물품의 크기와 운반 인원을 확인해 주세요.');
          break;
        }
      }
    }
  }
  if (step === 4) {
    for (const c of categories) {
      if (!['none', 'selected'].includes(d.categoryAnswers?.[c]))
        e.push(`${categoryLabels[c]} 입력 여부를 확인해 주세요.`);
      if (
        ['none', 'selected'].includes(d.categoryAnswers?.[c]) &&
        (d.categoryAnswers[c] === 'selected') !== movingItems(d).some((i) => i.category === c)
      )
        e.push(`${categoryLabels[c]}에 등록된 짐과 확인 상태가 일치하지 않아요.`);
    }
    if (!int(d.boxCount, 0, 999)) e.push('박스 개수를 확정해 주세요.');
    if (countItems(movingItems(d)) + (d.boxCount || 0) === 0)
      e.push('옮길 물품 또는 박스가 한 개 이상 필요해요.');
    if (conflicts(d).length) e.push('현재 이사 방식으로 옮길 수 없는 짐이 있어요.');
    for (const b of ['washing_machine', 'bed'])
      if (
        !movingItems(d).some((i) => i.baseId === b) &&
        d.categoryAnswers?.[b === 'bed' ? 'furniture' : 'large_appliance'] !== 'none' &&
        d.omissions?.[b] !== true
      )
        e.push(`${b === 'bed' ? '침대' : '세탁기'} 운반 여부를 확인해 주세요.`);
  }
  if (step === 5 && (typeof d.note !== 'string' || d.note.length > 1000))
    e.push('특이사항은 1,000자까지 입력해 주세요.');
  if (step === 6) {
    const s = d.schedule || {};
    if (!isDate(s.pickupDate) || s.pickupDate < localDate()) e.push('오늘 이후 이사 날짜를 선택해 주세요.');
    if (!validScheduleTime(s.pickupTime)) e.push('시작 시간을 선택해 주세요.');
    if (typeof d.rideAlong !== 'boolean') e.push('트럭 동승 여부를 선택해 주세요.');
    if (d.moveType === 'storage') {
      if (!isDate(s.deliveryDate) || s.deliveryDate <= s.pickupDate)
        e.push('도착일은 출발일보다 이후로 선택해 주세요.');
      if (!validScheduleTime(s.deliveryTime)) e.push('도착 시간을 선택해 주세요.');
    }
  }
  return [...new Set(e)];
}
export function validateApplication(d, catalog) {
  if (
    !d ||
    typeof d !== 'object' ||
    !str(d.id, 100) ||
    !int(d.revision, 0, 100000) ||
    !d.origin ||
    !d.destination ||
    !d.applicant ||
    !d.schedule ||
    !Array.isArray(d.items) ||
    d.items.length > maxRows ||
    d.items.some((item) => !item || typeof item !== 'object' || Array.isArray(item)) ||
    !d.categoryAnswers ||
    !d.omissions
  )
    return ['신청서 형식이 올바르지 않아요.'];
  return [...new Set([0, 1, 2, 3, 4, 5, 6].flatMap((s) => validateStep(d, s, catalog)))];
}
