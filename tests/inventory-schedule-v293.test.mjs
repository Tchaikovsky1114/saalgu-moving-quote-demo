import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as D from '../public/domain.mjs';
import { fixture } from './fixture.mjs';
import { chooseSelect } from './select-helper.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'saalgu-v293-')),
  out = 'artifacts/v293';
await mkdir(out, { recursive: true });
let server,
  url = process.env.DEMO_URL;
if (!url) {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: tmp, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  url = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Error('server start timeout')), 10000);
    server.stdout.on('data', (v) => {
      const m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve('http://127.0.0.1:' + m[1]);
      }
    });
    server.once('error', reject);
  });
}
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
const view = (p, v) =>
  p.waitForFunction((v) => document.querySelector('main').dataset.view === v && location.hash === '#' + v, v);
const settled = (p) =>
  p.waitForFunction(
    () =>
      !document.querySelector('main')?.hasAttribute('data-motion-pending') &&
      !document.querySelector('dialog')?.hasAttribute('data-motion') &&
      !document.querySelector('.editor-motion-ghost'),
  );
const click = (p, s) => p.locator(s).first().click();
const close = (p) => p.locator('dialog[open]').waitFor({ state: 'hidden' });
const confirm = (p, v) => p.locator('main [data-action=confirm-card][data-view="' + v + '"]');
const choose = async (p, path, v, scope = 'dialog') => {
  const l = p.locator(scope + ' [data-action=choose][data-path="' + path + '"]');
  const i = await l.evaluateAll((els, v) => els.findIndex((e) => JSON.parse(e.dataset.value) === v), v);
  assert.ok(i >= 0, path);
  await l.nth(i).click();
};
const baseSeed = () => {
  const d = fixture();
  d.status = 'draft';
  d.currentStep = 3;
  d.uiFlowView = 'inventory';
  d.items = [];
  d.categoryAnswers = Object.fromEntries(D.categories.map((c) => [c, 'unanswered']));
  d.omissions = {};
  d.boxCount = null;
  d.rideAlong = null;
  d.contactSame = null;
  d.schedule = { pickupDate: '', pickupTime: '', deliveryDate: '' };
  return d;
};
async function setup(b, seed, vp, reduced = 'no-preference') {
  const c = await b.newContext({ viewport: vp, reducedMotion: reduced }),
    p = await c.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(10000);
  await p.route('**/api/applications', (r) => r.abort());
  await p.route('**/api/map-config', (r) =>
    r.fulfill({ status: 200, body: '{"enabled":false}', contentType: 'application/json' }),
  );
  await c.addInitScript((d) => {
    if (!localStorage.getItem('saalgu-demo-draft-v1'))
      localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d));
  }, seed);
  await p.goto(url + '#' + seed.uiFlowView);
  await view(p, seed.uiFlowView);
  return { c, p, errors };
}
try {
  for (const [name, engine] of [
    ['Chromium', chromium],
    ['WebKit', webkit],
  ]) {
    const b = await engine.launch({
      headless: true,
      ...(name === 'Chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      for (const vp of process.env.CONTACT_ONLY
        ? []
        : [
            { width: 390, height: 844 },
            { width: 320, height: 568 },
          ]) {
        const { c, p, errors } = await setup(b, baseSeed(), vp);
        try {
          assert.equal(await p.locator('#catalog-search').count(), 0);
          await click(p, 'main [data-action=open-manual]');
          await settled(p);
          await p.locator('dialog [data-bind="row.name"]').fill('테스트 스쿼트랙');
          await choose(p, 'row.unknown', true);
          await p.locator('dialog [data-bind="row.quantity"]').fill('2');
          await click(p, 'dialog [data-action=modal-apply]');
          await close(p);
          await settled(p);
          let man = p.locator('main .manual-item-row');
          assert.equal(await man.count(), 1);
          assert.match(await man.innerText(), /테스트 스쿼트랙/);
          assert.match(await man.innerText(), /2개/);
          assert.ok(await man.isVisible());
          assert.equal((await state(p)).items[0].quantity, 2);
          await click(p, 'main [data-action=tab][data-id=furniture]');
          assert.equal(await man.count(), 1);
          const furniture = p.locator('main [data-action=open-item][data-id=chair]');
          await furniture.scrollIntoViewIfNeeded();
          await p.evaluate(() =>
            document.addEventListener('pointerdown', () => (window.__rowClickY = scrollY), {
              once: true,
              capture: true,
            }),
          );
          await furniture.click();
          const y = await p.evaluate(() => window.__rowClickY);
          await settled(p);
          await chooseSelect(p.locator('dialog [data-bind="rows.0.variantId"]'), 'chair_3');
          await click(p, 'dialog [data-action=modal-apply]');
          await close(p);
          const returnedY = await p.evaluate(() => scrollY);
          assert.ok(Math.abs(returnedY - y) <= 6, 'catalog scroll changed: ' + y + ' → ' + returnedY);
          assert.equal(await furniture.locator('.catalog-count').innerText(), '1');
          // Reopen, change quantity, cancel: visual target and data remain committed.
          await furniture.click();
          await settled(p);
          await p.locator('dialog [data-bind="rows.0.quantity"]').fill('4');
          await click(p, 'dialog .dialog-footer [data-action=modal-cancel]');
          await close(p);
          assert.equal(await furniture.locator('.catalog-count').innerText(), '1');
          assert.equal(await p.locator('.editor-motion-ghost').count(), 0);
          assert.equal(await p.locator('dialog[data-motion]').count(), 0);
          // Direct free-text input and the selected list continue to work without search.
          await click(p, 'main [data-action=open-direct]');
          await settled(p);
          await p.locator('dialog [data-bind=text]').fill('테스트 전자피아노 1개');
          await click(p, 'dialog [data-action=parse-direct]');
          await settled(p);
          await choose(p, 'candidates.0.row.unknown', true);
          await click(p, 'dialog [data-action=modal-apply]');
          await close(p);
          assert.equal(await p.locator('main .manual-item-row').count(), 2);
          await click(p, 'main .inventory-list-link');
          await settled(p);
          assert.equal(await p.locator('dialog .selected-row').count(), 3);
          await p
            .locator('dialog .selected-row')
            .filter({ hasText: '테스트 스쿼트랙' })
            .locator('[data-action=edit-item]')
            .click();
          await settled(p);
          await p.locator('dialog [data-bind="row.quantity"]').fill('3');
          await click(p, 'dialog [data-action=modal-apply]');
          await settled(p);
          assert.equal(await p.locator('dialog[data-kind=list]').count(), 1);
          assert.match(
            await p.locator('dialog .selected-row').filter({ hasText: '테스트 스쿼트랙' }).innerText(),
            /3개/,
          );
          await click(p, 'dialog .dialog-footer [data-action=modal-cancel]');
          await close(p);
          await confirm(p, 'inventory').click();
          await view(p, 'review');
          await settled(p);
          assert.equal(await p.locator('main .review-item-list .item-line').count(), 3);
          assert.equal(await confirm(p, 'review').isEnabled(), false);
          assert.equal((await state(p)).categoryAnswers.small_appliance, 'unanswered');
          await click(p, 'main [data-action=review-none][data-id=large_appliance]');
          assert.equal((await state(p)).categoryAnswers.small_appliance, 'unanswered');
          assert.equal(await confirm(p, 'review').isEnabled(), false);
          await click(p, 'main [data-action=review-none][data-id=small_appliance]');
          assert.equal(await confirm(p, 'review').isEnabled(), false);
          await click(p, 'main [data-action=omit][data-id=bed]');
          assert.equal(await view(p, 'review').then(() => true), true);
          assert.equal(await confirm(p, 'review').isEnabled(), true);
          assert.equal(await p.locator('main .review-item-list .item-line').count(), 3);
          await p.screenshot({ path: out + '/' + name + '-' + vp.width + '-review.png', fullPage: true });
          await confirm(p, 'review').click();
          await view(p, 'boxes');
          assert.equal((await state(p)).items.length, 3);
          assert.match(
            await p.locator('main .completed-inventory').innerText(),
            /테스트 스쿼트랙|테스트 전자피아노/,
          );
          assert.deepEqual(errors, []);
          console.log(
            name,
            vp.width,
            'PASS visible manual; direct; nested editor; cancel; explicit absence; review persists; completed preview',
          );
        } finally {
          await c.close();
        }
      }
      for (const priorRide of process.env.CONTACT_ONLY ? [] : [null, false]) {
        const d = fixture();
        d.status = 'draft';
        d.currentStep = 6;
        d.uiFlowView = 'pickup';
        d.schedule.pickupDate = '';
        d.schedule.pickupTime = '';
        d.rideAlong = priorRide;
        d.contactSame = null;
        const { c, p, errors } = await setup(b, d, { width: 390, height: 844 });
        try {
          await click(p, 'main [data-path="schedule.pickupDate"]:not([disabled])');
          await view(p, 'pickup-time');
          await settled(p);
          assert.equal(await p.locator('main .q-pickup-time').count(), 1);
          assert.equal(await p.locator('dialog[open]').count(), 0);
          assert.equal(await p.locator('main [data-action=time-hour]').count(), 15);
          await click(p, 'main [data-action=time-hour][data-id="09"]');
          assert.equal(await p.locator('main [data-action=time-minute]').count(), 6);
          const positions = await p.evaluate(() => ({
            minute: document.querySelector('.time-minute-panel').getBoundingClientRect().top,
            hour: document.querySelector('.time-selected-hour').getBoundingClientRect().top,
          }));
          assert.ok(positions.minute < positions.hour);
          await p.screenshot({ path: out + '/' + name + '-time.png', fullPage: true });
          await click(p, 'main [data-action=time-minute][data-id="30"]');
          await view(p, priorRide === null ? 'ride' : 'contact');
          if (priorRide === null) {
            await choose(p, 'rideAlong', false, 'main');
            await view(p, 'contact');
          } else assert.equal((await state(p)).rideAlong, false);
          assert.deepEqual(errors, []);
          console.log(
            name,
            'PASS date → time above → minute first →',
            priorRide === null ? 'ride then contact' : 'skip answered ride',
          );
        } finally {
          await c.close();
        }
      }
      for (const same of [true, false]) {
        const d = fixture();
        d.status = 'draft';
        d.uiFlowView = 'contact';
        d.currentStep = 7;
        d.contactSame = null;
        const { c, p, errors } = await setup(b, d, { width: 390, height: 844 });
        try {
          assert.equal(await p.locator('main [data-bind^="applicant."]').count(), 0);
          assert.equal(
            await p.locator('main [data-action=example-contact],main [data-bind=demoConsent]').count(),
            0,
          );
          assert.equal(await p.locator('main .q-applicant [aria-pressed=true]').count(), 0);
          assert.ok((await p.locator('.fixed-applicant').innerText()).includes(D.defaultApplicant.name));
          assert.ok((await p.locator('.fixed-applicant').innerText()).includes(D.defaultApplicant.phone));
          await p.screenshot({ path: out + '/' + name + '-contact.png' });
          await choose(p, 'contactSame', same, 'main');
          await view(p, same ? 'quote' : 'site');
          if (!same) {
            await settled(p);
            const f = p.locator('main .q-site [data-action=confirm-card]');
            assert.equal(await f.isEnabled(), false);
            await p.locator('main [data-bind="siteContact.name"]').fill('테스트 담당자');
            await p.locator('main [data-bind="siteContact.phone"]').fill('010-12');
            assert.equal(await f.isEnabled(), false);
            await p.locator('main [data-bind="siteContact.phone"]').fill('010-0000-1234');
            assert.equal(await f.isEnabled(), true);
            await f.click();
            await view(p, 'quote');
            await p.goBack();
            await view(p, 'site');
            assert.equal(
              await p.locator('main [data-bind="siteContact.name"]').inputValue(),
              '테스트 담당자',
            );
            await p.goForward();
            await view(p, 'quote');
          }
          assert.equal((await state(p)).contactSame, same);
          assert.deepEqual(errors, []);
          console.log(
            name,
            'PASS fixed applicant; explicit ' + (same ? 'same → quote' : 'other → upper input → saved quote'),
          );
        } finally {
          await c.close();
        }
      }
      {
        const d = fixture();
        d.status = 'draft';
        d.uiFlowView = 'quote';
        d.currentStep = 7;
        const { c, p, errors } = await setup(b, d, { width: 390, height: 844 });
        try {
          await p.locator('header [data-action=reset],.topbar [data-action=reset]').first().click();
          await settled(p);
          const box = await p.locator('dialog[open][data-kind=reset]').boundingBox();
          assert.ok(box && Math.abs(box.y + box.height / 2 - 844 / 2) < 20, 'reset dialog is not centered');
          await p.screenshot({ path: out + '/' + name + '-reset-confirm.png' });
          await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
          await close(p);
          await p.unroute('**/api/applications');
          let posts = 0;
          await p.route('**/api/applications', (r) => {
            posts++;
            return r.fulfill({ status: 201, json: { id: 'SG-TEST-01', savedAt: new Date().toISOString() } });
          });
          await p.locator('main [data-action=submit-quote]').click();
          await p.locator('.result-card').waitFor();
          assert.equal(posts, 1);
          assert.equal(await p.evaluate(() => localStorage.getItem('saalgu-demo-draft-v1')), null);
          await p.locator('header [data-action=reset]').click();
          await p.locator('dialog[open][data-kind=reset]').waitFor();
          await settled(p);
          assert.equal(await p.locator('dialog .reset-copy').count(), 0);
          await p.locator('dialog .dialog-footer [data-action=modal-cancel]').click();
          await close(p);
          await p.locator('.result-card').waitFor();
          await p.locator('main .result-card [data-action=reset]').click();
          await view(p, 'size');
          assert.equal(await p.locator('dialog[open]').count(), 0);
          const next = await state(p);
          assert.notEqual(next.id, d.id);
          assert.equal(next.contactSame, null);
          assert.deepEqual(next.applicant, D.defaultApplicant);
          assert.equal(next.items.length, 0);
          await p.locator('header [data-action=reset]').click();
          await p.locator('dialog[open][data-kind=reset]').waitFor();
          await settled(p);
          assert.equal(await p.locator('dialog .reset-copy').count(), 0);
          const emptyBox = await p.locator('dialog[open]').boundingBox();
          assert.ok(Math.abs(emptyBox.y + emptyBox.height / 2 - 844 / 2) < 20);
          await p.locator('dialog [data-action=reset-confirm]').click();
          await close(p);
          await view(p, 'size');
          assert.notEqual((await state(p)).id, next.id);
          assert.deepEqual(errors, []);
          console.log(name, 'PASS saved receipt → direct restart, no draft discard dialog');
        } finally {
          await c.close();
        }
      }
    } finally {
      await b.close();
    }
  }
} finally {
  if (server) server.kill('SIGTERM');
  await rm(tmp, { recursive: true, force: true });
}
