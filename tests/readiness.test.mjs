import { chooseSelect } from './select-helper.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import * as D from '../public/domain.mjs';
import { fixture, item } from './fixture.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-readiness-'));
let server,
  url = process.env.DEMO_URL;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Error('server start timeout')), 15000);
    server.stdout.on('data', (b) => {
      const m = b.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', reject);
  });
}
const choose = async (p, path, value, scope = 'main') => {
  const l = p.locator(scope + ' [data-action="choose"][data-path="' + path + '"]');
  const i = await l.evaluateAll((a, v) => a.findIndex((el) => JSON.parse(el.dataset.value) === v), value);
  assert.ok(i >= 0, path);
  await l.nth(i).click();
};
const field = (p, k, scope = 'main') => p.locator(scope + ' [data-bind="' + k + '"]');
const view = (p, v) => p.waitForFunction((v) => location.hash === '#' + v, v);
const cta = (p, v) => p.locator('[data-action="confirm-card"][data-view="' + v + '"]');
const apply = (p) => p.locator('dialog [data-action="modal-apply"]');
const ready = async (l, expected, label) => {
  await l.waitFor();
  assert.equal(await l.isEnabled(), expected, label);
};
const close = async (p) => {
  await p.locator('dialog .dialog-header [data-action="modal-cancel"]').click();
  if (await p.locator('dialog [data-action="discard-modal"]').count())
    await p.locator('dialog [data-action="discard-modal"]').click();
  await p.locator('dialog[open]').waitFor({ state: 'hidden' });
};
const seed = (v, mutate = () => {}) => {
  const x = fixture();
  x.status = 'draft';
  x.uiFlowView = v;
  x.currentStep =
    { origin: 1, destination: 1, inventory: 3, boxes: 4, extras: 4, contact: 7, quote: 7, site: 7 }[v] || 0;
  mutate(x);
  return x;
};
async function withPage(browser, d, work) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }),
    p = await ctx.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  await p.route('**/api/applications', (r) => r.abort());
  // Keep readiness tests deterministic; actual Kakao integration is separately tested over HTTPS.
  await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
  if (d)
    await ctx.addInitScript((d) => {
      if (!localStorage.getItem('saalgu-demo-draft-v1'))
        localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d));
    }, d);
  try {
    await p.goto(url);
    await work(p);
    assert.deepEqual(errors, []);
    assert.equal(await p.locator('.error-list').count(), 0);
  } finally {
    await ctx.close();
  }
}
try {
  for (const [name, engine] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ]) {
    const browser = await engine.launch({
      headless: true,
      ...(name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      await withPage(browser, null, async (p) => {
        await choose(p, 'sizeBand', 'under10');
        await choose(p, 'moveType', 'general');
        await view(p, 'origin');
        await ready(cta(p, 'origin'), false, 'address required');
        await p.locator('main [data-action=example-addresses]').click();
        await ready(cta(p, 'origin'), true, 'complete example');
        await field(p, 'origin.floor').fill('');
        await ready(cta(p, 'origin'), false, 'missing floor');
        await field(p, 'origin.floor').fill('0');
        await ready(cta(p, 'origin'), false, 'invalid 0 floor');
        await field(p, 'origin.floor').fill('201');
        await ready(cta(p, 'origin'), false, 'invalid 201 floor');
        await field(p, 'origin.floor').fill('3');
        await ready(cta(p, 'origin'), true, 'fixed floor');
        await chooseSelect(field(p, 'origin.floorKind'), 'basement');
        await ready(cta(p, 'origin'), false, 'half floor pending');
        await choose(p, 'origin.floorHalf', false);
        await ready(cta(p, 'origin'), true, 'half floor resolved');
        await chooseSelect(field(p, 'origin.floorKind'), 'ground');
        await choose(p, 'origin.method', 'ladder');
        await chooseSelect(field(p, 'origin.floorKind'), 'basement');
        await choose(p, 'origin.floorHalf', false);
        await ready(cta(p, 'origin'), false, 'method reset when invalidated');
        await choose(p, 'origin.method', 'stairs');
        await ready(cta(p, 'origin'), true, 'method completed');
        await cta(p, 'origin').click();
        await view(p, 'destination');
        await ready(cta(p, 'destination'), false, 'destination independent');
        await p.locator('main [data-action=edit-section][data-location=origin]').click();
        await ready(apply(p), true, 'valid prior origin edit');
        await field(p, 'origin.floor', 'dialog').fill('');
        await ready(apply(p), false, 'edit invalid');
        await field(p, 'origin.floor', 'dialog').fill('2');
        await choose(p, 'origin.floorHalf', true, 'dialog');
        await ready(apply(p), true, 'edit corrected');
        await apply(p).click();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        await ready(cta(p, 'destination'), false, 'still independent');
        await p.locator('main [data-action=example-addresses]').click();
        await cta(p, 'destination').click();
        await view(p, 'route-review');
        await cta(p, 'route-review').click();
        await view(p, 'inventory');
        await ready(cta(p, 'inventory'), true, 'empty inventory allowed for box-only flow');
        await p.locator('main [data-action=open-item][data-id=refrigerator]').click();
        await ready(apply(p), false, 'variant missing');
        await chooseSelect(field(p, 'rows.0.variantId', 'dialog'), 'side_by_side');
        await ready(apply(p), false, 'spec missing');
        await choose(p, 'rows.0.spec', '4도어', 'dialog');
        await ready(apply(p), true, 'complete item');
        await field(p, 'rows.0.quantity', 'dialog').fill('0');
        await ready(apply(p), false, 'quantity invalid');
        await field(p, 'rows.0.quantity', 'dialog').fill('2');
        await ready(apply(p), true, 'quantity fixed');
        await p.locator('dialog [data-action=add-editor-row]').click();
        await ready(apply(p), false, 'second row incomplete');
        await p.locator('dialog [data-action=remove-editor-row]').first().click();
        await ready(apply(p), true, 'removed incomplete row');
        await apply(p).click();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        await p.locator('main [data-action=open-manual]').click();
        await ready(apply(p), false, 'manual blank');
        await field(p, 'row.name', 'dialog').fill('테스트 책장');
        await choose(p, 'row.unknown', false, 'dialog');
        await ready(apply(p), false, 'dimensions missing');
        for (const k of ['width', 'depth', 'height']) await field(p, 'row.' + k, 'dialog').fill('40');
        await ready(apply(p), false, 'people missing');
        await choose(p, 'row.carryPeople', 2, 'dialog');
        await ready(apply(p), true, 'manual complete');
        await close(p);
        await p.locator('main [data-action=open-direct]').click();
        const parse = p.locator('dialog [data-action=parse-direct]');
        await ready(parse, false, 'empty direct');
        await field(p, 'text', 'dialog').fill(Array(31).fill('의자').join(','));
        await ready(parse, false, 'too many direct entries');
        await field(p, 'text', 'dialog').fill('스쿼트랙 1개');
        await ready(parse, true, 'direct content');
        await parse.click();
        await ready(apply(p), false, 'candidate unknown dimensions not decided');
        await choose(p, 'candidates.0.row.unknown', true, 'dialog');
        await ready(apply(p), true, 'candidate complete');
        await close(p);
      });
      await withPage(
        browser,
        seed('boxes', (x) => {
          x.items = [];
          x.boxCount = null;
          for (const k of D.categories) x.categoryAnswers[k] = 'none';
        }),
        async (p) => {
          await view(p, 'boxes');
          await ready(cta(p, 'boxes'), false, 'unanswered boxes');
          await field(p, 'boxCount').fill('0');
          await ready(cta(p, 'boxes'), false, 'empty move');
          assert.equal(
            await p.locator('main [data-path=boxCount][data-action=choose][data-value="0"]').isEnabled(),
            false,
          );
          await field(p, 'boxCount').fill('2');
          await ready(cta(p, 'boxes'), true, 'box-only allowed');
          await cta(p, 'boxes').click();
          await view(p, 'extras');
          await p.locator('main .compact-extra [data-action=edit-section]').click();
          await p.locator('dialog [data-action=extra-tab][data-id=destination_move_in]').click();
          const add = p.locator('dialog [data-action=extra-add][data-kind=destination_move_in]');
          await ready(add, false, 'extra name missing');
          await p.locator('dialog #extra-destination_move_in').fill('테스트 물품');
          await ready(add, true, 'extra ready');
          await ready(apply(p), false, 'uncommitted field');
          await p.locator('dialog #extra-qty-destination_move_in').fill('0');
          await ready(add, false, 'invalid extra quantity');
          await p.locator('dialog #extra-qty-destination_move_in').fill('2');
          await ready(add, true, 'extra quantity fixed');
          await add.click();
          await ready(apply(p), true, 'extra committed');
          await apply(p).click();
          await p.locator('dialog[open]').waitFor({ state: 'hidden' });
          await view(p, 'pickup');
        },
      );
      await withPage(
        browser,
        seed('contact', (x) => {
          x.contactSame = null;
        }),
        async (p) => {
          await view(p, 'contact');
          assert.equal(await p.locator('main [data-bind^="applicant."]').count(), 0);
          await p.locator('main [data-path=contactSame][data-value=false]').click();
          await view(p, 'site');
          await ready(cta(p, 'site'), false, 'other contact incomplete');
          await field(p, 'siteContact.name').fill('테스트 담당자');
          await field(p, 'siteContact.phone').fill('010-12');
          await ready(cta(p, 'site'), false, 'invalid phone');
          await field(p, 'siteContact.phone').fill('010-0000-0001');
          await ready(cta(p, 'site'), true, 'valid phone');
          await cta(p, 'site').click();
          await view(p, 'quote');
        },
      );
      await withPage(
        browser,
        seed('origin', (x) => {
          D.setMove(x, 'transport');
          x.origin = D.blank().origin;
        }),
        async (p) => {
          await view(p, 'origin');
          await ready(cta(p, 'origin'), false, 'transport address still required');
          await p.locator('main [data-action=example-addresses]').click();
          assert.equal(await field(p, 'origin.floor').count(), 0);
          await ready(cta(p, 'origin'), true, 'transport no hidden required floor');
        },
      );
      console.log(
        'PASS',
        name,
        'address/floor/basement/method; partial edit; item rows/spec/qty; manual/direct; box-only; extra; contact/final; transport',
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  if (server) {
    server.kill('SIGTERM');
    await once(server, 'exit').catch(() => {});
  }
  await rm(tmp, { recursive: true, force: true });
}
