"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateTravelMilliseconds,
  chooseSteeringStep,
  createPersonTraits,
  distributionDensity,
  doorAllowsGender,
  findWalkablePath,
  findPortalCrossings,
  getDoorPassDelay,
  joinPathParts,
  pathLength,
  pointAlongPath,
  movementWouldOverlap,
  releaseOwnedResource,
  reviewForPerson,
  segmentIntersectsRectangle,
  sampleDistribution,
  hasLineOfSight,
  utilizationRate,
  summarizeValues,
  wallSnapCandidates,
  isWallAttached,
  segmentAllowsDirection,
} = require("../simulation-core.js");

test("line of sight is blocked by full walls, not by a gap between wall ends", () => {
  const start = { x: 10, y: 50 }, end = { x: 90, y: 50 };
  assert.equal(hasLineOfSight(start, end, [{ x: 48, y: 0, width: 4, height: 100 }]), false);
  assert.equal(hasLineOfSight(start, end, [
    { x: 48, y: 0, width: 4, height: 35 }, { x: 48, y: 65, width: 4, height: 35 },
  ]), true);
  assert.equal(hasLineOfSight(start, { x: 90, y: 10 }, [{ x: 48, y: 0, width: 4, height: 35 }]), false);
  assert.equal(hasLineOfSight(null, end, []), false);
});

test("utilization uses the observation window, remains bounded, and handles zero duration", () => {
  assert.equal(utilizationRate(2500, 10000), 0.25);
  assert.equal(utilizationRate(100, 0), 0);
  assert.equal(utilizationRate(101, 100), 1);
  assert.equal(utilizationRate(-5, 100), 0);
});

test("summary statistics handle empty samples, quantiles, and missing measurements", () => {
  assert.deepEqual(summarizeValues([]), { count: 0, mean: 0, median: 0, p95: 0, maximum: 0 });
  assert.deepEqual(summarizeValues([10, 20, null, NaN, 30]), { count: 3, mean: 20, median: 20, p95: 29, maximum: 30 });
});

test("a stall must touch a wall along a whole solid side, never only its door face", () => {
  const stall = { x: 40, y: 20, width: 64, height: 96 };
  const top = { x: 0, y: 12, width: 200, height: 8 };
  const bottom = { x: 0, y: 116, width: 200, height: 8 };
  assert.equal(isWallAttached(stall, 0, [top]), true);
  assert.equal(isWallAttached(stall, 0, [bottom]), false);
  assert.equal(isWallAttached(stall, 180, [bottom]), true);
  assert.equal(isWallAttached(stall, 180, [top]), false);
  assert.equal(isWallAttached(stall, 0, [{ ...top, width: 80 }]), false);
  assert.equal(isWallAttached({ ...stall, y: 21 }, 0, [top]), false);
});

test("rotated stalls snap to a wall but lose their guide beyond the snap radius", () => {
  const wall = { x: 200, y: 0, width: 8, height: 400 };
  const options = { x: 216, y: 80, width: 96, height: 64, rotation: 270, walls: [wall] };
  assert.deepEqual(wallSnapCandidates(options)[0], { x: 208, y: 80 });
  assert.deepEqual(wallSnapCandidates({ ...options, x: 400 }), []);
  assert.deepEqual(wallSnapCandidates({ ...options, rotation: 90 }), []);
});

test("one-way portals constrain both direct segments and cached A* routes", () => {
  const portal = { id: 1, orientation: "vertical", x: 100, y: 60, length: 80, allowedSign: 1 };
  const start = { x: 35, y: 100 }, end = { x: 175, y: 100 };
  assert.equal(segmentAllowsDirection(start, end, [portal]), true);
  assert.equal(segmentAllowsDirection(end, start, [portal]), false);
  const options = { start, end, floor: { x: 0, y: 0, width: 208, height: 208 }, gridSize: 8, clearance: 8,
    fixtures: [{ type: "wall", id: 1, x: 100, y: 0, width: 8, height: 60 },
      { type: "wall", id: 2, x: 100, y: 140, width: 8, height: 68 }], directedPortals: [portal] };
  assert.ok(findWalkablePath(options));
  assert.equal(findWalkablePath({ ...options, start: end, end: start }), null);
  assert.ok(findWalkablePath(options));
});

test("complaints retain concurrent problems even if a different complaint sets the final rating", () => {
  const review = reviewForPerson({ waitingSeconds: 500, patienceSeconds: 120, privacyExposed: true, squeezingSeconds: 10 });
  assert.equal(review.stars, 1);
  assert.deepEqual(review.complaints, ["wait", "squeezing", "privacy"]);
});

// A seeded pseudo-random generator makes probability tests repeatable. The
// simulator still uses Math.random in the browser; only tests pass this in.
function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleMany(family, seed = 1234) {
  const random = seededRandom(seed);
  return Array.from({ length: 10_000 }, () => sampleDistribution({
    mean: 50,
    deviation: 10,
    family,
    minimum: 1,
    maximum: 100,
    decimalPlaces: 2,
    random,
  }));
}

function sampleSkewness(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const standardDeviation = Math.sqrt(variance);
  return values.reduce((sum, value) => sum + ((value - mean) / standardDeviation) ** 3, 0) / values.length;
}

function routeCrossesRectangle(route, rectangle) {
  // Sample every pixel along every route segment. This checks the segment
  // between A* corners, not only the corner coordinates themselves.
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const steps = Math.ceil(Math.hypot(end.x - start.x, end.y - start.y));

    for (let step = 0; step <= steps; step += 1) {
      const progress = steps ? step / steps : 0;
      const x = start.x + (end.x - start.x) * progress;
      const y = start.y + (end.y - start.y) * progress;
      if (x > rectangle.x && x < rectangle.x + rectangle.width
        && y > rectangle.y && y < rectangle.y + rectangle.height) return true;
    }
  }
  return false;
}

test("normal density is symmetric around its mean", () => {
  const left = distributionDensity(40, 50, 10, "normal");
  const right = distributionDensity(60, 50, 10, "normal");
  assert.ok(Math.abs(left - right) < 1e-10);
});

test("sampled values remain inside configured limits", () => {
  const random = seededRandom(88);
  const values = Array.from({ length: 2_000 }, () => sampleDistribution({
    mean: 1.3,
    deviation: 0.2,
    family: "normal",
    minimum: 0.4,
    maximum: 2.2,
    decimalPlaces: 2,
    random,
  }));

  assert.ok(values.every((value) => value >= 0.4 && value <= 2.2));
});

test("left and right distribution families skew in opposite directions", () => {
  const leftSkew = sampleSkewness(sampleMany("left"));
  const rightSkew = sampleSkewness(sampleMany("right"));

  assert.ok(leftSkew < -0.4, `expected negative skew, received ${leftSkew}`);
  assert.ok(rightSkew > 0.4, `expected positive skew, received ${rightSkew}`);
});

test("continuous skew values tune the visible tail direction", () => {
  const leftSkew = sampleSkewness(sampleMany(-2));
  const rightSkew = sampleSkewness(sampleMany(2));
  assert.ok(leftSkew < -0.1, `expected a left tail, received ${leftSkew}`);
  assert.ok(rightSkew > 0.1, `expected a right tail, received ${rightSkew}`);
});

test("path length and travel time use physical distance", () => {
  const route = [{ x: 0, y: 0 }, { x: 30, y: 40 }];
  assert.equal(pathLength(route), 50);

  // 50 pixels at 10 pixels/metre is 5 metres. At 1 m/s that takes 5 seconds.
  assert.equal(calculateTravelMilliseconds(route, 10, 1), 5_000);
  assert.equal(calculateTravelMilliseconds(route, 10, 2), 2_500);
});

test("pointAlongPath moves at a steady speed around corners", () => {
  const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  assert.deepEqual(pointAlongPath(route, 0.75), { x: 10, y: 5 });
});

test("people stop before closing another person's personal-space gap", () => {
  const occupied = [{ x: 30, y: 0 }];
  assert.equal(movementWouldOverlap({ x: 0, y: 0 }, { x: 10, y: 0 }, occupied, 25), true);
  assert.equal(movementWouldOverlap({ x: 10, y: 0 }, { x: 0, y: 0 }, occupied, 25), false);
  assert.equal(movementWouldOverlap({ x: 0, y: 0 }, { x: 4, y: 0 }, occupied, 25), false);
});

test("a long walking step cannot jump through another person", () => {
  assert.equal(movementWouldOverlap({ x: -20, y: 0 }, { x: 20, y: 0 }, [{ x: 0, y: 0 }], 12), true);
  assert.equal(movementWouldOverlap({ x: -20, y: 14 }, { x: 20, y: 14 }, [{ x: 0, y: 0 }], 12), false);
});

test("local steering steps around a person instead of only stopping", () => {
  const step = chooseSteeringStep({
    current: { x: 0, y: 0 },
    target: { x: 20, y: 0 },
    maximumStep: 8,
    occupiedPositions: [{ x: 14, y: 0 }],
    spacing: 12,
    sidePreference: 1,
  });
  assert.equal(step.blocked, false);
  assert.notEqual(step.position.y, 0);
  assert.ok(step.position.x > 0);
});

test("pedestrians preserve their passing side when either side remains clear", () => {
  const options = { current: { x: 0, y: 0 }, target: { x: 100, y: 0 }, maximumStep: 4,
    occupiedPositions: [{ x: 22, y: 0 }], spacing: 15 };
  const passingAbove = chooseSteeringStep({ ...options, previousDirection: { x: 0, y: -1 } });
  const passingBelow = chooseSteeringStep({ ...options, previousDirection: { x: 0, y: 1 } });
  assert.ok(passingAbove.position.x > 0 && passingAbove.position.y < 0);
  assert.ok(passingBelow.position.x > 0 && passingBelow.position.y > 0);
});

test("a blocked aisle makes people wait instead of repeatedly retreating", () => {
  const options = { current: { x: 0, y: 0 }, target: { x: 100, y: 0 }, maximumStep: 4,
    occupiedPositions: [{ x: 15, y: 0 }], spacing: 15,
    isWalkable: point => Math.abs(point.y) < 0.1 };
  const waiting = chooseSteeringStep(options);
  assert.equal(waiting.blocked, true);
  assert.deepEqual(waiting.position, options.current);
  // Someone who is already touching another body must still be able to
  // separate, even when the only clear escape temporarily goes backward.
  const escaping = chooseSteeringStep({ ...options, occupiedPositions: [{ x: 12, y: 0 }] });
  assert.equal(escaping.blocked, false);
  assert.ok(escaping.position.x < 0);
});

test("a doorway owner can take a clear forward step when a sideways candidate scores better", () => {
  // A narrow landing between the restroom wall and concourse sink bank.
  // Anticipation favors sidestepping the waiting entrants, but that sideways
  // move fails the passage's forward threshold. The usable straight step
  // must remain available instead of freezing the door's current owner.
  const current = { x:648.4227239863832, y:598.8947627597767 };
  const target = { x:384, y:616 };
  const occupiedPositions = [
    { x:590.0284117260006, y:599.7379908321259 },
    { x:587.5467991447247, y:615.9031420022659 },
    { x:678.3329603776943, y:610.4295877683943 },
  ];
  const obstacles = [
    { x:216, y:576, width:400, height:8 },
    { x:664, y:576, width:288, height:8 },
    { x:432, y:632, width:624, height:32 },
  ];
  const step = chooseSteeringStep({ current, target, maximumStep:2.047, occupiedPositions, spacing:32,
    minimumForwardProgress:0.5,
    isWalkable: point => !obstacles.some(obstacle => segmentIntersectsRectangle(current, point, obstacle, 15)),
  });
  assert.equal(step.blocked, false);
  assert.equal(step.squeezing, false);
  assert.ok((Math.hypot(target.x-current.x, target.y-current.y)
    - Math.hypot(target.x-step.position.x, target.y-step.position.y)) / 2.047 > 0.5);
  assert.equal(movementWouldOverlap(current, step.position, occupiedPositions, 32), false);
  assert.equal(obstacles.some(obstacle => segmentIntersectsRectangle(current, step.position, obstacle, 15)), false);
});

test("holding an already-open door is faster than opening a closed door", () => {
  assert.equal(getDoorPassDelay(false, 1_100, 380), 1_100);
  assert.equal(getDoorPassDelay(true, 1_100, 380), 380);
  assert.throws(() => getDoorPassDelay(false, -1, 380), /cannot be negative/);
});

test("joining path pieces removes duplicate meeting points", () => {
  const path = joinPathParts(
    [{ x: 0, y: 0 }, { x: 10, y: 0 }],
    [{ x: 10, y: 0 }, { x: 20, y: 0 }],
  );
  assert.deepEqual(path, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }]);
});

test("A* routes around a fixture instead of crossing it", () => {
  const floor = { x: 0, y: 0, width: 120, height: 80 };
  const blocker = { type: "stall", id: 1, x: 50, y: 20, width: 20, height: 40 };
  const route = findWalkablePath({
    start: { x: 10, y: 40 },
    end: { x: 110, y: 40 },
    fixtures: [blocker],
    floor,
    gridSize: 5,
    clearance: 4,
    fallbackClearance: 1,
  });

  assert.ok(route);
  assert.deepEqual(route[0], { x: 10, y: 40 });
  assert.deepEqual(route.at(-1), { x: 110, y: 40 });
  assert.equal(routeCrossesRectangle(route, blocker), false);
});

test("A* walks directly between visible corners while preserving body clearance", () => {
  const blocker = { type: "wall", id: 1, x: 50, y: 20, width: 20, height: 40 };
  const route = findWalkablePath({ start: { x: 10, y: 40 }, end: { x: 110, y: 40 }, fixtures: [blocker],
    floor: { x: 0, y: 0, width: 120, height: 80 }, gridSize: 5, clearance: 4 });
  assert.ok(route);
  assert.equal(route.length, 4, "a rectangle needs its two outside corners, not extra grid stair steps");
  for (let index = 1; index < route.length; index += 1) {
    assert.equal(segmentIntersectsRectangle(route[index - 1], route[index], blocker, 4), false);
  }
  for (let index = 2; index < route.length; index += 1) {
    assert.equal(segmentIntersectsRectangle(route[index - 2], route[index], blocker, 4), true,
      "each retained corner must still be needed to clear the wall");
  }
});

test("route smoothing goes around the end of a one-way portal when approaching against traffic", () => {
  const portal = { id: 19, orientation: "vertical", x: 100, y: 60, length: 80, allowedSign: 1 };
  const start = { x: 175, y: 100 }, end = { x: 35, y: 100 };
  const route = findWalkablePath({ start, end, fixtures: [], directedPortals: [portal], gridSize: 8, clearance: 8,
    floor: { x: 0, y: 0, width: 208, height: 208 } });
  assert.ok(route && route.length > 2);
  assert.equal(segmentAllowsDirection(start, end, [portal]), false);
  for (let index = 1; index < route.length; index += 1) {
    assert.equal(segmentAllowsDirection(route[index - 1], route[index], [portal]), true);
  }
});

test("A* returns null when a fixture wall fully blocks the floor", () => {
  const route = findWalkablePath({
    start: { x: 10, y: 40 },
    end: { x: 110, y: 40 },
    fixtures: [{ type: "stall", id: 1, x: 50, y: 0, width: 20, height: 80 }],
    floor: { x: 0, y: 0, width: 120, height: 80 },
    gridSize: 5,
    clearance: 4,
    fallbackClearance: 1,
  });

  assert.equal(route, null);
});

test("A* may enter the person's destination fixture", () => {
  const destination = { type: "stall", id: 7, x: 80, y: 20, width: 30, height: 40 };
  const route = findWalkablePath({
    start: { x: 10, y: 40 },
    end: { x: 95, y: 40 },
    fixtures: [destination],
    ignoredFixtureKeys: ["stall:7"],
    floor: { x: 0, y: 0, width: 120, height: 80 },
    gridSize: 5,
  });

  assert.ok(route);
  assert.deepEqual(route.at(-1), { x: 95, y: 40 });
});

test("A* rejects an endpoint hidden inside a non-destination fixture", () => {
  const route = findWalkablePath({
    start: { x: 10, y: 40 },
    end: { x: 95, y: 40 },
    fixtures: [{ type: "stall", id: 7, x: 80, y: 20, width: 30, height: 40 }],
    floor: { x: 0, y: 0, width: 120, height: 80 },
    gridSize: 5,
    clearance: 4,
    fallbackClearance: 1,
  });

  assert.equal(route, null);
});

test("only the current owner can release a stall or sink", () => {
  const resources = [{ id: 3, occupiedBy: 42 }];

  assert.equal(releaseOwnedResource(resources, 3, 99), false);
  assert.equal(resources[0].occupiedBy, 42);
  assert.equal(releaseOwnedResource(resources, 3, 42), true);
  assert.equal(resources[0].occupiedBy, null);
});

test("crowd traits distinguish stall visitors from wash-only visitors", () => {
  const femaleWashOnly = createPersonTraits({
    femaleChance: 0.5,
    stallNeedChance: 0.8,
    washAfterStallChance: 0,
    random: (() => {
      const values = [0.2, 0.9];
      return () => values.shift();
    })(),
  });
  assert.deepEqual(femaleWashOnly, { gender: "female", needsStall: false, willWash: true });

  const maleStallVisitor = createPersonTraits({
    femaleChance: 0.5,
    stallNeedChance: 0.8,
    washAfterStallChance: 0.7,
    random: (() => {
      const values = [0.8, 0.2, 0.9];
      return () => values.shift();
    })(),
  });
  assert.deepEqual(maleStallVisitor, { gender: "male", needsStall: true, willWash: false });
});

test("gendered doors accept matching people while all-gender doors accept everyone", () => {
  assert.equal(doorAllowsGender({ access: "male" }, "male"), true);
  assert.equal(doorAllowsGender({ access: "male" }, "female"), false);
  assert.equal(doorAllowsGender({ access: "female" }, "female"), true);
  assert.equal(doorAllowsGender({ access: "all" }, "male"), true);
  assert.equal(doorAllowsGender({ access: "all" }, "female"), true);
});

test("patience loses stars at T, 1.5T, 1.75T, and 1.875T", () => {
  assert.deepEqual([0, 119.9, 120, 180, 210, 225, 900].map((waitingSeconds) =>
    reviewForPerson({ waitingSeconds, patienceSeconds: 120 }).stars), [5, 5, 4, 3, 2, 1, 1]);
  assert.equal(reviewForPerson({ waitingSeconds: 120, patienceSeconds: 240 }).stars, 5);
});

test("privacy, failed routes, squeezing, and exit delays have distinct reviews", () => {
  assert.equal(reviewForPerson({ privacyExposed: true }).stars, 1);
  assert.equal(reviewForPerson({ routeFailed: true }).reason, "lost");
  assert.equal(reviewForPerson({ squeezingSeconds: 12 }).reason, "squeezing");
  assert.equal(reviewForPerson({ exitDelaySeconds: 35 }).reason, "exit");
  assert.equal(reviewForPerson({ waitingSeconds: 1000, squeezingSeconds: 12 }).stars, 1);
});

test("losing a stall on approach does not penalize the restroom design", () => {
  const review = reviewForPerson({ stallDisappointments: 20 });
  assert.equal(review.stars, 5);
  assert.equal(review.reason, "smooth");
  assert.deepEqual(review.complaints, []);
  const waited = reviewForPerson({ stallDisappointments: 20, waitingSeconds: 180, patienceSeconds: 120 });
  assert.equal(waited.stars, 3);
  assert.deepEqual(waited.complaints, ["wait"]);
});

test("squeezing is slow in a narrow aisle, while clear space offers a detour", () => {
  const options = { current: { x: 0, y: 0 }, target: { x: 60, y: 0 }, maximumStep: 5,
    occupiedPositions: [{ x: 12, y: 0 }], spacing: 15, allowSqueezing: true };
  const narrow = chooseSteeringStep({ ...options, isWalkable: (point) => Math.abs(point.y) < 0.1 });
  assert.equal(narrow.squeezing, true);
  assert.ok(narrow.position.x > 0 && narrow.position.x <= 0.700001);
  const roomy = chooseSteeringStep({ ...options, occupiedPositions: [{ x: 22, y: 0 }] });
  assert.ok(Math.abs(roomy.position.y) > 0);
  assert.ok(Math.hypot(roomy.position.x, roomy.position.y) > narrow.position.x * 3);
});

test("walking beside a door does not acquire its crossing", () => {
  const doors = [{ id: 1, x: 40, y: 50, length: 40, orientation: "horizontal" }];
  assert.equal(findPortalCrossings([{ x: 20, y: 45 }, { x: 100, y: 45 }], doors).length, 0);
  const crossing = findPortalCrossings([{ x: 60, y: 20 }, { x: 60, y: 54 }, { x: 60, y: 90 }], doors);
  assert.equal(crossing.length, 1);
  assert.equal(crossing[0].fromSide, -1);
});

test("exact collision checks do not skip a thin diagonal wall crossing", () => {
  assert.equal(segmentIntersectsRectangle({ x: 0, y: 0 }, { x: 100, y: 100 },
    { x: 50.1, y: 50, width: 0.2, height: 10 }), true);
});

test("routes keep human clearance at the floor boundary", () => {
  const route = findWalkablePath({ start: { x: 10, y: 10 }, end: { x: 90, y: 90 },
    floor: { x: 0, y: 0, width: 100, height: 100 }, fixtures: [], clearance: 12 });
  assert.equal(route, null);
});
