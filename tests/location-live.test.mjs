// Uses two public facilities, and never submits a quote. The JS key is loaded by the deployed app.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'darwin' ? { channel: 'chrome' } : {}),
});
const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
const failures = [],
  logs = [],
  tiles = new Set();
page.on('pageerror', (err) => {
  failures.push(err.message);
  console.log('pageerror', err.message);
});
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(m.text().replace(/[a-f0-9]{32}/gi, '[key]'));
});
page.on('requestfailed', (r) => logs.push(new URL(r.url()).hostname + ': ' + r.failure()?.errorText));
page.on('response', (r) => {
  if (r.status() === 200 && r.request().resourceType() === 'image') tiles.add(new URL(r.url()).hostname);
  else if (r.status() >= 400) logs.push('HTTP ' + r.status() + ' ' + new URL(r.url()).hostname);
});
await page.route('**/api/applications', (r) => r.abort());
const choose = async (path, value) => {
  const l = page.locator('main [data-path="' + path + '"]');
  const i = await l.evaluateAll((els, v) => els.findIndex((e) => JSON.parse(e.dataset.value) === v), value);
  assert.ok(i >= 0, path);
  await l.nth(i).click();
};
const view = (v) => page.waitForFunction((v) => location.hash === '#' + v, v);
async function actualAddress(k, query, expected) {
  await page.locator('main [data-action=search-address][data-location="' + k + '"]').click();
  await page.locator('#postcode-host iframe').waitFor({ timeout: 20000 });
  let frame;
  for (let attempt = 0; attempt < 30 && !frame; attempt++) {
    for (const f of page.frames().slice(1)) {
      if (
        await f
          .locator('#region_name')
          .count()
          .catch(() => 0)
      ) {
        frame = f;
        break;
      }
    }
    if (!frame) await page.waitForTimeout(500);
  }
  assert.ok(frame, 'official postcode iframe');
  const search = frame.locator('#region_name');
  await search.waitFor({ timeout: 15000 });
  await search.fill(query);
  await search.press('Enter');
  const result = frame.locator('button.link_post').filter({ hasText: expected }).first();
  await result.waitFor({ timeout: 15000 });
  await result.scrollIntoViewIfNeeded();
  await result.tap();
  try {
    await page.locator('dialog[open]').waitFor({ state: 'hidden', timeout: 15000 });
  } catch (e) {
    console.log(
      'address modal diagnostic',
      await page.evaluate(() => ({
        kind: document.querySelector('dialog').dataset.kind,
        motion: document.querySelector('dialog').dataset.motion,
        hash: location.hash,
        historyState: history.state,
        origin: JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).origin.addressSource,
        destination: JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).destination.addressSource,
      })),
    );
    console.log(
      'frame body',
      (
        await frame
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(0, 1200),
    );
    throw e;
  }
  await page.waitForFunction((k) => document.activeElement?.dataset.bind === k + '.detail', k, {
    timeout: 5000,
  });
  const field = page.locator('main [data-bind="' + k + '.label"]');
  assert.ok((await field.inputValue()).includes(expected));
  assert.ok(await field.evaluate((e) => e.readOnly));
  const meta = await page.evaluate((k) => {
    const a = JSON.parse(localStorage.getItem('saalgu-demo-draft-v1'))[k];
    return { roadAddress: a.roadAddress, zonecode: a.zonecode, addressSource: a.addressSource };
  }, k);
  assert.match(meta.roadAddress, new RegExp(expected));
  assert.match(meta.zonecode, /^\d{5}$/);
  assert.equal(meta.addressSource, 'postcode');
  console.log('PASS real postcode', k, meta.roadAddress, meta.zonecode);
}
async function mapReady(count) {
  const map = page.locator('main [data-map-spec]');
  try {
    await page.waitForFunction(
      ({ count }) => {
        const m = document.querySelector('main [data-map-spec]');
        return m?.dataset.mapState === 'ready' && m.dataset.mapPoints === String(count);
      },
      { count },
      { timeout: 30000 },
    );
  } catch (e) {
    console.log('map state', await map.getAttribute('data-map-state'), await map.innerText());
    throw e;
  }
  assert.equal(await map.locator('.map-pin').count(), count);
  assert.ok((await map.locator('.map-surface img').count()) > 0, 'map imagery loaded');
  console.log('PASS map', count, 'marker(s), image hosts', Array.from(tiles));
}
try {
  await mkdir('artifacts/v25-location', { recursive: true });
  await page.goto(url);
  await view('size');
  await choose('sizeBand', 'under10');
  await view('move');
  await choose('moveType', 'general');
  await view('origin');
  assert.equal(await page.locator('main [data-action=confirm-card][data-view=origin]').isEnabled(), false);
  await actualAddress('origin', '서울 중구 세종대로 110', '서울 중구 세종대로 110');
  assert.equal(await page.locator('main [data-map-spec]').count(), 0);
  assert.equal(await page.locator('main [data-action=confirm-card][data-view=origin]').isEnabled(), false);
  await page.locator('main [data-bind="origin.detail"]').fill('101동 1203호');
  assert.equal(await page.locator('main [data-bind="origin.floor"]').inputValue(), '12');
  assert.equal(await page.locator('main [data-action=confirm-card][data-view=origin]').isEnabled(), false);
  await choose('origin.method', 'elevator');
  assert.equal(await page.locator('main [data-action=confirm-card][data-view=origin]').isEnabled(), true);
  const info = page.locator('main [data-action=method-info][data-id=ladder]');
  const chip = page.locator('main [data-path="origin.method"]').filter({ hasText: '사다리차' });
  const before = await chip.boundingBox();
  await info.click();
  await page.waitForTimeout(220);
  const after = await chip.boundingBox(),
    inside = await info.boundingBox();
  assert.deepEqual(after, before);
  assert.ok(inside.x >= before.x && inside.x + inside.width <= before.x + before.width);
  assert.equal(await page.locator('main .method-tooltip.is-open').count(), 1);
  assert.equal(
    await page.locator('main [data-path="origin.method"][aria-pressed=true]').innerText(),
    '엘리베이터',
  );
  await page.screenshot({ path: 'artifacts/v25-location/tooltip.png' });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('main .method-tooltip.is-open').count(), 0);
  await page.locator('main [data-action=confirm-card][data-view=origin]').click();
  await view('destination');
  await actualAddress('destination', '서울 송파구 올림픽로 326', '서울 송파구 올림픽로 326');
  assert.equal(await page.locator('main [data-map-spec]').count(), 0);

  await page.locator('main [data-bind="destination.detail"]').fill('지하 2층 B203호');
  assert.equal(await page.locator('main [data-bind="destination.floor"]').inputValue(), '2');
  // The detail field receives focus before the asynchronous history traversal commits.
  await page.waitForFunction(() => !history.state?.saalguModal, null, { timeout: 5000 });
  await page.goBack();
  await view('origin');
  await page.goForward();
  await view('destination');
  assert.ok(
    (await page.locator('main [data-bind="destination.label"]').inputValue()).includes('올림픽로 326'),
  );
  await page.locator('main [data-bind="destination.detail"]').fill('302호');
  await choose('destination.method', 'elevator');
  await page.locator('main [data-action=confirm-card][data-view=destination]').click();
  await view('route-review');
  await page.locator('main [data-map-spec]').scrollIntoViewIfNeeded();
  await mapReady(2);
  await page.waitForFunction(
    () => document.querySelector('.route-host')?.dataset.routeState === 'ready',
    null,
    { timeout: 30000 },
  );
  await page.locator('.route-card').screenshot({ path: 'artifacts/v25-location/two-real-pins.png' });
  const host = await page.locator('main [data-map-spec]').elementHandle();
  await page.locator('main .route-confirm-action [data-view=route-review]').click();
  await view('inventory');
  await mapReady(2);
  await page.locator('main [data-action=category-none][data-id=large_appliance]').click();
  await page.locator('main [data-view=inventory][data-action=confirm-card]').click();
  await page.locator('main [data-action=catalog-qty][data-id=microwave][data-delta="1"]').click();
  await page.locator('main [data-map-spec]').scrollIntoViewIfNeeded();
  await mapReady(2);
  assert.ok(await host.evaluate((el) => el.isConnected && el.dataset.routeState === 'ready'));
  assert.equal(await page.locator('main .route-confirm-action').count(), 0);
  assert.deepEqual(failures, []);
  console.log('PASS native back/forward, route, manual address change and tooltip geometry');
} finally {
  console.log('provider/browser diagnostics:', logs.slice(0, 30));
  await browser.close();
}
