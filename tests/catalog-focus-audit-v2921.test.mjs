import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'));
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
    const context = await browser.newContext({
        viewport: { width: 399, height: 701 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      page = await context.newPage();
    await page.route('**/api/applications', (r) => r.abort());
    await page.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
    const seed = fixture();
    Object.assign(seed, {
      status: 'draft',
      currentStep: 3,
      uiFlowView: 'inventory',
      items: [],
      categoryAnswers: {
        large_appliance: 'unanswered',
        small_appliance: 'unanswered',
        furniture: 'unanswered',
      },
      omissions: {},
    });
    await context.addInitScript((s) => {
      if (!localStorage.getItem('saalgu-demo-draft-v1'))
        localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
    }, seed);
    page.setDefaultTimeout(7000);
    await page.goto(url + '#inventory');
    const check = async (label) => {
      const style = await page.evaluate(() => ({
        tag: document.activeElement?.tagName,
        outline: getComputedStyle(document.activeElement).outlineStyle,
        modality: document.documentElement.dataset.inputModality,
      }));
      assert.equal(style.outline, 'none', label + ' ' + JSON.stringify(style));
    };
    for (const category of D.categories) {
      await page.locator('main [data-action=tab][data-id=' + category + ']').tap();
      for (const b of catalog.items.filter((i) => i.category === category)) {
        const v = b.variants[0];
        if (b.variants.length === 1 && !v.specOptions.length) {
          const plus = page.locator('main [data-action=catalog-qty][data-id=' + b.id + '][data-delta="1"]');
          await plus.tap();
          await check(b.label);
          assert.equal(await page.locator('dialog[open]').count(), 0);
          continue;
        }
        await page.locator('main [data-action=open-item][data-id=' + b.id + ']').tap();
        await page.locator('dialog[open]').waitFor();
        await check(b.label + ' editor');
        const select = page.locator('dialog [data-select-trigger]');
        if (await select.count()) {
          await select.tap();
          await check(b.label + ' select');
          await page.locator('[data-select-menu] [role=option][data-value=' + v.id + ']').tap();
          await check(b.label + ' variant');
        }
        if (v.specOptions.length) {
          await page.locator('dialog [data-action=choose][data-path="rows.0.spec"]').first().tap();
          await check(b.label + ' spec');
        }
        await page.locator('dialog [data-action=modal-apply]').tap();
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        await check(b.label + ' return');
      }
    }
    await page.locator('main [data-action=open-list]').tap();
    await page.locator('dialog[data-kind=list][open]').waitFor();
    assert.equal(await page.locator('dialog .selected-row').count(), catalog.items.length);
    // Each editable selected item must reopen normally (the 3 fixed items instead have direct quantity controls).
    for (const item of await page
      .locator('dialog button.selected-edit')
      .evaluateAll((es) => es.map((e) => e.dataset.id))) {
      await page.locator('dialog button.selected-edit[data-id="' + item + '"]').tap();
      await page.locator('dialog[data-kind=item][open]').waitFor();
      await check(item + ' selected editor');
      await page.locator('dialog .dialog-header [data-action=modal-cancel]').tap();
      await page.locator('dialog[data-kind=list][open]').waitFor();
      await check(item + ' selected return');
    }
    await page.locator('dialog .dialog-header [data-action=modal-cancel]').tap();
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    const first = page.locator('main [data-action=open-item]').first();
    await first.focus();
    await page.keyboard.press('Tab');
    await first.focus();
    assert.notEqual(await first.evaluate((el) => getComputedStyle(el).outlineStyle), 'none');
    console.log(
      'PASS',
      name,
      catalog.items.length,
      'catalog rows, 19 detailed editors, registered list, keyboard focus',
    );
    await context.close();
  } catch (e) {
    console.log('FAIL', name, e.stack);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
