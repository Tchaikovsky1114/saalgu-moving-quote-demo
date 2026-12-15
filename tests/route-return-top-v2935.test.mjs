import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
for (const [n, e] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const b = await e.launch({ headless: true, ...(n === 'chromium' ? { channel: 'chrome' } : {}) });
  try {
    const seed = fixture();
    Object.assign(seed, {
      status: 'draft',
      currentStep: 3,
      uiFlowView: 'inventory',
      uiRouteReviewPending: false,
    });
    seed.destination.method = 'elevator';
    const p = await b.newPage({ viewport: { width: 399, height: 701 }, isMobile: true, hasTouch: true });
    p.setDefaultTimeout(12000);
    await p.route('**/api/applications', (r) => r.abort());
    await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
    await p.addInitScript((s) => {
      if (!localStorage.getItem('saalgu-demo-draft-v1'))
        localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
    }, seed);
    await p.goto(url + '#inventory');
    await p.locator('.tab[data-id=furniture]').tap();
    const edit = p.locator('main [data-flow-key=q-origin] [data-action=edit-section]');
    await edit.scrollIntoViewIfNeeded();
    assert.ok((await p.evaluate(() => scrollY)) > 200);
    await edit.tap();
    await p.locator('dialog [data-action=example-addresses][data-location=origin]').tap();
    await p.locator('dialog [data-action=modal-apply]').tap();
    await p.waitForURL('**/#route-review');
    const cta = p.locator('main [data-action=confirm-card][data-view=route-review]');
    assert.match(await cta.innerText(), /짐 입력으로 돌아가기/);
    const route = await p.locator('main [data-flow-key=q-route]').elementHandle();
    await cta.tap();
    await p.waitForURL('**/#inventory');
    await p.waitForTimeout(650);
    assert.equal(await p.evaluate(() => scrollY), 0);
    assert.equal(await cta.count(), 0);
    const group = await route.evaluate((el) => {
      if (!el.isConnected) return null;
      const origin = el.previousElementSibling;
      const destination = el.nextElementSibling;
      const rect = el.getBoundingClientRect();
      return {
        above: origin?.dataset.flowKey,
        below: destination?.dataset.flowKey,
        topGap: rect.top - origin?.getBoundingClientRect().bottom,
        bottomGap: destination?.getBoundingClientRect().top - rect.bottom,
      };
    });
    assert.deepEqual(group, { above: 'q-origin', below: 'q-destination', topGap: 0, bottomGap: 0 });
    assert.equal(await p.locator('.tab[data-id=furniture]').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('main .catalog-row[data-id=chair].selected').count(), 1);
    console.log('PASS', n, 'address edit, route confirmation, inventory top and preserved tab/items');
  } finally {
    await b.close();
  }
}
