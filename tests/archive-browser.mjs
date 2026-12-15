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
          const context = await browser.newContext({
            viewport: { width, height: 760 },
            isMobile: true,
            hasTouch: true,
          });
          const page = await context.newPage();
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
        const manualName = '접이식 건조대';
        const hasManualItem = width !== 320;
        if (hasManualItem)
          draft.items.push({
            id: 'manual-no-photo',
            source: 'manual',
            category: 'other',
            displayName: manualName,
            quantity: 1,
            operations: [],
            handling: 'move',
            specification: { state: 'unknown' },
          });
        await page.evaluate((x) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(x)), draft);
        if (width === 320) {
          await page.route('**/catalog.json', (route) => route.fulfill({ status: 503 }), { times: 1 });
        }
        await page.goto(base + '/#quote', { waitUntil: 'commit' });
        if (width === 320) {
          await page.getByRole('button', { name: '다시 시도' }).tap();
        }
        await page.locator('main [data-action=submit-quote]').waitFor();
        // Another tab can start a new draft or revise this one before the receipt arrives.
        const other = width === 320 ? null : await page.context().newPage();
        if (other) {
          await other.goto(base + '/archive');
          await other.evaluate((next) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(next)), {
            ...draft,
            id: width === 390 ? crypto.randomUUID() : draft.id,
            revision: width === 390 ? 0 : draft.revision + 1,
            note: '다른 탭에서 수정한 내용',
          });
        }
        const saved = page.waitForResponse((response) => response.url() === base + '/api/applications');
        await page.locator('main [data-action=submit-quote]').tap();
        assert.equal((await saved).status(), 201);
        const id = (await page.locator('.receipt-id').innerText()).trim();
        const remaining = await page.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
        if (other) {
          assert.equal(remaining?.note, '다른 탭에서 수정한 내용');
          await other.close();
        } else assert.equal(remaining, null);
        const suffix = id.slice(-4);
        await page.locator('.receipt-link').tap();
        await page.locator('summary').filter({ hasText: suffix }).first().waitFor();
        const own = page.locator('details').filter({ hasText: id }).first();
        await own.locator('summary').waitFor();
        if (!(await own.evaluate((el) => el.open))) await own.locator('summary').tap();
        assert.equal(
          (await own.innerText()).includes(manualName),
          hasManualItem,
          'No-photo item must retain its name on the submitting browser',
        );
        await page.context().close();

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
        assert.ok(!text.includes(id) && !text.includes(draft.origin.label) && !text.includes(manualName));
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
        await archive.waitForFunction(
          (count) => document.querySelectorAll('details').length === count,
          hasManualItem ? 1 : 0,
        );
        assert.deepEqual(errors, []);
        await archive.context().close();
        console.log(engine.name(), width, 'archive OK');
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await close();
}
