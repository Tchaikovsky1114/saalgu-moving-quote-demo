import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
const url = process.env.DEMO_URL || 'http://127.0.0.1:3000';
for (const [name, engine] of [
  ['Chromium', chromium],
  ['WebKit', webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(name === 'Chromium' ? { channel: 'chrome' } : {}),
  });
  try {
    const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        reducedMotion: 'reduce',
      }),
      p = await context.newPage();
    const d = fixture();
    d.status = 'draft';
    d.currentStep = 6;
    d.uiFlowView = 'pickup';
    d.uiRouteReviewPending = false;
    Object.assign(d.origin, {
      label: '서울시청 · 서울 중구 세종대로 110',
      roadAddress: '서울 중구 세종대로 110',
      detail: '101동 1203호',
    });
    Object.assign(d.destination, {
      label: '송파구청 · 서울 송파구 올림픽로 326',
      roadAddress: '서울 송파구 올림픽로 326',
      detail: '103동 504호',
    });
    await context.addInitScript((d) => localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d)), d);
    await p.route('**/api/map-config', (r) => r.fulfill({ json: { enabled: false } }));
    await p.goto(url + '#pickup');
    await p.waitForFunction(() => document.querySelector('main')?.dataset.view === 'pickup');
    assert.equal(await p.locator('#footer').isHidden(), true);
    assert.equal(await p.locator('.aside-price').isVisible(), true);
    await p.setViewportSize({ width: 390, height: 844 });
    assert.equal(await p.locator('#footer').isHidden(), true);
    assert.equal(await p.locator('.aside-price').isVisible(), false);
    await p.setViewportSize({ width: 1280, height: 800 });
    assert.equal(await p.locator('#footer').isHidden(), true);
    console.log(name, 'PASS no fixed footer desktop -> mobile -> desktop');
  } finally {
    await browser.close();
  }
}
