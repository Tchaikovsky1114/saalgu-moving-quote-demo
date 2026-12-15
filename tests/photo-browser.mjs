import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import { localServer } from './local-server.mjs';

const storageKey = 'saalgu-demo-draft-v1';
const title = '접이식 건조대';
const { base, close } = await localServer();

async function mobilePage(browser, errors) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(9000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === base || ['blob:', 'data:'].includes(url.protocol)
      ? route.continue()
      : route.abort();
  });
  return page;
}

// Generate the image in memory; no camera, network or local photo library needed.
async function png(page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#efeae3';
    ctx.fillRect(0, 0, 480, 320);
    ctx.fillStyle = '#274959';
    ctx.fillRect(80, 60, 320, 200);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

async function imageReady(page, selector) {
  await page.locator(selector).waitFor({ state: 'visible' });
  await page.waitForFunction((s) => {
    const image = document.querySelector(s);
    return image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0;
  }, selector);
}

async function openDraft(page, draft, view, step) {
  // Navigate off the form before replacing the draft so its pagehide flush cannot overwrite it.
  await page.goto(base + '/archive');
  await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: storageKey,
    value: { ...draft, status: 'draft', currentStep: step, uiFlowView: view, uiRouteReviewPending: false },
  });
  await page.goto(base + '/#' + view);
  await page.locator('main[data-view="' + view + '"]').waitFor();
}

async function checkPhotos(browser) {
  const errors = [];
  const page = await mobilePage(browser, errors);
  const draft = fixture();
  await openDraft(page, draft, 'inventory', 3);
  await page.locator('main [data-action="open-manual"]').tap();
  const sheet = page.locator('#dialog[open]');
  await sheet.locator('[data-bind="row.name"]').fill(title);
  await sheet.locator('[data-path="row.unknown"][data-value="true"]').tap();

  const camera = sheet.locator('#photo-camera');
  const library = sheet.locator('#photo-library');
  for (const input of [camera, library]) assert.equal(await input.getAttribute('accept'), 'image/*');
  assert.equal(await camera.getAttribute('capture'), 'environment');
  assert.equal(await library.getAttribute('capture'), null);
  const sample = await png(page);
  const preview = '#dialog[open] #photo-preview img[src]';
  await camera.setInputFiles(sample);
  await imageReady(page, preview);
  await sheet.locator('#photo-remove').tap();
  await page.locator(preview).waitFor({ state: 'hidden' });
  await library.setInputFiles(sample);
  await imageReady(page, preview);
  assert.equal((await sheet.locator('#photo-error').allTextContents()).join('').trim(), '');
  await sheet.locator('[data-action=modal-apply]').tap();
  await sheet.waitFor({ state: 'hidden' });
  const photoItem = await page.waitForFunction(
    ({ key, name }) =>
      JSON.parse(localStorage.getItem(key))?.items?.find((i) => i.displayName === name && i.photoId),
    { key: storageKey, name: title },
  );
  const item = await photoItem.jsonValue();
  assert.ok(item.photoId);

  await page.reload();
  await page.locator('main .manual-item-row').filter({ hasText: title }).tap();
  await imageReady(page, preview);
  assert.equal(
    await page.evaluate(
      ({ key, id }) => JSON.parse(localStorage.getItem(key)).items.find((i) => i.id === id).photoId,
      { key: storageKey, id: item.id },
    ),
    item.photoId,
  );

  await openDraft(page, { ...draft, items: [...draft.items, item] }, 'quote', 7);
  const saved = page.waitForResponse((r) => r.url() === base + '/api/applications');
  await page.locator('main [data-action=submit-quote]').tap();
  const responseSaved = await saved;
  assert.equal(
    responseSaved.status(),
    201,
    responseSaved.status() === 201 ? undefined : await responseSaved.text(),
  );
  const id = (await page.locator('.receipt-id').innerText()).trim();
  const suffix = id.slice(-4);
  await page.locator('.receipt-link').tap();
  const receipt = page.locator('details').filter({ hasText: suffix }).first();
  const imageResponse = page.waitForResponse((r) =>
    new URL(r.url()).pathname.endsWith('/photos/' + item.photoId),
  );
  await receipt.locator('summary').tap();
  await receipt.locator('.archive-photo').first().tap();
  const image = await imageResponse;
  assert.equal(image.status(), 200);
  assert.match(image.headers()['content-type'], /^image\/jpeg/);
  await imageReady(page, 'dialog[open] img[src]');
  await page.locator('#photo-close').tap();
  await page.locator('dialog[open]').waitFor({ state: 'hidden' });

  const guest = await mobilePage(browser, errors);
  await guest.goto(base + '/archive');
  const guestReceipt = guest.locator('details').filter({ hasText: suffix }).first();
  await guestReceipt.locator('summary').tap();
  await imageReady(guest, 'details[open] .archive-photo img');
  await guestReceipt.locator('.archive-photo').first().tap();
  await imageReady(guest, 'dialog[open] img[src]');
  await guest.locator('#photo-close').tap();
  await guest.goto(base + '/archive?search=' + suffix);
  await imageReady(guest, 'details[open] .archive-photo img');
  const response = await guest.request.get(base + '/api/archive?search=' + suffix);
  assert.equal(response.status(), 200);
  const publicData = await response.text();
  const publicPhoto = JSON.parse(publicData).entries[0].items.find((i) => i.photoUrl);
  assert.ok(publicPhoto);
  assert.ok(!publicData.includes(id));
  assert.ok(!publicData.includes('owner_hash'));
  assert.ok(!publicData.includes(draft.origin.label));
  const jpeg = await guest.request.get(base + publicPhoto.photoUrl);
  assert.equal(jpeg.status(), 200);
  assert.deepEqual(await jpeg.body(), await image.body());
  assert.equal(
    (
      await guest.request.get(base + publicPhoto.photoUrl.replace(/archive\/[0-9]+\//, 'archive/0/'))
    ).status(),
    404,
  );
  assert.ok(!publicData.includes(title));
  assert.ok(!publicData.includes('data:image/'));
  assert.deepEqual(errors, []);
  await guest.close();
  await page.close();
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
    try {
      await checkPhotos(browser);
      console.log(engine.name(), 'photo input, removal, reload, public photos and private fields OK');
    } finally {
      await browser.close();
    }
  }
} finally {
  await close();
}
