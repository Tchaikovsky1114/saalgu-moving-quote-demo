import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { fixture } from './fixture.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-highlight-')),
  out = 'artifacts/v2916-highlight';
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
        Object.assign(seed, { status: 'draft', currentStep: 7, uiFlowView: 'quote', note: '' });
        seed.destination.method = 'elevator';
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
        }, seed);
        p.setDefaultTimeout(12000);
        await p.goto(url);
        await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'quote');
        const active = p.locator('main [data-summary-highlight="true"]'),
          row = (key) => p.locator('main [data-summary-key="' + key + '"]'),
          edit = async (key) => {
            await row(key).locator('button[data-action=edit-section]').click();
            await p.locator('dialog[data-kind=section][open]').waitFor();
          };
        const apply = async () => {
          await p.locator('dialog .dialog-footer [data-action=modal-apply]').click();
          await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        };
        const verify = async (key) => {
          await row(key).waitFor();
          await p.waitForTimeout(300);
          assert.equal(await active.count(), 0);
          assert.equal(await row(key).evaluate((e) => getComputedStyle(e).animationName), 'none');
          await p.screenshot({ path: join(out, engine + '-' + viewport.width + '-' + key + '.png') });
        };
        await edit('note');
        await p.locator('dialog textarea[data-bind=note]').waitFor();
        await p.locator('dialog textarea[data-bind=note]').fill('주차 공간이 좁아요.');
        await apply();
        await verify('note');
        assert.ok((await row('note').innerText()).includes('주차 공간이 좁아요.'));
        await edit('note');
        await apply();
        await p.waitForTimeout(350);
        assert.equal(await active.count(), 0);
        await edit('note');
        await p.locator('dialog textarea[data-bind=note]').waitFor();
        await p.locator('dialog textarea[data-bind=note]').fill('취소할 변경');
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
        await p.locator('dialog [data-action=discard-modal]').click();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        await p.waitForTimeout(350);
        assert.equal(await active.count(), 0);
        assert.ok((await row('note').innerText()).includes('주차 공간이 좁아요.'));
        await edit('jobs');
        await p.locator('dialog [data-action=choose][data-path=boxCount][data-value="20"]').click();
        await apply();
        await verify('jobs');
        assert.ok((await row('jobs').innerText()).includes('박스 20개'));
        await edit('destination');
        await p.locator('dialog [data-bind="destination.floor"]').fill('5');
        await apply();
        await verify('destination');
        assert.ok((await row('destination').innerText()).includes('5층'));
        assert.ok((await row('origin').innerText()).includes('3층'));
        if (viewport.width === 399) {
          await edit('origin');
          await p.locator('dialog [data-bind="origin.detail"]').fill('101동 202호');
          await apply();
          assert.equal(
            await p.locator('main').getAttribute('data-view'),
            'quote',
            'detail-only edit must not reopen route',
          );
          assert.equal(await active.count(), 0);
          await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'quote');
          await verify('origin');
          assert.ok((await row('origin').innerText()).includes('101동 202호'));
          await edit('origin');
          await p.locator('dialog [data-action=example-addresses][data-location=origin]').click();
          await apply();
          await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'route-review');
          const confirm = p.locator('main [data-action=confirm-card][data-view=route-review]');
          assert.match(await confirm.innerText(), /견적 확인으로 돌아가기/);
          await confirm.click();
          await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'quote');
          await verify('origin');
          assert.match(await row('origin').innerText(), /세종대로 110/);
        }
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          engine,
          viewport.width,
          'note, boxes, destination; no-op and discard; highlight removed',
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
