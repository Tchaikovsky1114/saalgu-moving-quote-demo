import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fixture } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const out = 'artifacts/v292-route';
await mkdir(out, { recursive: true });
const base = '서울 중구 세종대로 110',
  dest = '서울 송파구 올림픽로 326';
const confirm = (p) => p.locator('main [data-action=confirm-card][data-view=destination]');
const seed = (same = true) => {
  const d = fixture();
  d.status = 'draft';
  d.currentStep = 1;
  d.uiFlowView = same ? 'destination' : 'route-review';
  d.uiAddressSide = 'destination';
  d.uiRouteReviewPending = !same;
  Object.assign(d.origin, { label: base, roadAddress: base, detail: same ? '' : '301호' });
  Object.assign(d.destination, {
    label: same ? base : dest,
    roadAddress: same ? base : dest,
    detail: '302호',
  });
  return d;
};
async function setup(browser, d) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await c.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
  const p = await c.newPage();
  await p.route('**/api/applications', (r) => r.abort());
  await p.goto(url + '#' + d.uiFlowView);
  return { c, p };
}
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const b = await engine.launch({ headless: true, ...(name === 'Chromium' ? { channel: 'chrome' } : {}) });
  try {
    const { c, p } = await setup(b, seed());
    try {
      await confirm(p).waitFor();
      assert.equal(await confirm(p).isEnabled(), false);
      assert.match(await p.locator('.address-pair-notice').innerText(), /출발지 상세 주소/);
      assert.equal(await p.locator('main [data-map-spec]').count(), 0);
      await p.locator('.address-pair-notice [data-action=edit-section]').click();
      const field = p.locator('dialog [data-bind="origin.detail"]');
      await field.waitFor();
      await field.fill('301호');
      const apply = p.locator('dialog [data-action=modal-apply]');
      await apply.waitFor();
      assert.equal(await apply.isEnabled(), true);
      await apply.click();
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await confirm(p).waitFor();
      assert.equal(await confirm(p).isEnabled(), true);
      await p.locator('main [data-bind="destination.detail"]').fill('301 호');
      assert.equal(await confirm(p).isEnabled(), false);
      await p.locator('main [data-bind="destination.detail"]').fill('302호');
      assert.equal(await confirm(p).isEnabled(), true);
      await confirm(p).click();
      await p.locator('.same-building-route').waitFor();
      assert.equal(await p.locator('main [data-map-spec]').count(), 0);
      console.log(name, 'PASS same building missing detail, edit, duplicate, distinct unit');
    } finally {
      await c.close();
    }
    const { c: rc, p: rp } = await setup(b, seed(false));
    try {
      const route = rp.locator('main .route-card');
      await route.waitFor();
      assert.equal(await route.count(), 1);
      const order = await rp
        .locator('main [data-flow-key]')
        .evaluateAll((els) => els.map((e) => e.dataset.flowKey));
      const i = order.indexOf('q-route');
      assert.equal(order[i - 1], 'q-destination');
      assert.equal(order[i + 1], 'q-origin');
      await route.scrollIntoViewIfNeeded();
      await rp.waitForFunction(
        () => document.querySelector('.route-host')?.dataset.routeState === 'ready',
        null,
        { timeout: 45000 },
      );
      const m = Number(await route.locator('.route-host').getAttribute('data-distance-meters'));
      assert.ok(m > 10000);
      assert.match(await route.innerText(), /km/);
      assert.match(await route.innerText(), /자동차 추천 경로/);
      assert.equal(await route.locator('.map-pin').count(), 2);
      const gate = rp.locator(
        'main .route-confirm-action [data-action=confirm-card][data-view=route-review]',
      );
      assert.equal(await gate.isEnabled(), true);
      assert.equal(await rp.locator('main [data-action=confirm-card][data-view=route-review]').count(), 1);
      assert.equal(await rp.locator('main .address-route-action').count(), 0);
      const group = await rp
        .locator(
          'main [data-flow-key=q-destination],main [data-flow-key=q-route],main [data-flow-key=q-origin]',
        )
        .evaluateAll((els) =>
          els.map((e) => ({
            top: e.getBoundingClientRect().top,
            bottom: e.getBoundingClientRect().bottom,
            left: getComputedStyle(e).borderLeftColor,
            radius: getComputedStyle(e).borderRadius,
          })),
        );
      assert.equal(group.length, 3);
      assert.ok(
        Math.abs(group[0].bottom - group[1].top) < 1 && Math.abs(group[1].bottom - group[2].top) < 1,
        JSON.stringify(group),
      );
      assert.ok(group.every((x) => x.left === group[0].left));
      assert.equal(await rp.locator('#footer').isHidden(), true);
      assert.doesNotMatch(await route.innerText(), /카카오모빌리티|길찾기 ↗/);
      assert.equal(await rp.locator('.inventory-catalog').count(), 0);
      await rp.screenshot({ path: out + '/' + name + '-route-review.png' });
      await gate.click();
      await rp.waitForURL('**/#inventory');
      await rp.waitForFunction(() => window.scrollY < 30);
      assert.equal(await rp.locator('.inventory-catalog > .quick-actions').count(), 1);
      const actionOrder = await rp
        .locator('.inventory-catalog')
        .evaluate((e) => Array.from(e.children).map((x) => x.id || x.className));
      assert.ok(actionOrder.indexOf('catalog-results') < actionOrder.indexOf('quick-actions'));
      await rp.goBack();
      await rp.waitForURL('**/#route-review');
      await rp.locator('.route-card').waitFor();
      await rp.goForward();
      await rp.waitForURL('**/#inventory');
      await rp.locator('.inventory-catalog').waitFor();
      console.log(name, 'PASS actual road route', m, 'm; correct card order');
    } finally {
      await rc.close();
    }
  } finally {
    await b.close();
  }
}
