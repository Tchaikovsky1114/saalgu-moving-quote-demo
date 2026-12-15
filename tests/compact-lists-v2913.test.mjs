import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture, item } from './fixture.mjs';
import * as D from '../public/domain.mjs';
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'));
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-density-')),
  out = 'artifacts/v2913-density';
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
const make = (id, variant, spec, qty = 1) => {
  const b = catalog.items.find((x) => x.id === id),
    v = b.variants.find((x) => x.id === variant);
  return {
    ...item(id, qty),
    baseId: id,
    category: b.category,
    variantId: variant,
    displayName: D.itemName(b, v, spec ? { value: spec } : null),
    specification: { state: spec ? 'confirmed' : 'not_applicable', ...(spec ? { value: spec } : {}) },
  };
};
const seeds = [
  make('dryer', 'dryer', '10kg'),
  make('tv', 'stand_tv', '35인치'),
  make('microwave', 'microwave', ''),
  make('vacuum', 'standard_vacuum', ''),
  make('water_purifier', 'purifier', '스탠드형'),
  make('bookshelf', 'bookshelf', '5단'),
  make('wardrobe', 'disassembled_wardrobe', '6문'),
  make('hanger', 'hanger_3', ''),
  make('chair', 'chair_3', ''),
];
seeds.find((i) => i.id === 'water_purifier').displayName = '정수기 (규격 미확정)';
seeds.find((i) => i.id === 'water_purifier').specification = { state: 'unknown' };
const results = [];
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
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        const seed = fixture();
        seed.status = 'draft';
        seed.currentStep = 3;
        seed.uiFlowView = 'inventory';
        seed.items = D.clone(seeds);
        seed.categoryAnswers = {
          large_appliance: 'selected',
          small_appliance: 'selected',
          furniture: 'selected',
        };
        seed.omissions = { bed: true, washing_machine: true };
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
        const click = (s) => p.locator(s).first().click(),
          state = () => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
        p.setDefaultTimeout(12000);
        await p.goto(url);
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'inventory');
        const catalogRows = await p
          .locator('main .catalog-row')
          .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height));
        assert.ok(catalogRows.every((h) => h <= 57));
        await click('main .inventory-list-link');
        await p.locator('dialog[data-kind=list][open]').waitFor();
        const g = await p.locator('dialog').evaluate((d) => {
          const data = [...d.querySelectorAll('.selected-row')].map((e) => {
            let r = e.getBoundingClientRect(),
              a = e.querySelector('.selected-edit').getBoundingClientRect(),
              b = e.querySelector('.summary-stepper').getBoundingClientRect(),
              c = e.querySelector('.selected-delete').getBoundingClientRect();
            return {
              height: r.height,
              editHeight: a.height,
              stepHeight: b.height,
              deleteHeight: c.height,
              sameRow:
                Math.abs(a.top + a.bottom - (b.top + b.bottom)) < 2 &&
                Math.abs(c.top + c.bottom - (b.top + b.bottom)) < 2,
              overflow: e.scrollWidth > e.clientWidth + 1,
            };
          });
          let s = d.querySelector('.dialog-scroll');
          return {
            data,
            scrollWidth: s.scrollWidth,
            width: s.clientWidth,
            listHeight: d.querySelector('.selected-list').getBoundingClientRect().height,
          };
        });
        assert.equal(g.data.length, 9);
        assert.ok(await p.locator('dialog .selected-pending').isVisible());
        assert.ok(
          g.data.every(
            (x) =>
              x.height <= 68 &&
              x.editHeight >= 44 &&
              x.stepHeight >= 44 &&
              x.deleteHeight >= 44 &&
              x.sameRow &&
              !x.overflow,
          ),
          JSON.stringify(g),
        );
        assert.ok(g.listHeight <= 540 && g.scrollWidth <= g.width + 1, JSON.stringify(g));
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-selected.png') });
        await click('dialog [data-action=summary-qty][data-id=bookshelf][data-delta="1"]');
        assert.equal((await state()).items.find((i) => i.id === 'bookshelf').quantity, 2);
        await click('dialog [data-action=edit-item][data-id=bookshelf]');
        await p.locator('dialog[data-kind=item][open]').waitFor();
        await click('dialog .dialog-footer [data-action=modal-cancel]');
        await p.locator('dialog[data-kind=list][open]').waitFor();
        await click('dialog [data-action=summary-delete][data-id=bookshelf]');
        await p.locator('dialog[data-kind=delete][open]').waitFor();
        await click('dialog .dialog-footer [data-action=modal-cancel]');
        await p.locator('dialog[data-kind=list][open]').waitFor();
        assert.equal((await state()).items.length, 9);
        await click('dialog [data-action=modal-cancel]');
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        await p.goto(url + '#review');
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'review');
        const r = await p.locator('main .review-compact').evaluate((d) => {
          let rows = [...d.querySelectorAll('.review-confirmation')].map((e) => {
            const r = e.getBoundingClientRect();
            return {
              height: r.height,
              actions: [...e.querySelectorAll('button')].map((x) => x.getBoundingClientRect().height),
              overflow: e.scrollWidth > e.clientWidth + 1,
            };
          });
          return { rows, height: d.getBoundingClientRect().height };
        });
        assert.ok(r.rows.length <= 5);
        assert.ok(
          r.rows.every((x) => x.height <= 52 && !x.overflow && x.actions.every((h) => h >= 40)),
          JSON.stringify(r),
        );
        assert.ok(r.height <= 275, JSON.stringify(r));
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-review.png') });
        await p.locator('.review-registered>summary').click();
        const list = await p
          .locator('main .review-item-list .item-line')
          .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height));
        assert.ok(list.every((h) => h <= 66) && list.length === 9, JSON.stringify(list));
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          engine,
          viewport.width,
          'selected',
          g.listHeight,
          'review',
          r.height,
          'registered',
          list,
        );
        results.push({ engine, viewport, g, r, list });
        await ctx.close();
      }
    } finally {
      await browser.close();
    }
  }
  await writeFile(join(out, 'results.json'), JSON.stringify(results, null, 2));
} finally {
  if (server) {
    server.kill('SIGTERM');
    await once(server, 'exit').catch(() => {});
  }
  await rm(tmp, { recursive: true, force: true });
}
