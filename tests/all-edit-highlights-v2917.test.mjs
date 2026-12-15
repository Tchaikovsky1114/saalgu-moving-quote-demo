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
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-all-edits-')),
  out = 'artifacts/v2917-all-edits';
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
const make = (id, base, variant, spec, qty = 1) => {
  const b = catalog.items.find((x) => x.id === base),
    v = b.variants.find((x) => x.id === variant);
  return {
    ...item(id, qty),
    baseId: base,
    category: b.category,
    variantId: variant,
    displayName: D.itemName(b, v, spec ? { value: spec } : null),
    specification: { state: spec ? 'confirmed' : 'not_applicable', ...(spec ? { value: spec } : {}) },
  };
};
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
        Object.assign(seed, { status: 'draft', currentStep: 3, uiFlowView: 'inventory' });
        seed.destination.method = 'elevator';
        const context = async (s) => {
          const ctx = await browser.newContext({
              viewport,
              reducedMotion: viewport.width === 399 ? 'no-preference' : 'reduce',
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
          }, s);
          p.setDefaultTimeout(12000);
          await p.goto(url);
          return { ctx, p, errors };
        };
        const { ctx, p, errors } = await context(seed);
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'inventory');
        const active = p.locator('main [data-summary-highlight="true"]'),
          card = (key) => p.locator('main .completed-question[data-flow-key="' + key + '"]'),
          edit = async (key) => {
            await card(key).locator('[data-action=edit-section]').click();
            await p.locator('dialog[data-kind=section][open]').waitFor();
          };
        const apply = async () => {
          await p.locator('dialog .dialog-footer [data-action=modal-apply]').click();
          await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        };
        const verify = async (el, label) => {
          await el.waitFor();
          await p.waitForTimeout(300);
          assert.equal(await active.count(), 0, label);
          await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-' + label + '.png') });
        };
        await edit('q-size');
        await p.locator('dialog [data-action=choose][data-path=sizeBand][data-value=\'"11to20"\']').click();
        await apply();
        await verify(card('q-size'), 'size');
        await edit('q-origin');
        await p.locator('dialog [data-bind="origin.floor"]').fill('7');
        await apply();
        await verify(card('q-origin'), 'origin');
        await edit('q-origin');
        await apply();
        await p.waitForTimeout(350);
        assert.equal(await active.count(), 0);
        await p.locator('main [data-action=tab][data-id=furniture]').click();
        const chair = p.locator('main .catalog-row[data-id=chair]');
        await chair.click();
        await p.locator('dialog[data-kind=item][open]').waitFor();
        await p.locator('dialog [data-bind="rows.0.quantity"]').fill('4');
        await apply();
        await verify(chair, 'catalog');
        await p.locator('main .inventory-list-link').click();
        await p.locator('dialog[data-kind=list][open]').waitFor();
        await p.locator('dialog [data-action=summary-qty][data-id=i1][data-delta="1"]').click();
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        await verify(chair, 'selected-list');
        await p.goto(url + '#review');
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'review');
        await p.locator('.review-registered>summary').click();
        const review = p.locator('main .review-tap-row[data-id=i1]');
        await review.click();
        await p.locator('dialog[data-kind=item][open]').waitFor();
        await p.locator('dialog [data-bind="rows.0.quantity"]').fill('6');
        await apply();
        await verify(review, 'review');
        assert.deepEqual(errors, []);
        await ctx.close();
        const xs = fixture();
        Object.assign(xs, {
          status: 'draft',
          currentStep: 4,
          uiFlowView: 'extras',
          categoryAnswers: {
            large_appliance: 'selected',
            small_appliance: 'selected',
            furniture: 'selected',
          },
          omissions: { washing_machine: true, bed: true },
        });
        xs.destination.method = 'elevator';
        xs.items = [
          make('drawer-a', 'drawer', 'metal_drawer', '4단', 3),
          make('dryer-a', 'dryer', 'dryer', '10kg'),
          make('tv-a', 'tv', 'stand_tv', '35인치'),
          make('vacuum-a', 'vacuum', 'standard_vacuum', null),
          make('micro-a', 'microwave', 'microwave', null),
          make('book-a', 'bookshelf', 'bookshelf', '5단'),
          make('chair-a', 'chair', 'chair_3', null),
          { ...item('long-a'), displayName: '양문형냉장고(2도어디스플레이)', quantity: 1 },
        ];
        const other = await context(xs),
          q = other.p;
        await q.waitForFunction(() => document.querySelector('main')?.dataset.view === 'extras');
        await q.locator('main .compact-extra [data-action=edit-section]').click();
        await q.locator('dialog[data-kind=section][open]').waitFor();
        await q.locator('dialog [data-action=extra-tab][data-id=origin_disposal]').click();
        await q.locator('dialog [data-action=extra-moving-toggle]').click();
        await q.locator('dialog [data-action=dispose][data-id=drawer-a]').click();
        const geo = await q.locator('dialog').evaluate((d) => {
          const rs = [...d.querySelectorAll('.extra-item,#extra-moving-list .operation-row')];
          return {
            rows: rs.map((r) => {
              const b = r.querySelector('button'),
                a = r.querySelector('.extra-item-qty');
              return {
                height: r.getBoundingClientRect().height,
                border: getComputedStyle(b).borderTopWidth,
                qty: a.innerText,
                overflow: r.scrollWidth > r.clientWidth + 1,
                buttonHeight: b.getBoundingClientRect().height,
              };
            }),
            overflow:
              d.querySelector('.dialog-scroll').scrollWidth >
              d.querySelector('.dialog-scroll').clientWidth + 1,
          };
        });
        assert.ok(
          geo.rows.length >= 8 &&
            geo.rows.every(
              (r) =>
                r.height >= 40 && r.height <= 45 && r.border === '0px' && r.buttonHeight >= 40 && !r.overflow,
            ) &&
            !geo.overflow,
          JSON.stringify(geo),
        );
        await q.screenshot({ path: join(out, engine + '-' + viewport.width + '-extras.png') });
        await q.locator('dialog .dialog-footer [data-action=modal-apply]').click();
        await q.locator('dialog[open]').waitFor({ state: 'hidden' });
        await q.waitForFunction(() => document.querySelector('main')?.dataset.view === 'pickup');
        const extra = q.locator('main .completed-question[data-flow-key=q-extra]');
        const inventory = q.locator('main .completed-question[data-flow-key=q-inventory]');
        await extra.waitFor();
        await inventory.waitFor();
        await q.waitForTimeout(300);
        assert.equal(await q.locator('main [data-summary-highlight]').count(), 0);
        assert.deepEqual(other.errors, []);
        await other.ctx.close();
        console.log(
          'PASS',
          engine,
          viewport.width,
          'previous size/address, inventory/list/review, extras transfer; row height',
          geo.rows.map((r) => r.height),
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
