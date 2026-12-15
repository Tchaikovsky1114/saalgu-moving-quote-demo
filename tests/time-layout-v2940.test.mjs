import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import { mkdir } from 'node:fs/promises';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
await mkdir('artifacts/v2940', { recursive: true });
for (const [name, engine] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'chromium' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const width of [320, 399, 430]) {
      for (const storage of [false, true]) {
        const seed = fixture();
        Object.assign(seed, {
          status: 'draft',
          currentStep: 6,
          uiFlowView: 'pickup-time',
          uiRouteReviewPending: false,
          uiPickupHour: '',
          moveType: storage ? 'storage' : 'general',
          storagePacking: storage ? 'general' : '',
          rideAlong: null,
        });
        seed.schedule.pickupTime = '';
        seed.schedule.deliveryDate = '';
        const p = await browser.newPage({
          viewport: { width, height: 701 },
          isMobile: true,
          hasTouch: true,
          reducedMotion: 'reduce',
        });
        p.setDefaultTimeout(10000);
        await p.route('**/api/applications', (r) => r.abort());
        await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
        await p.addInitScript((s) => {
          if (!localStorage.getItem('saalgu-demo-draft-v1'))
            localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
        }, seed);
        await p.goto(url + '#pickup-time');
        await p.locator('main[data-view=pickup-time]').waitFor();
        const active = p.locator('main .q-pickup-time');
        assert.equal(await active.locator('.time-edit-heading').count(), 0);
        assert.equal(await active.locator('[data-action=time-hour]').count(), 15);
        await active.locator('[data-action=time-hour][data-id="18"]').click();
        const check = async (root, hour) => {
          assert.deepEqual(
            await root.locator('[data-action=time-minute]').allTextContents(),
            ['00', '10', '20', '30', '40', '50'].map((m) => hour + ':' + m),
          );
          assert.equal(await root.locator('.time-edit-heading').count(), 0);
          assert.ok(!(await root.innerText()).includes('선택한 시'));
          assert.equal(await root.locator('[data-action=time-hour-change]').count(), 1);
          const g = await root.evaluate((e) => {
            const rect = (x) => x.getBoundingClientRect(),
              buttons = [...e.querySelectorAll('.time-minutes .time-choice')],
              rs = buttons.map(rect),
              grid = rect(e.querySelector('.time-minutes')),
              change = rect(e.querySelector('[data-action=time-hour-change]')),
              role = rect(e.querySelector('.schedule-role'));
            return {
              heights: rs.map((r) => r.height),
              top: rs.map((r) => r.top),
              widths: rs.map((r) => r.width),
              left: rs[0].left,
              right: rs.at(-1).right,
              gridLeft: grid.left,
              gridRight: grid.right,
              changeRight: change.right,
              gap: grid.top - role.bottom,
              overflow: buttons.some((b) => b.scrollWidth > b.clientWidth + 1),
              total: rect(e).height,
            };
          });
          assert.ok(
            g.heights.every((h) => Math.abs(h - 44) < 1) &&
              Math.max(...g.top) - Math.min(...g.top) < 1 &&
              Math.max(...g.widths) - Math.min(...g.widths) < 1 &&
              Math.abs(g.left - g.gridLeft) < 1 &&
              Math.abs(g.right - g.gridRight) < 1 &&
              Math.abs(g.changeRight - g.gridRight) < 1 &&
              !g.overflow &&
              g.total < 180,
            JSON.stringify(g),
          );
        };
        await check(active, '18');
        if (width === 399 && storage)
          await active.screenshot({ path: 'artifacts/v2940/' + name + '-storage.png' });
        await active.locator('[data-action=time-hour-change]').click();
        assert.equal(await active.locator('[data-action=time-hour]').count(), 15);
        await active.locator('[data-action=time-hour][data-id="09"]').click();
        await check(active, '09');
        await active.locator('[data-action=time-minute][data-id="30"]').click();
        await p.waitForURL(storage ? '**/#delivery' : '**/#ride');
        const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
        assert.equal((await state()).schedule.pickupTime, '09:30');
        const edit = p.locator('main [data-action=edit-section][data-edit-view=pickup-time]');
        await edit.click();
        const sheet = p.locator('dialog[open]');
        await sheet.waitFor();
        const card = sheet.locator('.q-pickup-time');
        await check(card, '09');
        assert.equal(
          await card.locator('[data-action=time-minute][data-id="30"]').getAttribute('aria-pressed'),
          'true',
        );
        await card.locator('[data-action=time-hour-change]').click();
        await card.locator('[data-action=time-hour][data-id="20"]').click();
        await check(card, '20');
        await card.locator('[data-action=time-minute][data-id="50"]').click();
        await sheet.locator('[data-action=modal-apply]').click();
        await sheet.waitFor({ state: 'hidden' });
        assert.equal((await state()).schedule.pickupTime, '20:50');
        console.log(
          'PASS',
          name,
          width,
          storage ? 'storage' : 'general',
          'six equal time buttons, no duplicated wording, change/hour/minute, scoped edit persistence',
        );
        await p.close();
      }
    }
  } finally {
    await browser.close();
  }
}
