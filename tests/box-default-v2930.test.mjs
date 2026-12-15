import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
for (const [name, engine] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const [mode, withItems] of [
      ['null', true],
      ['undefined', true],
      ['null', false],
    ]) {
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 4,
        uiFlowView: 'boxes',
        uiRouteReviewPending: false,
        boxCount: null,
      });
      if (mode === 'undefined') delete seed.boxCount;
      if (!withItems) {
        seed.items = [];
        seed.categoryAnswers.furniture = 'none';
      }
      const ctx = await browser.newContext({
        viewport: { width: 399, height: 701 },
        isMobile: true,
        hasTouch: true,
      });
      const p = await ctx.newPage();
      await p.route('**/api/applications', (r) => r.abort());
      await ctx.addInitScript((seed) => {
        if (!localStorage.getItem('saalgu-demo-draft-v1'))
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(seed));
      }, seed);
      await p.goto(url + '#boxes');
      const card = p.locator('main .q-boxes'),
        input = card.locator('[data-bind=boxCount]'),
        cta = card.locator('[data-action=confirm-card]');
      await input.waitFor();
      assert.equal(await input.inputValue(), '0');
      assert.equal(
        await card.locator('[data-path=boxCount][data-value="0"]').getAttribute('aria-pressed'),
        'true',
      );
      assert.equal(await card.locator('[data-path=boxCount][data-delta="-1"]').isDisabled(), true);
      assert.doesNotMatch(await card.innerText(), /undefined|미확정/);
      assert.equal(await cta.isDisabled(), !withItems);
      if (!withItems) {
        await card.locator('[data-path=boxCount][data-delta="1"]').tap();
        assert.equal(await input.inputValue(), '1');
        assert.equal(await cta.isDisabled(), false);
      }
      await cta.tap();
      await p.waitForFunction(() => document.querySelector('main')?.dataset.view !== 'boxes');
      assert.equal(
        await p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).boxCount),
        withItems ? 0 : 1,
      );
      console.log('PASS', name, mode, withItems ? 'registered items' : 'only boxes');
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
