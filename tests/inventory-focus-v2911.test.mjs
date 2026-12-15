import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const sizes = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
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
    for (const viewport of sizes) {
      const mobile = viewport.width < 761,
        context = await browser.newContext({
          viewport,
          isMobile: mobile,
          hasTouch: mobile,
          reducedMotion: 'reduce',
        });
      const d = fixture();
      d.status = 'draft';
      d.currentStep = 3;
      d.uiFlowView = 'inventory';
      d.items = [];
      await context.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
      const page = await context.newPage(),
        tap = (el) => (mobile ? el.tap() : el.click());
      page.setDefaultTimeout(7000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.route('**/api/applications', (r) => r.abort());
        await page.goto(url + '#inventory');
        const row = page.locator('main [data-action=open-item][data-id=dryer]');
        await tap(row);
        const qty = page.locator('dialog [data-bind="rows.0.quantity"]'),
          apply = page.locator('dialog [data-action=modal-apply]');
        const spec = page.locator('dialog [data-path="rows.0.spec"]').filter({ hasText: /^10kg$/ });
        await tap(spec);
        assert.equal(await qty.inputValue(), '1');
        await page.waitForFunction(() => document.activeElement?.dataset.action === 'modal-apply');
        assert.equal(
          await qty.evaluate((e) => document.activeElement === e),
          false,
          'valid default quantity must not automatically focus',
        );
        assert.equal(await apply.isEnabled(), true);
        // User can still change quantity, without an external outline clipped by the wrapper.
        await tap(qty);
        await qty.focus();
        assert.equal(await qty.evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
        const focus = await qty.evaluate((e) => {
          const p = e.closest('.stepper'),
            r = e.getBoundingClientRect(),
            q = p.getBoundingClientRect(),
            s = getComputedStyle(p);
          return {
            inBounds: r.left >= q.left && r.right <= q.right && r.top >= q.top && r.bottom <= q.bottom,
            border: s.borderColor,
            shadow: s.boxShadow,
          };
        });
        assert.ok(focus.inBounds && focus.shadow !== 'none');
        await qty.fill('2');
        await qty.press('Enter');
        await page.waitForFunction(() => document.activeElement?.dataset.action === 'modal-apply');
        await tap(page.locator('dialog [data-action=delta][data-path="rows.0.quantity"][data-delta="1"]'));
        assert.equal(await qty.inputValue(), '3');
        await tap(apply);
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        await row.locator('.catalog-selection-pill').waitFor();
        assert.equal(await row.locator('.catalog-count').innerText(), '3');
        assert.equal(await row.locator('.catalog-count-label').innerText(), '3개');
        const badge = await row.evaluate((e) => {
          const a = e.querySelector('.catalog-check').getBoundingClientRect(),
            b = e.querySelector('.catalog-count-label').getBoundingClientRect(),
            pill = e.querySelector('.catalog-selection-pill'),
            p = pill.getBoundingClientRect();
          return {
            x: a.right <= b.left,
            dy: Math.abs((a.top + a.bottom - b.top - b.bottom) / 2),
            inBounds: p.right <= e.getBoundingClientRect().right,
            display: getComputedStyle(pill).display,
            height: p.height,
            rowHeight: e.getBoundingClientRect().height,
            outline: getComputedStyle(e).outlineStyle,
          };
        });
        assert.ok(
          badge.x &&
            badge.dy < 2 &&
            badge.inBounds &&
            ['inline-flex', 'flex'].includes(badge.display) &&
            badge.height < badge.rowHeight,
          JSON.stringify(badge),
        );
        assert.equal(badge.rowHeight, 56);
        assert.equal(badge.outline, 'none', 'pointer restore must not create thick ring');
        // Tab interaction must still expose a visible focus treatment.
        await row.focus();
        await page.keyboard.press('Tab');
        await row.focus();
        assert.equal(await page.evaluate(() => document.documentElement.dataset.inputModality), 'keyboard');
        assert.ok(
          await row.evaluate(
            (e) =>
              e.matches(':focus-visible') &&
              getComputedStyle(e).outlineStyle !== 'none' &&
              parseFloat(getComputedStyle(e).outlineOffset) <= 0,
          ),
          'keyboard focus remains visible and inset',
        );
        const saved = await page.evaluate(
          () => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).items,
        );
        assert.ok(
          saved.some((i) => i.baseId === 'dryer' && i.quantity === 3 && i.specification.value === '10kg'),
        );
        assert.deepEqual(errors, []);
        console.log(
          'PASS',
          name,
          viewport.width,
          'default -> apply; manual quantity; horizontal pill; pointer and keyboard focus',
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
