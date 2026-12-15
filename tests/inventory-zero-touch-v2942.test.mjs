import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import * as D from '../public/domain.mjs';
import { readFile } from 'node:fs/promises';
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'));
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
      const p = await browser.newPage({
        viewport: { width, height: 701 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'no-preference',
      });
      p.setDefaultTimeout(6000);
      const errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      await p.route('**/api/applications', (r) => r.abort());
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 3,
        uiFlowView: 'inventory',
        uiRouteReviewPending: false,
        items: [],
        categoryAnswers: { large_appliance: 'none', small_appliance: 'unanswered', furniture: 'unanswered' },
        omissions: {},
      });
      await p.addInitScript((s) => {
        if (!localStorage.getItem('saalgu-demo-draft-v1'))
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
        window.__touch = [];
        for (const type of ['pointerdown', 'pointerup', 'click'])
          document.addEventListener(
            type,
            (e) => {
              const b = e.target?.closest?.('[data-action]');
              window.__touch.push({
                type,
                action: b?.dataset.action,
                id: b?.dataset.id,
                delta: b?.dataset.delta,
                disabled: b?.disabled,
                tag: e.target?.tagName,
                dialog: document.querySelector('dialog')?.open,
              });
            },
            true,
          );
      }, seed);
      await p.goto(url + '#inventory');
      await p.locator('main[data-view=inventory]').waitFor();
      const tap = async (l) => {
        await l.scrollIntoViewIfNeeded();
        const g = await l.evaluate((el) => {
          const r = el.getBoundingClientRect(),
            x = r.x + r.width / 2,
            y = r.y + r.height / 2,
            hit = document.elementFromPoint(x, y);
          return {
            x,
            y,
            hit: hit?.closest('[data-action]')?.dataset.action,
            id: hit?.closest('[data-action]')?.dataset.id,
            delta: hit?.closest('[data-action]')?.dataset.delta,
            own: el.contains(hit),
            disabled: el.disabled,
          };
        });
        assert.ok(g.own && !g.disabled, JSON.stringify(g));
        await p.touchscreen.tap(g.x, g.y);
      };
      const tab = (id) => p.locator('main [data-action=tab][data-id=' + id + ']');
      const q = (id) => p.locator('main .quantity-only[data-base-id=' + id + ']');
      const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
      await tap(tab('small_appliance'));
      for (const id of ['microwave', 'gas_range', 'induction']) {
        await tap(q(id).locator('[data-delta="1"]'));
        assert.equal(await q(id).locator('output').innerText(), '1');
        await tap(q(id).locator('[data-delta="-1"]'));
        assert.equal(await q(id).locator('output').innerText(), '0');
        assert.ok(!(await state()).items.some((i) => i.baseId === id));
        assert.ok(await q(id).locator('[data-delta="-1"]').isDisabled());
        await tap(q(id).locator('[data-delta="1"]'));
      }
      await tap(tab('furniture'));
      assert.equal(await tab('furniture').getAttribute('aria-pressed'), 'true');
      for (const b of catalog.items.filter((b) => b.category === 'furniture')) {
        const row = p.locator('main [data-action=open-item][data-id=' + b.id + ']');
        if ((await row.count()) === 0) continue;
        await tap(row);
        const sheet = p.locator('dialog[open][data-kind=item]');
        await sheet.waitFor();
        await p.waitForFunction(() => !document.querySelector('dialog').dataset.motion);
        assert.match(await sheet.locator('#dialog-title').innerText(), new RegExp(b.label));
        await tap(sheet.locator('.dialog-header [data-action=modal-cancel]').first());
        await sheet.waitFor({ state: 'hidden' });
      }
      await tap(tab('small_appliance'));
      for (const id of ['microwave', 'gas_range', 'induction']) {
        await tap(q(id).locator('[data-delta="-1"]'));
        assert.equal(await q(id).locator('output').innerText(), '0');
      }
      assert.equal((await state()).categoryAnswers.small_appliance, 'unanswered');
      assert.deepEqual(errs, []);
      console.log(
        'PASS',
        name,
        width,
        'actual coordinate taps: 1→0, all furniture editors, rapid return, 0 removes draft row',
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
