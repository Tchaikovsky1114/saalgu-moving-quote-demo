import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-quote-banner-')),
  out = 'artifacts/v2918-quote';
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
          currentStep: 7,
          uiFlowView: 'quote',
          note: '이삿날 주차 공간을 미리 확인해 주세요.',
        });
        seed.origin.label = '예시 아파트 · 경기 김포시 예시로 200';
        seed.origin.detail = '101동 2504호';
        seed.origin.floor = '25';
        seed.destination.label = '예시 업무시설 · 경기 성남시 분당구 예시로 166';
        seed.destination.detail = '102동 2504호';
        seed.destination.floor = '25';
        seed.destination.method = 'elevator';
        seed.items[0].quantity = viewport.width === 320 ? 999 : 12;
        seed.items.push({
          id: 'manual',
          source: 'manual',
          category: 'other',
          displayName: '벤치프레스',
          quantity: 1,
          operations: [],
          handling: 'move',
          specification: { state: 'confirmed' },
          dimension: { width: 120, depth: 110, height: 210, approximate: true },
          carryPeople: 2,
        });
        D.enrich(seed);
        const ctx = await browser.newContext({
            viewport,
            reducedMotion: 'reduce',
            isMobile: viewport.width < 760,
            hasTouch: viewport.width < 760,
            deviceScaleFactor: 1,
          }),
          p = await ctx.newPage(),
          errors = [];
        let posts = 0;
        p.on('pageerror', (e) => errors.push(e.message));
        await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
        await p.route('**/api/applications', async (r) => {
          posts++;
          const body = r.request().postDataJSON();
          assert.equal(body.status, 'submitted');
          assert.equal(body.items.length, 2);
          await r.fulfill({ status: 201, json: { id: 'quote-test', savedAt: new Date().toISOString() } });
        });
        await ctx.addInitScript((s) => {
          if (!localStorage.getItem('saalgu-demo-draft-v1'))
            localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
        }, seed);
        p.setDefaultTimeout(12000);
        await p.goto(url);
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'quote');
        const banner = p.locator('main .quote-application'),
          cta = p.locator('main [data-action=submit-quote]');
        assert.equal(await cta.count(), 1);
        assert.equal(await banner.locator('[data-action=submit-quote]').count(), 1);
        assert.equal(await p.locator('main .compact-summary [data-action=submit-quote]').count(), 0);
        assert.ok(await cta.isEnabled());
        assert.ok((await banner.innerText()).includes('확인 필요 1종'));
        assert.ok((await banner.innerText()).includes(D.money(D.basePrice(seed))));
        const g = await p.evaluate(() => {
          const b = document.querySelector('.quote-application'),
            r = b.getBoundingClientRect(),
            a = b.querySelector('h2').getBoundingClientRect(),
            c = b.querySelector('.quote-apply').getBoundingClientRect(),
            rows = [...document.querySelectorAll('.compact-summary .summary-section')].map((el) => {
              const h = el.querySelector('.summary-head').getBoundingClientRect(),
                v = el.querySelector('.summary-value').getBoundingClientRect(),
                e = el.querySelector('.summary-edit').getBoundingClientRect();
              return {
                key: el.dataset.summaryKey,
                pad: parseFloat(getComputedStyle(el.querySelector('.summary-edit')).paddingTop),
                labelAbove: h.bottom <= v.top + 1,
                valueWidth: v.width,
                overflow: el.scrollWidth > el.clientWidth + 1,
                editH: e.height,
              };
            });
          return {
            inside: c.left >= r.left && c.right <= r.right && c.top >= r.top && c.bottom <= r.bottom,
            overlap: a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top,
            height: c.height,
            rows,
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
          };
        });
        assert.ok(
          g.inside &&
            !g.overlap &&
            g.height >= 44 &&
            !g.overflow &&
            g.rows.length === 9 &&
            g.rows.every((r) => r.pad >= 11 && r.labelAbove && !r.overflow && r.editH >= 44),
          JSON.stringify(g),
        );
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-overview.png') });
        assert.ok((await p.locator('main .summary-chevron').allTextContents()).every((x) => !x.trim()));
        for (const [key, section] of [
          ['condition', 0],
          ['schedule', 6],
          ['origin', 1],
          ['destination', 1],
          ['inventory', 3],
          ['jobs', 4],
          ['extras', 5],
          ['note', 5],
          ['contact', 2],
        ]) {
          const row = p.locator('main [data-summary-key=' + key + ']'),
            button = row.locator('button.summary-edit');
          const width = await row.evaluate((el) => ({
            row: el.getBoundingClientRect().width,
            button: el.querySelector('button.summary-edit').getBoundingClientRect().width,
          }));
          assert.ok(Math.abs(width.row - width.button) <= 1, key + JSON.stringify(width));
          if (viewport.width < 760) await button.tap({ position: { x: 8, y: 8 } });
          else await button.click({ position: { x: 8, y: 8 } });
          const editor = p.locator('dialog[data-kind=section][open]');
          await editor.waitFor();
          assert.equal(await editor.getAttribute('data-section'), String(section));
          if (key === 'origin' || key === 'destination')
            assert.ok(await editor.locator('[data-bind="' + key + '.detail"]').isVisible());
          if (key === 'note') assert.ok(await editor.locator('textarea[data-bind=note]').isVisible());
          await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
          await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        }
        const disclosure = p.locator('main .quote-details').first().locator('summary');
        const toggle = async () => {
          if (viewport.width < 760) await disclosure.tap();
          else await disclosure.click();
          assert.equal(await disclosure.evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
        };
        await toggle();
        assert.equal(await disclosure.locator('..').getAttribute('open'), '');
        await toggle();
        assert.equal(await disclosure.locator('..').getAttribute('open'), null);
        await disclosure.focus();
        await p.keyboard.press('Enter');
        assert.notEqual(await disclosure.evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
        await toggle();
        const list = p.locator('main .final-items summary');
        await list.click();
        assert.equal(await list.evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
        assert.equal(await list.locator('..').locator('.item-line').count(), 2);
        await list.click();
        await banner.scrollIntoViewIfNeeded();
        await cta.click();
        await p.locator('main .result-card').waitFor();
        assert.equal(posts, 1);
        assert.equal(await p.locator('.receipt-id').innerText(), 'quote-test');
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          engine,
          viewport.width,
          'one banner CTA, readable summary, tap/keyboard disclosure focus, submission',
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
