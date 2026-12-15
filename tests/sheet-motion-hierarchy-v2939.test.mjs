import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import { mkdir } from 'node:fs/promises';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
await mkdir('artifacts/v2939', { recursive: true });
for (const [name, engine] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'chromium' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const width of [320, 399, 1280]) {
      const mobile = width < 760;
      const newPage = async (view, reducedMotion = 'no-preference') => {
        const seed = fixture();
        Object.assign(seed, {
          status: 'draft',
          currentStep: view === 'extras' ? 4 : 3,
          uiFlowView: view,
          uiRouteReviewPending: false,
        });
        const p = await browser.newPage({
          viewport: { width, height: 701 },
          isMobile: mobile,
          hasTouch: mobile,
          reducedMotion,
        });
        p.setDefaultTimeout(10000);
        await p.route('**/api/applications', (r) => r.abort());
        await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
        await p.route('**/postcode.v2.js', (r) =>
          r.fulfill({
            contentType: 'text/javascript',
            body: 'window.kakao={Postcode:class {embed(e){e.innerHTML="<div>Test postcode</div>"}}};',
          }),
        );
        await p.addInitScript((seed) => {
          if (!localStorage.getItem('saalgu-demo-draft-v1'))
            localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(seed));
          window.__sheetMotion = [];
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (frames, options) {
            const a = animate.call(this, frames, options);
            if ((this.matches('dialog') || this.matches('.modal-exit-ghost')) && frames[0]?.transform) {
              const end = a.effect.getTiming().duration,
                rect = () => {
                  const r = this.getBoundingClientRect();
                  return { top: r.top, bottom: r.bottom, left: r.left, height: r.height };
                };
              a.pause();
              a.currentTime = 0;
              const first = rect();
              a.currentTime = end / 2;
              const middle = rect();
              a.currentTime = end;
              const last = rect();
              a.currentTime = 0;
              a.play();
              window.__sheetMotion.push({
                kind: this.dataset.kind || 'exit',
                first,
                middle,
                last,
                viewport: innerHeight,
              });
            }
            return a;
          };
        }, seed);
        await p.goto(url + '#' + view);
        await p.locator('main[data-view=' + view + ']').waitFor();
        return p;
      };
      const p = await newPage('inventory');
      const logs = () => p.evaluate(() => window.__sheetMotion);
      const click = async (selector) => p.locator(selector).first().click();
      const settled = async () =>
        p.waitForFunction(
          () => document.querySelector('dialog').open && !document.querySelector('dialog').dataset.motion,
        );
      const verifyOpen = async (kind, selector) => {
        const count = (await logs()).length;
        await click(selector);
        await p.locator('dialog[open][data-kind=' + kind + ']').waitFor();
        await settled();
        const a = (await logs())[count];
        assert.ok(a && a.kind === kind, JSON.stringify(a));
        assert.ok(
          a.first.top >= a.viewport - 2 &&
            a.first.top > a.middle.top &&
            a.middle.top > a.last.top &&
            Math.abs(a.last.bottom - a.viewport) <= 2 &&
            Math.abs(a.first.left - a.last.left) < 1,
          JSON.stringify(a),
        );
      };
      const verifyClose = async () => {
        const count = (await logs()).length;
        await click('dialog[open] .dialog-header [data-action=modal-cancel]');
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        const a = (await logs())[count];
        assert.ok(
          a?.kind === 'exit' &&
            a.first.top < a.middle.top &&
            a.middle.top < a.last.top &&
            a.last.top >= a.viewport - 2,
          JSON.stringify(a),
        );
        await p.waitForFunction(
          () => !history.state?.saalguModal && !document.querySelector('.modal-exit-ghost'),
        );
      };
      await verifyOpen('list', 'main [data-action=open-list]');
      // A nested edit changes the content/height of one bottom-anchored sheet, not its position.
      await click('dialog .selected-row [data-action=edit-item]');
      await p.locator('dialog[open][data-kind=item]').waitFor();
      await settled();
      assert.ok(
        await p
          .locator('dialog')
          .evaluate((e) => Math.abs(e.getBoundingClientRect().bottom - innerHeight) <= 2),
      );
      await click('dialog[open] .dialog-header [data-action=modal-cancel]');
      await p.locator('dialog[open][data-kind=list]').waitFor();
      await settled();
      await verifyClose();
      await click('main .tab[data-id=large_appliance]');
      await verifyOpen('item', 'main [data-action=open-item][data-id=refrigerator]');
      await verifyClose();
      await verifyOpen('manual', 'main [data-action=open-manual]');
      await verifyClose();
      await verifyOpen('section', 'main [data-flow-key=q-origin] [data-action=edit-section]');
      await verifyClose();
      await verifyOpen('section', 'main [data-flow-key=q-destination] [data-action=edit-section]');
      await verifyClose();
      await p.close();
      const q = await newPage('extras');
      await q.locator('main .compact-extra [data-action=edit-section]').click();
      await q.locator('dialog[open]').waitFor();
      await q.waitForFunction(() => !document.querySelector('dialog').dataset.motion);
      const hierarchy = await q.locator('dialog').evaluate((d) => {
        const css = (e) => getComputedStyle(e),
          n = (x) => parseFloat(x),
          r = (e) => e.getBoundingClientRect();
        const groups = [...d.querySelectorAll('.extra-location:not(.extra-note)')].map((g) => {
          const h = g.querySelector('h3'),
            b = g.querySelector('.extra-context-button');
          return {
            heading: n(css(h).fontSize),
            item: n(css(b).fontSize),
            headingWeight: n(css(h).fontWeight),
            itemWeight: n(css(b).fontWeight),
            headingColor: css(h).color,
            itemX: r(b.querySelector('.extra-option-label')).x,
            headerX: r(h).x,
            rowHeight: r(b).height,
          };
        });
        const note = d.querySelector('.extra-note'),
          sc = d.querySelector('.dialog-scroll');
        return {
          groups,
          noteTop: css(note).borderTopWidth,
          noteOptionTop: css(note.querySelector('.extra-option')).borderTopWidth,
          overflow: sc.scrollWidth > sc.clientWidth + 1,
          bottom: r(d).bottom,
          viewport: innerHeight,
        };
      });
      assert.ok(
        hierarchy.groups.every(
          (g) =>
            g.heading === 16 &&
            g.item === 14 &&
            g.headingWeight > g.itemWeight &&
            Math.abs(g.itemX - g.headerX - 14) < 1 &&
            g.rowHeight === 44,
        ),
        JSON.stringify(hierarchy),
      );
      assert.ok(
        hierarchy.noteTop === '1px' &&
          hierarchy.noteOptionTop === '0px' &&
          !hierarchy.overflow &&
          Math.abs(hierarchy.bottom - hierarchy.viewport) <= 2,
        JSON.stringify(hierarchy),
      );
      await q
        .locator('dialog[open]')
        .screenshot({ path: 'artifacts/v2939/' + name + '-' + width + '-collapsed.png' });
      await q.locator('dialog [data-id=destination_disposal]').click();
      await q.locator('#extra-destination_disposal').waitFor();
      await q
        .locator('dialog[open]')
        .screenshot({ path: 'artifacts/v2939/' + name + '-' + width + '-expanded.png' });
      assert.ok(
        await q
          .locator('dialog')
          .evaluate(
            (d) =>
              d.querySelector('.dialog-scroll').scrollWidth <=
              d.querySelector('.dialog-scroll').clientWidth + 1,
          ),
      );
      await q.close();
      console.log(
        'PASS',
        name,
        width,
        'actual sheet positions upward/downward; nested sheet; item/manual/address edits; extra hierarchy and separators',
      );
    }
  } finally {
    await browser.close();
  }
}
