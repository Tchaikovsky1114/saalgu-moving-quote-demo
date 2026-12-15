import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture } from './fixture.mjs';
import { chooseSelect } from './select-helper.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-select-')),
  out = 'artifacts/v28-select';
await mkdir(out, { recursive: true });
let server,
  url = process.env.DEMO_URL;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((ok, bad) => {
    const t = setTimeout(() => bad(Error('server startup')), 15000);
    server.stdout.on('data', (v) => {
      const m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        ok('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', bad);
  });
}
const field = (p, path, scope = 'main') => p.locator(scope + ' [data-bind="' + path + '"]');
const trigger = (control) => control.locator('..').locator('[data-select-trigger]');
const menu = (p) => p.locator('[data-select-menu]');
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
const open = async (p, control) => {
  assert.equal(await control.isVisible(), false, 'native select must not be visible');
  const b = trigger(control);
  await b.click();
  await menu(p).waitFor({ state: 'visible' });
  await p.waitForFunction(
    () =>
      !document
        .querySelector('[data-select-menu]')
        ?.getAnimations()
        .some((a) => a.playState === 'running'),
  );
  assert.equal(await b.getAttribute('aria-expanded'), 'true');
  assert.equal(await b.getAttribute('aria-controls'), await menu(p).getAttribute('id'));
  assert.equal(await menu(p).locator('[aria-selected=true]').count(), (await control.inputValue()) ? 1 : 0);
  const g = await p.evaluate(() => {
    const m = document.querySelector('[data-select-menu]'),
      t = document.querySelector('[data-select-trigger][aria-expanded=true]'),
      r = m.getBoundingClientRect(),
      s = t.getBoundingClientRect(),
      selected = m.querySelector('[aria-selected=true]');
    return {
      x: r.x,
      y: r.y,
      right: r.right,
      bottom: r.bottom,
      height: r.height,
      vw: innerWidth,
      vh: innerHeight,
      side: m.dataset.side,
      scroll: m.scrollHeight > m.clientHeight,
      selected: !!selected,
      triggerTop: s.top,
      triggerBottom: s.bottom,
      triggerConnected: t.isConnected,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    };
  });
  assert.ok(
    g.x >= -1 && g.y >= -1 && g.right <= g.vw + 1 && g.bottom <= g.vh + 1 && g.height >= 42 && !g.overflow,
    JSON.stringify(g),
  );
  assert.ok(g.triggerConnected);
  return { b, g };
};
const seed = (view) => {
  const d = fixture();
  d.status = 'draft';
  d.uiFlowView = view;
  d.currentStep = { origin: 1, inventory: 3, pickup: 6 }[view];
  if (view === 'pickup') d.schedule.pickupTime = '';
  return d;
};
async function withPage(browser, view, viewport, work, reducedMotion = 'no-preference') {
  const ctx = await browser.newContext({
      viewport,
      reducedMotion,
      deviceScaleFactor: 1,
      hasTouch: viewport.width < 760,
      isMobile: viewport.width < 760,
    }),
    p = await ctx.newPage(),
    errors = [];
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await ctx.addInitScript((d) => {
    localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d));
  }, seed(view));
  await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
  await p.route('**/api/applications', (r) => r.abort());
  try {
    await p.goto(url);
    await p.waitForFunction((view) => document.querySelector('main')?.dataset.view === view, view);
    await work(p);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
}
try {
  for (const [name, launcher] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ]) {
    if (process.env.BROWSER_ENGINE && process.env.BROWSER_ENGINE !== name) continue;
    const browser = await launcher.launch({
      headless: true,
      ...(name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        if (process.env.VIEWPORT_WIDTH && Number(process.env.VIEWPORT_WIDTH) !== viewport.width) continue;
        const tag = name + '-' + viewport.width;
        await withPage(browser, 'origin', viewport, async (p) => {
          const control = field(p, 'origin.floorKind'),
            initial = await open(p, control);
          await p.screenshot({ path: join(out, tag + '-floor.png') });
          await initial.b.press('ArrowDown');
          await initial.b.press('Escape');
          assert.equal(await menu(p).count(), 0);
          assert.equal((await state(p)).origin.floorKind, 'ground');
          assert.equal(await initial.b.evaluate((e) => document.activeElement === e), true);
          const { b } = await open(p, control);
          await b.press('End');
          await b.press('Enter');
          assert.equal(await menu(p).count(), 0);
          assert.equal((await state(p)).origin.floorKind, 'basement');
          assert.equal(await control.inputValue(), 'basement');
          assert.equal(await trigger(control).innerText(), '지하');
          await chooseSelect(control, 'ground');
          assert.equal((await state(p)).origin.floorKind, 'ground');
          await open(p, control);
          await p
            .locator(viewport.width < 761 ? 'header .mobile-step-title' : 'main .flow-heading h1')
            .click();
          assert.equal(await menu(p).count(), 0);
          if (viewport.width < 760) {
            await trigger(control).tap();
            await menu(p).waitFor({ state: 'visible' });
            await menu(p).locator('[role=option][data-value=basement]').tap();
            assert.equal(await control.inputValue(), 'basement');
            await chooseSelect(control, 'ground');
          }
        });
        await withPage(browser, 'inventory', viewport, async (p) => {
          await p.locator('main [data-action="open-item"][data-id="refrigerator"]').click();
          await p.waitForFunction(
            () =>
              document.querySelector('dialog[open]') &&
              !document
                .querySelector('dialog')
                .getAnimations()
                .some((a) => a.playState === 'running'),
          );
          const control = field(p, 'rows.0.variantId', 'dialog'),
            { b } = await open(p, control);
          await p.screenshot({ path: join(out, tag + '-editor.png') });
          await b.press('Escape');
          assert.equal(await menu(p).count(), 0);
          assert.equal(await p.locator('dialog[open]').count(), 1, 'Escape must not close parent editor');
          await chooseSelect(control, 'side_by_side');
          assert.equal(await control.inputValue(), 'side_by_side');
          assert.ok(await p.locator('dialog [data-path="rows.0.spec"][data-value]').count());
          await p.locator('dialog [data-action="modal-cancel"]').first().click();
          await p.locator('dialog[open]').waitFor({ state: 'hidden' });
          await p.locator('main [data-action="open-direct"]').click();
          await field(p, 'text', 'dialog').fill('스쿼트랙 1개');
          await p.locator('dialog [data-action="parse-direct"]').click();
          const classification = field(p, 'candidates.0.baseId', 'dialog'),
            cl = await open(p, classification);
          assert.equal((await menu(p).locator('[role=option]').count()) > 20, true);
          await cl.b.press('Escape');
          await chooseSelect(classification, 'chair');
          assert.equal(await classification.inputValue(), 'chair');
        });
        await withPage(
          browser,
          'pickup',
          viewport,
          async (p) => {
            await p.locator('main [data-path="schedule.pickupDate"]:not([disabled])').first().click();
            await p.waitForFunction(() => location.hash === '#pickup-time');
            const active = p.locator('main .q-pickup-time');
            assert.equal(await active.locator('[data-action=time-hour]').count(), 15);
            assert.equal(await active.locator('[data-action=time-minute]').count(), 0);
            await active.locator('[data-action=time-hour][data-id="20"]').focus();
            await p.keyboard.press('Enter');
            assert.equal(await active.locator('[data-action=time-minute]').count(), 6);
            await active.locator('[data-action=time-hour-change]').click();
            await active.locator('[data-action=time-hour][data-id="09"]').click();
            await active.locator('[data-action=time-minute][data-id="30"]').click();
            await p.waitForFunction(() => location.hash === '#ride' || location.hash === '#quote');
            assert.equal((await state(p)).schedule.pickupTime, '09:30');
          },
          viewport.width === 320 ? 'reduce' : 'no-preference',
        );
        console.log(
          'PASS',
          tag,
          'floor, keyboard/focus/outside, editor escape, classification, time grids/keyboard/advance',
        );
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  if (server) {
    server.kill('SIGTERM');
    await once(server, 'exit').catch(() => {});
  }
  await rm(tmp, { recursive: true, force: true });
}
