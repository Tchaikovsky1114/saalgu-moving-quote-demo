import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { fixture, item } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const out = 'artifacts/v295-polish';
await mkdir(out, { recursive: true });
const results = [];
const seed = (view) => {
  const d = fixture();
  d.status = 'draft';
  d.currentStep = view === 'route-review' ? 1 : view === 'origin' ? 1 : 3;
  d.uiFlowView = view;
  d.uiRouteReviewPending = view === 'route-review';
  d.uiAddressSide = 'origin';
  Object.assign(d.origin, {
    label: '서울시청 · 서울 중구 세종대로 110',
    roadAddress: '서울 중구 세종대로 110',
    detail: '101동 1203호',
  });
  Object.assign(d.destination, {
    label: '송파구청 · 서울 송파구 올림픽로 326',
    roadAddress: '서울 송파구 올림픽로 326',
    detail: '103동 504호',
  });
  if (view === 'review') {
    d.categoryAnswers = {
      large_appliance: 'unanswered',
      small_appliance: 'unanswered',
      furniture: 'selected',
    };
    d.omissions = { bed: true };
    d.items = Array.from({ length: 12 }, (_, i) => ({
      ...item('test-' + i, i + 1),
      displayName: '게이밍의자 ' + (i + 1),
    }));
  }
  return d;
};
async function setup(b, view, vp, maps = false) {
  const c = await b.newContext({ viewport: vp, reducedMotion: 'reduce' }),
    p = await c.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await c.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), seed(view));
  if (!maps) await p.route('**/api/map-config', (r) => r.fulfill({ json: { enabled: false } }));
  await p.route('**/api/applications', (r) => r.abort());
  await p.goto(url + '#' + view);
  await p.waitForFunction((v) => document.querySelector('main')?.dataset.view === v, view);
  return { c, p, errors };
}
const geometry = (p) =>
  p.evaluate(() => {
    const rect = (s) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width };
    };
    return {
      width: innerWidth,
      height: innerHeight,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      origin: rect('main [data-flow-key=q-origin]'),
      destination: rect('main [data-flow-key=q-destination]'),
      map: rect('.map-surface'),
      footer: rect('#footer'),
      review: rect('.review-unlisted'),
      list: rect('.review-item-list'),
      activeButton: rect('main .route-card [data-action=confirm-card]'),
      info: rect('.method-info'),
      dialog: rect('dialog[open]'),
      modalButton: rect('dialog[open] .dialog-footer .btn.primary'),
      header: rect('.topbar'),
    };
  });
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const b = await engine.launch({ headless: true, ...(name === 'Chromium' ? { channel: 'chrome' } : {}) });
  try {
    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      {
        const { c, p, errors } = await setup(b, 'route-review', vp, true);
        try {
          await p.waitForFunction(
            () => document.querySelector('.route-host')?.dataset.routeState === 'ready',
            null,
            { timeout: 45000 },
          );
          const g = await geometry(p);
          assert.equal(g.overflow, false);
          assert.ok(g.destination.bottom <= g.map.top);
          assert.ok(g.map.bottom <= g.origin.top);
          assert.ok(g.activeButton.bottom <= vp.height + 1);
          if (vp.width <= 390)
            assert.ok(
              g.origin.bottom <= vp.height + 1,
              'Origin summary must be visible before confirmation ' + JSON.stringify(g),
            );
          const pins = await p.locator('.map-pin').evaluateAll((els) =>
            els.map((e) => {
              let r = e.getBoundingClientRect();
              return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
            }),
          );
          assert.equal(pins.length, 2);
          assert.ok(
            pins.every(
              (x) =>
                x.left >= g.map.left - 1 &&
                x.right <= g.map.right + 1 &&
                x.top >= g.map.top - 1 &&
                x.bottom <= g.map.bottom + 1,
            ),
            'map pins outside compact surface ' + JSON.stringify({ pins, map: g.map }),
          );
          await p.screenshot({ path: out + '/' + name + '-' + vp.width + '-route.png' });
          assert.deepEqual(errors, []);
          results.push({ name, vp, view: 'route-review', geometry: g });
          console.log(
            'PASS',
            name,
            vp.width,
            'route distance/addresses visible',
            JSON.stringify({
              mapHeight: g.map.height,
              originBottom: g.origin.bottom,
              footerHeight: g.footer.height,
            }),
          );
        } finally {
          await c.close();
        }
      }
      {
        const { c, p, errors } = await setup(b, 'review', vp);
        try {
          const before = await geometry(p);
          assert.equal(before.overflow, false);
          assert.ok(before.review.top < before.list.top);
          const gate = p.locator('main [data-action=confirm-card][data-view=review]');
          assert.equal(await gate.isEnabled(), false);
          assert.match(await gate.getAttribute('aria-label'), /대형 가전/);
          const none = p.locator('main [data-action=review-none][data-id=large_appliance]');
          assert.ok((await none.boundingBox()).height >= 44);
          await none.click();
          assert.match(await gate.getAttribute('aria-label'), /소형 가전/);
          const n2 = p.locator('main [data-action=review-none][data-id=small_appliance]');
          await n2.click();
          assert.equal(await gate.isEnabled(), true);
          assert.equal(await p.locator('main .review-item-list .item-line').count(), 12);
          await p.evaluate(() => scrollTo(0, 0));
          await p.screenshot({ path: out + '/' + name + '-' + vp.width + '-review.png' });
          assert.deepEqual(errors, []);
          results.push({ name, vp, view: 'review', geometry: await geometry(p) });
          console.log(
            'PASS',
            name,
            vp.width,
            'review required first / 12 registered rows / exact CTA states',
          );
        } finally {
          await c.close();
        }
      }
      if (vp.width <= 390) {
        const { c, p, errors } = await setup(b, 'inventory', vp);
        try {
          await p.locator('main [data-action=open-manual]').click();
          await p.locator('dialog[open][data-kind=manual]').waitFor();
          const g = await geometry(p);
          assert.equal(g.overflow, false);
          assert.ok(g.modalButton.height >= 44 && g.modalButton.bottom <= vp.height + 1);
          const cta = p.locator('dialog [data-action=modal-apply]');
          assert.equal(await cta.isEnabled(), false);
          await p.locator('dialog [data-bind="row.name"]').fill('테스트 물품');
          await p.locator('dialog [data-action=choose][data-path="row.unknown"][data-value=true]').click();
          assert.equal(await cta.isEnabled(), true);
          await p.screenshot({ path: out + '/' + name + '-' + vp.width + '-manual.png' });
          assert.deepEqual(errors, []);
          results.push({ name, vp, view: 'manual', geometry: g });
          console.log('PASS', name, vp.width, 'manual CTA visible / no horizontal overflow');
        } finally {
          await c.close();
        }
      }
    }
  } finally {
    await b.close();
  }
}
await writeFile(out + '/results.json', JSON.stringify(results, null, 2));
