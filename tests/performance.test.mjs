// Controlled comparison with the last deployed revision; synthetic SDK subtree
// stresses cloning without making external requests or spending map quota.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { chromium } from 'playwright';
import * as D from '../public/domain.mjs';
import { fixture, item } from './fixture.mjs';
const root = process.cwd(),
  tmp = await mkdtemp(join(tmpdir(), 'saalgu-performance-')),
  oldRoot = join(tmp, 'baseline');
await mkdir(oldRoot);
const baseline = process.env.BASELINE_REF || 'f330db37935d93e49f05f4d5db3e638075eb6a48';
const archive = execFileSync('git', ['archive', baseline], { maxBuffer: 20 * 1024 * 1024 });
execFileSync('tar', ['-xf', '-', '-C', oldRoot], { input: archive, maxBuffer: 20 * 1024 * 1024 });
const servers = [];
async function server(cwd, label) {
  const p = spawn(process.execPath, [join(cwd, 'server.mjs')], {
    cwd,
    env: { ...process.env, DATA_DIR: join(tmp, label), HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  servers.push(p);
  return new Promise((ok, bad) => {
    const t = setTimeout(() => bad(Error('server startup')), 15000);
    p.stdout.on('data', (v) => {
      const m = v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(t);
        ok('http://127.0.0.1:' + m[1]);
      }
    });
    p.once('error', bad);
  });
}
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'darwin' ? { channel: 'chrome' } : {}),
});
const samples = { baseline: [], current: [] };
function draft(view) {
  const x = fixture();
  x.status = 'draft';
  x.uiFlowView = view;
  x.currentStep = view === 'origin' ? 1 : 6;
  x.items = Array.from({ length: 80 }, (_, i) => item('perf-' + i, (i % 4) + 1));
  Object.assign(x.origin, {
    label: '서울시청 · 서울 중구 세종대로 110',
    roadAddress: '서울 중구 세종대로 110',
    floorSource: 'manual',
    detail: '',
  });
  if (view === 'pickup') {
    D.setMove(x, 'storage');
    x.storagePacking = 'packing';
    x.dedicatedPacker = true;
    x.schedule.pickupDate = D.dayAdd(D.localDate(), 2);
    x.schedule.pickupTime = '';
    x.schedule.deliveryDate = D.dayAdd(D.localDate(), 4);
  }
  return D.enrich(x);
}
async function measure(url, view) {
  const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'no-preference',
    }),
    p = await ctx.newPage(),
    errors = [];
  await ctx.addInitScript((d) => {
    const key = 'saalgu-demo-draft-v1';
    localStorage.setItem(key, JSON.stringify(d));
    let counts = { writes: 0, html: 0, rects: 0, externalCloneNodes: 0 };
    window.__reset = () => {
      counts = { writes: 0, html: 0, rects: 0, externalCloneNodes: 0 };
    };
    window.__counts = () => ({ ...counts });
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === key) counts.writes++;
      return store.call(this, k, v);
    };
    const rect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      counts.rects++;
      return rect.call(this);
    };
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    Object.defineProperty(Element.prototype, 'innerHTML', {
      ...desc,
      set(v) {
        counts.html++;
        return desc.set.call(this, v);
      },
    });
    const clone = Node.prototype.cloneNode;
    Node.prototype.cloneNode = function (deep) {
      if (deep && this.nodeType === 1) {
        counts.externalCloneNodes += this.querySelectorAll('[data-external] *').length;
      }
      return clone.call(this, deep);
    };
  }, draft(view));
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
  const session = await ctx.newCDPSession(p);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await session.send('Performance.enable');
  try {
    await p.goto(url);
    await p.waitForFunction((v) => document.querySelector('main')?.dataset.view === v, view);
    if (view === 'origin') {
      await p.waitForFunction(
        () => ['error', 'ready'].includes(document.querySelector('[data-map-state]')?.dataset.mapState),
        null,
        { timeout: 10000 },
      );
      const typing = await p.evaluate(async () => {
        const input = document.querySelector('[data-bind="origin.detail"]');
        input.focus();
        window.__reset();
        const times = [];
        let value = '';
        for (const char of '성능측정용상세주소문구테스트가나다라마바사아') {
          value += char;
          input.value = value;
          const t = performance.now();
          input.dispatchEvent(new Event('input', { bubbles: true }));
          times.push(performance.now() - t);
        }
        const active = input === document.activeElement,
          immediate = window.__counts();
        await new Promise((r) => setTimeout(r, 250));
        const persisted = JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')).origin.detail === value;
        return {
          chars: times.length,
          handlerMs: times.reduce((n, v) => n + v, 0),
          maxHandlerMs: Math.max(...times),
          immediate,
          settled: window.__counts(),
          active,
          persisted,
        };
      });
      const transition = await p.evaluate(async () => {
        const host = document.querySelector('[data-external="map"]'),
          stress = document.createElement('div');
        stress.hidden = true;
        for (let i = 0; i < 300; i++) stress.append(document.createElement('span'));
        host.append(stress);
        window.__reset();
        const t = performance.now();
        document.querySelector('[data-action="confirm-card"][data-view="origin"]').click();
        const syncMs = performance.now() - t;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return {
          syncMs,
          toSecondFrameMs: performance.now() - t,
          counts: window.__counts(),
          view: document.querySelector('main').dataset.view,
        };
      });
      assert.ok(typing.persisted && typing.active);
      assert.equal(transition.view, 'destination');
      assert.deepEqual(errors, []);
      return { typing, transition };
    }
    const schedule = await p.evaluate(async () => {
      window.__reset();
      const t = performance.now();
      const el = document.querySelector('[data-bind="schedule.pickupTime"]');
      if (el) {
        el.value = '09:30';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        document.querySelector('[data-path="schedule.pickupDate"]:not([disabled])').click();
        document.querySelector('[data-action=time-hour][data-id="09"]').click();
        document.querySelector('[data-action=time-minute][data-id="30"]').click();
      }
      const syncMs = performance.now() - t;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const toSecondFrameMs = performance.now() - t;
      while (document.querySelector('main').dataset.view !== 'delivery' && performance.now() - t < 5000)
        await new Promise((r) => setTimeout(r, 25));
      return {
        syncMs,
        toSecondFrameMs,
        settledMs: performance.now() - t,
        counts: window.__counts(),
        view: document.querySelector('main').dataset.view,
      };
    });
    // Existing delivery date means the storage delivery card remains the next explicit question.
    assert.equal(schedule.view, 'delivery');
    assert.deepEqual(errors, []);
    return { schedule };
  } finally {
    await ctx.close();
  }
}
try {
  const urls = { baseline: await server(oldRoot, 'old'), current: await server(root, 'new') };
  for (let i = 0; i < 3; i++)
    for (const v of i % 2 ? ['current', 'baseline'] : ['baseline', 'current']) {
      const row = { ...(await measure(urls[v], 'origin')), ...(await measure(urls[v], 'pickup')) };
      samples[v].push(row);
      console.log(v, i + 1, JSON.stringify(row));
    }
  const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const summary = {};
  for (const v of Object.keys(samples)) {
    const r = samples[v];
    summary[v] = {
      typingHandlerMs: med(r.map((x) => x.typing.handlerMs)),
      typingWrites: med(r.map((x) => x.typing.settled.writes)),
      typingHTMLParses: med(r.map((x) => x.typing.immediate.html)),
      typingRectReads: med(r.map((x) => x.typing.immediate.rects)),
      transitionHandlerMs: med(r.map((x) => x.transition.syncMs)),
      transitionExternalCloneNodes: med(r.map((x) => x.transition.counts.externalCloneNodes)),
      scheduleHandlerMs: med(r.map((x) => x.schedule.syncMs)),
    };
  }
  console.log('SUMMARY', JSON.stringify(summary));
  assert.equal(summary.current.typingWrites, 1);
  assert.equal(summary.current.typingHTMLParses, 0);
  assert.equal(summary.current.transitionExternalCloneNodes, 0);
  if (!process.env.BASELINE_REF) {
    assert.ok(summary.baseline.typingWrites > summary.current.typingWrites);
    assert.ok(summary.baseline.typingHTMLParses > 0);
    assert.ok(summary.baseline.transitionExternalCloneNodes >= 300);
  }
  await mkdir(process.env.PERF_OUT || 'artifacts/v29-performance', { recursive: true });
  await writeFile(
    (process.env.PERF_OUT || 'artifacts/v29-performance') + '/results.json',
    JSON.stringify(
      {
        baseline,
        conditions: { viewport: '390x844', cpuThrottle: 4, items: 80, runs: 3, syntheticExternalNodes: 300 },
        samples,
        summary,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  await Promise.all(
    servers.map(async (p) => {
      p.kill('SIGTERM');
      await once(p, 'exit').catch(() => {});
    }),
  );
  await rm(tmp, { recursive: true, force: true });
}
