import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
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
      d.currentStep = 1;
      d.uiFlowView = 'origin';
      d.uiAddressSide = 'origin';
      const c = await browser.newContext({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'no-preference',
      });
      await c.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
      const p = await c.newPage();
      p.setDefaultTimeout(5000);
      try {
        await p.goto(base + '#origin');
        const save = p.locator('main [data-action=confirm-card][data-view=origin]');
        await save.waitFor();
        assert.equal(await p.locator('#footer').isHidden(), true);
        assert.ok(await save.evaluate((el) => !!el.closest('section.card')));
        assert.ok((await p.locator('.topbar').evaluate((el) => el.offsetHeight)) <= 54);
        const b = p.locator('main .method-info').last();
        await b.scrollIntoViewIfNeeded();
        // Position the trigger near the lower edge so its tooltip must open above.
        await b.evaluate((el) => {
          window.scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 20);
        });
        await p.waitForTimeout(260);
        await b.tap();
        const tip = p.locator('main .method-tooltip.is-open');
        await tip.waitFor();
        await p.waitForTimeout(160);
        const snap = () =>
          p.locator('main .method-tooltip').evaluateAll((es) =>
            es.map((e) => {
              let r = e.getBoundingClientRect(),
                s = getComputedStyle(e);
              return {
                id: e.id,
                top: r.top,
                left: r.left,
                above: e.classList.contains('above'),
                open: e.classList.contains('is-open'),
                transform: s.transform,
                opacity: s.opacity,
              };
            }),
          );
        const before = (await snap()).find((x) => x.open);
        assert.ok(before, JSON.stringify(before));
        if (width === 320) assert.ok(before.above, JSON.stringify(before));
        assert.equal(before.transform, 'none');
        await b.tap();
        const after = (await snap()).find((x) => x.id === before.id);
        assert.ok(after && !after.open && after.above === before.above, JSON.stringify(after));
        assert.equal(after.transform, 'none');
        assert.ok(Math.abs(before.top - after.top) < 1, JSON.stringify({ before, after }));
        assert.ok(Math.abs(before.left - after.left) < 1);
        await p.waitForFunction(
          (id) => Number(getComputedStyle(document.getElementById(id)).opacity) === 0,
          before.id,
          { timeout: 1500 },
        );
        // Reopen repeatedly, close from outside; no viewport-direction flip.
        for (let i = 0; i < 3; i++) {
          await b.tap();
          assert.equal(await tip.count(), 1);
          await p.locator('main .group-title').first().tap();
          assert.equal(await tip.count(), 0);
        }
        console.log(
          'PASS',
          name,
          width,
          'in-card action, no footer, compact header, tooltip placement stable on dismiss',
        );
      } catch (e) {
        console.log('FAIL', name, width, String(e));
        process.exitCode = 1;
      } finally {
        await c.close();
      }
    }
  } finally {
    await browser.close();
  }
}
