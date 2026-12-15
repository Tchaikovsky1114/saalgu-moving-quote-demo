import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture, item } from './fixture.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-extras-')),
  out = 'artifacts/v2912-extras';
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
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        const ctx = await browser.newContext({
          viewport,
          reducedMotion: 'reduce',
          isMobile: viewport.width < 760,
          hasTouch: viewport.width < 760,
          deviceScaleFactor: 1,
        });
        const p = await ctx.newPage(),
          errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
        await p.route('**/api/applications', (r) => r.abort());
        const seed = fixture();
        seed.status = 'draft';
        seed.currentStep = 4;
        seed.uiFlowView = 'extras';
        seed.items = [item('chair', 3), item('desk', 2), item('test', 1)];
        await ctx.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), seed);
        const click = async (s) => p.locator(s).first().click(),
          tab = (k) => click('dialog [data-action=extra-tab][data-id="' + k + '"]');
        const apply = p.locator('dialog [data-action=modal-apply]');
        const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
        const visible = () => p.locator('dialog .extra-context-panel:visible').count();
        const check = async () => {
          const g = await p.locator('dialog').evaluate((d) => {
            const s = d.querySelector('.dialog-scroll'),
              f = d.querySelector('.dialog-footer'),
              r = f.getBoundingClientRect(),
              a = f.querySelector('[data-action=modal-apply]').getBoundingClientRect();
            return {
              width: s.clientWidth,
              scrollWidth: s.scrollWidth,
              bottom: r.bottom,
              height: innerHeight,
              hit: !!document
                .elementFromPoint(a.x + a.width / 2, a.y + a.height / 2)
                ?.closest('[data-action=modal-apply]'),
            };
          });
          assert.ok(g.scrollWidth <= g.width + 1 && g.bottom <= g.height + 1 && g.hit, JSON.stringify(g));
        };
        await p.goto(url);
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'extras');
        await click('main .compact-extra [data-action=edit-section]');
        await apply.waitFor();
        assert.equal(await visible(), 0);
        assert.ok(await apply.isEnabled());
        await check();
        const geometry = await p.locator('dialog[open]').evaluate((d) => {
          const rect = (e) => e.getBoundingClientRect();
          const header = rect(d.querySelector('#dialog-title')),
            editor = rect(d.querySelector('.extra-editor')),
            footer = rect(d.querySelector('[data-action=modal-apply]'));
          const rows = [...d.querySelectorAll('.extra-context-button')].map((row) => {
            const t = rect(row.querySelector('.extra-option-label')),
              a = rect(row.querySelector('.extra-toggle-icon'));
            return {
              x: t.x,
              center: Math.abs(t.y + t.height / 2 - a.y - a.height / 2),
              height: rect(row).height,
            };
          });
          return { header: header.x, editor: editor.x, footer: footer.x, rows };
        });
        assert.ok(
          Math.abs(geometry.header - geometry.editor) <= 1 &&
            Math.abs(geometry.footer - geometry.editor) <= 1,
          JSON.stringify(geometry),
        );
        assert.ok(
          geometry.rows.every(
            (r) =>
              (Math.abs(r.x - geometry.editor) <= 1 || Math.abs(r.x - geometry.editor - 14) <= 1) &&
              r.center <= 1 &&
              r.height === 44,
          ),
          JSON.stringify(geometry),
        );
        assert.equal(await p.locator('dialog .extra-intro,.extra-location h3 small').count(), 0);
        assert.equal(await p.locator('dialog .dialog-footer [data-action=modal-cancel]').count(), 0);
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-collapsed.png') });
        await tab('origin_disposal');
        assert.equal(await visible(), 1);
        assert.equal(await p.locator('#extra-moving-list').isVisible(), false);
        await click('dialog [data-action=extra-moving-toggle]');
        assert.ok(await p.locator('#extra-moving-list').isVisible());
        await click('dialog [data-action=dispose]');
        assert.equal(await p.locator('#extra-panel-origin_disposal .extra-item').count(), 1);
        await click('dialog [data-action=restore]');
        assert.equal(await p.locator('#extra-panel-origin_disposal .extra-item').count(), 0);
        await click('dialog [data-action=dispose]');
        await click('dialog [data-action=extra-moving-toggle]');
        await p.locator('#extra-origin_disposal').fill('책장');
        await p.locator('#extra-qty-origin_disposal').fill('2');
        await click('dialog [data-action=extra-add][data-kind=origin_disposal]');
        await check();
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-origin.png') });
        await tab('destination_move_in');
        assert.equal(await visible(), 1);
        await p.locator('#extra-destination_move_in').fill('수납함');
        assert.equal(await apply.isEnabled(), false);
        await tab('note');
        await p.locator('[data-bind=note]').fill('주차 공간 확인');
        assert.equal(await apply.isEnabled(), false);
        await tab('destination_move_in');
        assert.equal(await p.locator('#extra-destination_move_in').inputValue(), '수납함');
        await click('dialog [data-action=extra-add][data-kind=destination_move_in]');
        await tab('destination_disposal');
        await p.locator('#extra-destination_disposal').fill('소파');
        await click('dialog [data-action=extra-add][data-kind=destination_disposal]');
        await check();
        await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-destination.png') });
        await tab('destination_disposal');
        assert.equal(await visible(), 0);
        assert.ok(await apply.isEnabled());
        await click('dialog [data-action=modal-apply]');
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        const s = await read();
        assert.ok(s.items.some((i) => i.handling === 'origin_disposal' && i.sourceItemId));
        assert.ok(
          s.items.some(
            (i) => i.handling === 'origin_disposal' && i.displayName === '책장' && i.quantity === 2,
          ),
        );
        assert.ok(s.items.some((i) => i.handling === 'destination_move_in' && i.displayName === '수납함'));
        assert.ok(s.items.some((i) => i.handling === 'destination_disposal' && i.displayName === '소파'));
        assert.equal(s.note, '주차 공간 확인');
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          engine,
          viewport.width,
          'collapsed, transfer, restore, all kinds, pending, apply, overflow',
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
