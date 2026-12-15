import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture, item } from './fixture.mjs';
import * as D from '../public/domain.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-v29-')),
  out = 'artifacts/v29-priority';
await mkdir(out, { recursive: true });
let server,
  url = process.env.DEMO_URL;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((resolve, reject) => {
    let t = setTimeout(() => reject(Error('startup')), 15000);
    server.stdout.on('data', (v) => {
      let m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', reject);
  });
}
const view = (p, v) => p.waitForFunction((v) => document.querySelector('main')?.dataset.view === v, v);
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
const click = (p, s) => p.locator(s).first().click();
const choose = async (p, path, v) => {
  const l = p.locator('main [data-action=choose][data-path="' + path + '"]');
  const i = await l.evaluateAll((nodes, v) => nodes.findIndex((n) => JSON.parse(n.dataset.value) === v), v);
  assert.ok(i >= 0);
  await l.nth(i).click();
};
const ready = async (p) =>
  p.waitForFunction(
    () =>
      !document.querySelector('main')?.hasAttribute('data-motion-pending') &&
      !document
        .querySelector('dialog')
        ?.getAnimations()
        .some((a) => a.playState === 'running'),
  );
const results = [];
const types = ['general', 'half_packing', 'packing', 'transport', 'storage'];
const sizes = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
async function withPage(browser, viewport, seed, work) {
  const ctx = await browser.newContext({
      viewport,
      reducedMotion: 'reduce',
      isMobile: viewport.width < 760,
      hasTouch: viewport.width < 760,
      deviceScaleFactor: 1,
    }),
    p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
  await p.route('**/api/applications', (r) => r.abort());
  await ctx.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), seed);
  try {
    await p.goto(url);
    await work(p);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
}
const addrSeed = (type) => {
  const d = fixture();
  D.setMove(d, type);
  if (type === 'storage') d.storagePacking = 'general';
  if (type === 'packing') d.dedicatedPacker = true;
  d.uiFlowView = 'origin';
  d.currentStep = 1;
  d.status = 'draft';
  for (const k of ['origin', 'destination'])
    d[k] = {
      label: '',
      detail: '',
      floorKind: 'ground',
      floor: '',
      floorHalf: null,
      method: '',
      helpers: { male: 0, female: 0 },
    };
  return d;
};
async function checkAddress(p, k) {
  await view(p, k);
  const c = p.locator('main [data-action=confirm-card][data-view="' + k + '"]');
  assert.equal(await c.count(), 1);
  assert.equal(await p.locator('main [data-action=confirm-card]').count(), 0);
  assert.equal(await c.isEnabled(), false);
  await click(p, 'main [data-action=example-addresses]');
  assert.ok(await c.isEnabled());
  if (await p.locator('main [data-bind="' + k + '.floor"]').count()) {
    await p.locator('main [data-bind="' + k + '.floor"]').fill('0');
    assert.equal(await c.isEnabled(), false);
    await p.locator('main [data-bind="' + k + '.floor"]').fill('3');
    assert.ok(await c.isEnabled());
    await click(p, 'main .helper-details summary');
    await click(p, 'main [data-path="' + k + '.helpers.male"][data-delta="1"]');
  }
  await ready(p);
  const r = await c.evaluate((el) => {
    const b = el.getBoundingClientRect(),
      f = el.closest('#footer').getBoundingClientRect(),
      hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return {
      top: b.top,
      bottom: b.bottom,
      height: innerHeight,
      footerTop: f.top,
      hit: el.contains(hit),
      scrollY: scrollY,
    };
  });
  assert.ok(r.top >= r.footerTop - 1 && r.bottom <= r.height + 1 && r.hit, JSON.stringify(r));
  results.push({ kind: 'address', k, ...r });
  await c.click();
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
      for (const v of sizes) {
        const inventory = fixture();
        inventory.status = 'draft';
        inventory.currentStep = 3;
        inventory.uiFlowView = 'inventory';
        inventory.items = [];
        await withPage(browser, v, inventory, async (p) => {
          await view(p, 'inventory');
          const last = p.locator('main .catalog-row').last();
          await last.evaluate((el) => {
            const toolbar = document.querySelector('#catalog-controls'),
              top = document.querySelector('.topbar').getBoundingClientRect().bottom;
            window.scrollTo(
              0,
              Math.max(0, scrollY + el.getBoundingClientRect().top - top - toolbar.offsetHeight - 12),
            );
          });
          const g = await p.locator('#catalog-controls').evaluate((el) => {
            const t = el.querySelector('[data-action=tab]'),
              b = t.getBoundingClientRect(),
              header = document.querySelector('.topbar').getBoundingClientRect(),
              footer = document.querySelector('#footer').getBoundingClientRect();
            return {
              hit: t.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
              top: el.getBoundingClientRect().top,
              header: header.bottom,
              bottom: el.getBoundingClientRect().bottom,
              footer: footer.top,
              scrollY: scrollY,
            };
          });
          assert.ok(g.hit && g.top >= g.header - 2 && g.bottom <= g.footer + 1, JSON.stringify(g));
          await click(p, 'main [data-action=tab][data-id=furniture]');
          await p.waitForFunction(
            () => document.querySelector('#catalog-section-title').textContent === '가구',
          );
          await click(p, 'main [data-action=tab][data-id=large_appliance]');
          await click(p, 'main [data-action=open-item][data-id=refrigerator]');
          await ready(p);
          const add = p.locator('dialog [data-action=add-editor-row]');
          await add.waitFor();
          await p.locator('dialog .dialog-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight));
          const h = await add.evaluate((el) => {
            const b = el.getBoundingClientRect(),
              r = el.closest('.dialog-scroll').getBoundingClientRect();
            return {
              hit: el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
              top: b.top,
              bottom: b.bottom,
              scrollTop: r.top,
              scrollBottom: r.bottom,
            };
          });
          assert.ok(h.hit && h.top >= h.scrollTop - 2 && h.bottom <= h.scrollBottom + 1, JSON.stringify(h));
          await add.click();
          assert.equal(await p.locator('dialog .editor-line').count(), 2);
          await p.screenshot({ path: join(out, name + '-' + v.width + '-sticky-editor.png') });
          results.push({ kind: 'sticky', engine: name, viewport: v, catalog: g, editor: h });
          console.log('PASS sticky catalog and editor', name, v.width);
        });
        if (process.env.STICKY_ONLY === '1') continue;
        for (const type of types)
          await withPage(browser, v, addrSeed(type), async (p) => {
            await checkAddress(p, 'origin');
            await checkAddress(p, 'destination');
            await view(p, 'route-review');
            await click(p, 'main .route-confirm-action [data-view=route-review]');
            await view(p, 'inventory');
            console.log('PASS address', name, v.width, type);
          });
        const r = fixture();
        r.status = 'draft';
        r.currentStep = 4;
        r.uiFlowView = 'review';
        r.boxCount = null;
        r.items = [item('chair', 2)];
        r.categoryAnswers = Object.fromEntries(
          D.categories.map((k) => [k, k === 'furniture' ? 'selected' : 'unanswered']),
        );
        r.omissions = {};
        await withPage(browser, v, r, async (p) => {
          await view(p, 'review');
          assert.equal(await p.locator('main [data-action=review-confirm-all]').count(), 0);
          await click(p, 'main [data-action=review-none][data-id=large_appliance]');
          await click(p, 'main [data-action=review-none][data-id=small_appliance]');
          await click(p, 'main [data-action=omit][data-id=bed]');
          await click(p, 'main [data-action=confirm-card][data-view=review]');
          await view(p, 'boxes');
          const s = await state(p);
          assert.ok(Object.values(s.categoryAnswers).every((a) => a === 'none' || a === 'selected'));
          assert.equal(s.omissions.bed, true);
          console.log('PASS aggregate review', name, v.width);
        });
        const x = fixture();
        x.status = 'draft';
        x.currentStep = 4;
        x.uiFlowView = 'extras';
        x.items = [item('chair', 3), item('desk', 2), item('test', 1)];
        await withPage(browser, v, x, async (p) => {
          await view(p, 'extras');
          await click(p, 'main .compact-extra [data-action=edit-section]');
          await ready(p);
          const tab = (k) => click(p, 'dialog [data-action=extra-tab][data-id="' + k + '"]');
          assert.equal(await p.locator('dialog .extra-context-panel:visible').count(), 0);
          await tab('origin_disposal');
          await click(p, 'dialog [data-action=extra-moving-toggle]');
          await click(p, 'dialog [data-action=dispose]');
          await tab('destination_move_in');
          await p.locator('#extra-destination_move_in').fill('수납함');
          await tab('note');
          assert.equal(
            await p.locator('dialog [data-action=modal-apply]').isEnabled(),
            false,
            'pending input cannot be lost',
          );
          await p.locator('dialog [data-bind=note]').fill('주차 공간 확인');
          await tab('destination_move_in');
          assert.equal(await p.locator('#extra-destination_move_in').inputValue(), '수납함');
          await click(p, 'dialog [data-action=extra-add][data-kind=destination_move_in]');
          await tab('destination_disposal');
          await p.locator('#extra-destination_disposal').fill('상자');
          await click(p, 'dialog [data-action=extra-add][data-kind=destination_disposal]');
          await tab('note');
          assert.equal(await p.locator('dialog [data-bind=note]').inputValue(), '주차 공간 확인');
          const g = await p.locator('dialog [data-action=modal-apply]').evaluate((el) => {
            const r = el.getBoundingClientRect();
            return {
              hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
              bottom: r.bottom,
              viewport: innerHeight,
            };
          });
          assert.ok(g.hit && g.bottom <= g.viewport + 1);
          await p.screenshot({ path: join(out, name + '-' + v.width + '-extras.png') });
          await click(p, 'dialog [data-action=modal-apply]');
          await view(p, 'pickup');
          const s = await state(p);
          assert.ok(s.items.some((i) => i.handling === 'origin_disposal'));
          assert.ok(s.items.some((i) => i.handling === 'destination_move_in' && i.displayName === '수납함'));
          assert.ok(s.items.some((i) => i.handling === 'destination_disposal'));
          assert.equal(s.note, '주차 공간 확인');
          console.log('PASS extra tabs', name, v.width);
        });
      }
    } finally {
      await browser.close();
    }
  }
  await writeFile(
    join(out, process.env.STICKY_ONLY === '1' ? 'sticky-results.json' : 'results.json'),
    JSON.stringify(results, null, 2),
  );
  console.log(
    'ADDRESS CTA checks:',
    results.filter((r) => r.kind === 'address').length,
    'STICKY checks:',
    results.filter((r) => r.kind === 'sticky').length,
  );
} finally {
  if (server) {
    server.kill('SIGTERM');
    await once(server, 'exit').catch(() => {});
  }
  await rm(tmp, { recursive: true, force: true });
}
