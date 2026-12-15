import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';

const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const widths = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 414, height: 667 },
  { width: 1280, height: 800 },
];
const groupSelector =
  'main > [data-flow-key=q-origin],main > [data-flow-key=q-route],main > [data-flow-key=q-destination]';
function seed(same) {
  const d = fixture();
  d.status = 'draft';
  d.currentStep = 1;
  d.uiFlowView = 'route-review';
  d.uiAddressSide = 'destination';
  d.uiRouteReviewPending = true;
  Object.assign(d.origin, {
    label: '서울 중구 세종대로 110',
    roadAddress: '서울 중구 세종대로 110',
    detail: '301호',
  });
  Object.assign(d.destination, {
    label: same ? '서울 중구 세종대로 110' : '서울 송파구 올림픽로 326',
    roadAddress: same ? '서울 중구 세종대로 110' : '서울 송파구 올림픽로 326',
    detail: '302호',
  });
  return d;
}
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'Chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const viewport of widths) {
      for (const same of [true, false]) {
        const context = await browser.newContext({
          viewport,
          reducedMotion: 'reduce',
          ...(viewport.width < 761 ? { isMobile: true, hasTouch: true } : {}),
        });
        const page = await context.newPage();
        try {
          await context.addInitScript(
            (d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)),
            seed(same),
          );
          await page.route('**/api/applications', (r) => r.abort());
          await page.goto(base + '#route-review');
          const route = page.locator('main [data-flow-key=q-route]');
          await route.waitFor();
          const confirm = page.locator('main button[data-action=confirm-card][data-view=route-review]');
          assert.equal(await confirm.count(), 1, 'one confirm button');
          assert.equal((await confirm.innerText()).trim(), '확인했어요');
          assert.equal(await page.locator('main > .route-confirm-action button').count(), 1);
          if (!same) {
            const map = route.locator('.route-host');
            assert.ok(
              (await map.evaluate((e) => e.getBoundingClientRect().bottom)) <=
                (await confirm.evaluate((e) => e.getBoundingClientRect().top)),
              'button below map',
            );
          }
          assert.equal(
            await route.locator('button[data-view=route-review]').count(),
            0,
            'no confirmation inside map card',
          );
          assert.equal(
            await page
              .locator(
                'main [data-flow-key=q-origin] button[data-action=confirm-card],main [data-flow-key=q-destination] button[data-action=confirm-card]',
              )
              .count(),
            0,
          );
          assert.equal(await page.locator('#footer').isHidden(), true);
          const rects = await page.locator(groupSelector).evaluateAll((es) =>
            es.map((e) => {
              const r = e.getBoundingClientRect(),
                s = getComputedStyle(e);
              return {
                key: e.dataset.flowKey,
                top: r.top,
                bottom: r.bottom,
                left: r.left,
                right: r.right,
                border: s.borderLeftColor,
                borderWidth: s.borderLeftWidth,
                rightBorder: s.borderRightColor,
                radius: s.borderRadius,
              };
            }),
          );
          assert.deepEqual(
            rects.map((x) => x.key),
            ['q-origin', 'q-route', 'q-destination'],
          );
          const action = page.locator('main > .route-confirm-action');
          assert.ok(
            await action.evaluate((e) => e.previousElementSibling?.dataset.flowKey === 'q-destination'),
            'action follows entire group',
          );
          const actionRect = await action.evaluate((e) => {
            const r = e.getBoundingClientRect(),
              s = getComputedStyle(e);
            return {
              top: r.top,
              left: r.left,
              right: r.right,
              border: s.borderTopWidth,
              background: s.backgroundColor,
            };
          });
          assert.ok(actionRect.top - rects[2].bottom >= 8, 'visible separation from group');
          assert.ok(
            Math.abs(actionRect.left - rects[2].left) < 1 && Math.abs(actionRect.right - rects[2].right) < 1,
            'aligned action outside group',
          );
          assert.equal(actionRect.border, '0px');
          assert.equal(actionRect.background, 'rgba(0, 0, 0, 0)');
          const dest = page.locator('main [data-flow-key=q-destination] .completed-value>span:first-child');
          const origin = page.locator('main [data-flow-key=q-origin] .completed-value>span:first-child');
          assert.equal(await dest.innerText(), '도착지');
          assert.equal(await origin.innerText(), '출발지');
          assert.equal(await dest.evaluate((e) => getComputedStyle(e).color), 'rgb(30, 91, 152)');
          assert.equal(await origin.evaluate((e) => getComputedStyle(e).color), 'rgb(166, 56, 32)');
          assert.ok(await dest.evaluate((e) => Number(getComputedStyle(e).fontWeight) >= 700));
          assert.ok(await origin.evaluate((e) => Number(getComputedStyle(e).fontWeight) >= 700));
          assert.equal(await page.locator('main [data-flow-key=q-origin] .route-endpoint-dot').count(), 1);
          assert.equal(
            await page.locator('main [data-flow-key=q-destination] .route-endpoint-dot').count(),
            1,
          );
          assert.ok(
            rects.every(
              (x) =>
                x.border === rects[0].border &&
                x.rightBorder === rects[0].border &&
                parseFloat(x.borderWidth) > 0,
            ),
            'shared border',
          );
          assert.ok(
            rects.every(
              (x) => Math.abs(x.left - rects[0].left) < 1 && Math.abs(x.right - rects[0].right) < 1,
            ),
            'aligned side borders',
          );
          assert.ok(
            Math.abs(rects[0].bottom - rects[1].top) < 1 && Math.abs(rects[1].bottom - rects[2].top) < 1,
            'continuous group: ' + JSON.stringify(rects),
          );
          assert.equal(
            await page.locator('main [data-flow-key=q-origin] [data-action=edit-section]').count(),
            1,
          );
          assert.equal(
            await page.locator('main [data-flow-key=q-destination] [data-action=edit-section]').count(),
            1,
          );
          if (same) {
            assert.equal(await confirm.isEnabled(), true);
            await confirm.click();
            await page.waitForURL('**/#inventory');
            await page.locator('.inventory-catalog').waitFor();
            await page.goBack();
            await page.waitForURL('**/#route-review');
            await confirm.waitFor();
            assert.equal(await confirm.count(), 1);
          }
          console.log(
            'PASS',
            name,
            viewport.width,
            viewport.height,
            same ? 'same building' : 'map card',
            'connected outline, outside CTA, color-coded editable endpoints',
          );
        } catch (error) {
          console.error('FAIL', name, viewport, same, error.message);
          process.exitCode = 1;
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}
