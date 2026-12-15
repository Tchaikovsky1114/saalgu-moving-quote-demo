import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture, item } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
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
      const p = await browser.newPage({ viewport: { width, height: 701 }, isMobile: true, hasTouch: true });
      p.setDefaultTimeout(10000);
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.route('**/api/applications', (r) => r.abort());
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 4,
        uiFlowView: 'boxes',
        uiRouteReviewPending: false,
        boxCount: 0,
        items: [item('chair', 1)],
      });
      await p.addInitScript((s) => {
        localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
      }, seed);
      await p.goto(url + '#boxes');
      await p.locator('main[data-view=boxes]').waitFor();
      await p.locator('main [data-flow-key=q-review] [data-action=edit-section]').tap();
      const sheet = p.locator('dialog[open][data-kind=section]');
      await sheet.waitFor();
      await sheet.locator('[data-action=tab][data-id=furniture]').tap();
      const checked = sheet.locator('[data-action=tab][data-id=furniture] .category-tab-check'),
        omit = sheet.locator('[data-action=omit][data-id=bed]'),
        cta = sheet.locator('.dialog-footer [data-action=modal-apply]'),
        hint = sheet.locator('.dialog-footer [data-gate-hint]');
      assert.equal(await checked.count(), 1);
      await omit.tap();
      assert.equal(await checked.count(), 0);
      assert.equal(await cta.isDisabled(), true);
      assert.equal(await hint.innerText(), '침대를 추가하거나 없음에 체크해 주세요.');
      assert.equal(await sheet.locator('[data-check-item=bed].needs-confirmation').count(), 1);
      await sheet.locator('[data-action=tab][data-id=small_appliance]').tap();
      assert.equal(await hint.innerText(), '가구 탭에서 침대를 추가하거나 없음에 체크해 주세요.');
      await sheet.locator('[data-action=tab][data-id=furniture]').tap();
      await omit.tap();
      assert.equal(await checked.count(), 1);
      assert.equal(await cta.isEnabled(), true);
      await cta.tap();
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await p.locator('main [data-action=open-list]').first().tap();
      const list = p.locator('dialog[open][data-kind=list]');
      await list.waitFor();
      const minus = list.locator('.selected-row[data-item-id=chair] [data-delta="-1"]');
      assert.equal(await minus.isEnabled(), true);
      await minus.tap();
      assert.equal(await list.locator('.selected-row').count(), 0);
      assert.equal(await list.locator('.selected-empty').count(), 1);
      assert.deepEqual(errors, []);
      console.log('PASS', name, width, 'exact missing bed guidance, tab check, apply, selected 1→0');
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
