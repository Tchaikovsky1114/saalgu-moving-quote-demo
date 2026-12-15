// Runs real Chrome against the deployed demo. No state seeding or direct POST.
// Explicit opt-in for 15 synthetic test applications.
import assert from 'node:assert/strict';
import * as D from '../public/domain.mjs';
import { chromium } from 'playwright';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const url = process.env.DEMO_URL;
if (!url) throw Error('Set DEMO_URL explicitly to the independent demo or local test environment.');
const readOnly = process.env.AUDIT_READ_ONLY === '1';
if (!readOnly && process.env.AUDIT_WRITE !== '15')
  throw Error(
    'Set AUDIT_WRITE=15 to authorize synthetic demo receipts, or AUDIT_READ_ONLY=1 to block submission.',
  );
const out = process.env.AUDIT_DIR || 'artifacts/ux-audit-v28';
await mkdir(out, { recursive: true });
const types = ['general', 'half_packing', 'packing', 'transport', 'storage'];
const profiles = [
  {
    name: 'A',
    viewport: { width: 390, height: 844 },
    size: 'under10',
    mobile: true,
    boxes: 10,
    time: '09:30',
    tag: '소형·기본 입력',
  },
  {
    name: 'B',
    viewport: { width: 320, height: 568 },
    size: '11to20',
    mobile: true,
    boxes: 24,
    time: '14:40',
    tag: '좁은 화면·다품목',
  },
  {
    name: 'C',
    viewport: { width: 1280, height: 800 },
    size: '21to45',
    mobile: false,
    boxes: 38,
    time: '20:30',
    tag: '데스크톱·수정 및 특수품목',
  },
];
const scenarios = profiles.flatMap((profile, j) =>
  types.map((type, i) => ({ id: i * 3 + j + 1, type, profile })),
);
const submitted = new Set();
for (const s of scenarios) {
  try {
    const d = JSON.parse(await readFile(out + '/case-' + s.id + '.json', 'utf8'));
    if (d.receipt) submitted.add(s.id);
  } catch {}
}
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === 'darwin' ? 'chrome' : undefined,
});
console.log('AUDIT', browser.version(), url, 'planned', scenarios.length, 'existing', submitted.size);
const addresses = [
  { query: '서울시청', road: '서울 중구 세종대로 110' },
  { query: '송파구청', road: '서울 송파구 올림픽로 326' },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(s) {
  if (submitted.has(s.id)) return;
  const { id, type, profile: f } = s,
    dir = out + '/case-' + id;
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: f.viewport,
    deviceScaleFactor: 1,
    isMobile: f.mobile,
    hasTouch: f.mobile,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  if (readOnly) await p.route('**/api/applications', (r) => r.abort());
  const started = performance.now();
  const a = {
    id,
    type,
    profile: f.name,
    viewport: f.viewport,
    scenario: f.tag,
    actions: [],
    screens: [],
    observations: [],
    errors: [],
    network: [],
    addresses: [],
    maps: [],
    receipt: null,
  };
  p.on('pageerror', (e) => a.errors.push(e.message));
  p.on('requestfailed', (r) => {
    const host = new URL(r.url()).hostname;
    if (r.failure()?.errorText !== 'net::ERR_ABORTED')
      a.network.push({ host, error: r.failure()?.errorText });
  });
  p.on('response', (r) => {
    if (r.status() >= 400) {
      const u = new URL(r.url());
      a.network.push({ host: u.hostname, path: u.pathname, status: r.status() });
    }
  });
  // Read-only instrumentation: long tasks, scroll and view position. Never mutate the application's state.
  await ctx.addInitScript(() => {
    window.__auditLong = [];
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          window.__auditLong.push({ duration: Math.round(e.duration), start: Math.round(e.startTime) });
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
  });
  const elapsed = () => Math.round(performance.now() - started);
  const draft = () => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1') || 'null'));
  const view = () =>
    p
      .locator('main')
      .getAttribute('data-view')
      .catch(() => null);
  const scope = () => p.locator('dialog[open]').count();
  let step = 'start';
  const observe = (name, data = {}) => a.observations.push({ step, name, ...data });
  const geom = async (loc) => {
    if (!(await loc.count())) return null;
    return loc
      .evaluate(
        (el) => {
          const r = el.getBoundingClientRect(),
            w = el.ownerDocument.defaultView,
            d = el.ownerDocument;
          const root = w === window.top,
            dialog = el.closest('dialog[open]'),
            scroll = el.closest('[data-select-menu],.dialog-scroll');
          const fixedFooter = el.closest('#footer');
          const hr =
            root && !dialog && !fixedFooter ? d.querySelector('.topbar')?.getBoundingClientRect() : null;
          const fr =
            root && !dialog && !fixedFooter
              ? d.querySelector('#footer:not([hidden])')?.getBoundingClientRect()
              : null;
          const sc = scroll?.getBoundingClientRect();
          const top = Math.max(0, hr?.bottom || 0, sc?.top || 0),
            bottom = Math.min(w.innerHeight, fr?.top ?? w.innerHeight, sc?.bottom ?? w.innerHeight);
          const x = r.left + r.width / 2,
            y = r.top + r.height / 2,
            hit = d.elementFromPoint(x, y);
          return {
            w: Math.round(r.width),
            h: Math.round(r.height),
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            safeTop: Math.round(top),
            safeBottom: Math.round(bottom),
            visible:
              r.top >= top - 2 && r.bottom <= bottom + 2 && r.left >= -1 && r.right <= w.innerWidth + 1,
            hit: !!hit && (el.contains(hit) || hit.contains(el)),
            scrollY: Math.round(w.scrollY),
            innerScroll: scroll?.scrollTop || 0,
            scope: scroll?.matches('[data-select-menu]')
              ? 'options'
              : dialog
                ? 'dialog'
                : root
                  ? 'page'
                  : 'frame',
            label: (
              el.innerText ||
              el.getAttribute('aria-label') ||
              el.getAttribute('placeholder') ||
              el.getAttribute('data-bind') ||
              el.getAttribute('data-action') ||
              el.tagName
            )
              .trim()
              .slice(0, 100),
          };
        },
        undefined,
        { timeout: 350 },
      )
      .catch(() => null);
  };
  async function act(kind, loc, value, label) {
    await loc.waitFor({ state: 'visible' });
    const before = await geom(loc);
    const t = performance.now();
    let error;
    try {
      if (kind === 'click') await loc.click();
      else if (kind === 'fill') await loc.fill(String(value));
      else if (kind === 'press') await loc.press(value);
    } catch (e) {
      error = String(e).slice(0, 400);
      throw e;
    } finally {
      const ms = Math.round(performance.now() - t);
      const after = await geom(loc),
        now = await view();
      a.actions.push({
        step,
        kind,
        label: label || before?.label,
        before,
        after,
        ms,
        view: now,
        ...(error ? { error } : {}),
      });
    }
  }
  const click = (selector, label) => act('click', p.locator(selector).first(), null, label);
  const fill = (path, value, sc = 'main') =>
    act('fill', p.locator(sc + ' [data-bind="' + path + '"]').first(), value, path);
  const choose = async (path, value, sc = 'main') => {
    const l = p.locator(sc + ' [data-action=choose][data-path="' + path + '"]');
    const i = await l.evaluateAll((els, v) => els.findIndex((e) => JSON.parse(e.dataset.value) === v), value);
    assert.ok(i >= 0, path + ' ' + JSON.stringify(value));
    await act('click', l.nth(i), null, path + ' ' + JSON.stringify(value));
  };
  const sel = async (path, value, sc = 'main') => {
    const control = p.locator(sc + ' [data-bind="' + path + '"]');
    await act('click', control.locator('..').locator('[data-select-trigger]'), null, path + ' 열기');
    const menu = p.locator('[data-select-menu]');
    await menu.waitFor({ state: 'visible' });
    const opts = menu.locator('[role=option]');
    const i = await opts.evaluateAll(
      (nodes, v) => nodes.findIndex((n) => n.dataset.value === v),
      String(value),
    );
    assert.ok(i >= 0, path + ' ' + value);
    const details = await menu.evaluate((el) => ({
      options: el.querySelectorAll('[role=option]').length,
      height: el.clientHeight,
      scrollHeight: el.scrollHeight,
      side: el.dataset.side,
    }));
    if (path === 'schedule.pickupTime' || (path.includes('variantId') && details.options > 7))
      observe('긴 선택 목록', { path, value, index: i, ...details });
    await act('click', opts.nth(i), null, path + ' ' + value);
    await menu.waitFor({ state: 'detached' });
  };
  async function settle(v) {
    if (v)
      await p.waitForFunction((v) => document.querySelector('main')?.dataset.view === v, v, {
        timeout: 15000,
      });
    await p
      .waitForFunction(
        () =>
          !document.querySelector('main')?.hasAttribute('data-motion-pending') &&
          !document.querySelector('.flow-motion-ghost') &&
          !document
            .querySelector('main .question-card')
            ?.getAnimations()
            .some((x) => x.playState === 'running'),
        {},
        { timeout: 15000 },
      )
      .catch((e) => observe('전환 대기 타임아웃', { view: v, message: e.message.slice(0, 130) }));
  }
  async function snap(name, fullPage = false) {
    const file = dir + '/' + String(a.screens.length + 1).padStart(2, '0') + '-' + name + '.png';
    const g = await p.evaluate(() => {
      const rect = (e) => {
        const r = e?.getBoundingClientRect();
        return r
          ? {
              x: Math.round(r.x),
              y: Math.round(r.y),
              w: Math.round(r.width),
              h: Math.round(r.height),
              bottom: Math.round(r.bottom),
            }
          : null;
      };
      const d = document.querySelector('dialog[open]'),
        root = d || document.querySelector('main'),
        header = document.querySelector('.topbar'),
        footer = d ? d.querySelector('.dialog-footer') : document.querySelector('#footer:not([hidden])');
      const q = root.querySelector('.question-card,.editor-line,.quote-card,.receipt-id'),
        cta =
          root.querySelector(
            '[data-action=confirm-card],[data-action=submit-quote],[data-action=modal-apply]',
          ) ||
          footer?.querySelector(
            '[data-action=confirm-card],[data-action=submit-quote],[data-action=modal-apply]',
          );
      return {
        view: document.querySelector('main')?.dataset.view,
        fragment: location.hash,
        scrollY: Math.round(scrollY),
        height: innerHeight,
        header: rect(header),
        footer: rect(footer),
        question: rect(q),
        cta: rect(cta),
        ctaInFooter: !!cta?.closest('#footer,.dialog-footer'),
        ctaDisabled: cta?.disabled ?? null,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        questionHeight: q?.scrollHeight ?? null,
        modal: d?.dataset.kind || null,
      };
    });
    a.screens.push({ name, file, ...g });
    if (
      [
        'origin-complete',
        'destination-complete',
        'review',
        'calendar',
        'quote',
        'receipt',
        'failure',
      ].includes(name)
    )
      console.log('MILESTONE', id, type, f.name, name);
    await p.screenshot({ path: file, fullPage, animations: 'disabled' }).catch(() => {});
    if (g.overflow) observe('가로 넘침', { name });
    if (g.question && !g.modal && g.question.y < (g.header?.bottom || 0) - 3)
      observe('활성 카드 상단 가려짐', {
        name,
        y: g.question.y,
        header: g.header?.bottom,
        scroll: g.scrollY,
      });
    if (
      g.cta &&
      !g.modal &&
      (g.cta.y < 0 || g.cta.bottom > g.height || (!g.ctaInFooter && g.cta.bottom > (g.footer?.y ?? g.height)))
    )
      observe('확정 버튼 최초 화면 밖', { name, y: g.cta.y, height: g.height });
  }
  async function confirm(v) {
    await click(
      'main [data-action=confirm-card][data-view="' +
        v +
        '"],main [data-action=confirm-card][data-view="' +
        v +
        '"]',
      v + ' 확정',
    );
  }
  async function address(k, idx) {
    const address = addresses[idx],
      selStart = performance.now();
    step = k + '-search';
    const target = 'main [data-action=search-address][data-location="' + k + '"]';
    const queries = f.name === 'A' ? [address.query, address.road] : [address.road];
    let ok = false;
    try {
      await click(target, '주소 검색 열기');
      await p.locator('#postcode-host iframe').waitFor({ timeout: 20000 });
      let frame;
      for (let j = 0; j < 30 && !frame; j++) {
        for (const x of p.frames().slice(1)) {
          if (
            await x
              .locator('#region_name')
              .count()
              .catch(() => 0)
          ) {
            frame = x;
            break;
          }
        }
        if (!frame) await p.waitForTimeout(400);
      }
      assert.ok(frame, '주소 검색 iframe');
      const search = frame.locator('#region_name');
      await search.waitFor({ timeout: 15000 });
      for (const q of queries) {
        await act('fill', search, q, '공공시설 검색어');
        await act('press', search, 'Enter', '주소 검색 실행');
        const result = frame.locator('button.link_post').filter({ hasText: address.road }).first();
        try {
          await result.waitFor({ timeout: queries.length > 1 && q !== address.road ? 6500 : 16000 });
          await snap(k + '-search-result');
          await act('click', result, null, '도로명 주소 선택');
          ok = true;
          break;
        } catch (e) {
          observe('검색 결과 선택 어려움', { query: q, message: e.message.slice(0, 150) });
        }
      }
      if (!ok) throw Error('실제 주소 검색 결과 없음');
      await p.locator('dialog[open]').waitFor({ state: 'hidden', timeout: 16000 });
      await settle(k);
      const x = (await draft())[k];
      assert.equal(x.addressSource, 'postcode');
      assert.ok(x.roadAddress.includes(address.road));
      a.addresses.push({
        k,
        source: 'postcode',
        query: queries[0],
        road: x.roadAddress,
        zonecode: x.zonecode,
        ms: Math.round(performance.now() - selStart),
      });
    } catch (e) {
      observe('실주소 검색 완료 불가; 예시 주소로 진행', {
        k,
        error: String(e).slice(0, 280),
        ms: Math.round(performance.now() - selStart),
      });
      await snap(k + '-address-error');
      const m = p.locator('dialog[open]');
      if (await m.count()) {
        await p.keyboard.press('Escape').catch(() => {});
        await m.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      }
      if (await m.count()) {
        await p.reload();
        await settle(k);
      }
      await click('main [data-action=example-addresses][data-location="' + k + '"]');
      a.addresses.push({ k, source: 'example-fallback', ms: Math.round(performance.now() - selStart) });
    }
    step = k;
    // Synthetic detailed address: inference, basement half-floor and manual override.
    const detail =
      f.name === 'A'
        ? k === 'origin'
          ? '101동 1203호'
          : '103동 504호'
        : f.name === 'B'
          ? k === 'origin'
            ? '지하 2층 B203호'
            : '101동 703호'
          : k === 'origin'
            ? '별관 2층'
            : '103동 1502호';
    const cta = p.locator(
      'main [data-action=confirm-card][data-view="' +
        k +
        '"],main [data-action=confirm-card][data-view="' +
        k +
        '"]',
    );
    if (type !== 'transport') observe('주소만 입력 후 저장 상태', { k, enabled: await cta.isEnabled() });
    await fill(k + '.detail', detail);
    if (type !== 'transport') {
      await p.waitForTimeout(450); // localStorage snapshots lag immediate UI changes
      let x = (await draft())[k];
      observe('상세주소 층 추론', { k, detail, kind: x.floorKind, floor: x.floor });
      if (!x.floor) {
        await fill(k + '.floor', k === 'origin' ? 2 : 7);
        observe('수동 층수 입력', { k });
        await p.waitForTimeout(450);
        x = (await draft())[k];
      }
      if (f.name === 'C' && k === 'origin') {
        await fill(k + '.floor', 3);
        await fill(k + '.detail', '별관 2층 201호');
        observe('수동 층수 보호', { floor: (await draft())[k].floor });
      }
      if (x.floorKind === 'basement') await choose(k + '.floorHalf', f.name === 'B');
      const method =
        f.name === 'A'
          ? 'elevator'
          : f.name === 'B' && k === 'origin'
            ? 'stairs'
            : f.name === 'B'
              ? 'ladder'
              : 'sky';
      if (f.name !== 'A' && k === 'origin') {
        const info = p.locator('main [data-action=method-info][data-id="' + method + '"]');
        if (await info.count()) {
          await act('click', info, null, '운반 방법 정보');
          await snap(k + '-tooltip');
          await p.keyboard.press('Escape');
          a.actions.push({ step, kind: 'key', label: '툴팁 닫기 Escape', ms: 0, view: await view() });
        }
      }
      await choose(k + '.method', method);
      if (f.name === 'B' && k === 'origin') {
        await act('click', p.locator('main .helper-details summary'), null, '도움 인원 펼치기');
        await click(
          'main [data-action=delta][data-path="' + k + '.helpers.male"][data-delta="1"]',
          '도움 인원 1명 추가',
        );
      }
    } else
      observe('운송 층수/운반 입력 생략', {
        k,
        fields: await p.locator('main [data-bind="' + k + '.floor"]').count(),
      });
    const m = p.locator('main [data-map-spec]');
    if (await m.count()) {
      const t = performance.now();
      let state;
      try {
        await p.waitForFunction(
          () =>
            ['ready', 'error', 'unavailable'].includes(
              document.querySelector('main [data-map-spec]')?.dataset.mapState,
            ),
          {},
          { timeout: 6000 },
        );
      } catch {}
      state = await m.getAttribute('data-map-state').catch(() => null);
      a.maps.push({
        k,
        state,
        markers: await m.getAttribute('data-map-points').catch(() => null),
        waitMs: Math.round(performance.now() - t),
      });
    }
    if (!(await cta.isEnabled())) {
      observe('주소 저장 비활성 상태', {
        k,
        gate: await p
          .locator('main .card-action .gate-hint')
          .innerText()
          .catch(() => null),
        data: (await draft())[k],
      });
      const x = (await draft())[k];
      if (type !== 'transport') {
        if (!x.floor) await fill(k + '.floor', 3);
        if (x.floorKind === 'basement' && typeof x.floorHalf !== 'boolean')
          await choose(k + '.floorHalf', false);
        if (!x.method) await choose(k + '.method', 'elevator');
      }
    }
    await snap(k + '-complete');
    await confirm(k);
  }
  async function addItem(id, rows, cat, search = false) {
    step = 'inventory';
    if (cat) {
      const tab = p.locator('main [data-action=tab][data-id="' + cat + '"]');
      if (await tab.count()) await act('click', tab, null, cat + ' 탭');
    }
    const target = p.locator('main [data-action=open-item][data-id="' + id + '"]').first();
    await act('click', target, null, id + ' 상세 편집');
    await p.locator('dialog[data-kind=item][open]').waitFor();
    await p
      .waitForFunction(
        () =>
          !document
            .querySelector('dialog')
            ?.getAnimations()
            .some((x) => x.playState === 'running'),
        {},
        { timeout: 10000 },
      )
      .catch(() => {});
    for (let i = 0; i < rows.length; i++) {
      const [v, spec, q] = rows[i];
      if (i) await click('dialog [data-action=add-editor-row]', '다른 규격 행 추가');
      if (await p.locator('dialog [data-bind="rows.' + i + '.variantId"]').count())
        await sel('rows.' + i + '.variantId', v, 'dialog');
      if (spec) await choose('rows.' + i + '.spec', spec, 'dialog');
      if (q !== 1) await fill('rows.' + i + '.quantity', q, 'dialog');
    }
    if (f.name === 'B' && rows.length > 1) await snap('inventory-multiple-rows');
    await click('dialog [data-action=modal-apply]', '품목 적용');
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
    await settle('inventory');
  }
  async function manual(name, known) {
    await click('main [data-action=open-manual]', '목록에 없는 짐');
    await fill('row.name', name, 'dialog');
    await choose('row.unknown', !known, 'dialog');
    if (known) {
      for (const [key, value] of [
        ['width', 120],
        ['depth', 110],
        ['height', 210],
      ])
        await fill('row.' + key, value, 'dialog');
      await choose('row.carryPeople', 2, 'dialog');
    }
    await snap('manual-item');
    await click('dialog [data-action=modal-apply]', '직접 입력 물품 추가');
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
  }
  async function addDirect() {
    await click('main [data-action=open-direct]', '여러 짐을 글로 입력');
    await fill('text', '전자피아노 1개, 스쿼트랙 2개', 'dialog');
    await click('dialog [data-action=parse-direct]', '입력 내용 확인');
    const entries = p.locator('dialog [data-path$=".unknown"][data-action=choose]');
    const paths = await entries.evaluateAll((ns) => [...new Set(ns.map((n) => n.dataset.path))]);
    for (const path of paths) await choose(path, true, 'dialog');
    await snap('direct-candidates');
    await click('dialog [data-action=modal-apply]', '확인한 짐 추가');
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
  }
  try {
    await p.goto(url, { waitUntil: 'domcontentloaded' });
    await settle('size');
    await snap('start');
    step = 'basic';
    await choose('sizeBand', f.size);
    await settle('move');
    await choose('moveType', type);
    if (type === 'storage') {
      await settle('storage-packing');
      await choose(
        'storagePacking',
        f.name === 'A' ? 'general' : f.name === 'B' ? 'half_packing' : 'packing',
      );
    }
    if (type === 'packing' || (type === 'storage' && f.name === 'C')) {
      await settle('packer');
      await choose('dedicatedPacker', f.name !== 'A');
    }
    await settle('origin');
    if (f.name === 'C') {
      step = 'history';
      const before = await draft();
      await p.goBack();
      a.actions.push({ step, kind: 'back', label: '브라우저 뒤로', ms: 0, view: await view() });
      await p.goForward();
      await settle('origin');
      a.actions.push({ step, kind: 'forward', label: '브라우저 앞으로', ms: 0, view: await view() });
      observe('기록 복귀 데이터 유지', { sameType: (await draft()).moveType === before.moveType });
    }
    await address('origin', f.name === 'B' ? 1 : 0);
    await settle('destination');
    await address('destination', f.name === 'B' ? 0 : 1);
    await settle('route-review');
    step = 'route-review';
    const route = p.locator('main .route-card');
    await route.waitFor();
    const ordered = await p
      .locator('main [data-flow-key]')
      .evaluateAll((es) => es.map((e) => e.dataset.flowKey));
    const ri = ordered.indexOf('q-route');
    assert.equal(ordered[ri - 1], 'q-destination');
    assert.equal(ordered[ri + 1], 'q-origin');
    await p
      .locator('main .route-confirm-action [data-action=confirm-card][data-view=route-review]')
      .waitFor();
    const routeHost = route.locator('.route-host');
    if (await routeHost.count()) {
      await p.waitForFunction(
        () => {
          const h = document.querySelector('.route-host');
          return (
            h &&
            (['ready', 'error', 'partial'].includes(h.dataset.routeState) ||
              ['error', 'unavailable'].includes(h.dataset.mapState))
          );
        },
        null,
        { timeout: 30000 },
      );
      a.route = {
        state: await routeHost.getAttribute('data-route-state'),
        mapState: await routeHost.getAttribute('data-map-state'),
        meters: await routeHost.getAttribute('data-distance-meters'),
      };
    }
    await snap('route-confirmation');
    await confirm('route-review');
    await settle('inventory');
    assert.ok(await p.locator('main .inventory-catalog > .quick-actions').count());

    step = 'inventory';
    await snap('inventory-empty');
    if (f.name === 'A') {
      if (type === 'general') await addItem('chair', [['chair_3', '', 2]], 'furniture', true);
      else if (type === 'half_packing')
        await addItem('refrigerator', [['side_by_side', '4도어', 1]], 'large_appliance');
      else if (type === 'packing') await addItem('bed', [['standard_bed', '퀸', 1]], 'furniture');
      else if (type === 'transport')
        await addItem('desk', [['standard_desk', '120cm', 1]], 'furniture', true);
      else await addItem('sofa', [['standard_sofa', '3인', 1]], 'furniture');
    } else if (f.name === 'B') {
      await addItem(
        'refrigerator',
        [
          ['side_by_side', '2도어', 1],
          ['side_by_side', '4도어', 1],
        ],
        'large_appliance',
      );
      await addItem('washing_machine', [['front_load', '17kg', 1]], 'large_appliance');
      await addItem('microwave', [['microwave', '', 1]], 'small_appliance');
      await addItem('bed', [['standard_bed', '퀸', 1]], 'furniture');
      await addItem(
        'chair',
        [
          ['chair_3', '', 2],
          ['chair_1', '', 1],
        ],
        'furniture',
        true,
      );
      await snap('five-plus-single-cta');
      if (await p.locator('main .inventory-list-link').count()) {
        await click('main .inventory-list-link', '선택한 짐 전체');
        await snap('selected-list');
        await click('dialog .dialog-header [data-action=modal-cancel]', '목록 닫기');
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      }
    } else {
      await addItem(
        'drawer',
        [
          ['wood_drawer', '4단', 2],
          ['metal_drawer', '3단', 1],
        ],
        'furniture',
      );
      await addItem('chair', [['chair_3', '', 3]], 'furniture');
      await manual('대형 수납 상자', true);
      await addDirect();
      await snap('direct-and-manual');
    }
    await confirm('inventory');
    await settle();
    step = 'review';
    await snap('review');
    for (let i = 0; i < 12; i++) {
      const l = p.locator(
        'main [data-action=review-none][aria-checked=false],main [data-action=omit][aria-checked=false]',
      );
      if (!(await l.count())) break;
      await act('click', l.first(), null, '누락/범주 확인');
      await settle();
    }
    await confirm('review');
    await settle('boxes');
    step = 'boxes';
    await snap('boxes');
    if (f.name === 'A') await choose('boxCount', f.boxes);
    else {
      await fill('boxCount', f.boxes);
      await confirm('boxes');
    }
    await settle();
    if ((await view()) === 'jobs') {
      step = 'jobs';
      await snap('installation-options');
      if (f.name !== 'A') {
        const ops = p.locator('main [data-action=operation]');
        if (await ops.count()) await act('click', ops.first(), null, '설치·분해 작업 선택');
      }
      await confirm('jobs');
      await settle('extras');
    }
    step = 'extras';
    await snap('extras');
    if (f.name !== 'A') {
      await click('main .compact-extra [data-action=edit-section]', '폐기·추가 운반 편집');
      await snap('extras-edit');
      if (f.name === 'B') {
        await click('dialog [data-action=extra-tab][data-id=origin_disposal]', '출발지 요청');
        const picker = p.locator('dialog [data-action=extra-moving-toggle]');
        if (await picker.count()) await picker.click();
        const first = p.locator('dialog [data-action=dispose]').first();
        if (await first.count()) await act('click', first, null, '출발지 폐기 +1');
      }
      if (await p.locator('dialog [data-action=extra-tab]').count())
        await click('dialog [data-action=extra-tab][data-id=destination_move_in]', '도착지 추가 탭');
      await act('fill', p.locator('dialog #extra-destination_move_in'), '테스트 수납함', '도착지 추가 물품');
      await click('dialog [data-action=extra-add][data-kind=destination_move_in]', '추가 운반에 등록');
      if (await p.locator('dialog [data-action=extra-tab]').count())
        await click('dialog [data-action=extra-tab][data-id=note]', '특이사항 탭');
      await fill('note', '실제 UX 조사용 합성 신청 - ' + id, 'dialog');
      await click('dialog [data-action=modal-apply]', '추가 조건 적용');
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await settle('pickup');
    } else {
      await confirm('extras');
      await settle('pickup');
    }
    step = 'schedule';
    await snap('calendar');
    const days = p.locator('main [data-path="schedule.pickupDate"]:not([disabled])');
    const count = await days.count();
    await act(
      'click',
      days.nth(Math.min(f.name === 'A' ? 1 : f.name === 'B' ? 4 : 8, count - 1)),
      null,
      '이사 날짜 선택',
    );
    await settle('pickup-time');
    const [hour, minute] = f.time.split(':');
    await snap('time-picker');
    await click('main [data-action=time-hour][data-id="' + hour + '"]', '시 선택');
    await click('main [data-action=time-minute][data-id="' + minute + '"]', '분 선택');
    if (type === 'storage') {
      await settle('delivery');
      await snap('storage-delivery-calendar');
      const dd = p.locator('main [data-path="schedule.deliveryDate"]:not([disabled])');
      await act(
        'click',
        dd.nth(Math.min(f.name === 'A' ? 2 : f.name === 'B' ? 4 : 8, (await dd.count()) - 1)),
        null,
        '짐 받는 날짜 선택',
      );
      const x = await draft();
      observe('보관 날짜 검증', {
        pickup: x.schedule.pickupDate,
        delivery: x.schedule.deliveryDate,
        valid: x.schedule.deliveryDate > x.schedule.pickupDate,
      });
    }
    await settle('ride');
    step = 'ride';
    await choose('rideAlong', f.name === 'C');
    await settle('contact');
    step = 'contact';
    await snap('contact');
    if (f.name === 'C') {
      await choose('contactSame', false);
      await settle('site');
      await snap('site-contact');
      await fill('siteContact.name', '테스트 현장담당 ' + id);
      await fill('siteContact.phone', '010-0000-' + String(3000 + id));
      await confirm('site');
    } else await choose('contactSame', true);
    await settle('quote');
    step = 'quote';
    await snap('quote');
    if (f.name === 'C') {
      let b = p.locator('main [data-action=edit-section][data-location=origin]').first();
      await act('click', b, null, '최종 견적 출발지 수정');
      await p.locator('dialog[open]').waitFor();
      await snap('origin-edit');
      if (type !== 'transport') await fill('origin.floor', 4, 'dialog');
      else await fill('origin.detail', '테스트 별관', 'dialog');
      await click('dialog [data-action=modal-apply]', '출발지 수정 적용');
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await settle();
      if ((await view()) === 'route-review') await confirm('route-review');
      await settle('quote');
      observe('최종 수정 보존', { origin: (await draft()).origin.floor, view: await view() });
      b = p.locator('main [data-action=edit-section][data-section="5"]').first();
      await act('click', b, null, '최종 추가조건 수정');
      const before = (await draft()).note;
      if (await p.locator('dialog [data-action=extra-tab]').count())
        await click('dialog [data-action=extra-tab][data-id=note]', '특이사항 탭');
      await fill('note', '취소용 변경', 'dialog');
      await click('dialog .dialog-header [data-action=modal-cancel]', '수정 취소');
      await snap('discard-confirm');
      await click('dialog [data-action=discard-modal]', '변경 폐기');
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await settle('quote');
      observe('취소 계약', { originalPreserved: (await draft()).note === before });
    }
    const state = await draft();
    a.final = {
      type: state.moveType,
      size: state.sizeBand,
      items: state.items.length,
      moving: state.items.filter((i) => i.handling === 'move').length,
      boxes: state.boxCount,
      originMethod: state.origin.method,
      destinationMethod: state.destination.method,
      pickup: state.schedule.pickupDate,
      time: state.schedule.pickupTime,
      delivery: state.schedule.deliveryDate,
      ride: state.rideAlong,
    };
    // Verify before submitting: same intended type, synthetic identity, one POST via button.
    assert.equal(state.moveType, type);
    assert.deepEqual(state.applicant, D.defaultApplicant);
    assert.ok(await p.locator('main [data-action=submit-quote]').isEnabled());
    if (readOnly) {
      a.pass = true;
      a.readOnly = true;
      return;
    }
    step = 'submit';
    const response = p.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/applications'),
      { timeout: 20000 },
    );
    await click('main [data-action=submit-quote]', '견적 신청');
    const r = await response;
    const data = await r.json();
    a.httpStatus = r.status();
    if (data.id) {
      a.receipt = data.id;
      await writeFile(out + '/case-' + id + '.json', JSON.stringify(a, null, 2));
    }
    assert.ok([200, 201].includes(r.status()), JSON.stringify(data));
    await p.locator('.receipt-id').waitFor({ timeout: 15000 });
    assert.equal(await p.locator('.receipt-id').innerText(), data.id);
    a.pass = true;
    await snap('receipt');
    const receiptId = a.receipt;
    await click('header [data-action=reset]', '접수 완료 헤더 새로 작성');
    await p.locator('dialog[open][data-kind=reset]').waitFor();
    assert.equal(await p.locator('dialog .reset-copy').count(), 0);
    await click('dialog .dialog-footer [data-action=modal-cancel]', '새 작성 취소');
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
    assert.equal(await p.locator('.receipt-id').innerText(), receiptId);
    await click('main .result-card [data-action=reset]', '완료 후 새 견적 작성');
    await settle('size');
    assert.equal(await p.locator('dialog[open]').count(), 0);
    assert.equal((await draft()).items.length, 0);
    await click('header [data-action=reset]', '빈 화면 헤더 새로 작성');
    await p.locator('dialog[open][data-kind=reset]').waitFor();
    assert.equal(await p.locator('dialog .reset-copy').count(), 0);
    await click('dialog .dialog-footer [data-action=modal-cancel]', '빈 화면 팝업 취소');
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
    observe('접수 후 초기화 및 헤더 팝업 검증', {
      directFooter: true,
      headerPopup: true,
      noDeletionWarning: true,
    });
  } catch (e) {
    a.pass = false;
    a.failedStep = step;
    a.failure = String(e).slice(0, 700);
    await snap('failure', true).catch(() => {});
    console.log('FAIL case', id, type, f.name, step, a.failure, 'receipt', a.receipt);
  } finally {
    a.durationMs = elapsed();
    a.longTasks = await p.evaluate(() => window.__auditLong || []).catch(() => []);
    a.metrics = {
      actions: a.actions.length,
      clicks: a.actions.filter((x) => x.kind === 'click').length,
      fills: a.actions.filter((x) => x.kind === 'fill').length,
      offscreenPage: a.actions.filter((x) => x.before?.scope === 'page' && !x.before.visible).length,
      offscreenDialog: a.actions.filter((x) => x.before?.scope === 'dialog' && !x.before.visible).length,
      offscreenOptions: a.actions.filter((x) => x.before?.scope === 'options' && !x.before.visible).length,
      actionsOver500: a.actions.filter((x) => x.ms > 500).length,
      actionsOver1000: a.actions.filter((x) => x.ms > 1000).length,
      longTasks: a.longTasks.length,
    };
    await writeFile(out + '/case-' + id + '.json', JSON.stringify(a, null, 2));
    await ctx.close();
    console.log(
      'CASE',
      id,
      type,
      f.name,
      a.pass ? 'PASS' : 'FAIL',
      'receipt',
      a.receipt,
      JSON.stringify(a.metrics),
      'address',
      a.addresses.map((x) => x.source).join(','),
      'minutes',
      (a.durationMs / 60000).toFixed(2),
      'errors',
      a.errors.length,
    );
  }
}
const selected = process.env.AUDIT_IDS ? new Set(process.env.AUDIT_IDS.split(',').map(Number)) : null;
try {
  // Three independent real Chrome contexts; serial inside each profile. Limit external search load.
  await Promise.all(
    profiles.map(async (f) => {
      for (const s of scenarios.filter((s) => s.profile === f && (!selected || selected.has(s.id)))) {
        await run(s);
        await sleep(250);
      }
    }),
  );
} finally {
  await browser.close();
}
const report = [];
for (const s of scenarios) {
  try {
    report.push(JSON.parse(await readFile(out + '/case-' + s.id + '.json', 'utf8')));
  } catch {}
}
await writeFile(out + '/results.json', JSON.stringify(report, null, 2));
if (report.some((r) => !r.pass)) process.exitCode = 1;
console.log(
  'RESULT',
  JSON.stringify({
    total: report.length,
    pass: report.filter((r) => r.pass).length,
    receipts: report.filter((r) => r.receipt).length,
    fail: report
      .filter((r) => !r.pass)
      .map((r) => ({ id: r.id, step: r.failedStep, failure: r.failure, receipt: r.receipt })),
  }),
);
