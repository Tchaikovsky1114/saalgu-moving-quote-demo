import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const modes = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 414, height: 667 },
  { width: 1280, height: 800 },
];
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'Chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const viewport of modes) {
      const mobile = viewport.width < 761;
      const context = await browser.newContext({
        viewport,
        isMobile: mobile,
        hasTouch: mobile,
        reducedMotion: 'no-preference',
      });
      const d = fixture();
      d.status = 'draft';
      d.currentStep = 3;
      d.uiFlowView = 'inventory';
      d.items = [];
      await context.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      const tap = (loc) => (mobile ? loc.tap() : loc.click());
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.route('**/api/applications', (r) => r.abort());
        await page.goto(url + '#inventory');
        await page.locator('main .catalog-list > .catalog-row').first().waitFor();
        const geometry = await page
          .locator('main .catalog-list > .catalog-row')
          .evaluateAll((es) =>
            es.map((e) => ({
              height: e.getBoundingClientRect().height,
              action: e.querySelector('.row-action')?.getBoundingClientRect().height,
            })),
          );
        assert.ok(geometry.length >= 7);
        assert.ok(
          geometry.every((g) => g.height === 56 && g.action >= 44),
          JSON.stringify(geometry),
        );
        assert.equal(
          await page.locator('main .catalog-list').evaluate((e) => getComputedStyle(e).rowGap),
          '5px',
        );
        await tap(page.locator('main [data-action=open-item][data-id=kimchi_refrigerator]'));
        const control = page.locator('dialog select[data-bind="rows.0.variantId"]');
        const trigger = control.locator('..').locator('[data-select-trigger]');
        await trigger.waitFor();
        const menu = page.locator('[data-select-menu]');
        await tap(trigger);
        await menu.waitFor({ state: 'visible' });
        await tap(menu.locator('[role=option][data-value=kimchi_fridge_lid]'));
        await menu.waitFor({ state: 'detached' });
        assert.equal(
          await control.inputValue(),
          'kimchi_fridge_lid',
          'real pointer selection must commit before menu closes',
        );
        assert.equal(await trigger.innerText(), '뚜껑형');
        assert.equal(await page.locator('dialog[open]').count(), 1);
        assert.equal(
          await page.locator('dialog [data-path="rows.0.spec"]').count(),
          0,
          'kimchi lid has no extra spec',
        );
        await tap(page.locator('dialog [data-action=modal-apply]'));
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        const result = await page.evaluate(
          () => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).items,
        );
        assert.ok(
          result.some((i) => i.baseId === 'kimchi_refrigerator' && i.variantId === 'kimchi_fridge_lid'),
        );
        // Long menu uses the same pointer mechanism, including options near the bottom.
        await tap(page.locator('main [data-action=open-item][data-id=refrigerator]'));
        await page.locator('dialog [data-select-trigger]').waitFor();
        await tap(page.locator('dialog [data-select-trigger]'));
        await menu.waitFor({ state: 'visible' });
        const last = menu.locator('[role=option]').last();
        await last.scrollIntoViewIfNeeded();
        const expected = await last.getAttribute('data-value');
        await tap(last);
        await menu.waitFor({ state: 'detached' });
        assert.equal(
          await page.locator('dialog select[data-bind="rows.0.variantId"]').inputValue(),
          expected,
        );
        // A known refrigerator variant requires the next spec selection.
        await tap(page.locator('dialog [data-select-trigger]'));
        await menu.waitFor({ state: 'visible' });
        await tap(menu.locator('[role=option][data-value=side_by_side]'));
        await menu.waitFor({ state: 'detached' });
        const spec = page.locator('dialog [data-path="rows.0.spec"]:not([disabled])').first();
        await spec.waitFor();
        await tap(spec);
        await tap(page.locator('dialog [data-action=modal-apply]'));
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        const items = await page.evaluate(
          () => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).items,
        );
        assert.ok(items.some((i) => i.baseId === 'refrigerator' && i.variantId === 'side_by_side'));
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          name,
          viewport.width,
          '56px list, actual ' + (mobile ? 'touch' : 'mouse') + ' selection, spec, apply and long dropdown',
        );
      } catch (e) {
        console.error('FAIL', name, viewport.width, e.message);
        process.exitCode = 1;
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
