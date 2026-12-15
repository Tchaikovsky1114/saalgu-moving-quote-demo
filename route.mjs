// The REST credential is server-only. Only two base-address coordinates are requested.
export const validKoreanPoint = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  p[0] >= 124 &&
  p[0] <= 133 &&
  p[1] >= 32 &&
  p[1] <= 40;
export async function drivingRoute(body, key, fetcher = fetch) {
  if (!validKoreanPoint(body?.origin) || !validKoreanPoint(body?.destination))
    return { status: 400, data: { error: '출발지와 도착지 위치를 확인해 주세요.' } };
  if (!key) return { status: 503, data: { error: '자동차 길찾기를 사용할 수 없어요.' } };
  const url = new URL('https://apis-navi.kakaomobility.com/v1/directions');
  for (const [k, v] of Object.entries({
    origin: body.origin.join(','),
    destination: body.destination.join(','),
    priority: 'RECOMMEND',
    summary: 'false',
    alternatives: 'false',
    road_details: 'false',
  }))
    url.searchParams.set(k, v);
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetcher(url, { headers: { Authorization: 'KakaoAK ' + key }, signal: ctl.signal });
    if (!res.ok) throw Error('route provider');
    const data = await res.json(),
      route = data.routes?.[0],
      summary = route?.summary;
    if (
      route?.result_code !== 0 ||
      !Number.isFinite(summary?.distance) ||
      summary.distance < 0 ||
      !Number.isFinite(summary.duration) ||
      summary.duration < 0
    )
      throw Error('route unavailable');
    const path = [];
    for (const sec of route.sections || [])
      for (const road of sec.roads || []) {
        const vertices = road.vertexes || [];
        for (let i = 0; i + 1 < vertices.length; i += 2) {
          const point = [vertices[i], vertices[i + 1]];
          if (validKoreanPoint(point)) path.push(point);
        }
      }
    if (path.length < 2) throw Error('route path unavailable');
    const step = Math.max(1, Math.ceil(path.length / 6000)),
      geometry = path.filter((_, i) => i % step === 0 || i === path.length - 1);
    return {
      status: 200,
      data: {
        provider: 'kakao-mobility',
        distanceMeters: summary.distance,
        durationSeconds: summary.duration,
        geometry,
      },
    };
  } catch {
    return { status: 502, data: { error: '자동차 경로를 찾지 못했어요.' } };
  } finally {
    clearTimeout(timer);
  }
}
