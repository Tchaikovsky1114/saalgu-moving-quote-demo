import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-address-'));
let url = process.env.DEMO_URL,
  server;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Error('server start timeout')), 10000);
    server.stdout.on('data', (v) => {
      const m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', reject);
  });
}
await mkdir('artifacts/v24-address', { recursive: true });
try {
  for (const [name, engine] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ]) {
    const browser = await engine.launch({
      headless: true,
      ...(name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        const ctx = await browser.newContext({ viewport, reducedMotion: 'no-preference' }),
          page = await ctx.newPage(),
          errors = [];
        page.setDefaultTimeout(10000);
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.route('**/api/applications', (r) => r.abort());
        const choice = (scope, path, value) =>
          page.locator(scope + ' [data-action=choose][data-path="' + path + '"]').filter({ hasText: value });
        const select = async (scope, path, value) => {
          const l = page.locator(scope + ' [data-action=choose][data-path="' + path + '"]');
          const i = await l.evaluateAll(
            (els, v) => els.findIndex((e) => JSON.parse(e.dataset.value) === v),
            value,
          );
          assert.ok(i >= 0, path);
          await l.nth(i).click();
        };
        const field = (scope, path) => page.locator(scope + ' [data-bind="' + path + '"]');
        const value = async (scope, path, v) => assert.equal(await field(scope, path).inputValue(), v, path);
        const view = async (v) => {
          await page.waitForFunction((v) => location.hash === '#' + v, v);
          await page.waitForTimeout(290);
        };
        try {
          await page.goto(url);
          await view('size');
          await select('main', 'sizeBand', 'under10');
          await view('move');
          await select('main', 'moveType', 'general');
          await view('origin');
          await page.locator('main [data-action=example-addresses]').click();
          await field('main', 'origin.detail').fill('101동 1203호');
          await value('main', 'origin.floor', '12');
          await value('main', 'origin.floorKind', 'ground');
          await field('main', 'origin.floor').fill('11');
          await field('main', 'origin.detail').fill('101동 1303호');
          await value('main', 'origin.floor', '11');
          await page.locator('main [data-action=infer-floor]').click();
          await value('main', 'origin.floor', '13');
          const guide = page.locator('main [data-action=method-info][data-id=ladder]');
          await guide.click();
          assert.equal(await guide.getAttribute('aria-expanded'), 'true');
          assert.equal(
            await page.locator('main [data-path="origin.method"][aria-pressed=true]').innerText(),
            '엘리베이터',
          );
          await page.waitForTimeout(300);
          assert.match(await page.locator('main .method-tooltip.is-open').innerText(), /베란다/);
          if (viewport.width === 390)
            await page.screenshot({ path: 'artifacts/v24-address/' + name + '-guide.png' });
          await guide.click();
          assert.equal(await guide.getAttribute('aria-expanded'), 'false');
          await page.locator('main .helper-details summary').click();
          await page.waitForTimeout(280);
          await page.locator('main [data-action=helper-info]').click();
          assert.equal(
            await page.locator('main [data-action=helper-info]').getAttribute('aria-expanded'),
            'true',
          );
          await page.waitForTimeout(280);
          assert.match(await page.locator('main .helper-rate .guide-copy').innerText(), /차량 두 대/);
          await page.locator('main .helper-details summary').click();
          await select('main', 'origin.method', 'ladder');
          await field('main', 'origin.detail').fill('지하 2층 B203호');
          await value('main', 'origin.floorKind', 'basement');
          await value('main', 'origin.floor', '2');
          assert.equal(await page.locator('main [data-path="origin.method"]').count(), 3);
          assert.equal(await page.locator('main [data-path="origin.method"][aria-pressed=true]').count(), 0);
          await select('main', 'origin.floorHalf', true);
          await select('main', 'origin.method', 'stairs');
          await page.locator('#footer [data-action=confirm-card][data-view=origin]').click();
          await view('destination');
          const edit = page.locator('main [data-action=edit-section][data-location=origin]');
          await edit.scrollIntoViewIfNeeded();
          const before = await page.evaluate(() => scrollY);
          await edit.click();
          await page.waitForFunction(
            () =>
              document.querySelector('dialog').open &&
              document.querySelector('dialog').dataset.motion === 'opening',
          );
          assert.ok(
            await page
              .locator('dialog')
              .evaluate((e) => e.getAnimations().some((a) => a.playState === 'running')),
          );
          assert.ok(
            await page.locator('dialog').evaluate((e) => {
              const m = new DOMMatrix(getComputedStyle(e).transform);
              return Math.abs(m.a - m.d) < 0.005;
            }),
            'motion must not squash text',
          );
          if (viewport.width === 390)
            await page.screenshot({
              path: 'artifacts/v24-address/' + name + '-opening.png',
              animations: 'allow',
            });
          await page.waitForFunction(() => !document.querySelector('dialog').dataset.motion);
          await value('dialog', 'origin.floor', '2');
          assert.equal(
            await page.locator('dialog [data-path="origin.floorHalf"][aria-pressed=true]').innerText(),
            '지하 2.5층',
          );
          if (viewport.width === 390)
            await page.screenshot({ path: 'artifacts/v24-address/' + name + '-editor.png' });
          await page.locator('dialog [aria-label=닫기]').click();
          await page.waitForFunction(() => document.querySelector('dialog').dataset.motion === 'closing');
          await page.locator('dialog[open]').waitFor({ state: 'hidden' });
          await page.waitForFunction(() => document.activeElement?.dataset.location === 'origin');
          assert.equal(new URL(page.url()).hash, '#destination');
          assert.ok(
            Math.abs((await page.evaluate(() => scrollY)) - before) < 12,
            'returned to source scroll',
          );
          await edit.click();
          await page.waitForFunction(() => !document.querySelector('dialog').dataset.motion);
          await field('dialog', 'origin.floor').fill('5');
          await select('dialog', 'origin.floorHalf', false);
          await page.locator('dialog [data-action=modal-apply]').click();
          await page.locator('dialog[open]').waitFor({ state: 'hidden' });
          await page.waitForFunction(() => document.activeElement?.dataset.location === 'origin');
          assert.match(await page.locator('main .completed-question').first().innerText(), /지하 5층/);
          await edit.click();
          await page.waitForFunction(() => !document.querySelector('dialog').dataset.motion);
          await page.goBack();
          await page.locator('dialog[open]').waitFor({ state: 'hidden' });
          assert.equal(new URL(page.url()).hash, '#destination');
          assert.deepEqual(errors, []);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          console.log(
            'PASS',
            name,
            viewport.width,
            'floor inference/manual/half; method guide; anchored open/close; back; edit apply',
          );
        } finally {
          await ctx.close();
        }
      }
      const ctx = await browser.newContext({
          viewport: { width: 390, height: 844 },
          reducedMotion: 'reduce',
        }),
        page = await ctx.newPage();
      try {
        await page.goto(url);
        await page.locator('main [data-path=sizeBand]').first().click();
        await page.waitForFunction(() => location.hash === '#move');
        await page.locator('main [data-action=edit-section][data-section="0"]').first().click();
        await page.locator('dialog[open]').waitFor();
        assert.equal(await page.locator('dialog').evaluate((e) => e.getAnimations().length), 0);
        await page.locator('dialog [aria-label=닫기]').click();
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        console.log('PASS', name, 'reduced motion editor');
      } finally {
        await ctx.close();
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
