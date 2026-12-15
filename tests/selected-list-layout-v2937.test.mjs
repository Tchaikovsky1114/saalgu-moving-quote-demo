import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
import { fixture } from './fixture.mjs';
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'));
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
await mkdir('artifacts/v2937', { recursive: true });
for (const [name, engine] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'chromium' ? { channel: 'chrome' } : {}),
  });
  try {
    for (const width of [320, 399, 430]) {
      const seed = fixture();
      Object.assign(seed, {
        status: 'draft',
        currentStep: 3,
        uiFlowView: 'inventory',
        uiRouteReviewPending: false,
        categoryAnswers: { large_appliance: 'none', small_appliance: 'selected', furniture: 'none' },
        items: ['gas_range', 'microwave', 'induction', 'water_purifier'].map((id) => {
          const b = catalog.items.find((i) => i.id === id),
            v = b.variants[0];
          return {
            id,
            source: 'catalog',
            category: b.category,
            baseId: id,
            variantId: v.id,
            displayName: id === 'water_purifier' ? '정수기(스탠드형)' : b.label,
            quantity: 1,
            operations: [],
            handling: 'move',
            specification: v.specOptions.length
              ? { state: 'confirmed', value: v.specOptions[0] }
              : { state: 'not_applicable' },
          };
        }),
      });
      const p = await browser.newPage({
        viewport: { width, height: 701 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
      });
      p.setDefaultTimeout(12000);
      await p.route('**/api/applications', (r) => r.abort());
      await p.addInitScript((s) => {
        if (!localStorage.getItem('saalgu-demo-draft-v1'))
          localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(s));
      }, seed);
      await p.goto(url + '#inventory');
      await p.locator('main [data-action=open-list]').first().tap();
      const sheet = p.locator('dialog[open]'),
        rows = sheet.locator('.selected-row');
      await rows.first().waitFor();
      await p.waitForTimeout(300);
      assert.equal(await rows.count(), 4);
      assert.equal(await sheet.locator('.selected-pencil,.selected-list-heading').count(), 0);
      const measures = await sheet.evaluate((el) => {
        const r = (x) => x.getBoundingClientRect(),
          cy = (x) => x.y + x.height / 2;
        const a = [...el.querySelectorAll('.selected-row')].map((row) => {
          const e = r(row.querySelector('.selected-edit')),
            q = r(row.querySelector('.summary-stepper')),
            d = r(row.querySelector('.selected-delete')),
            n = r(row.querySelector('.selected-name')),
            i = r(row.querySelector('.selected-icon'));
          return {
            height: r(row).height,
            qtyWidth: q.width,
            qtyX: q.x,
            deleteX: d.x,
            centerDiff: Math.max(Math.abs(cy(e) - cy(q)), Math.abs(cy(d) - cy(q)), Math.abs(cy(i) - cy(q))),
            nameX: n.x,
            nameRight: n.right,
            qtyLeft: q.left,
            overflow: row.scrollWidth > row.clientWidth + 1,
          };
        });
        return {
          rows: a,
          scrollOverflow:
            el.querySelector('.dialog-scroll').scrollWidth >
            el.querySelector('.dialog-scroll').clientWidth + 1,
          header: r(el.querySelector('#dialog-title')).x,
          body: r(el.querySelector('.selected-list')).x,
          footer: r(el.querySelector('.dialog-footer .btn')).x,
        };
      });
      assert.ok(
        !measures.scrollOverflow &&
          Math.abs(measures.header - measures.body) <= 1 &&
          Math.abs(measures.footer - measures.body) <= 1,
        JSON.stringify(measures),
      );
      assert.ok(
        measures.rows.every(
          (r) =>
            r.height <= 50 &&
            r.qtyWidth <= 100 &&
            r.centerDiff <= 1 &&
            r.nameRight <= r.qtyLeft &&
            r.qtyX === measures.rows[0].qtyX &&
            r.deleteX === measures.rows[0].deleteX &&
            r.nameX === measures.rows[0].nameX &&
            !r.overflow,
        ),
        JSON.stringify(measures),
      );
      await sheet.screenshot({ path: 'artifacts/v2937/' + name + '-' + width + '.png' });
      const fixed = sheet.locator('.selected-row[data-item-id=microwave]');
      assert.equal(await fixed.locator('[data-action=edit-item]').count(), 0);
      await fixed.locator('[data-delta="1"]').tap();
      assert.equal(await fixed.locator('output').innerText(), '2개');
      await fixed.locator('[data-delta="-1"]').tap();
      assert.equal(await fixed.locator('output').innerText(), '1개');
      const detailed = sheet.locator('.selected-row[data-item-id=water_purifier]');
      assert.equal(await detailed.locator('.selected-edit-chevron').count(), 1);
      await detailed.locator('[data-action=edit-item]').tap();
      await p.locator('dialog[data-kind=item][open]').waitFor();
      await p.locator('dialog[data-kind=item][open] .dialog-header [data-action=modal-cancel]').first().tap();
      await p.locator('dialog[data-kind=list][open]').waitFor();
      console.log(
        'PASS',
        name,
        width,
        'four aligned rows, narrower controls, no pencil, qty and detail edit',
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
