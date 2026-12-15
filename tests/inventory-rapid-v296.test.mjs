import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
import { chooseSelect } from './select-helper.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const s = 'saalgu-demo-draft-v1',
  results = [];
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'Chromium' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
    ]) {
      const d = fixture();
      d.status = 'draft';
      d.currentStep = 3;
      d.uiFlowView = 'inventory';
      d.items = [];
      d.categoryAnswers = Object.fromEntries(D.categories.map((c) => [c, 'unanswered']));
      d.omissions = {};
      const context = await browser.newContext({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'no-preference',
      });
      await context.addInitScript(
        ({ d, s }) => {
          localStorage.setItem(s, JSON.stringify(d));
        },
        { d, s },
      );
      const p = await context.newPage(),
        errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      p.setDefaultTimeout(4500);
      const pane = p.locator('dialog[open]'),
        tab = (id) => p.locator('main [data-action=tab][data-id=' + id + ']'),
        row = (id) => p.locator('main [data-action=open-item][data-id=' + id + ']'),
        apply = p.locator('dialog [data-action=modal-apply]'),
        footer = p.locator('#footer'),
        cta = p.locator('main [data-action=confirm-card]');
      const snapshot = () =>
        p.evaluate(() => ({
          view: document.querySelector('main').dataset.view,
          history: history.state,
          dialog: document.querySelector('dialog').open,
          motion: document.querySelector('dialog').dataset.motion,
          footerHeight: document.querySelector('#footer').offsetHeight,
          footerButtons: document.querySelectorAll('#footer button').length,
          footerText: document.querySelector('#footer').innerText,
          cardButtons: document.querySelectorAll('main [data-action=confirm-card]').length,
          actionHeight: document.querySelector('main [data-action=confirm-card]')?.offsetHeight,
          headerHeight: document.querySelector('.topbar').offsetHeight,
        }));
      const state = () => p.evaluate((s) => JSON.parse(localStorage.getItem(s)), s);
      async function add(id) {
        await row(id).tap();
        await pane.waitFor();
        assert.ok(await apply.isEnabled());
        await apply.tap();
      }
      try {
        await p.goto(url + '#inventory');
        await tab('small_appliance').tap();
        const initial = await snapshot();
        await add('microwave');
        // No pause, no extra tap. Let real touch actionability determine the interaction.
        await add('induction');
        await tab('furniture').tap();
        await row('bed').tap();
        await pane.waitFor();
        assert.match(await pane.innerText(), /침대 · 상세 편집/);
        await chooseSelect(p.locator('dialog [data-bind="rows.0.variantId"]'), 'standard_bed');
        await p.locator('dialog [data-action=choose][data-path="rows.0.spec"][data-value=\'"싱글"\']').tap();
        await apply.tap();
        await tab('small_appliance').tap();
        await row('microwave').tap();
        await pane.waitFor();
        assert.match(await pane.innerText(), /전자레인지 · 상세 편집/);
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').tap();
        await pane.waitFor({ state: 'hidden' });
        await tab('furniture').tap();
        await row('chair').tap();
        await pane.waitFor();
        // A canceled close animation must never leave a native modal locked or inert.
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').tap();
        await p.evaluate(() => {
          const dlg = document.querySelector('dialog');
          if (dlg.dataset.motion === 'closing') for (const a of dlg.getAnimations()) a.cancel();
        });
        await pane.waitFor({ state: 'hidden', timeout: 1000 });
        await tab('small_appliance').tap();
        await row('induction').tap();
        await pane.waitFor();
        await p.locator('dialog .dialog-footer [data-action=modal-cancel]').tap();
        await pane.waitFor({ state: 'hidden' });
        const after = await snapshot();
        assert.equal((await state()).items.length, 3);
        assert.deepEqual(errors, []);
        assert.equal(initial.footerButtons, 0);
        assert.equal(after.footerButtons, 0);
        assert.equal(initial.footerHeight, 0);
        assert.equal(after.footerHeight, 0);
        assert.equal(initial.cardButtons, 1);
        assert.equal(after.cardButtons, 1);
        assert.equal(initial.actionHeight, after.actionHeight);
        assert.ok(after.headerHeight <= 54);
        assert.ok(after.footerHeight <= 76, JSON.stringify(after));
        await cta.tap();
        await p.waitForFunction(() => document.querySelector('main').dataset.view === 'review');
        const review = await snapshot();
        assert.equal(review.footerButtons, 0);
        assert.equal(review.footerHeight, 0);
        assert.equal(review.cardButtons, 1);
        assert.equal(await cta.isEnabled(), false);
        assert.equal(await footer.isHidden(), true);
        assert.ok(!/확인 필요 \d+종|확인해 주세요/.test(review.footerText), review.footerText);
        console.log(
          'PASS',
          name,
          width,
          'rapid 2-small appliances -> furniture -> edit; interrupted close; inline CTA; hidden footer',
          initial.footerHeight,
          after.footerHeight,
          review.footerHeight,
        );
      } catch (e) {
        console.log('FAIL', name, width, String(e).slice(0, 600), JSON.stringify(await snapshot()));
        process.exitCode = 1;
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
