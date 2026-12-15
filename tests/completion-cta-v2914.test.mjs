import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture } from './fixture.mjs';

const tmp = await mkdtemp(join(tmpdir(), 'saalgu-cta-')),
  out = 'artifacts/v2914-cta';
await mkdir(out, { recursive: true });
let server,
  url = process.env.DEMO_URL;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((res, rej) => {
    const t = setTimeout(() => rej(Error('startup')), 15000);
    server.stdout.on('data', (v) => {
      const m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        res('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', rej);
  });
}
try {
  for (const [engine, launcher] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ]) {
    const browser = await launcher.launch({
      headless: true,
      ...(engine === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 399, height: 701 },
        { width: 1280, height: 800 },
      ]) {
        const seed = fixture();
        Object.assign(seed, {
          status: 'draft',
          currentStep: 3,
          uiFlowView: 'inventory',
          boxCount: null,
          categoryAnswers: {
            large_appliance: 'unanswered',
            small_appliance: 'unanswered',
            furniture: 'selected',
          },
          omissions: {},
        });
        const ctx = await browser.newContext({
            viewport,
            reducedMotion: 'reduce',
            isMobile: viewport.width < 760,
            hasTouch: viewport.width < 760,
            deviceScaleFactor: 1,
          }),
          p = await ctx.newPage(),
          errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
        await p.route('**/api/applications', (r) => r.abort());
        await ctx.addInitScript((s) => {
          if (!localStorage.getItem('saalgu-demo-draft-v1'))
            localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
        }, seed);
        p.setDefaultTimeout(12000);
        await p.goto(url);
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'inventory');
        const check = async (view, label) => {
          const cta = p.locator('main [data-action=confirm-card][data-view=' + view + ']');
          assert.equal(await cta.count(), 1);
          assert.equal((await cta.innerText()).trim(), label);
          assert.ok(await cta.isVisible());
          const g = await cta.evaluate((b) => {
            const r = b.getBoundingClientRect(),
              l = b.querySelector('.inventory-cta-label').getBoundingClientRect(),
              a = b.closest('.inventory-completion'),
              s = a.querySelector('.inventory-estimate');
            return {
              height: r.height,
              centering: Math.abs((r.left + r.right - l.left - l.right) / 2),
              position: getComputedStyle(b).position,
              price: s?.innerText,
              priceParent: s?.parentElement === a,
              overflow: document.documentElement.scrollWidth > innerWidth + 1,
            };
          });
          assert.ok(
            g.height >= 48 &&
              g.centering <= 2 &&
              g.position !== 'fixed' &&
              g.price?.includes('원') &&
              g.priceParent &&
              !g.overflow,
            JSON.stringify(g),
          );
          return cta;
        };
        const inv = await check('inventory', '짐 입력 완료');
        const aux = await p
          .locator('main .inventory-aux')
          .evaluateAll((es) =>
            es.map((e) => ({
              height: e.getBoundingClientRect().height,
              border: getComputedStyle(e).borderTopWidth,
            })),
          );
        assert.equal(aux.length, 2);
        assert.ok(
          aux.every((x) => x.height >= 44 && x.border === '0px'),
          JSON.stringify(aux),
        );
        assert.ok(await inv.isEnabled());
        assert.equal(await p.locator('#footer').isVisible(), false);
        await inv.scrollIntoViewIfNeeded();
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-inventory.png') });
        await inv.click();
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'review');
        const rev = await check('review', '짐 확인 완료'),
          hint = p.locator('main .inventory-completion .completion-hint');
        assert.ok(await rev.isDisabled());
        assert.ok(await hint.isVisible());
        assert.ok((await hint.innerText()).length > 0);
        await p.locator('main [data-action=review-none][data-id=large_appliance]').click();
        await p.locator('main [data-action=review-none][data-id=small_appliance]').click();
        await p.locator('main [data-action=omit][data-id=bed]').click();
        assert.ok(await rev.isEnabled());
        assert.equal(await hint.isVisible(), false);
        await rev.scrollIntoViewIfNeeded();
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-review.png') });
        await rev.click();
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view !== 'review');
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          engine,
          viewport.width,
          'inventory/review completion, estimate, secondary actions and validation',
        );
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
