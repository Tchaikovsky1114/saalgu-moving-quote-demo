import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture, item } from './fixture.mjs';
import * as D from '../public/domain.mjs';
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'));
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-review-')),
  out = 'artifacts/v2915-review';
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
const make = (id, base, variant, spec, qty = 1, ops = []) => {
  const b = catalog.items.find((x) => x.id === base),
    v = b.variants.find((x) => x.id === variant);
  return {
    ...item(id, qty, ops),
    baseId: base,
    category: b.category,
    variantId: variant,
    displayName: D.itemName(b, v, spec ? { value: spec } : null),
    specification: { state: spec ? 'confirmed' : 'not_applicable', ...(spec ? { value: spec } : {}) },
  };
};
const rows = [
  make('drawer-a', 'drawer', 'metal_drawer', '4단', 1),
  make('drawer-b', 'drawer', 'metal_drawer', '4단', 10),
  make('drawer-c', 'drawer', 'metal_drawer', '5단'),
  make('drawer-d', 'drawer', 'wood_drawer', '4단'),
  make('chair-a', 'chair', 'chair_3', null),
  make('dryer-a', 'dryer', 'dryer', '10kg'),
  make('tv-a', 'tv', 'stand_tv', '35인치'),
  make('tv-b', 'tv', 'stand_tv', '35인치', 1, ['detach']),
  make('vacuum-a', 'vacuum', 'standard_vacuum', null),
  make('microwave-a', 'microwave', 'microwave', null),
  make('book-a', 'bookshelf', 'bookshelf', '5단'),
  make('hanger-a', 'hanger', 'hanger_3', null),
  {
    id: 'manual-a',
    source: 'manual',
    category: 'other',
    displayName: '벤치프레스',
    quantity: 1,
    operations: [],
    handling: 'move',
    specification: { state: 'confirmed' },
    dimension: { width: 120, depth: 110, height: 210, approximate: true },
    carryPeople: 2,
  },
];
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
          currentStep: 4,
          uiFlowView: 'review',
          items: D.clone(rows),
          categoryAnswers: {
            large_appliance: 'selected',
            small_appliance: 'selected',
            furniture: 'selected',
          },
          omissions: { bed: true, washing_machine: true },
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
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'review');
        await p.locator('.review-registered>summary').click();
        const list = p.locator('main .review-item-list'),
          group = list.locator('[data-action=edit-review-group]');
        assert.equal(await list.locator('.review-tap-row').count(), 11);
        assert.equal(await list.locator('.review-fixed-row').count(), 1);
        assert.equal(await group.count(), 1);
        assert.ok((await group.innerText()).includes('11개'));
        assert.ok((await p.locator('.review-registered>summary').innerText()).includes('12종 · 22개'));
        assert.equal(await list.locator('.review-tap-row').filter({ hasText: '스탠드티비' }).count(), 2);
        const g = await list.evaluate((l) => ({
          rows: [...l.querySelectorAll('.review-tap-row')].map((e) => ({
            h: e.getBoundingClientRect().height,
            w: e.clientWidth,
            sw: e.scrollWidth,
            button: e.tagName,
            boxed: !!e.querySelector('button'),
          })),
          top: l.getBoundingClientRect().top,
          bottom: l.getBoundingClientRect().bottom,
          cta: document
            .querySelector('main [data-action=confirm-card][data-view=review]')
            .getBoundingClientRect().top,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        }));
        assert.ok(
          g.rows.every(
            (r) => r.h >= 44 && r.h <= 61 && r.sw <= r.w + 1 && r.button === 'BUTTON' && !r.boxed,
          ) &&
            g.cta <= g.top &&
            !g.overflow,
          JSON.stringify(g),
        );
        await list.scrollIntoViewIfNeeded();
        await p.evaluate(() => {
          const l = document.querySelector('.review-item-list');
          scrollBy(0, l.getBoundingClientRect().top - 55);
        });
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '.png') });
        await group.click();
        await p.locator('dialog[data-kind=list][open]').waitFor();
        assert.equal(await p.locator('dialog .selected-row').count(), 2);
        assert.ok((await p.locator('dialog .dialog-header').innerText()).includes('총 11개'));
        await p.locator('dialog [data-action=summary-qty][data-id=drawer-a][data-delta="1"]').click();
        assert.ok((await p.locator('dialog .dialog-header').innerText()).includes('총 12개'));
        const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
        assert.equal(saved.items.length, 13);
        assert.equal(saved.items.find((i) => i.id === 'drawer-a').quantity, 2);
        assert.equal(saved.items.find((i) => i.id === 'drawer-b').quantity, 10);
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        assert.ok((await group.innerText()).includes('12개'));
        assert.ok((await p.locator('.review-registered>summary').innerText()).includes('12종 · 23개'));
        await list.locator('[data-action=edit-item][data-id=manual-a]').click();
        await p.locator('dialog[data-kind=manual][open]').waitFor();
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          engine,
          viewport.width,
          '13 records / 12 groups, 22→23 items; row heights',
          g.rows.map((r) => r.h),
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
