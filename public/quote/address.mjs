import * as D from '../domain.mjs';
import { btn, completedQuestion, e, chip, icon, card, input, select, stepper } from './ui.mjs';
import { session, methodGuideState } from './session.mjs';
import { mapPoints } from '../location-sdk.mjs';
import { basicSummary } from './basic.mjs';

function applyFloor(a, f, source = 'auto') {
  const same = a.floorKind === f.floorKind && Number(a.floor) === f.floor;
  a.floorKind = f.floorKind;
  a.floor = String(f.floor);
  a.floorHalf =
    f.floorKind === 'basement'
      ? f.floorHalf
        ? true
        : same && typeof a.floorHalf === 'boolean'
          ? a.floorHalf
          : null
      : null;
  a.floorSource = source;
  if (!D.availableMethods(a).includes(a.method)) a.method = '';
}
function updateAddressField(obj, path, val) {
  const m = path.match(/^(origin|destination)\.(detail|floor|floorKind)$/);
  if (!m) return;
  const a = obj[m[1]];
  if (m[2] === 'detail') {
    const f = D.inferFloor(val);
    if (a.floorSource === 'manual' || (!a.floorSource && a.floor)) return;
    if (f) applyFloor(a, f);
    else if (a.floorSource === 'auto') {
      a.floor = '';
      a.floorHalf = null;
      delete a.floorSource;
    }
  } else {
    a.floorSource = 'manual';
    a.floorHalf = null;
    if (!D.availableMethods(a).includes(a.method)) a.method = '';
  }
}
function addressIssues(x, k) {
  const a = x[k],
    label = k === 'origin' ? '출발지' : '도착지',
    out = [];
  if (typeof a.label !== 'string' || !a.label.trim() || a.label.length > 200)
    out.push(label + ' 주소를 입력해 주세요.');
  if (typeof a.detail !== 'string' || a.detail.length > 200) out.push(label + ' 상세 주소를 확인해 주세요.');
  if (!D.isTransport(x)) {
    if (
      !['ground', 'basement'].includes(a.floorKind) ||
      !Number.isInteger(Number(a.floor)) ||
      Number(a.floor) < 1 ||
      Number(a.floor) > 200
    )
      out.push(label + ' 층수를 입력해 주세요.');
    if (a.floorKind === 'basement' && typeof a.floorHalf !== 'boolean')
      out.push(label + ' 반층 여부를 선택해 주세요.');
    if (!D.availableMethods(a).includes(a.method)) out.push(label + ' 운반 방식을 선택해 주세요.');
    if (
      !['male', 'female'].every(
        (k) => Number.isInteger(a.helpers[k]) && a.helpers[k] >= 0 && a.helpers[k] <= 20,
      )
    )
      out.push(label + ' 도움 인원을 확인해 주세요.');
  }
  return out;
}
function addressBrief(x, k, groupedRoute = false) {
  const a = x[k];
  if (!a.label)
    return (
      `<section class="card completed-question"><div class="completed-value">` +
      `<span>${k === 'origin' ? '출발지' : '도착지'}</span><strong>미입력</strong></div>` +
      `${btn('입력', 'edit-section', 'small soft', `data-section="1" data-location="${k}"`)}</section>`
    );
  return completedQuestion(
    k === 'origin' ? '출발지' : '도착지',
    e(a.label) +
      (a.detail || (!D.isTransport(x) && a.floor && a.method)
        ? '<span class="completed-meta">' +
          [
            a.detail,
            !D.isTransport(x) && a.floor && a.method
              ? D.floorLabel(a) + ' · ' + D.methodLabels[a.method]
              : '',
          ]
            .filter(Boolean)
            .map(e)
            .join(' · ') +
          '</span>'
        : ''),
    1,
    `data-location="${k}"`,
    groupedRoute
      ? '<div class="completed-check route-endpoint-marker" aria-hidden="true"><span class="route-endpoint-dot"></span></div>'
      : undefined,
  );
}
function guideKey(k) {
  return (session.editor?.kind === 'section' ? 'edit:' : 'main:') + k;
}
function addressMethod(a, k) {
  const g = methodGuideState.get(guideKey(k)) || {},
    methods = D.availableMethods(a);
  return (
    `<span class="group-title">짐은 어떻게 옮기나요?</span><div class="method-grid">` +
    `${methods
      .map((v) => {
        const open = g.open && g.method === v,
          tip = 'tip-' + guideKey(k).replace(':', '-') + '-' + v;
        return (
          `<div class="method-pair ${open ? 'tooltip-open' : ''}" data-flow-key="method-` +
          `${k}-${v}">${chip(D.methodLabels[v], k + '.method', v, a.method === v)}` +
          `<button type="button" class="method-info ${open ? 'active' : ''}" data-action="method-info" data-location="` +
          `${k}" data-id="${v}" aria-label="${e(D.methodLabels[v])} 설명" aria-expanded="` +
          `${!!open}" aria-controls="${tip}" ${open ? 'aria-describedby="' + tip + '"' : ''}>` +
          `<span aria-hidden="true">i</span></button><div id="${tip}" class="method-tooltip ` +
          `${open ? 'is-open' : ''} ${g.method === v && g.above ? 'above' : ''}" role="tooltip" aria-hidden="` +
          `${!open}"><strong>${e(D.methodLabels[v])}</strong><p>${e(D.methodGuides[v])}</p></div></div>`
        );
      })
      .join('')}</div>`
  );
}
function positionMethodTooltip() {
  for (const tip of document.querySelectorAll('.method-tooltip.is-open')) {
    tip.classList.remove('above');
    const r = tip.getBoundingClientRect(),
      scroll = tip.closest('.dialog-scroll');
    const bottom = scroll ? Math.min(innerHeight, scroll.getBoundingClientRect().bottom) : innerHeight;
    const above = r.bottom > bottom - 8;
    tip.classList.toggle('above', above);
    const b = tip.closest('.method-pair')?.querySelector('.method-info'),
      key = b && guideKey(b.dataset.location),
      g = key && methodGuideState.get(key);
    if (g?.open && g.method === b.dataset.id) methodGuideState.set(key, { ...g, above });
  }
}
function dismissMethodTooltips() {
  for (const [key, g] of methodGuideState) if (g?.open) methodGuideState.set(key, { ...g, open: false });
  for (const tip of document.querySelectorAll('.method-tooltip.is-open')) {
    tip.classList.remove('is-open');
    tip.setAttribute('aria-hidden', 'true');
    const wrap = tip.closest('.method-pair');
    wrap.classList.remove('tooltip-open');
    const b = wrap.querySelector('.method-info');
    b.classList.remove('active');
    b.setAttribute('aria-expanded', 'false');
    b.removeAttribute('aria-describedby');
  }
}
function addressSearchField(a, k) {
  return (
    `<div class="field"><span>주소</span><div class="address-search-field"><input class="input" type="text" data-bind="` +
    `${k}.label" value="${e(a.label)}" placeholder="도로명, 건물명 검색" readonly tabindex="-1" aria-label="` +
    `${k === 'origin' ? '출발지' : '도착지'} 주소"><button type="button" class="address-search-trigger" data-action="search-address" data-location="` +
    `${k}" aria-label="${k === 'origin' ? '출발지' : '도착지'} 주소 ${a.label ? '변경' : '검색'}">` +
    `${icon('search')}</button></div></div>`
  );
}
function mapPreview(x, { showUnavailable }) {
  const points = mapPoints(x);
  if (points.length !== 2 || D.addressPairIssue(x)) {
    if (!showUnavailable) return '';
    return `<section class="route-card route-unavailable" data-flow-key="q-route"><span class="route-eyebrow">차량 이동 거리</span><strong>이동 거리 확인 불가</strong></section>`;
  }
  if (D.sameBaseAddress(x.origin, x.destination))
    return `<section class="route-card same-building-route" data-flow-key="q-route"><span class="route-eyebrow">같은 건물 내 이동</span><strong>단지·건물 내 이동 <span>· 차량 거리 별도 확인</span></strong></section>`;
  return `<section class="route-card" data-flow-key="q-route"><div id="map-main-destination-summary" data-map-spec="${e(JSON.stringify(points))}" data-external="map" class="map-host route-host"></div></section>`;
}
function floorHint(a, k) {
  const f = D.inferFloor(a.detail);
  if (!f) return '';
  const same =
    f.floorKind === a.floorKind && f.floor === Number(a.floor) && (!f.floorHalf || a.floorHalf === true);
  if (same && a.floorSource === 'auto')
    return `<div class="floor-hint floor-hint-auto" role="status"><span>자동입력되었어요</span></div>`;
  if (!same)
    return (
      `<div class="floor-hint floor-hint-suggestion" role="status"><span>${e(D.floorLabel(f))}</span>` +
      `<button type="button" class="text-btn orange" data-action="infer-floor" data-location="` +
      `${k}">적용</button></div>`
    );
  return '';
}
function pairNotice(x, k) {
  const shared = D.sameBaseAddress(x.origin, x.destination),
    issue = D.addressPairIssue(x);
  if (!shared || !issue || (k === 'origin' && !session.editor)) return '';
  return (
    `<div class="address-pair-notice" role="status"><span>${e(issue)}</span>` +
    `${k === 'destination' && (!x.origin.detail?.trim() || x.origin.detail === x.destination.detail) ? '<button type="button" class="text-btn orange" data-action="edit-section" data-section="1" data-location="origin">출발지 수정</button>' : ''}</div>`
  );
}
function addressCard(x, k, title) {
  const a = x[k];
  return card(
    `<div class="location-title address-title"><span class="pin-dot ${k === 'destination' ? 'end' : ''}"></span>` +
      `<h2>${title}</h2><button class="text-btn orange" type="button" data-action="example-addresses" data-location="` +
      `${k}">예시 주소</button></div>${addressSearchField(a, k)}${input(D.sameBaseAddress(x.origin, x.destination) ? '상세 주소 (필수)' : '상세 주소 (선택)', k + '.detail', a.detail, '예: 101동 1203호', 'text', 'maxlength="200" autocomplete="off"')}` +
      `${pairNotice(x, k)}${
        D.isTransport(x)
          ? ''
          : `<div class="divider"></div><div class="grid2 address-floor-grid">${select(
              '층 구분',
              k + '.floorKind',
              a.floorKind,
              [
                { value: 'ground', label: '지상' },
                { value: 'basement', label: '지하' },
              ],
            )}` +
            `${input('층수', k + '.floor', a.floor, '예: 3', 'number', 'min="1" max="200" inputmode="numeric"')}` +
            `${floorHint(a, k)}</div>${
              a.floorKind === 'basement' && Number(a.floor) > 0
                ? `<span class="group-title">반층을 더 내려가야 하나요?</span><div class="chips half-floor-options">` +
                  `${chip('지하 ' + a.floor + '층', k + '.floorHalf', false, a.floorHalf === false)}` +
                  `${chip('지하 ' + a.floor + '.5층', k + '.floorHalf', true, a.floorHalf === true)}</div>`
                : ''
            }` +
            `${addressMethod(a, k)}<details class="helper-details" ${a.helpers.male || a.helpers.female ? 'open' : ''}>` +
            `<summary>운반 도움 인원 <span>${a.helpers.male + a.helpers.female}명</span></summary>` +
            `<div class="helper-rate"><button class="text-btn" type="button" data-action="helper-info" data-location="` +
            `${k}" aria-expanded="${methodGuideState.get(guideKey(k) + ':helper') === true}">요금 적용 기준 ` +
            `<span aria-hidden="true">ⓘ</span></button><div class="method-guide ${methodGuideState.get(guideKey(k) + ':helper') === true ? 'is-open' : ''}" aria-hidden="` +
            `${methodGuideState.get(guideKey(k) + ':helper') !== true}"><div class="guide-clip">` +
            `<div class="guide-copy">현장에서 남성 성인 한 분이 운반을 도우면 추가 인력 한 명을 줄일 수 있어요(장소별 한 명까지). 차량 두 대 이상이라 별도 인력 배정이 없다면 비용은 달라지지 않을 수 있어요. 인력과 비용은 상담에서 확정합니다.</div></div></div></div>` +
            `<div class="helper-row"><span>남성 성인</span>${stepper(k + '.helpers.male', a.helpers.male, 0, 20)}</div>` +
            `<div class="helper-row"><span>여성 성인</span>${stepper(k + '.helpers.female', a.helpers.female, 0, 20)}</div></details>`
      }`,
    'location-card question-card q-' + k,
  );
}

function addresses(x) {
  const k = session.editor?.kind === 'section' ? session.editLocation : session.addressSide,
    other = k === 'origin' ? 'destination' : 'origin';
  return (
    addressCard(x, k, k === 'origin' ? '출발지' : '도착지') +
    (session.editor?.kind === 'section' || k === 'destination' ? addressBrief(x, other) : '') +
    (session.editor?.kind === 'section' ? '' : basicSummary(x))
  );
}
function addressSummary(x, k) {
  const a = x[k];
  return (
    `<strong>${e(a.label)}</strong>${a.detail ? `<span class="summary-secondary">${e(a.detail)}</span>` : ''}` +
    `${
      !D.isTransport(x)
        ? `<span class="summary-secondary">${e(D.floorLabel(a))} · ${e(D.methodLabels[a.method])}` +
          `${(a.helpers?.male || 0) + (a.helpers?.female || 0) ? ' · 도움 ' + ((a.helpers?.male || 0) + (a.helpers?.female || 0)) + '명' : ''}</span>`
        : ''
    }`
  );
}
export {
  updateAddressField,
  floorHint,
  addressCard,
  dismissMethodTooltips,
  positionMethodTooltip,
  guideKey,
  applyFloor,
  addressIssues,
  addresses,
  addressSummary,
  mapPreview,
  addressBrief,
};
