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
    for (const width of [320, 399]) {
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 0,
        uiFlowView: 'storage-packing',
        uiRouteReviewPending: false,
        moveType: 'storage',
        storagePacking: '',
        dedicatedPacker: null,
      });
      Object.assign(seed.origin, { detail: '', floor: '', floorSource: '', method: '' });
      const ctx = await browser.newContext({
        viewport: { width, height: 701 },
        isMobile: true,
        hasTouch: true,
      });
      const p = await ctx.newPage();
      p.setDefaultTimeout(10000);
      await p.route('**/api/applications', (r) => r.abort());
      await ctx.addInitScript((seed) => {
        if (!localStorage.getItem('saalgu-demo-draft-v1'))
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(seed));
      }, seed);
      await p.goto(url + '#storage-packing');
      const open = async (key) => {
        await p.locator('main [data-flow-key=q-' + key + '] [data-action=edit-section]').tap();
        await p.locator('dialog[open]').waitFor();
      };
      const closed = async () => p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await open('size');
      assert.equal(await p.locator('dialog .question-card').count(), 1);
      assert.equal(await p.locator('dialog .q-size').count(), 1);
      assert.equal(await p.locator('dialog .dialog-footer').count(), 0);
      await p.locator('dialog .q-size [aria-pressed=true]').tap();
      await closed();
      await p.waitForURL('**/#storage-packing');
      await open('move');
      assert.equal(await p.locator('dialog .question-card').count(), 1);
      assert.equal(await p.locator('dialog .q-move').count(), 1);
      await p.locator('dialog [data-path=moveType][data-value=\'"packing"\']').tap();
      assert.equal(await p.locator('dialog .q-packer').count(), 1);
      await p.locator('dialog [data-path=dedicatedPacker][data-value=true]').tap();
      await closed();
      await p.waitForURL('**/#origin');
      assert.equal(await p.locator('main > .q-packer.question-card').count(), 0);
      await p.waitForTimeout(300);
      const box = p.locator('main .address-floor-grid'),
        detail = p.locator('main [data-bind="origin.detail"]'),
        floor = p.locator('main [data-bind="origin.floor"]');
      const measure = () =>
        box.evaluate((el) => ({
          top: el.offsetTop,
          height: el.offsetHeight,
          next: el.nextElementSibling.offsetTop,
        }));
      const before = await measure();
      await detail.fill('24층');
      await p.locator('main .floor-hint-auto').waitFor();
      assert.equal(await floor.inputValue(), '24');
      assert.equal(await p.locator('main .floor-hint-auto').innerText(), '자동입력되었어요');
      assert.equal(
        await p.locator('main .floor-hint-auto').evaluate((e) => getComputedStyle(e).position),
        'absolute',
      );
      assert.deepEqual(await measure(), before, 'floor feedback cannot move the floor or following fields');
      await open('packer');
      assert.equal(await p.locator('dialog .question-card').count(), 1);
      assert.equal(await p.locator('dialog .q-packer').count(), 1);
      await p.locator('dialog [data-path=dedicatedPacker][data-value=false]').tap();
      await closed();
      await p.waitForURL('**/#origin');
      assert.equal(
        await p.locator('main [data-flow-key=q-packer] .completed-value strong').innerText(),
        '미포함',
      );
      await open('move');
      await p.locator(`dialog [data-path=moveType][data-value='"storage"']`).tap();
      await p.locator(`dialog [data-path=storagePacking][data-value='"half_packing"']`).tap();
      await closed();
      await open('storage');
      const sheet = p.locator('dialog[open]'),
        scoped = sheet.locator('.scoped-edit-primary');
      assert.equal(await sheet.locator('.dialog-footer').count(), 0);
      assert.equal(await scoped.locator('h2').isVisible(), false);
      assert.deepEqual(
        await scoped.evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.borderTopWidth, s.paddingTop, s.marginBottom];
        }),
        ['0px', '0px', '0px'],
      );
      assert.ok(
        (await sheet.evaluate((e) => e.getBoundingClientRect().height)) < 220,
        'compact storage sheet',
      );
      await scoped.locator('[aria-pressed=true]').tap();
      await closed();
      console.log(
        'PASS',
        name,
        width,
        'scoped edits, no repeated packer step, floating floor hint without layout shift',
      );
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
