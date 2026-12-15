import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
import { mkdir } from 'node:fs/promises';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
await mkdir('artifacts/v2920', { recursive: true });
for (const [name, engine] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
  });
  try {
    const ctx = await browser.newContext({
        viewport: { width: 399, height: 701 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
        reducedMotion: 'no-preference',
      }),
      page = await ctx.newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/applications', (r) => r.abort());
    const seed = fixture();
    Object.assign(seed, {
      status: 'draft',
      currentStep: 1,
      uiFlowView: 'origin',
      uiRouteReviewPending: false,
      items: [],
      categoryAnswers: {
        large_appliance: 'unanswered',
        small_appliance: 'unanswered',
        furniture: 'unanswered',
      },
      omissions: {},
    });
    Object.assign(seed.origin, {
      label: '서울 중구 세종대로 110',
      roadAddress: '서울 중구 세종대로 110',
      detail: '301호',
      floor: '3',
      floorKind: 'ground',
      method: 'elevator',
    });
    Object.assign(seed.destination, {
      label: '서울 송파구 올림픽로 326',
      roadAddress: '서울 송파구 올림픽로 326',
      detail: '302호',
      floor: '3',
      floorKind: 'ground',
      method: 'elevator',
    });
    await ctx.addInitScript((seed) => {
      if (!localStorage.getItem('saalgu-demo-draft-v1'))
        localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(seed));
    }, seed);
    page.setDefaultTimeout(10000);
    await page.goto(url + '#origin');
    await page.locator('main [data-view=origin][data-action=confirm-card]').tap();
    await page.waitForURL('**/#destination');
    await page.waitForTimeout(320);
    assert.equal(await page.evaluate(() => scrollY), 0, 'destination top');
    await page.locator('main [data-view=destination][data-action=confirm-card]').tap();
    await page.waitForURL('**/#route-review');
    await page.waitForTimeout(320);
    assert.equal(await page.evaluate(() => scrollY), 0, 'route review top');
    assert.deepEqual(
      await page
        .locator(
          'main > [data-flow-key=q-origin],main > [data-flow-key=q-route],main > [data-flow-key=q-destination]',
        )
        .evaluateAll((els) => els.map((e) => e.dataset.flowKey)),
      ['q-origin', 'q-route', 'q-destination'],
    );
    try {
      await page.waitForFunction(
        () => document.querySelector('.route-host')?.dataset.routeState === 'ready',
        null,
        { timeout: 30000 },
      );
      const map = page.locator('.route-host');
      assert.ok(Number(await map.getAttribute('data-route-points')) >= 2);
      const info = await map.evaluate((el) => ({
        points: el.dataset.routePoints,
        dist: el.dataset.distanceMeters,
        images: el.querySelectorAll('.map-surface img').length,
        svg: el.querySelectorAll('.map-surface svg path').length,
        canvas: el.querySelectorAll('.map-surface canvas').length,
      }));
      await page.screenshot({ path: 'artifacts/v2920/' + name + '-route.png' });
      const pinDistance = () =>
        map.locator('.map-pin').evaluateAll((els) => {
          const [a, b] = els.map((el) => el.getBoundingClientRect());
          return Math.hypot(a.x - b.x, a.y - b.y);
        });
      const initial = await pinDistance();
      const button = map.getByRole('button', { name: '지도 확대' });
      await button.tap();
      await page.waitForTimeout(350);
      const zoomed = await pinDistance();
      assert.ok(zoomed > initial * 1.25, JSON.stringify({ initial, zoomed }));
      await map.getByRole('button', { name: '지도 축소' }).tap();
      await map.getByRole('button', { name: '전체 경로 보기' }).tap();
      console.log('PASS', name, 'live route', info);
    } catch (e) {
      console.log(
        'MAP FAIL',
        name,
        String(e),
        await page.locator('.route-host').innerText(),
        await page.locator('.route-host').evaluate((el) => ({ ...el.dataset })),
      );
      process.exitCode = 1;
    }
    await page.locator('main [data-view=route-review][data-action=confirm-card]').tap();
    await page.waitForURL('**/#inventory');
    await page.locator('main [data-action=tab][data-id=small_appliance]').tap();
    for (const id of ['microwave', 'gas_range', 'induction']) {
      const q = page.locator('.quantity-only[data-base-id=' + id + ']');
      const plus = q.locator('[data-delta="1"]'),
        minus = q.locator('[data-delta="-1"]');
      await plus.tap();
      await plus.tap();
      assert.equal(await q.locator('output').innerText(), '2');
      assert.equal(await page.locator('dialog[open]').count(), 0);
      await minus.tap();
      assert.equal(await q.locator('output').innerText(), '1');
      assert.equal(await plus.evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
    }
    const purifier = page.locator('main [data-action=open-item][data-id=water_purifier]');
    await purifier.tap();
    await page.locator('dialog[open]').waitFor();
    assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
    await page.locator('dialog .dialog-header [data-action=modal-cancel]').tap();
    assert.equal(await page.locator('.inventory-pending,.catalog-heading,.quick-actions').count(), 0);
    assert.equal(
      await page.locator('[data-action=tab][data-id=small_appliance] .category-tab-check').count(),
      1,
    );
    await page.locator('main [data-action=tab][data-id=large_appliance]').tap();
    assert.equal(
      await page.locator('.catalog-list > :last-child').getAttribute('data-action'),
      'category-none',
    );
    await page.locator('main [data-action=category-none][data-id=large_appliance]').tap();
    await page.locator('main [data-view=inventory][data-action=confirm-card]').tap();
    assert.equal(
      await page.locator('[data-action=tab][data-id=large_appliance] .category-tab-check').count(),
      1,
    );
    assert.equal(
      await page.locator('[data-action=tab][data-id=furniture]').getAttribute('aria-pressed'),
      'true',
    );
    await page.locator('main [data-action=category-none][data-id=furniture]').tap();
    await page.locator('main [data-view=inventory][data-action=confirm-card]').tap();
    await page.waitForFunction(
      () => !['inventory', 'review'].includes(document.querySelector('main').dataset.view),
    );
    await page.screenshot({ path: 'artifacts/v2920/' + name + '-review.png' });
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      name,
      'scroll top, route order, 3 direct quantity rows, pending-only review, rounded focus',
    );
    await ctx.close();
  } catch (e) {
    console.log('FAIL', name, e.stack);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
