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
        const errors = [];
        async function newPage() {
          const page = await browser.newPage({
            viewport: { width, height: 760 },
            isMobile: true,
            hasTouch: true,
          });
          page.setDefaultTimeout(6000);
          page.on('pageerror', (e) => errors.push(e.message));
          await page.route('**/*', (route) =>
            new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
          );
          return page;
        }
        const fit = async (page) =>
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const page = await newPage();
        await page.goto(base);
        await fit(page);
        await page.locator('header a.archive-link').tap();
        await page.locator('#search').waitFor();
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
        const id = (await page.locator('.receipt-id').innerText()).trim();
        const suffix = id.slice(-4);
        await page.locator('.receipt-link').tap();
        await page.locator('summary').filter({ hasText: suffix }).first().waitFor();
        await page.close();

        // A fresh context must see the saved DB entry without the first browser's storage.
        const archive = await newPage();
        await archive.goto(base + '/archive');
        const row = archive.locator('details').filter({ hasText: suffix }).first();
        await row.waitFor();
        const searched = archive.waitForResponse(
          (r) => new URL(r.url()).searchParams.get('search') === suffix,
        );
        await archive.locator('#search').fill(suffix);
        assert.equal((await searched).status(), 200);
        await row.locator('summary').tap();
        await archive.locator('details[open]').first().waitFor();
        const text = await archive.locator('body').innerText();
        assert.ok(!text.includes(id) && !text.includes(draft.origin.label));
        await fit(archive);
        await archive.locator('#access').tap();
        await archive.locator('#login').waitFor();
        await archive.locator('#token').fill(admin);
        await archive.locator('#login button[type=submit]').first().tap();
        await archive.locator('summary').filter({ hasText: id }).first().waitFor();
        await fit(archive);
        await archive.locator('#access').tap();
        await archive
          .locator('summary')
          .filter({ hasText: 'SG-••••••••-' + suffix })
          .first()
          .waitFor();
        assert.ok(!(await archive.locator('body').innerText()).includes(id));
        const filtered = archive.waitForResponse((r) => new URL(r.url()).searchParams.get('review') === '1');
        await archive.locator('#review').check();
        assert.equal((await filtered).status(), 200);
        await archive.locator('#count b').waitFor();
        assert.equal(await archive.locator('details').count(), 0);
        assert.deepEqual(errors, []);
        await archive.close();
        console.log(engine.name(), width, 'archive OK');
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await close();
}
