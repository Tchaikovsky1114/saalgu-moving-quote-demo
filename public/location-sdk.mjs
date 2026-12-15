// External providers own their DOM. Never send the user's detailed address to a map provider.
const scripts = new Map(),
  mounted = new WeakMap(),
  geocodes = new Map();
function script(url) {
  if (scripts.has(url)) return scripts.get(url);
  const p = new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = url;
    tag.async = true;
    const timer = setTimeout(() => {
      tag.remove();
      reject(Error('SDK timeout'));
    }, 15000);
    tag.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    tag.onerror = () => {
      clearTimeout(timer);
      tag.remove();
      reject(Error('SDK load'));
    };
    document.head.append(tag);
  }).catch((err) => {
    scripts.delete(url);
    throw err;
  });
  scripts.set(url, p);
  return p;
}
function status(host, label, retry) {
  host.replaceChildren();
  const box = document.createElement('div');
  box.className = 'location-status';
  box.setAttribute('role', 'status');
  box.textContent = label;
  if (retry) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'text-btn orange';
    b.textContent = '다시 시도';
    b.addEventListener('click', retry);
    box.append(b);
  }
  host.append(box);
}
export function normalizeAddress(data) {
  const roadAddress = String(data.roadAddress || data.autoRoadAddress || '').trim(),
    jibunAddress = String(data.jibunAddress || data.autoJibunAddress || '').trim();
  const base = roadAddress || jibunAddress || String(data.address || '').trim();
  if (!base) throw Error('주소를 선택해 주세요.');
  const buildingName = String(data.buildingName || '').trim();
  return {
    label: (buildingName && !base.includes(buildingName) ? buildingName + ' · ' + base : base).slice(0, 200),
    roadAddress,
    jibunAddress,
    buildingName,
    zonecode: String(data.zonecode || ''),
    buildingCode: String(data.buildingCode || ''),
    addressSource: 'postcode',
  };
}
export function mountPostcode(host, onSelect) {
  if (!host || mounted.has(host)) return;
  const run = async () => {
    mounted.set(host, 'loading');
    status(host, '주소 검색을 불러오는 중…');
    try {
      await script('https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js');
      if (!host.isConnected) return;
      const Postcode = window.kakao?.Postcode || window.daum?.Postcode;
      if (!Postcode) throw Error('postcode unavailable');
      host.replaceChildren();
      new Postcode({
        width: '100%',
        height: '100%',
        oncomplete: (data) => {
          if (host.isConnected) onSelect(normalizeAddress(data));
        },
      }).embed(host, { autoClose: false });
      mounted.set(host, 'ready');
    } catch {
      if (host.isConnected) {
        mounted.set(host, 'error');
        status(host, '주소 검색을 불러오지 못했어요.', run);
      }
    }
  };
  run();
}
let sdkPromise;
async function loadMap() {
  if (!sdkPromise)
    sdkPromise = (async () => {
      const config = await fetch('/api/map-config', { cache: 'no-store' }).then((r) =>
        r.ok ? r.json() : Promise.reject(Error('map config')),
      );
      if (!config.appKey) throw Error('map not configured');
      await script(
        'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' +
          encodeURIComponent(config.appKey) +
          '&autoload=false&libraries=services',
      );
      return await new Promise((resolve, reject) => {
        const sdk = window.kakao?.maps;
        if (!sdk?.load) {
          reject(Error('map SDK unavailable'));
          return;
        }
        const timer = setTimeout(() => reject(Error('map SDK timeout')), 15000);
        sdk.load(() => {
          clearTimeout(timer);
          sdk.services?.Geocoder ? resolve(sdk) : reject(Error('geocoder unavailable'));
        });
      });
    })().catch((err) => {
      sdkPromise = null;
      throw err;
    });
  return sdkPromise;
}
async function geocode(sdk, address) {
  if (geocodes.has(address)) return geocodes.get(address);
  const promise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('geocode timeout')), 10000);
    new sdk.services.Geocoder().addressSearch(address, (results, s) => {
      clearTimeout(timer);
      const result = results?.[0],
        lat = Number(result?.y),
        lng = Number(result?.x);
      if (
        s !== sdk.services.Status.OK ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < 32 ||
        lat > 40 ||
        lng < 124 ||
        lng > 133
      )
        reject(Error('not found'));
      else resolve({ lat, lng });
    });
  }).catch((err) => {
    geocodes.delete(address);
    throw err;
  });
  if (geocodes.size >= 64) geocodes.delete(geocodes.keys().next().value);
  geocodes.set(address, promise);
  return promise;
}
export function mapPoints(x, k, both = false) {
  const keys = k === 'origin' && !both ? ['origin'] : ['origin', 'destination'];
  return keys.flatMap((key) => {
    const a = x[key];
    const address = a?.roadAddress || a?.jibunAddress || a?.label?.split(' · ').at(-1);
    return address ? [{ key, address }] : [];
  });
}
const routeCache = new Map();
function routeFor(points) {
  const coords = points.map((p) => [p.lng, p.lat]),
    key = JSON.stringify(coords);
  if (routeCache.has(key)) return routeCache.get(key);
  const promise = (async () => {
    const ctl = new AbortController(),
      timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const res = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: coords[0], destination: coords[1] }),
        signal: ctl.signal,
      });
      const r = await res.json();
      if (!res.ok)
        throw Error(
          res.status === 429
            ? '길찾기 요청이 많아요. 잠시 후 다시 시도해 주세요.'
            : '자동차 길찾기를 다시 시도해 주세요.',
        );
      if (
        !Number.isFinite(r.distanceMeters) ||
        !Number.isFinite(r.durationSeconds) ||
        !Array.isArray(r.geometry) ||
        r.geometry.length < 2 ||
        !r.geometry.every(
          (p) =>
            Array.isArray(p) &&
            p.length >= 2 &&
            Number.isFinite(p[0]) &&
            Number.isFinite(p[1]) &&
            p[0] >= 124 &&
            p[0] <= 133 &&
            p[1] >= 32 &&
            p[1] <= 40,
        )
      )
        throw Error('route invalid');
      return r;
    } finally {
      clearTimeout(timer);
    }
  })().catch((e) => {
    routeCache.delete(key);
    throw e;
  });
  if (routeCache.size >= 32) routeCache.delete(routeCache.keys().next().value);
  routeCache.set(key, promise);
  return promise;
}
function routeHeader(host) {
  const header = document.createElement('div');
  header.className = 'route-header';
  header.innerHTML =
    '<div><span class="route-eyebrow">차량 이동 거리</span><div class="route-distance" aria-live="polite">경로 확인 중…</div><span class="route-duration"></span></div><div class="route-symbol" aria-hidden="true"><span></span><i></i><b>➜</b><i></i><span></span></div>';
  host.prepend(header);
  return header;
}
function formatDistance(m) {
  return (m / 1000).toLocaleString('ko-KR', {
    minimumFractionDigits: m < 100000 ? 1 : 0,
    maximumFractionDigits: 1,
  });
}
function formatDuration(s) {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? m + '분' : Math.floor(m / 60) + '시간 ' + (m % 60) + '분';
}
async function mountMap(host, spec, state) {
  host.dataset.mapState = 'loading';
  host.dataset.mapPoints = '0';
  delete host.dataset.routeState;
  delete host.dataset.routePoints;
  delete host.dataset.distanceMeters;
  status(host, '지도 불러오는 중…');
  try {
    const sdk = await loadMap();
    const results = await Promise.allSettled(
      spec.map(async (point) => ({ ...point, ...(await geocode(sdk, point.address)) })),
    );
    if (!host.isConnected || mounted.get(host) !== state) return;
    const points = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (!points.length) {
      host.dataset.mapState = 'error';
      status(host, '주소의 지도 위치를 찾지 못했어요.', () => mountMap(host, spec, state));
      return;
    }
    host.replaceChildren();
    const header = routeHeader(host),
      distance = header.querySelector('.route-distance'),
      duration = header.querySelector('.route-duration');
    const surface = document.createElement('div');
    surface.className = 'map-surface';
    surface.setAttribute('role', 'region');
    surface.setAttribute(
      'aria-label',
      points.map((p) => (p.key === 'origin' ? '출발지 ' : '도착지 ') + p.address).join(', '),
    );
    const frame = document.createElement('div');
    frame.className = 'map-frame';
    frame.append(surface);
    host.append(frame);
    const center = new sdk.LatLng(points[0].lat, points[0].lng);
    const map = new sdk.Map(surface, {
      center,
      level: 3,
      draggable: true,
      scrollwheel: true,
      disableDoubleClickZoom: false,
    });
    map.setDraggable?.(true);
    map.setZoomable?.(true);
    const bounds = new sdk.LatLngBounds();
    for (const p of points) {
      const pos = new sdk.LatLng(p.lat, p.lng);
      bounds.extend(pos);
      const pin = document.createElement('div');
      pin.className = 'map-pin ' + (p.key === 'destination' ? 'end' : 'start');
      pin.textContent = p.key === 'origin' ? '출발' : '도착';
      new sdk.CustomOverlay({
        position: pos,
        content: pin,
        yAnchor: 1,
        zIndex: p.key === 'origin' ? 3 : 4,
        map,
      });
    }
    let width = surface.clientWidth,
      height = surface.clientHeight,
      resizeFrame = 0;
    const centerOrBounds = () => {
      if (points.length > 1 && !(points[0].lat === points[1].lat && points[0].lng === points[1].lng))
        map.setBounds(
          bounds,
          Math.min(36, Math.round(surface.clientHeight * 0.29)),
          24,
          Math.min(26, Math.round(surface.clientHeight * 0.16)),
          24,
        );
      else map.setCenter(center);
    };
    centerOrBounds();
    let userInteracted = false;
    sdk.event?.addListener(map, 'dragstart', () => {
      userInteracted = true;
    });
    surface.addEventListener(
      'touchstart',
      () => {
        userInteracted = true;
      },
      { passive: true },
    );
    surface.addEventListener(
      'wheel',
      () => {
        userInteracted = true;
      },
      { passive: true },
    );
    const controls = document.createElement('div');
    controls.className = 'map-controls';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '지도 조작');
    for (const [symbol, label, action] of [
      [
        '+',
        '지도 확대',
        () => {
          userInteracted = true;
          map.setLevel(Math.max(1, map.getLevel() - 1));
        },
      ],
      [
        '−',
        '지도 축소',
        () => {
          userInteracted = true;
          map.setLevel(Math.min(14, map.getLevel() + 1));
        },
      ],
      [
        '⟲',
        '전체 경로 보기',
        () => {
          userInteracted = false;
          map.relayout();
          centerOrBounds();
        },
      ],
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = symbol;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', action);
      controls.append(button);
    }
    frame.append(controls);
    if (typeof ResizeObserver !== 'undefined') {
      state.resize?.disconnect();
      state.resize = new ResizeObserver(() => {
        if (!surface.isConnected || resizeFrame) return;
        resizeFrame = requestAnimationFrame(() => {
          resizeFrame = 0;
          if (!surface.isConnected) return;
          const w = surface.clientWidth,
            h = surface.clientHeight;
          if (w === width && h === height) return;
          width = w;
          height = h;
          map.relayout();
          if (!userInteracted) centerOrBounds();
        });
      });
      state.resize.observe(surface);
      state.dispose = () => {
        state.resize.disconnect();
        if (resizeFrame) cancelAnimationFrame(resizeFrame);
      };
    }
    const links = document.createElement('div');
    links.className = 'route-retry-row';
    links.hidden = true;
    host.append(links);
    host.dataset.mapPoints = String(points.length);
    host.dataset.mapState = points.length === spec.length ? 'ready' : 'partial';
    if (points.length !== 2) {
      distance.textContent = '주소 위치 확인 필요';
      host.dataset.routeState = 'partial';
      return;
    }
    const draw = async () => {
      host.dataset.routeState = 'loading';
      distance.textContent = '경로 확인 중…';
      duration.textContent = '';
      links.replaceChildren();
      links.hidden = true;
      try {
        const route = await routeFor(points);
        if (!host.isConnected || mounted.get(host) !== state) return;
        const path = route.geometry.map((p) => new sdk.LatLng(p[1], p[0]));
        for (const p of path) bounds.extend(p);
        state.polylines?.forEach((line) => line.setMap(null));
        const outline = new sdk.Polyline({
          path,
          strokeWeight: 8,
          strokeColor: '#ffffff',
          strokeOpacity: 0.95,
          strokeStyle: 'solid',
          zIndex: 1,
        });
        const line = new sdk.Polyline({
          path,
          strokeWeight: 5,
          strokeColor: '#eb6139',
          strokeOpacity: 1,
          strokeStyle: 'solid',
          zIndex: 2,
        });
        outline.setMap(map);
        line.setMap(map);
        state.polylines = [outline, line];
        host.dataset.routePoints = String(path.length);
        map.relayout();
        userInteracted = false;
        centerOrBounds();
        distance.innerHTML = '<strong>' + formatDistance(route.distanceMeters) + '</strong><span> km</span>';
        duration.textContent = '예상 ' + formatDuration(route.durationSeconds) + ' · 자동차 추천 경로';
        host.dataset.routeState = 'ready';
        host.dataset.distanceMeters = String(route.distanceMeters);
      } catch (err) {
        if (!host.isConnected || mounted.get(host) !== state) return;
        distance.textContent = '이동 거리 확인 불가';
        duration.textContent = err.message?.startsWith('길찾기 요청')
          ? err.message
          : '자동차 길찾기를 다시 시도해 주세요.';
        host.dataset.routeState = 'error';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'text-btn orange route-retry';
        retry.textContent = '다시 시도';
        retry.addEventListener('click', draw, { once: true });
        links.hidden = false;
        links.append(retry);
      }
    };
    draw();
  } catch {
    if (host.isConnected && mounted.get(host) === state) {
      host.dataset.mapState = 'error';
      status(host, '지도를 불러오지 못했어요.', () => mountMap(host, spec, state));
    }
  }
}
const activeMaps = new Set();
function queueMap(host, state) {
  if (state.started || !host.isConnected || mounted.get(host) !== state) return;
  state.started = true;
  // Show stable space immediately; run external SDK initialization after question animation's first paint.
  const run = () => {
    if (host.isConnected && mounted.get(host) === state) mountMap(host, JSON.parse(state.signature), state);
  };
  state.frame = requestAnimationFrame(() => {
    state.frame = 0;
    if (typeof requestIdleCallback === 'function') state.idle = requestIdleCallback(run, { timeout: 240 });
    else state.timer = setTimeout(run, 100);
  });
}
const mapObserver =
  typeof IntersectionObserver === 'undefined'
    ? null
    : new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const host = entry.target;
            mapObserver.unobserve(host);
            const state = mounted.get(host);
            if (state) queueMap(host, state);
          }
        },
        { rootMargin: '250px 0px' },
      );
function disposeMap(host, state) {
  mapObserver?.unobserve(host);
  state?.dispose?.();
  state?.resize?.disconnect();
  if (state?.frame) cancelAnimationFrame(state.frame);
  if (state?.idle && typeof cancelIdleCallback === 'function') cancelIdleCallback(state.idle);
  if (state?.timer) clearTimeout(state.timer);
}
export function syncMaps(root) {
  for (const host of activeMaps)
    if (!host.isConnected) {
      disposeMap(host, mounted.get(host));
      activeMaps.delete(host);
    }
  for (const host of root.querySelectorAll('[data-map-spec]')) {
    const signature = host.dataset.mapSpec,
      old = mounted.get(host);
    if (old?.signature === signature) continue;
    disposeMap(host, old);
    const state = { signature, started: false };
    mounted.set(host, state);
    activeMaps.add(host);
    host.dataset.mapState = 'loading';
    host.dataset.mapPoints = '0';
    delete host.dataset.routeState;
    delete host.dataset.routePoints;
    delete host.dataset.distanceMeters;
    status(host, '지도 불러오는 중…');
    if (host.closest('main[data-view=route-review]')) queueMap(host, state);
    else if (mapObserver) mapObserver.observe(host);
    else queueMap(host, state);
  }
}
