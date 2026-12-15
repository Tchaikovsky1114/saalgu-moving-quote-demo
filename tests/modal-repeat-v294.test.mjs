import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'Chromium' ? { channel: 'chrome' } : {}),
  });
  const d = fixture();
  d.status = 'draft';
  d.currentStep = 3;
  d.uiFlowView = 'inventory';
  d.items = [];
  d.categoryAnswers = Object.fromEntries(D.categories.map((c) => [c, 'unanswered']));
  d.omissions = {};
  const c = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'no-preference',
  });
  const p = await c.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await c.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
  try {
    await p.goto(url + '#inventory');
    await p.locator('.inventory-catalog').waitFor();
    for (const category of D.categories) {
      await p.locator('main [data-action=tab][data-id=' + category + ']').click();
      const none = p.locator('main .catalog-list > .catalog-row:last-child');
      assert.equal(await none.getAttribute('data-action'), 'category-none');
      assert.equal(await none.getAttribute('data-id'), category);
      assert.equal((await none.innerText()).trim(), '없음');
      const heights = await p
        .locator('main .catalog-list > .catalog-row')
        .evaluateAll((els) => els.map((x) => x.getBoundingClientRect().height));
      assert.equal(Math.max(...heights) - Math.min(...heights), 0);
      await none.click();
      assert.equal(await none.getAttribute('aria-checked'), 'true');
      await none.click();
      assert.equal(await none.getAttribute('aria-checked'), 'false');
    }
    await p.locator('main [data-action=tab][data-id=large_appliance]').click();
    const paths = await Promise.all(
      ['refrigerator', 'kimchi_refrigerator', 'washing_machine', 'dryer'].map((id) =>
        p.locator('main [data-id=' + id + '] .row-icon').innerHTML(),
      ),
    );
    assert.equal(new Set(paths).size, 4);
    for (let i = 0; i < 18; i++) {
      const id = ['refrigerator', 'kimchi_refrigerator', 'washing_machine', 'dryer'][i % 4],
        row = p.locator('main [data-action=open-item][data-id=' + id + ']');
      await row.click();
      await p.locator('dialog[open][data-kind=item]').waitFor({ timeout: 4000 });
      await p.locator('dialog [data-action=modal-cancel]').first().click({ force: true });
      await p.locator('dialog[open]').waitFor({ state: 'hidden', timeout: 4000 });
      assert.equal(await p.locator('.editor-motion-ghost').count(), 0);
    }
    await p.locator('main [data-action=open-manual]').click();
    await p.locator('dialog[open][data-kind=manual]').waitFor();
    await p.waitForFunction(() => !document.querySelector('dialog')?.hasAttribute('data-motion'));
    const button = p.locator('dialog [data-action=modal-apply]');
    assert.equal(await button.isEnabled(), false);
    await p.evaluate(() => {
      window.__cta = [];
      const b = document.querySelector('dialog [data-action=modal-apply]');
      new MutationObserver((r) => window.__cta.push(...r.map((x) => [x.attributeName, x.oldValue]))).observe(
        b,
        { attributes: true, attributeFilter: ['disabled'], attributeOldValue: true },
      );
    });
    const choose = async (v) =>
      p.locator('dialog [data-action=choose][data-path="row.unknown"][data-value="' + v + '"]').click();
    await choose('false');
    await choose('true');
    await choose('false');
    assert.equal(await button.isEnabled(), false);
    assert.deepEqual(await p.evaluate(() => window.__cta), []);
    await choose('true');
    await p.locator('dialog [data-bind="row.name"]').fill('테스트 스쿼트랙');
    assert.equal(await button.isEnabled(), true);
    await button.click();
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
    await p.locator('.manual-item-row').waitFor();
    assert.deepEqual(errors, []);
    console.log(
      name,
      'PASS 18 repeat opens/closes; last-row none, four unique icons, CTA no transient toggles; manual commit',
    );
  } finally {
    await c.close();
    await browser.close();
  }
}
