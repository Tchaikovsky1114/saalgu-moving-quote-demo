import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import { localServer } from './local-server.mjs';
const { base, close, admin } = await localServer();
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
    try {
      for (const width of [320, 390, 430]) {
        const page = await browser.newPage({
          viewport: { width, height: 760 },
          isMobile: true,
          hasTouch: true,
        });
        page.setDefaultTimeout(6000);
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.route('**/*', (route) =>
          new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
        );
        const fit = async () =>
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.goto(base);
        await fit();
        await page.locator('header a.archive-link').tap();
        await page.getByText('아직 접수한 견적이 없습니다.').waitFor();
        const draft = {
          ...fixture(),
          status: 'draft',
          currentStep: 7,
          uiFlowView: 'quote',
          uiRouteReviewPending: false,
        };
        await page.evaluate((x) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(x)), draft);
        await page.goto(base + '/#quote');
        const saved = page.waitForResponse((response) => response.url() === base + '/api/applications');
        await page.locator('main [data-action=submit-quote]').tap();
        assert.equal((await saved).status(), 201);
        const id = await page.locator('.receipt-id').innerText();
        await page.locator('.receipt-link').tap();
        await page.getByText(id).waitFor();
        await page.locator('summary').tap();
        await page.getByText('잔짐 박스').waitFor();
        await fit();
        await page.locator('#access').tap();
        await page.locator('#token').fill(admin);
        await page.locator('form button').tap();
        await page.getByText(id).waitFor();
        assert.equal(await page.locator('#token').inputValue(), '');
        await page.locator('#access').tap();
        await page.getByText(id).waitFor();
        assert.equal(await page.locator('details').count(), 1);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(engine.name(), width, 'archive OK');
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await close();
}
