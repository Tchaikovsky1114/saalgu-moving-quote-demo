import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drivingRoute } from '../route.mjs';
const body = { origin: [126.978, 37.5665], destination: [127.0276, 37.4979] };
test('route returns driving distance, duration and road geometry, not straight line', async () => {
  const r = await drivingRoute(body, 'test-key', async (u, options) => {
    assert.equal(u.hostname, 'apis-navi.kakaomobility.com');
    assert.equal(options.headers.Authorization, 'KakaoAK test-key');
    return Response.json({
      routes: [
        {
          result_code: 0,
          summary: { distance: 10345, duration: 1800 },
          sections: [{ roads: [{ vertexes: [126.978, 37.5665, 127.01, 37.55, 127.0276, 37.4979] }] }],
        },
      ],
    });
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.distanceMeters, 10345);
  assert.equal(r.data.geometry.length, 3);
  assert.equal(r.data.durationSeconds, 1800);
  assert.equal((await drivingRoute({ ...body, origin: [1, 2] }, 'key')).status, 400);
  assert.equal((await drivingRoute(body, null)).status, 503);
  assert.equal(
    (await drivingRoute(body, 'key', async () => Response.json({ routes: [{ result_code: 1 }] }))).status,
    502,
  );
});
