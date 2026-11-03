const test = require('node:test');
const assert = require('node:assert/strict');
const { findWalkablePath, segmentIntersectsRectangle } = require('../simulation-core.js');

function assertBodyClearance(route, pedestrians) {
  assert.ok(route, 'a physical route exists');
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1], end = route[index];
    const dx = end.x - start.x, dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    for (const body of pedestrians) {
      const fraction = lengthSquared
        ? Math.max(0, Math.min(1, ((body.x - start.x) * dx + (body.y - start.y) * dy) / lengthSquared))
        : 0;
      const distance = Math.hypot(body.x - start.x - fraction * dx, body.y - start.y - fraction * dy);
      assert.ok(distance > body.radius,
        `segment ${index} approaches pedestrian ${body.id} within ${distance.toFixed(4)}px; needs ${body.radius}px`);
    }
  }
}

test('a safely separated walker routes around a nearby person without an oversized square or extra wall clearance', () => {
  const start = { x: 224, y: 601 }, end = { x: 400, y: 640 };
  const pedestrians = [{ id: 1, x: 248, y: 624, radius: 32 }];
  const route = findWalkablePath({ start, end, pedestrians, fixtures: [],
    floor: { x: 192, y: 560, width: 256, height: 128 }, gridSize: 8, clearance: 15 });
  assert.ok(Math.hypot(start.x - 248, start.y - 624) > 32);
  assert.equal(segmentIntersectsRectangle(start, start,
    { x: 231, y: 607, width: 34, height: 34 }, 15), true,
  'the former rectangle plus wall padding would reject this safely separated start');
  assertBodyClearance(route, pedestrians);
  assert.ok(route.length > 2, 'the direct trip crosses the other body and needs a detour');
  assert.deepEqual(route[0], start);
  assert.deepEqual(route.at(-1), end);
});

test('routing and smoothing preserve full body separation around a bent line of people', () => {
  const pedestrians = [
    { id: 1, x: 200, y: 120, radius: 32 },
    { id: 2, x: 200, y: 160, radius: 32 },
    { id: 3, x: 200, y: 200, radius: 32 },
    { id: 4, x: 240, y: 200, radius: 32 },
    { id: 5, x: 280, y: 200, radius: 32 },
  ];
  const route = findWalkablePath({ start: { x: 120, y: 160 }, end: { x: 320, y: 260 },
    pedestrians, fixtures: [], floor: { x: 40, y: 40, width: 360, height: 300 }, gridSize: 8, clearance: 15 });
  assertBodyClearance(route, pedestrians);
  assert.ok(route.length > 2, 'safe endpoints alone cannot justify cutting through a bent queue');
});

test('pedestrian center exclusion rejects occupied endpoints and exact contact', () => {
  const options = { end: { x: 400, y: 640 }, fixtures: [], pedestrians: [{ id: 1, x: 248, y: 624, radius: 32 }],
    floor: { x: 192, y: 560, width: 256, height: 128 }, gridSize: 8, clearance: 15 };
  for (const start of [{ x: 248, y: 624 }, { x: 224, y: 624 } , { x: 216, y: 624 }]) {
    assert.equal(findWalkablePath({ ...options, start }), null);
    assert.equal(findWalkablePath({ ...options, start: options.end, end: start }), null);
  }
});

test('cached grid connectivity follows pedestrian positions and radii', () => {
  const options = { start: { x: 40, y: 160 }, end: { x: 280, y: 160 },
    fixtures: [{ id: 1, type: 'wall', x: 152, y: 80, width: 16, height: 240 }],
    floor: { x: 0, y: 0, width: 320, height: 320 }, gridSize: 8, clearance: 8 };
  const blocking = [{ id: 2, x: 160, y: 40, radius: 40 }];
  const moved = [{ id: 2, x: 280, y: 280, radius: 40 }];
  const smaller = [{ id: 2, x: 160, y: 40, radius: 4 }];
  assert.equal(findWalkablePath({ ...options, pedestrians: blocking }), null,
    'the body seals the only gap around the wall');
  assertBodyClearance(findWalkablePath({ ...options, pedestrians: moved }), moved);
  assertBodyClearance(findWalkablePath({ ...options, pedestrians: smaller }), smaller);
  assert.equal(findWalkablePath({ ...options, pedestrians: blocking }), null,
    'restoring the body cannot reuse a clear graph from a different position or radius');
  assert.ok(findWalkablePath(options), 'omitting pedestrians preserves ordinary static routing');
});

test('the fine or reduced wall-clearance retry retains full pedestrian radii', () => {
  const options = { start: { x: 20, y: 50 }, end: { x: 100, y: 50 },
    fixtures: [{ type: 'wall', id: 1, x: 50, y: 20, width: 20, height: 60 }],
    floor: { x: 0, y: 0, width: 120, height: 100 }, gridSize: 4, clearance: 12, fallbackClearance: 4 };
  const topBody = { id: 1, x: 60, y: 10, radius: 10 };
  const bottomBody = { id: 2, x: 60, y: 90, radius: 10 };
  const route = findWalkablePath({ ...options, pedestrians: [topBody] });
  assertBodyClearance(route, [topBody]);
  assert.ok(route.some(point => point.y > 80), 'the remaining physical gap is below the wall');
  assert.equal(findWalkablePath({ ...options, pedestrians: [topBody, bottomBody] }), null,
    'reducing wall clearance cannot shrink people to invent a route');
});
