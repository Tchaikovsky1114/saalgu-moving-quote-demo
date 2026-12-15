import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-cross-category-'));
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
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'));
await mkdir('artifacts/v2913-cross-category', { recursive: true });
const groups = [
  ['large_appliance', ['refrigerator', 'kimchi_refrigerator', 'dryer']],
  ['small_appliance', ['microwave', 'gas_range', 'induction', 'air_purifier', 'vacuum']],
  ['furniture', ['chair', 'desk', 'dining_table']],
];
try {
  for (const [name, engine] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ]) {
    const b = await engine.launch({ headless: true, ...(name === 'chromium' ? { channel: 'chrome' } : {}) });
    try {
      for (const viewport of [
        { width: 399, height: 701 },
        { width: 320, height: 568 },
      ]) {
        const mobile = viewport.width < 760,
          ctx = await b.newContext({
            viewport,
            isMobile: mobile,
            hasTouch: mobile,
            reducedMotion: 'no-preference',
            deviceScaleFactor: 1,
          }),
          p = await ctx.newPage(),
          errors = [];
        const s = fixture();
        s.status = 'draft';
        s.currentStep = 3;
        s.uiFlowView = 'inventory';
        s.items = [];
        s.categoryAnswers = Object.fromEntries(D.categories.map((k) => [k, 'unanswered']));
        s.omissions = {};
        await ctx.addInitScript((s) => {
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
          window.__trace = [];
          for (const type of ['click', 'pointerdown', 'popstate'])
            window.addEventListener(
              type,
              (e) =>
                window.__trace.push({
                  type,
                  action: e.target?.closest?.('[data-action]')?.dataset?.action,
                  id: e.target?.closest?.('[data-action]')?.dataset?.id,
                  tag: e.target?.tagName,
                  history: history.state,
                  scroll: scrollY,
                  time: performance.now(),
                }),
              true,
            );
        }, s);
        p.on('pageerror', (e) => errors.push(e.message));
        p.setDefaultTimeout(5000);
        await p.route('**/api/applications', (r) => r.abort());
        const tap = (l) => (mobile ? l.tap() : l.click());
        const row = (id) => p.locator('main [data-action=open-item][data-id="' + id + '"]');
        const dialog = p.locator('dialog[open]');
        let current = '';
        try {
          await p.goto(url + '#inventory');
          for (const [category, ids] of groups) {
            if (category === 'furniture') {
              current = 'manual';
              await tap(p.locator('main [data-action=open-manual]'));
              await dialog.waitFor();
              await p.locator('dialog [data-bind="row.name"]').fill('벤치프레스');
              await tap(p.locator('dialog [data-action=choose][data-path="row.unknown"][data-value=false]'));
              for (const [n, v] of [
                ['width', '120'],
                ['depth', '110'],
                ['height', '210'],
              ])
                await p.locator('dialog [data-bind="row.' + n + '"]').fill(v);
              await tap(
                p.locator('dialog [data-action=choose][data-path="row.carryPeople"][data-value="2"]'),
              );
              // Reproduce the vulnerable window: a slow or coalesced browser back after manual apply.
              await p.evaluate(() => {
                const orig = history.back.bind(history);
                let waiting = false;
                const deadline = Date.now() + 2400;
                window.__backDelayed = true;
                history.back = () => {
                  if (Date.now() < deadline) {
                    if (!waiting) {
                      waiting = true;
                      setTimeout(
                        () => {
                          window.__backDelayed = false;
                          history.back = orig;
                          orig();
                        },
                        Math.max(0, deadline - Date.now()),
                      );
                    }
                    return;
                  }
                  history.back = orig;
                  window.__backDelayed = false;
                  orig();
                };
              });
              await tap(p.locator('dialog [data-action=modal-apply]'));
              await p.locator('main .manual-item-row').waitFor();
              console.log('MANUAL ADDED', name, viewport.width);
            }
            await tap(p.locator('main [data-action=tab][data-id="' + category + '"]'));
            await p.waitForFunction(
              (k) =>
                document
                  .querySelector('main [data-action=tab][data-id="' + k + '"]')
                  ?.getAttribute('aria-pressed') === 'true',
              category,
            );
            for (const id of ids) {
              current = id;
              const baseItem = catalog.items.find((x) => x.id === id);
              if (baseItem.variants.length === 1 && !baseItem.variants[0].specOptions.length) {
                await tap(p.locator('main [data-action=catalog-qty][data-id="' + id + '"][data-delta="1"]'));
                assert.equal(await dialog.count(), 0);
                continue;
              }
              const target = row(id);
              await target.scrollIntoViewIfNeeded();
              const item = catalog.items.find((x) => x.id === id),
                v = item.variants[0];
              if (category === 'furniture') {
                const point = await target.evaluate((e, id) => {
                  e.scrollIntoView({ block: 'center', behavior: 'instant' });
                  const r = e.getBoundingClientRect(),
                    a = e.querySelector('.row-action').getBoundingClientRect();
                  const x = id === 'desk' ? r.x + r.width * 0.32 : a.x + a.width / 2,
                    y = r.y + r.height / 2;
                  const hit = document.elementFromPoint(x, y);
                  return { x, y, hit: hit?.closest('[data-action=open-item]')?.dataset.id };
                }, id);
                assert.equal(point.hit, id, JSON.stringify(point));
                if (mobile) await p.touchscreen.tap(point.x, point.y);
                else await p.mouse.click(point.x, point.y);
                await dialog.waitFor({ timeout: 850 });
              } else {
                await tap(target);
                await dialog.waitFor();
              }
              assert.match(await dialog.locator('h2').innerText(), new RegExp(item.label + ' · 상세 편집'));
              const trigger = p.locator('dialog [data-select-trigger]');
              if (await trigger.count()) {
                await tap(trigger);
                await tap(p.locator('[data-select-menu] [role=option][data-value="' + v.id + '"]'));
                await p.locator('[data-select-menu]').waitFor({ state: 'detached' });
              }
              if (v.specOptions.length) {
                const spec = p.locator('dialog [data-action=choose][data-path="rows.0.spec"]').first();
                await tap(spec);
              }
              const apply = p.locator('dialog [data-action=modal-apply]');
              assert.ok(await apply.isEnabled(), id);
              await tap(apply);
              console.log('ADD', name, viewport.width, id);
            }
          }
          await dialog.waitFor({ state: 'hidden' });
          await p.waitForFunction(
            () => !window.__backDelayed && !history.state?.saalguModal,
            {},
            { timeout: 5000 },
          );
          const items = await p.evaluate(
            () => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).items,
          );
          assert.equal(items.length, 12);
          assert.deepEqual(errors, []);
          console.log(
            'PASS',
            name,
            viewport.width,
            '3 large + 5 small + manual + 3 furniture, coordinate taps, delayed history',
          );
        } catch (e) {
          console.log(
            'FAIL',
            name,
            viewport.width,
            current,
            String(e).slice(0, 1200),
            JSON.stringify(
              await p.evaluate(() => ({
                trace: window.__trace?.slice(-12),
                dialog: document.querySelector('dialog').open,
                body: document.body.style.overflow,
                history: history.state,
                view: document.querySelector('main').dataset.view,
                active: document.activeElement?.outerHTML?.slice(0, 250),
                scroll: scrollY,
              })),
            ),
          );
          await p.screenshot({
            path: 'artifacts/v2913-cross-category/' + name + '-' + viewport.width + '-fail.png',
          });
          process.exitCode = 1;
        } finally {
          await ctx.close();
        }
      }
    } finally {
      await b.close();
    }
  }
} finally {
  if (server) {
    server.kill('SIGTERM');
    await once(server, 'exit').catch(() => {});
  }
  await rm(tmp, { recursive: true, force: true });
}
