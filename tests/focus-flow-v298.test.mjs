import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import { chooseSelect } from './select-helper.mjs';
const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const stub =
  "window.daum={Postcode:class{constructor(o){this.o=o}embed(host){let b=document.createElement('button');b.id='stub-address';b.textContent='서울시청';b.onclick=()=>this.o.oncomplete({roadAddress:'서울 중구 세종대로 110',address:'서울 중구 세종대로 110',buildingName:'서울시청',zonecode:'04524',buildingCode:'11111'});host.append(b)}}}";
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'Chromium' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const width of [320, 390]) {
      const d = fixture();
      d.status = 'draft';
      d.currentStep = 1;
      d.uiFlowView = 'origin';
      d.uiAddressSide = 'origin';
      for (const a of [d.origin, d.destination])
        Object.assign(a, { label: '', detail: '', roadAddress: '', floor: '', method: '', floorSource: '' });
      const c = await browser.newContext({
        viewport: { width, height: width === 320 ? 568 : 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'no-preference',
      });
      await c.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
      const p = await c.newPage();
      p.setDefaultTimeout(5000);
      await p.route('**/postcode.v2.js', (r) =>
        r.fulfill({ contentType: 'application/javascript', body: stub }),
      );
      const bind = (path, root = 'main') => p.locator(root + ' [data-bind="' + path + '"]');
      const choice = (path, value, root = 'main') =>
        p.locator(root + ' [data-action=choose][data-path="' + path + '"]').filter({ hasText: value });
      const focused = async (path) =>
        p.waitForFunction((path) => document.activeElement?.dataset.bind === path, path);
      const action = async (a) => p.waitForFunction((a) => document.activeElement?.dataset.action === a, a);
      const focusPath = async (path) =>
        p.waitForFunction((path) => document.activeElement?.dataset.path === path, path);
      try {
        await p.goto(base + '#origin');
        await p.locator('main [data-action=search-address][data-location=origin]').tap();
        await p.locator('#stub-address').tap();
        await p.locator('dialog[open]').waitFor({ state: 'hidden' });
        await focused('origin.detail');
        await bind('origin.detail').fill('103동 2504호');
        assert.equal(await bind('origin.floor').inputValue(), '25');
        await focused('origin.detail');
        await bind('origin.detail').press('Enter');
        await focusPath('origin.method');
        await choice('origin.method', '엘리베이터').tap();
        await action('confirm-card');
        await p.locator('main [data-view=origin][data-action=confirm-card]').tap();
        await p.waitForURL('**/#destination');
        await action('search-address');
        // Example address and actual result use the identical detail focus policy.
        await p.locator('main [data-action=example-addresses]').tap();
        await focused('destination.detail');
        console.log(
          'PASS',
          name,
          width,
          'address field -> search -> detail -> inferred floor skipped -> method -> save -> destination',
        );
        await c.close();
        const m = fixture();
        m.status = 'draft';
        m.currentStep = 3;
        m.uiFlowView = 'inventory';
        m.items = [];
        const ic = await browser.newContext({
          viewport: { width, height: width === 320 ? 568 : 844 },
          isMobile: true,
          hasTouch: true,
        });
        await ic.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), m);
        const ip = await ic.newPage();
        ip.setDefaultTimeout(5000);
        await ip.goto(base + '#inventory');
        const f = (path) => ip.waitForFunction((path) => document.activeElement?.dataset.bind === path, path);
        const cp = (path) =>
          ip.waitForFunction((path) => document.activeElement?.dataset.path === path, path);
        const field = (path) => ip.locator('dialog [data-bind="' + path + '"]');
        await ip.locator('main [data-action=open-manual]').tap();
        await f('row.name');
        await field('row.name').fill('스쿼트랙');
        await field('row.name').press('Enter');
        await cp('row.unknown');
        await ip.locator('dialog [data-path="row.unknown"][data-value=false]').tap();
        await f('row.width');
        for (const [path, v, next] of [
          ['width', '120', 'depth'],
          ['depth', '110', 'height'],
          ['height', '210', null],
        ]) {
          await field('row.' + path).fill(v);
          await field('row.' + path).press('Enter');
          if (next) await f('row.' + next);
        }
        await cp('row.carryPeople');
        await ip.locator('dialog [data-path="row.carryPeople"][data-value="2"]').tap();
        await ip.waitForFunction(() => document.activeElement?.dataset.action === 'modal-apply');
        assert.equal(await field('row.quantity').inputValue(), '1');
        await ip.locator('dialog [data-action=modal-apply]').tap();
        await ip.locator('dialog[open]').waitFor({ state: 'hidden' });
        await ip.locator('main [data-action=tab][data-id=furniture]').tap();
        await ip.locator('main [data-action=open-item][data-id=bed]').tap();
        await ip.locator('dialog[open]').waitFor();
        await chooseSelect(ip.locator('dialog [data-bind="rows.0.variantId"]'), 'standard_bed');
        await cp('rows.0.spec');
        console.log(
          'PASS',
          name,
          width,
          'manual dimensions, carry -> apply (default quantity), catalog variant -> spec',
        );
        await ic.close();
      } catch (e) {
        console.log('FAIL', name, width, String(e));
        console.log(
          await p
            .evaluate(() => ({
              view: location.hash,
              active: document.activeElement?.outerHTML?.slice(0, 250),
            }))
            .catch(() => null),
        );
        process.exitCode = 1;
      } finally {
        await c.close().catch(() => {});
      }
    }
  } finally {
    await browser.close();
  }
}
