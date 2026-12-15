import { chooseSelect } from './select-helper.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { localServer } from './local-server.mjs';
const server = process.env.DEMO_URL ? null : await localServer();
const url = server?.base ?? process.env.DEMO_URL;
const write = Boolean(server);
const results = [];
const types = process.env.E2E_TYPES?.split(',') || [
  'general',
  'half_packing',
  'packing',
  'transport',
  'small_cargo',
  'storage',
];
const engines = process.env.BROWSER_ENGINE ? [process.env.BROWSER_ENGINE] : ['chromium', 'webkit'];
const out = process.env.ARTIFACT_DIR || 'artifacts/smoke';
await mkdir(out, { recursive: true });
const click = (p, s) => p.locator(s).first().click();
const step = async (p, n) => {
  await p.waitForFunction((n) => document.querySelector('main')?.dataset.stage === String(n), n);
  const phase = { 0: 0, 1: 0, 3: 1, 4: 1, 6: 2, 7: 3 }[n];
  assert.equal(await p.locator('main').getAttribute('data-phase'), String(phase));
  assert.equal(await p.locator('.step-count').innerText(), String(phase + 1).padStart(2, '0') + ' / 04');
};
const choose = async (p, path, val, scope = 'main') => {
  const l = p.locator(scope + ' [data-action="choose"][data-path="' + path + '"]');
  const i = await l.evaluateAll((els, v) => els.findIndex((e) => JSON.parse(e.dataset.value) === v), val);
  assert.ok(i >= 0, path + ' ' + JSON.stringify(val));
  await l.nth(i).click();
};
const next = async (p, n) => {
  await click(p, 'main [data-action="confirm-card"]');
  await step(p, n);
};
const draft = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
const bind = (p, k, v, scope = 'main') => p.locator(scope + ' [data-bind="' + k + '"]').fill(String(v));
const top = async (p, cls) => {
  const q = p.locator('main .question-card').first();
  await q.waitFor();
  assert.ok((await q.getAttribute('class')).includes(cls), cls);
  await p.waitForFunction(
    () =>
      !document.querySelector('main')?.hasAttribute('data-motion-pending') &&
      !document.querySelector('.flow-motion-ghost') &&
      !document
        .querySelector('main .question-card')
        ?.getAnimations()
        .some((a) => a.playState === 'running'),
  );
  const g = await q.evaluate((el) => ({
    top: el.getBoundingClientRect().top,
    header: document.querySelector('.topbar').getBoundingClientRect().bottom,
    footer: document.querySelector('#footer').hidden
      ? innerHeight
      : document.querySelector('#footer').getBoundingClientRect().top,
    y: scrollY,
  }));
  assert.ok(
    g.top >= g.header - 3 && g.top < g.footer && g.top <= g.header + 160,
    JSON.stringify({ cls, ...g }),
  );
};
const overflow = async (p) => {
  for (const [w, h] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [430, 932],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(80);
    const geom = await p.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      cta:
        !document.querySelector('#footer .btn') ||
        document.querySelector('#footer .btn').getBoundingClientRect().bottom <= innerHeight + 1,
    }));
    assert.ok(!geom.overflow && geom.cta, JSON.stringify({ w, h, ...geom }));
  }
  await p.setViewportSize({ width: 390, height: 844 });
};
const add = async (p, id, rows) => {
  await click(p, 'main [data-action="open-item"][data-id="' + id + '"]');
  await p.locator('dialog[open]').waitFor();
  for (let i = 0; i < rows.length; i++) {
    const [variant, spec, qty] = rows[i];
    if (i) {
      await click(p, 'dialog [data-action="add-editor-row"]');
      assert.equal(
        await p
          .locator('dialog .editor-line')
          .first()
          .locator('[data-bind="rows.' + i + '.quantity"]')
          .count(),
        1,
      );
    }
    const sel = p.locator('dialog [data-bind="rows.' + i + '.variantId"]');
    if (await sel.count()) await chooseSelect(sel, variant);
    if (spec) await choose(p, 'rows.' + i + '.spec', spec, 'dialog');
    await bind(p, 'rows.' + i + '.quantity', qty, 'dialog');
  }
  await click(p, 'dialog [data-action="modal-apply"]');
  await p.locator('dialog[open]').waitFor({ state: 'hidden' });
};
try {
  for (const engine of engines) {
    const browser =
      engine === 'webkit'
        ? await webkit.launch({ headless: true })
        : await chromium.launch({
            headless: true,
            channel: 'chrome',
          });
    try {
      for (const type of types) {
        const ctx = await browser.newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 1,
        });
        const p = await ctx.newPage(),
          errors = [];
        p.setDefaultTimeout(10000);
        p.on('pageerror', (e) => errors.push(String(e)));
        if (!write) await p.route('**/api/applications', (r) => r.abort());
        let stage = 'start';
        try {
          await p.goto(url, { waitUntil: 'domcontentloaded' });
          await step(p, 0);
          if (type === 'storage')
            await p.screenshot({ path: out + '/' + engine + '-start.png', animations: 'disabled' });
          await top(p, 'q-size');
          await choose(p, 'sizeBand', type === 'small_cargo' ? 'small_cargo' : 'under10');
          if (type !== 'small_cargo') {
            await top(p, 'q-move');
            assert.equal(await p.locator('main .q-size').count(), 0);
            await choose(p, 'moveType', type);
            if (type === 'storage') {
              await top(p, 'q-storage');
              await choose(p, 'storagePacking', 'packing');
            }
            if (type === 'packing' || type === 'storage') {
              await top(p, 'q-packer');
              await choose(p, 'dedicatedPacker', true);
            }
          }
          stage = 'origin';
          await step(p, 1);
          if (type === 'general') {
            await p.goBack();
            await p.waitForFunction(
              () => location.hash === '#move' && document.querySelector('main').dataset.view === 'move',
            );
            assert.equal((await draft(p)).moveType, 'general');
            await p.goForward();
            await p.waitForFunction(
              () => location.hash === '#origin' && document.querySelector('main').dataset.view === 'origin',
            );
          }
          if (type === 'storage') {
            await p.goBack();
            await p.waitForFunction(
              () => location.hash === '#packer' && document.querySelector('main').dataset.view === 'packer',
            );
            await choose(p, 'dedicatedPacker', true);
            await p.waitForFunction(() => location.hash === '#origin');
          }
          await top(p, 'q-origin');
          assert.equal(await p.locator('main [data-bind="destination.label"]').count(), 0);
          await click(p, 'main [data-action="example-addresses"]');
          if (type === 'general') {
            await p.locator('main .helper-details summary').click();
            await click(p, 'main [data-action="delta"][data-path="origin.helpers.male"][data-delta="1"]');
            assert.equal((await draft(p)).origin.helpers.male, 1);
          }
          if (type === 'general' || type === 'storage') await overflow(p);
          await next(p, 1);
          stage = 'destination';
          await top(p, 'q-destination');
          assert.equal(await p.locator('main [data-bind="origin.label"]').count(), 0);
          assert.ok((await p.locator('main .completed-question').first().innerText()).includes('서울시청'));
          if (type === 'general') {
            await click(p, 'main [data-action="edit-section"][data-location="origin"]');
            await bind(p, 'origin.floor', 4, 'dialog');
            await click(p, 'dialog [data-action="modal-apply"]');
            await p.locator('dialog[open]').waitFor({ state: 'hidden' });
            await p.waitForFunction(
              () => document.activeElement?.dataset.location === 'origin' && location.hash === '#destination',
            );
            assert.equal((await draft(p)).origin.floor, '4');
            await p.goBack();
            await p.waitForFunction(
              () => location.hash === '#origin' && document.querySelector('main').dataset.view === 'origin',
            );
            assert.equal(await p.locator('main [data-bind="origin.floor"]').inputValue(), '4');
            await p.goForward();
            await p.waitForFunction(
              () =>
                location.hash === '#destination' &&
                document.querySelector('main').dataset.view === 'destination',
            );
            await p.reload({ waitUntil: 'domcontentloaded' });
            await step(p, 1);
            await top(p, 'q-destination');
            assert.equal((await draft(p)).origin.helpers.male, 1);
          }
          await click(p, 'main [data-action="example-addresses"]');
          if (type === 'transport' || type === 'small_cargo')
            assert.equal(await p.locator('main [data-bind="destination.floor"]').count(), 0);
          if (type === 'storage') await p.screenshot({ path: out + '/' + engine + '-destination.png' });
          await next(p, 1);
          await p.waitForFunction(() => location.hash === '#route-review');
          await click(p, 'main .route-confirm-action [data-action=confirm-card][data-view=route-review]');
          await step(p, 3);
          stage = 'inventory';
          assert.equal(await p.locator('main [data-bind="applicant.name"]').count(), 0);
          await click(p, 'main [data-action=category-none][data-id=large_appliance]');
          await click(p, 'main [data-view=inventory][data-action=confirm-card]');
          await click(p, 'main [data-action=catalog-qty][data-id=microwave][data-delta="1"]');
          await click(p, 'main [data-view=inventory][data-action=confirm-card]');
          await add(p, 'chair', [
            ['chair_3', '', 2],
            ['chair_1', '', 1],
          ]);
          await click(p, 'main [data-action=omit][data-id=bed]');
          assert.equal((await draft(p)).items.filter((i) => i.baseId === 'chair').length, 2);
          await click(p, 'main [data-view=inventory][data-action=confirm-card]');
          await top(p, 'q-boxes');
          if (type === 'general') {
            await click(p, 'main [data-action="delta"][data-path="boxCount"][data-delta="1"]');
            await top(p, 'q-boxes');
            await click(p, 'main [data-action="delta"][data-path="boxCount"][data-delta="1"]');
            assert.equal((await draft(p)).boxCount, 2);
            await bind(p, 'boxCount', 15);
            await next(p, 4);
            assert.equal((await draft(p)).boxCount, 15);
          } else {
            await click(p, 'main [data-action=delta][data-path=boxCount][data-delta="1"]');
            await next(p, 4);
          }
          if (await p.locator('main .q-jobs').count()) await next(p, 4);
          await click(p, 'main [data-action=confirm-card][data-view=extras]');
          stage = 'schedule';
          await top(p, 'q-pickup');
          await click(p, 'main [data-path="schedule.pickupDate"]:not([disabled])');
          await top(p, 'q-pickup-time');
          await click(p, 'main [data-action=time-hour][data-id="09"]');
          await click(p, 'main [data-action=time-minute][data-id="30"]');
          await p.waitForFunction((v) => location.hash === '#' + v, type === 'storage' ? 'delivery' : 'ride');
          if (type === 'storage') {
            await top(p, 'q-delivery');
            assert.equal(await p.locator('main .q-pickup').count(), 0);
            await click(p, 'main [data-path="schedule.deliveryDate"]:not([disabled])');
            await click(p, 'main [data-action=time-hour][data-id="16"]');
            await click(p, 'main [data-action=time-minute][data-id="30"]');
            await click(p, 'main [data-action=confirm-card][data-view=schedule-review]');
            assert.ok((await draft(p)).schedule.deliveryDate > (await draft(p)).schedule.pickupDate);
          }
          await top(p, 'q-ride');
          assert.equal(await p.locator('main .cal-grid').count(), 0);
          await choose(p, 'rideAlong', false);
          if (type === 'storage') await p.screenshot({ path: out + '/' + engine + '-schedule.png' });
          await step(p, 7);
          stage = 'final';
          assert.equal(await p.locator('[data-action="next"]').count(), 0);
          if (type === 'general') {
            await p.goBack();
            await p.waitForFunction(
              () => location.hash === '#ride' && document.querySelector('main').dataset.view === 'ride',
            );
            assert.equal((await draft(p)).rideAlong, false);
            await p.goForward();
            await p.waitForFunction(
              () => location.hash === '#contact' && document.querySelector('main').dataset.view === 'contact',
            );
          }
          await p.locator('main .q-applicant').waitFor();
          assert.equal(await p.locator('main [data-bind^="applicant."]').count(), 0);
          if (type === 'general') {
            await choose(p, 'contactSame', false);
            await top(p, 'q-site');
            await bind(p, 'siteContact.name', '테스트 담당자');
            await bind(p, 'siteContact.phone', '010-0000-0001');
            await click(p, 'main [data-action=confirm-card][data-view=site]');
          } else await choose(p, 'contactSame', true);
          assert.equal(await p.locator('main [data-bind="demoConsent"]').count(), 0);
          await p.locator('main .q-applicant').waitFor({ state: 'hidden' });
          await p.locator('main .quote-card').waitFor();
          assert.ok((await p.locator('main').innerText()).includes('신청자와 현장 연락처'));
          if (type === 'general') {
            await p.goBack();
            await p.waitForFunction(
              () => location.hash === '#site' && document.querySelector('main').dataset.view === 'site',
            );
            assert.equal(
              await p.locator('main [data-bind="siteContact.name"]').inputValue(),
              '테스트 담당자',
            );
            await p.goForward();
            await p.waitForFunction(
              () => location.hash === '#quote' && document.querySelector('main').dataset.view === 'quote',
            );
          }

          if (type === 'general') {
            await overflow(p);
            await click(p, 'main [data-action="edit-section"][data-section="5"]');
            await click(p, 'dialog [data-action=extra-tab][data-id=note]');
            await bind(p, 'note', '취소 테스트', 'dialog');
            await click(p, 'dialog .dialog-header [data-action="modal-cancel"]');
            await click(p, 'dialog [data-action="discard-modal"]');
            await p.locator('dialog[open]').waitFor({ state: 'hidden' });
            assert.equal((await draft(p)).note, '');
          }
          let receipt = null;
          if (write) {
            const response = p.waitForResponse(
              (r) => r.url().endsWith('/api/applications') && r.request().method() === 'POST',
            );
            await click(p, 'main [data-action="submit-quote"]');
            const r = await response;
            const body = await r.json();
            assert.ok([200, 201].includes(r.status()), JSON.stringify(body));
            await p.locator('.receipt-id').waitFor();
            assert.equal(await p.locator('.receipt-id').innerText(), body.id);
            receipt = body.id;
          }
          assert.deepEqual(errors, []);
          results.push({ engine, type, pass: true, receipt });
          console.log('PASS', engine, type, write ? 'stored' : 'read-only');
        } catch (err) {
          results.push({ engine, type, pass: false, stage, error: String(err) });
          console.error(
            'FAIL',
            engine,
            type,
            stage,
            String(err),
            JSON.stringify(errors),
            await p
              .locator('main')
              .getAttribute('data-view')
              .catch(() => null),
            p.url(),
          );
          await p
            .screenshot({ path: out + '/fail-' + engine + '-' + type + '.png', fullPage: true })
            .catch(() => {});
          process.exitCode = 1;
        } finally {
          await ctx.close();
        }
      }
    } finally {
      await browser.close();
    }
  }
  await writeFile(out + '/results.json', JSON.stringify({ url, write, results }, null, 2));
  console.log(
    'RESULT',
    JSON.stringify({
      pass: results.filter((r) => r.pass).length,
      fail: results.filter((r) => !r.pass).length,
      write,
    }),
  );
} finally {
  await server?.close();
}
