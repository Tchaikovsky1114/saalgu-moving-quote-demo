import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { chromium, webkit } from 'playwright';
import * as D from '../public/domain.mjs';
import { fixture, item } from './fixture.mjs';

const root = process.cwd(),
  tmp = await mkdtemp(join(tmpdir(), 'saalgu-visual-')),
  out = resolve(process.env.VISUAL_ARTIFACT_DIR || 'artifacts/v28-visual');
await mkdir(out, { recursive: true });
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
function seed(view) {
  if (view === 'size') return D.blank();
  const x = fixture();
  x.status = 'draft';
  x.uiFlowView = view;
  x.currentStep = { move: 0, origin: 1, destination: 1, inventory: 3, pickup: 6, contact: 7, quote: 7 }[view];
  Object.assign(x.origin, {
    label: '서울시청 · 서울 중구 세종대로 110',
    detail: '101동 1203호',
    floor: '12',
    floorSource: 'auto',
    roadAddress: '서울 중구 세종대로 110',
  });
  Object.assign(x.destination, {
    label: '송파구청 · 서울 송파구 올림픽로 326',
    detail: '103동 504호',
    floor: '5',
    floorSource: 'auto',
    roadAddress: '서울 송파구 올림픽로 326',
    method: 'elevator',
  });
  x.items = [
    { ...item('chair', 2), displayName: '게이밍의자' },
    {
      ...item('drawer', 1),
      baseId: 'drawer',
      variantId: 'wood_drawer',
      displayName: '원목 서랍장 4단',
      specification: { state: 'confirmed', value: '4단' },
    },
    {
      ...item('fridge', 1),
      category: 'large_appliance',
      baseId: 'refrigerator',
      variantId: 'side_by_side',
      displayName: '양문형 냉장고 4도어',
      specification: { state: 'confirmed', value: '4도어' },
    },
    {
      ...item('desk', 1),
      baseId: 'desk',
      variantId: 'standard_desk',
      displayName: '책상 120cm',
      specification: { state: 'confirmed', value: '120cm' },
    },
    {
      ...item('manual', 2),
      source: 'manual',
      category: 'other',
      baseId: undefined,
      variantId: undefined,
      displayName: '여행용 캐리어',
      dimension: { width: 40, depth: 25, height: 60, approximate: true },
      carryPeople: 1,
      specification: { state: 'confirmed' },
    },
  ];
  x.categoryAnswers.large_appliance = 'selected';
  x.omissions.washing_machine = true;
  if (view === 'move') x.moveType = '';
  if (view === 'pickup') {
    D.setMove(x, 'storage');
    x.storagePacking = 'general';
    x.schedule.pickupTime = '';
  }
  if (view === 'contact') {
    x.contactSame = null;
  }
  return D.enrich(x);
}
const results = [];
async function shot(browser, url, version, engine, viewport, sample) {
  const view = sample === 'editor' || sample === 'list' ? 'inventory' : sample;
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' }),
    p = await ctx.newPage(),
    errors = [];
  await ctx.addInitScript((d) => {
    localStorage.setItem('saalgu-demo-draft-v1', JSON.stringify(d));
  }, seed(view));
  await p.route('**/api/map-config', (r) => r.fulfill({ json: { provider: 'kakao', appKey: null } }));
  await p.route('**/api/applications', (r) => r.abort());
  p.on('pageerror', (e) => errors.push(e.message));
  try {
    await p.goto(url);
    try {
      await p.waitForFunction((v) => document.querySelector('main')?.dataset.view === v, view, {
        timeout: 10000,
      });
    } catch (e) {
      console.error('wrong view', sample, await p.locator('main').getAttribute('data-view'), errors);
      throw e;
    }
    if (sample === 'editor') {
      await p.locator('main [data-action="open-item"][data-id="refrigerator"]').click();
      await p.locator('dialog[data-kind="item"][open]').waitFor();
    }
    if (sample === 'list') {
      await p
        .locator(version === 'baseline' ? '#footer [data-action="open-list"]' : 'main .inventory-list-link')
        .click();
      await p.locator('dialog[data-kind="list"][open]').waitFor();
    }
    await p.evaluate(() => document.fonts?.ready);
    await p.waitForTimeout(180);
    const geometry = await p.evaluate(() => {
      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
      };
      const css = (el) => {
        if (!el) return null;
        const c = getComputedStyle(el);
        return {
          fontSize: c.fontSize,
          fontWeight: c.fontWeight,
          letterSpacing: c.letterSpacing,
          paddingInlineEnd: c.paddingInlineEnd,
          backgroundPosition: c.backgroundPosition,
          backgroundImage: c.backgroundImage,
        };
      };
      const dialog = document.querySelector('dialog[open]'),
        scope = dialog || document.querySelector('main');
      const footer = document.querySelector('#footer'),
        dock = document.querySelector('.dock-trigger'),
        arrow = dock?.querySelector('.dock-expand');
      const select = scope.querySelector('.custom-select-trigger,select.input'),
        selectChevron = select?.querySelector('svg'),
        cancel = dialog?.querySelector('.dialog-footer .btn.soft'),
        apply = dialog?.querySelector('.dialog-footer .btn.primary');
      const c = scope.querySelector('.card-action'),
        map = scope.querySelector('.map-preview');
      return {
        width: innerWidth,
        height: innerHeight,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        scope: rect(scope),
        title: css(scope.querySelector('h2')),
        body: css(scope.querySelector('.input,.choice strong,.row-main strong,.summary-value')),
        select: css(select),
        selectIconInset: selectChevron ? rect(select).right - rect(selectChevron).right : null,
        selectIcon: rect(selectChevron),
        dockInset: dock && arrow ? rect(dock).right - rect(arrow).right : null,
        cancel: rect(cancel),
        apply: rect(apply),
        footer: footer.hidden ? null : rect(footer),
        gate: rect(dialog?.querySelector('.gate-hint')),
        cardAction: rect(c),
        map: rect(map),
        header: rect(document.querySelector('.topbar')),
        bad: [...scope.querySelectorAll('button,input,select')]
          .filter((el) => {
            let r = rect(el);
            return r.w > 0 && r.h > 0 && (r.x < -1 || r.right > innerWidth + 1);
          })
          .map((el) => el.dataset.action || el.dataset.bind || el.className),
      };
    });
    await p.screenshot({
      path: join(
        out,
        version + '-' + engine + '-' + viewport.width + 'x' + viewport.height + '-' + sample + '.png',
      ),
      animations: 'disabled',
    });
    if (version === 'current') {
      assert.ok(!geometry.overflow, JSON.stringify({ sample, viewport, geometry }));
      assert.deepEqual(geometry.bad, [], JSON.stringify({ sample, viewport, geometry }));
      if (geometry.select) {
        assert.ok(geometry.selectIconInset >= 12, 'custom select arrow not inset');
        assert.equal(geometry.selectIcon.w, 18, 'custom select arrow size');
        assert.ok(parseFloat(geometry.select.paddingInlineEnd) >= 12, 'select inset');
      }
      if (geometry.dockInset != null) assert.ok(geometry.dockInset >= 4, 'dock chevron flush with trigger');
      if (geometry.cancel && geometry.apply) {
        assert.ok(Math.abs(geometry.cancel.y - geometry.apply.y) < 2, 'modal actions not aligned');
        assert.ok(geometry.cancel.right <= geometry.apply.x, 'modal actions overlap');
        assert.ok(geometry.apply.bottom <= viewport.height + 1, 'apply outside viewport');
      }
      if (geometry.cardAction && geometry.map)
        assert.ok(geometry.cardAction.bottom <= geometry.map.y + 1, 'address save beneath map');
      assert.deepEqual(errors, []);
    }
    results.push({ version, engine, viewport, sample, geometry });
    console.log('PASS', version, engine, viewport.width, viewport.height, sample);
  } finally {
    await ctx.close();
  }
}
try {
  const live = process.env.DEMO_URL,
    current = live || (await server(root, 'current'));
  if (process.env.COMPARE_BASELINE === '1') {
    const old = join(tmp, 'baseline');
    await mkdir(old);
    execFileSync('tar', ['-xf', '-', '-C', old], {
      input: execFileSync('git', ['archive', '76de5ed87bfe09f0a7a46dd419b9dc034a30780a'], {
        maxBuffer: 20 * 1024 * 1024,
      }),
    });
    const url = await server(old, 'baseline');
    const b = await chromium.launch({
      headless: true,
      ...(process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      for (const s of ['size', 'origin', 'inventory', 'editor', 'list', 'pickup', 'contact', 'quote'])
        await shot(b, url, 'baseline', 'chromium', { width: 390, height: 844 }, s);
    } finally {
      await b.close();
    }
  }
  for (const [name, launcher] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ]) {
    const b = await launcher.launch({
      headless: true,
      ...(name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {}),
    });
    try {
      for (const v of [
        { width: 390, height: 844 },
        { width: 320, height: 568 },
        { width: 1280, height: 800 },
      ]) {
        const samples =
          v.width === 390
            ? ['size', 'origin', 'inventory', 'editor', 'list', 'pickup', 'contact', 'quote']
            : ['origin', 'inventory', 'editor', 'pickup', 'quote'];
        for (const s of samples) await shot(b, current, 'current', name, v, s);
      }
    } finally {
      await b.close();
    }
  }
  await writeFile(join(out, 'results.json'), JSON.stringify(results, null, 2));
} finally {
  for (const p of servers) {
    p.kill('SIGTERM');
    await once(p, 'exit').catch(() => {});
  }
  await rm(tmp, { recursive: true, force: true });
}
