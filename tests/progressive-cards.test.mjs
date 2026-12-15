import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-motion-'));
let url = process.env.DEMO_URL,
  server;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('server start timeout')), 10000);
    server.stdout.on('data', (v) => {
      const m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', reject);
  });
}
await mkdir('artifacts/v23-motion', { recursive: true });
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
        const ctx = await browser.newContext({ viewport, reducedMotion: 'no-preference' });
        const page = await ctx.newPage(),
          errors = [];
        page.setDefaultTimeout(10000);
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.route('**/api/applications', (r) => r.abort());
        const choose = async (path, val) => {
          const l = page.locator('main [data-action="choose"][data-path="' + path + '"]');
          const i = await l.evaluateAll(
            (nodes, v) => nodes.findIndex((n) => JSON.parse(n.dataset.value) === v),
            val,
          );
          assert.ok(i >= 0, path);
          await l.nth(i).click();
        };
        const settled = () =>
          page.waitForFunction(
            () =>
              !document.querySelector('main[data-motion-pending]') &&
              !document.querySelector('.flow-motion-ghost') &&
              !document
                .querySelector('main .question-card')
                ?.getAnimations()
                .some((a) => a.playState === 'running'),
          );
        const top = async (view) => {
          await page.waitForFunction(
            (v) => document.querySelector('main').dataset.view === v && location.hash === '#' + v,
            view,
          );
          await settled();
          await page.waitForFunction(() => scrollY <= 2);
          const q = page.locator('main .question-card').first();
          await q.waitFor();
          const g = await q.evaluate((el) => ({
            top: el.getBoundingClientRect().top,
            header: document.querySelector('.topbar').getBoundingClientRect().bottom,
            footer: document.querySelector('#footer').hidden
              ? innerHeight
              : document.querySelector('#footer').getBoundingClientRect().top,
            y: scrollY,
            w: document.documentElement.scrollWidth,
            viewport: innerWidth,
          }));
          assert.ok(
            g.top >= g.header - 3 &&
              g.top < g.footer &&
              g.top <= g.header + 160 &&
              g.y <= 2 &&
              g.w <= g.viewport + 1,
            JSON.stringify({ view, ...g }),
          );
          assert.equal(await page.locator('[data-action="next"]').count(), 0);
        };
        try {
          await page.goto(url);
          await top('size');
          await page.evaluate(() => {
            window.__firstCard = document.querySelector('[data-flow-key="q-size"]');
            window.__ghosts = 0;
            new MutationObserver((m) => {
              for (const rec of m)
                for (const n of rec.addedNodes)
                  if (n.nodeType === 1 && n.classList.contains('flow-motion-ghost')) window.__ghosts++;
            }).observe(document.body, { childList: true });
          });
          await choose('sizeBand', 'under10');
          await top('move');
          assert.ok(
            await page.evaluate(
              () =>
                window.__firstCard === document.querySelector('[data-flow-key="q-size"]') &&
                window.__firstCard.classList.contains('completed-question'),
            ),
          );
          await page.waitForFunction(() => window.__ghosts >= 1, undefined, { timeout: 3000 });
          await choose('moveType', 'storage');
          await top('storage-packing');
          await choose('storagePacking', 'packing');
          await top('packer');
          await choose('dedicatedPacker', true);
          await top('origin');
          await page.locator('main [data-action="example-addresses"]').click();
          await page.evaluate(() => {
            window.__origin = document.querySelector('[data-flow-key="q-origin"]');
            window.__floor = document.querySelector('[data-bind="origin.floor"]');
          });
          await page.locator('main [data-bind="origin.floor"]').fill('4');
          await choose('origin.method', 'elevator');
          assert.ok(
            await page.evaluate(
              () =>
                window.__origin === document.querySelector('[data-flow-key="q-origin"]') &&
                window.__floor === document.querySelector('[data-bind="origin.floor"]'),
            ),
            'address card or field was recreated',
          );
          await page.locator('main [data-action="confirm-card"][data-view="origin"]').click();
          await top('destination');
          assert.ok(
            await page.evaluate(
              () =>
                window.__origin === document.querySelector('[data-flow-key="q-origin"]') &&
                window.__origin.classList.contains('completed-question'),
            ),
          );
          assert.ok(
            (await page.locator('main .completed-question').first().innerText()).includes('서울시청'),
          );
          await page.goBack();
          await top('origin');
          assert.equal(await page.locator('main [data-bind="origin.floor"]').inputValue(), '4');
          await page.goForward();
          await top('destination');
          await page.locator('main [data-action="edit-section"][data-location="origin"]').click();
          await page.locator('dialog[open]').waitFor();
          await page.goBack();
          await page.locator('dialog[open]').waitFor({ state: 'hidden' });
          assert.equal(new URL(page.url()).hash, '#destination');
          await page.waitForFunction(() => document.activeElement?.dataset.location === 'origin');
          await page.reload({ waitUntil: 'domcontentloaded' });
          await top('destination');
          await page.locator('main [data-action="example-addresses"]').click();
          assert.equal(
            await page.locator('main [data-path="destination.method"][aria-pressed="true"]').count(),
            1,
          );
          await page.waitForTimeout(180);
          if (viewport.width === 390)
            await page.screenshot({ path: 'artifacts/v23-motion/' + name + '-destination.png' });
          await page.locator('main [data-action="confirm-card"][data-view="destination"]').click();
          await page.waitForFunction(() => location.hash === '#route-review');
          await page.locator('main .route-confirm-action [data-view=route-review]').click();
          await top('inventory');
          assert.equal(await page.locator('.step-count').innerText(), '02 / 04');
          await page.locator('#flow-back').click();
          await page.waitForFunction(() => location.hash === '#route-review');
          await page.locator('#flow-back').click();
          await top('destination');
          assert.ok(
            (await page.locator('main [data-bind="destination.label"]').inputValue()).includes('송파구청'),
          );
          assert.deepEqual(errors, []);
          console.log(
            'PASS',
            name,
            viewport.width,
            viewport.height,
            'fragment Back/Forward/reload/dialog; retained DOM identity; completion motion; no generic next',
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
        await page.goto(url + '#quote');
        await page.waitForFunction(
          () => location.hash === '#size' && document.querySelector('main').dataset.view === 'size',
        );
        await page.locator('main [data-action="choose"][data-path="sizeBand"]').first().click();
        await page.waitForFunction(() => location.hash === '#move' || location.hash === '#origin');
        assert.equal(await page.locator('.flow-motion-ghost').count(), 0);
        console.log('PASS', name, 'reduced motion');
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
