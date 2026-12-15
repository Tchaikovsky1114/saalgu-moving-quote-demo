import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import { mkdir } from 'node:fs/promises';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
await mkdir('artifacts/v2941', { recursive: true });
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
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 6,
        uiFlowView: 'pickup',
        uiRouteReviewPending: false,
        moveType: 'storage',
        storagePacking: 'general',
        rideAlong: null,
      });
      seed.schedule = { pickupDate: '', pickupTime: '', deliveryDate: '', deliveryTime: '' };
      const p = await browser.newPage({
        viewport: { width, height: 701 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      p.setDefaultTimeout(10000);
      let submitted = 0;
      await p.route('**/api/applications', (r) => {
        submitted++;
        return r.abort();
      });
      await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
      await p.addInitScript((s) => {
        if (!localStorage.getItem('saalgu-demo-draft-v1'))
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
      }, seed);
      const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
      const go = async (v) => {
        await p.waitForURL('**/#' + v);
        await p.locator('main[data-view=' + v + ']').waitFor();
      };
      const chooseTime = async (hour, minute, scope = 'main') => {
        await p
          .locator(scope + ' [data-action=time-hour][data-id="' + hour + '"]')
          .first()
          .click();
        assert.equal(
          await p
            .locator(scope + ' [data-action=time-minute][data-id="' + minute + '"]')
            .first()
            .innerText(),
          hour + ':' + minute,
        );
        await p
          .locator(scope + ' [data-action=time-minute][data-id="' + minute + '"]')
          .first()
          .click();
      };
      await p.goto(url + '#pickup');
      await go('pickup');
      await p.locator('main [data-path="schedule.pickupDate"]:not([disabled])').first().click();
      await go('pickup-time');
      await chooseTime('18', '40');
      await go('delivery');
      assert.equal(await p.locator('main .schedule-summary').count(), 1);
      assert.equal(await p.locator('main .schedule-summary .schedule-leg').count(), 1);
      await p.locator('main [data-path="schedule.deliveryDate"]:not([disabled])').first().click();
      await go('delivery-time');
      await chooseTime('14', '20');
      await go('schedule-review');
      const summary = p.locator('main .schedule-summary');
      assert.equal(await summary.count(), 1);
      assert.equal(await summary.locator('.schedule-leg').count(), 2);
      assert.deepEqual(await summary.locator('.schedule-leg-title strong').allTextContents(), [
        '출발일',
        '도착일',
      ]);
      assert.equal(await summary.locator('.schedule-edit').count(), 4);
      assert.equal(await summary.locator('[data-action=confirm-card]').innerText(), '확인했어요');
      assert.equal(
        await p
          .locator(
            'main .completed-question[data-flow-key=q-pickup],main .completed-question[data-flow-key=q-pickup-time],main .completed-question[data-flow-key=q-delivery]',
          )
          .count(),
        0,
      );
      const s = await state();
      assert.equal(s.schedule.pickupTime, '18:40');
      assert.equal(s.schedule.deliveryTime, '14:20');
      assert.ok(!s.uiScheduleConfirmed);
      const g = await summary.evaluate((e) => ({
        width: e.clientWidth,
        scroll: e.scrollWidth,
        rows: [...e.querySelectorAll('.schedule-leg-values')].map((r) =>
          [...r.querySelectorAll('.schedule-edit')].map((b) => ({
            w: b.getBoundingClientRect().width,
            h: b.getBoundingClientRect().height,
            top: b.getBoundingClientRect().top,
            overflow: b.scrollWidth > b.clientWidth + 1,
          })),
        ),
      }));
      assert.ok(
        g.scroll <= g.width + 1 &&
          g.rows.every(
            (row) => Math.abs(row[0].top - row[1].top) < 1 && row.every((b) => b.h >= 44 && !b.overflow),
          ),
        JSON.stringify(g),
      );
      await summary.screenshot({ path: 'artifacts/v2941/' + name + '-' + width + '-summary.png' });
      await summary.locator('[data-edit-view=delivery-time]').click();
      const sheet = p.locator('dialog[open]');
      await sheet.waitFor();
      assert.equal(await sheet.locator('.schedule-time-question').count(), 1);
      assert.equal(await sheet.locator('[data-action=time-minute][aria-pressed=true]').innerText(), '14:20');
      await sheet.locator('[data-action=time-hour-change]').click();
      await chooseTime('16', '30', 'dialog');
      await sheet.locator('[data-action=modal-apply]').click();
      await sheet.waitFor({ state: 'hidden' });
      await go('schedule-review');
      assert.equal((await state()).schedule.deliveryTime, '16:30');
      assert.match(await summary.innerText(), /오후 4시 30분/);
      await summary.locator('[data-action=confirm-card]').click();
      await go('ride');
      assert.equal((await state()).uiScheduleConfirmed, true);
      assert.equal(await p.locator('main .schedule-summary').count(), 1);
      assert.equal(await p.locator('main .schedule-summary [data-action=confirm-card]').count(), 0);
      await p.locator('main [data-path=rideAlong][data-value=false]').click();
      await go('quote');
      const final = p.locator('[data-summary-key=schedule]');
      assert.match(await final.innerText(), /출발:.*오후 6시 40분/);
      assert.match(await final.innerText(), /도착:.*오후 4시 30분/);
      assert.equal(submitted, 0);
      assert.deepEqual(errors, []);
      console.log(
        'PASS',
        name,
        width,
        'pickup/date-time, delivery/date-time, chronological editable grouped summary, required confirmation, final payload data',
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
