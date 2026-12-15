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
    for (const width of [320, 399, 430]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 701 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
      });
      const page = await ctx.newPage();
      await page.route('**/api/applications', (r) => r.abort());
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 2,
        uiFlowView: 'inventory',
        uiRouteReviewPending: false,
        items: [],
        categoryAnswers: {
          large_appliance: 'unanswered',
          small_appliance: 'unanswered',
          furniture: 'unanswered',
        },
        omissions: {},
      });
      await ctx.addInitScript((seed) => {
        if (!localStorage.getItem('saalgu-demo-draft-v1'))
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(seed));
      }, seed);
      await page.goto(url + '#inventory');
      await page.locator('.catalog-controls .tab').first().waitFor();
      const tabs = page.locator('.catalog-controls .tab');
      const aligned = async () => {
        const measures = await tabs.evaluateAll((els) =>
          els.map((el) => {
            const b = el.getBoundingClientRect(),
              t = el.firstElementChild.getBoundingClientRect(),
              c = el.querySelector('.category-tab-check')?.getBoundingClientRect();
            return {
              centerError: Math.abs(b.x + b.width / 2 - t.x - t.width / 2),
              overlap: c ? Math.max(0, t.right - c.left) : 0,
            };
          }),
        );
        assert.ok(
          measures.every((m) => m.centerError < 1 && m.overlap < 1),
          JSON.stringify(measures),
        );
      };
      await aligned();
      const cta = page.locator('main [data-view=inventory][data-action=confirm-card]');
      await page.locator('.other-inventory [data-action=open-manual]').tap();
      await page.locator('dialog [data-bind="row.name"]').fill('벤치프레스');
      await page.locator('dialog [data-action=choose][data-path="row.unknown"][data-value="true"]').tap();
      await page.locator('dialog [data-action=modal-apply]').tap();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.other-inventory .manual-item-row').count(), 1);
      assert.match(await page.locator('.other-inventory .manual-item-row').innerText(), /벤치프레스/);
      assert.equal(
        await page
          .locator('#catalog-results .manual-item-row,#catalog-results [data-action=open-manual]')
          .count(),
        0,
      );
      assert.equal(await cta.isDisabled(), true, 'manual item must not answer a category');
      for (const cat of ['large_appliance', 'small_appliance', 'furniture']) {
        assert.equal(await page.locator('.tab[data-id=' + cat + ']').getAttribute('aria-pressed'), 'true');
        assert.equal(
          await page
            .locator('#catalog-results .manual-item-row,#catalog-results [data-action=open-manual]')
            .count(),
          0,
        );
        assert.equal(await page.locator('.other-inventory .manual-item-row').count(), 1);
        const rows = page.locator('#catalog-results .catalog-row,.other-inventory .catalog-row');
        const dimensions = await rows.evaluateAll((els) =>
          els.map((e) => ({
            height: e.getBoundingClientRect().height,
            scroll: e.scrollHeight,
            client: e.clientHeight,
            name: e.innerText,
          })),
        );
        assert.ok(
          dimensions.every((m) => m.height >= 44 && m.height <= 46.1 && m.scroll <= m.client + 1),
          JSON.stringify(dimensions),
        );
        assert.equal(
          await page.locator('#catalog-results [data-action=open-item]:not(.selected) small').count(),
          0,
        );
        assert.doesNotMatch(
          await page.locator('#catalog-results').innerText(),
          /개 유형|세부 규격|규격 · 수량|수량 선택/,
        );
        if (cat === 'small_appliance') {
          const q = page.locator('[data-base-id=microwave]');
          await q.locator('[data-delta="1"]').tap();
          assert.equal(await q.locator('output').innerText(), '1');
          assert.equal(await cta.isDisabled(), false);
          await q.locator('[data-delta="-1"]').tap();
          assert.equal(await cta.isDisabled(), true);
        }
        const none = page.locator('.catalog-list > :last-child');
        assert.equal(await none.getAttribute('data-action'), 'category-none');
        assert.match(await none.innerText(), /없음.*없으면 꼭 체크해주세요/s);
        assert.equal(await none.getAttribute('aria-checked'), 'false');
        assert.equal(await page.locator('.inventory-pending,.catalog-heading,.quick-actions').count(), 0);
        assert.doesNotMatch(
          await page.locator('main').innerText(),
          /건너뛰기|이 분류 없음|선택 0개|가전 입력하기|가구 입력하기/,
        );
        assert.equal(
          await page.locator('main [data-view=inventory][data-action=confirm-card]').isDisabled(),
          true,
        );
        assert.equal(await none.getAttribute('aria-checked'), 'false', 'CTA must not silently answer none');
        await none.tap();
        assert.equal(await none.getAttribute('aria-checked'), 'true');
        assert.equal(await page.locator('.tab[data-id=' + cat + '] .category-tab-check').count(), 1);
        await aligned();
        assert.equal(await cta.isDisabled(), false);
        if (cat !== 'furniture') {
          assert.equal(await cta.innerText(), '다음');
          await cta.tap();
        } else {
          assert.equal(await cta.innerText(), '짐 입력 완료');
          await cta.tap();
          await page.waitForFunction(() => document.querySelector('main').dataset.view !== 'inventory');
        }
      }
      console.log(
        'PASS',
        name,
        width,
        'centered tabs; distinct manual section; explicit none; gated CTA; next tab navigation',
      );
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
