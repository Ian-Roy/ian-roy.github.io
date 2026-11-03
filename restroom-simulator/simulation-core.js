/*
 * STALL LAB — TESTABLE SIMULATION CORE
 * --------------------------------------------------------------------------
 * This file contains the parts of the simulator that do not need the DOM or
 * D3: probability distributions, route finding, movement math, and resource
 * ownership. Keeping these functions pure makes them easy to test.
 *
 * The small wrapper below supports both environments used by this project:
 *
 *   Browser: window.SimulationCore.findWalkablePath(...)
 *   Node:    const core = require("./simulation-core.js")
 *
 * This pattern avoids introducing a build step just to share the same code.
 */
(function exposeSimulationCore(root, createCore) {
  const core = createCore();

  if (typeof module === "object" && module.exports) {
    module.exports = core;
  }

  if (root) {
    root.SimulationCore = core;
  }
}(typeof globalThis !== "undefined" ? globalThis : this, function createSimulationCore() {
  "use strict";

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function fixtureKey(type, id) {
    return `${type}:${id}`;
  }

  // -------------------------------------------------------------------------
  // DISTRIBUTIONS
  // -------------------------------------------------------------------------

  function getSkewAmount(family) {
    // The crowd editor now passes a continuous skew value. Keep accepting the
    // original family names so saved examples and small external callers remain
    // compatible with the simpler three-preset API.
    if (Number.isFinite(family)) return clamp(family, -8, 8);
    if (family === "right") return 5;
    if (family === "left") return -5;
    return 0;
  }

  function getSkewParameters(family, standardDeviation) {
    const skew = getSkewAmount(family);
    const delta = skew / Math.sqrt(1 + skew ** 2);
    const meanShift = delta * Math.sqrt(2 / Math.PI);

    // Skew-normal variance is scale² × (1 - 2δ²/π). Solving for scale keeps
    // the user's σ control equal to the generated standard deviation.
    const varianceFactor = 1 - (2 * delta ** 2) / Math.PI;
    const scale = standardDeviation / Math.sqrt(varianceFactor);
    return { skew, delta, meanShift, scale };
  }

  function randomStandardNormal(random) {
    // Box–Muller turns two uniform random numbers into one normal value.
    // Accepting `random` as an argument lets tests supply a repeatable seed.
    let first = 0;
    let second = 0;
    while (first === 0) first = random();
    while (second === 0) second = random();
    return Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second);
  }

  function sampleDistribution({
    mean,
    deviation,
    family = "normal",
    minimum = -Infinity,
    maximum = Infinity,
    decimalPlaces = 1,
    random = Math.random,
  }) {
    const { skew, delta, meanShift, scale } = getSkewParameters(family, deviation);
    let sampled = mean;

    // Rejection sampling retries out-of-range values. This avoids unnatural
    // piles exactly on the minimum and maximum of a chart.
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (skew === 0) {
        sampled = mean + deviation * randomStandardNormal(random);
      } else {
        const firstNormal = randomStandardNormal(random);
        const secondNormal = randomStandardNormal(random);
        const correlated = delta * firstNormal + Math.sqrt(1 - delta ** 2) * secondNormal;
        const skewSample = firstNormal >= 0 ? correlated : -correlated;
        sampled = mean + scale * (skewSample - meanShift);
      }

      if (sampled >= minimum && sampled <= maximum) break;
    }

    const precision = 10 ** decimalPlaces;
    return Math.round(clamp(sampled, minimum, maximum) * precision) / precision;
  }

  function distributionDensity(value, mean, deviation, family) {
    const { skew, meanShift, scale } = getSkewParameters(family, deviation);
    const standardized = (value - mean) / scale + meanShift;
    return 2 * normalDensity(standardized) * normalCdf(skew * standardized);
  }

  function normalDensity(value) {
    return Math.exp(-0.5 * value ** 2) / Math.sqrt(2 * Math.PI);
  }

  function normalCdf(value) {
    return 0.5 * (1 + approximateErf(value / Math.sqrt(2)));
  }

  function approximateErf(value) {
    // Abramowitz and Stegun 7.1.26 is accurate enough for an SVG curve.
    const sign = Math.sign(value) || 1;
    const absolute = Math.abs(value);
    const t = 1 / (1 + 0.3275911 * absolute);
    const polynomial =
      (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    return sign * (1 - polynomial * Math.exp(-(absolute ** 2)));
  }

  // -------------------------------------------------------------------------
  // MOVEMENT MATH
  // -------------------------------------------------------------------------

  function joinPathParts(...parts) {
    const joined = parts.flat().filter(Boolean);
    return joined.filter((point, index) => {
      if (index === 0) return true;
      const previous = joined[index - 1];
      return point.x !== previous.x || point.y !== previous.y;
    });
  }

  function pathLength(points) {
    let length = 0;
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      length += Math.hypot(end.x - start.x, end.y - start.y);
    }
    return length;
  }

  function calculateTravelMilliseconds(path, pixelsPerMetre, walkingSpeed, minimumMilliseconds = 120) {
    if (pixelsPerMetre <= 0) throw new RangeError("pixelsPerMetre must be greater than zero");
    if (walkingSpeed <= 0) throw new RangeError("walkingSpeed must be greater than zero");

    const distanceInMetres = pathLength(path) / pixelsPerMetre;
    return Math.max(minimumMilliseconds, (distanceInMetres / walkingSpeed) * 1000);
  }

  function pointAlongPath(points, progress) {
    if (!points?.length) return null;
    if (points.length === 1) return points[0];

    const safeProgress = clamp(progress, 0, 1);
    const totalLength = pathLength(points);
    let remainingDistance = safeProgress * totalLength;

    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      const segmentLength = Math.hypot(end.x - start.x, end.y - start.y);

      if (remainingDistance <= segmentLength) {
        const localProgress = segmentLength ? remainingDistance / segmentLength : 0;
        return {
          x: start.x + (end.x - start.x) * localProgress,
          y: start.y + (end.y - start.y) * localProgress,
        };
      }
      remainingDistance -= segmentLength;
    }

    return points.at(-1);
  }

  function movementWouldOverlap(current, desired, occupiedPositions, spacing) {
    let currentOverlap = 0;
    let desiredOverlap = 0;
    for (const other of occupiedPositions) {
      const desiredDistance = Math.hypot(desired.x - other.x, desired.y - other.y);
      const currentDistance = Math.hypot(current.x - other.x, current.y - other.y);
      // Never introduce a NEW overlap in open space. After squeezing through
      // a choke, though, a cluster needs to unpack: moving away from everyone
      // simultaneously is mathematically impossible when surrounded. Permit
      // a step that reduces total penetration, even if one old overlap grows.
      if (currentDistance >= spacing
        && distanceToSegment(other, current, desired) < spacing - 1e-8) return true;
      currentOverlap += Math.max(0,spacing-currentDistance) ** 2;
      desiredOverlap += Math.max(0,spacing-desiredDistance) ** 2;
    }
    return desiredOverlap > 0 && desiredOverlap >= currentOverlap - 1e-8;
  }

  function chooseSteeringStep({
    current,
    target,
    maximumStep,
    occupiedPositions,
    spacing,
    sidePreference = 1,
    isWalkable = () => true,
    allowSqueezing = false,
    squeezeSpeed = 0.14,
    minimumForwardProgress = 0,
    previousDirection = null,
    neighbors = null,
    timeStep = 0.05,
    previousVelocity = null,
    allowRetreat = false,
  }) {
    // The live model supplies velocities. Keep the position-only form for
    // small geometry examples and older callers, but never use its overlap
    // fallback for a pedestrian with a measured velocity.
    if (neighbors) return chooseAnticipatoryStep({ current, target, maximumStep,
      neighbors, occupiedPositions, spacing, sidePreference, isWalkable, timeStep,
      previousVelocity, previousDirection, allowRetreat });
    const deltaX = target.x - current.x;
    const deltaY = target.y - current.y;
    const distance = Math.hypot(deltaX, deltaY);
    if (distance < 1e-6) return { position: { ...target }, blocked: false, turnAngle: 0 };

    const step = Math.min(maximumStep, distance);
    if (step <= 1e-8) return { position: { ...current }, blocked: true, turnAngle: 0, speedFactor: 0, squeezing: false };
    const preferredAngle = Math.atan2(deltaY, deltaX);
    const straight = { x: current.x + deltaX / distance * step, y: current.y + deltaY / distance * step };
    // Most steps are in empty space. Avoid scoring twelve alternate turns
    // when no nearby body or wall could change a straight, full-speed step.
    const horizon = Math.min(distance, Math.max(step, spacing * 1.5));
    const aheadStraight = { x: current.x + deltaX / distance * horizon, y: current.y + deltaY / distance * horizon };
    if (isWalkable(straight) && isWalkable(aheadStraight)
      && occupiedPositions.every(other => distanceToSegment(other, current, aheadStraight) >= spacing * 1.15)) {
      return { position: straight, blocked: false, turnAngle: 0, speedFactor: 1, squeezing: false };
    }
    const preferredSide = sidePreference < 0 ? -1 : 1;
    const angleOffsets = [
      0,
      26 * preferredSide, -26 * preferredSide,
      52 * preferredSide, -52 * preferredSide,
      78 * preferredSide, -78 * preferredSide,
      100 * preferredSide, -100 * preferredSide,
      130 * preferredSide, -130 * preferredSide,
      180,
    ];

    let bestClear = null;
    let bestForwardClear = null;
    let bestSqueeze = null;
    const previousLength = previousDirection ? Math.hypot(previousDirection.x, previousDirection.y) : 0;
    const currentlyOverlapping = occupiedPositions.some(other =>
      Math.hypot(other.x - current.x, other.y - current.y) < spacing - 1e-8);
    for (const offset of angleOffsets) {
      const angle = preferredAngle + offset * Math.PI / 180;
      let candidate = {
        x: current.x + Math.cos(angle) * step,
        y: current.y + Math.sin(angle) * step,
      };
      if (!isWalkable(candidate)) continue;
      const closesGap = movementWouldOverlap(current, candidate, occupiedPositions, spacing);
      if (closesGap && !allowSqueezing) continue;
      // Escaping an existing overlap must be fast, not penalized again. Only
      // moving INTO somebody's space is a squeeze. Prefer any useful clear
      // step before considering overlap, even when squeezing is permitted.
      const overlapping = closesGap ? occupiedPositions.filter((other) =>
        distanceToSegment(other, current, candidate) < spacing).length : 0;
      const speedFactor = allowSqueezing && overlapping ? squeezeSpeed / Math.sqrt(overlapping) : 1;
      if (speedFactor < 1) {
        candidate = {
          x: current.x + Math.cos(angle) * step * speedFactor,
          y: current.y + Math.sin(angle) * step * speedFactor,
        };
      }
      // Look a body-length ahead. A roomy detour should win before two people
      // touch, but squeezing remains possible when a narrow aisle has no such
      // alternative. Scores describe progress, crowding, and a small turn cost.
      const lookAhead = Math.min(distance, Math.max(step, spacing * 1.5));
      const ahead = { x: current.x + Math.cos(angle) * lookAhead, y: current.y + Math.sin(angle) * lookAhead };
      const crowdCost = occupiedPositions.reduce((sum, other) => {
        const separation = distanceToSegment(other, current, ahead);
        return sum + Math.max(0, 1 - separation / (spacing * 1.15));
      }, 0);
      // Use the actual change in distance. Near the destination, a nominally
      // "forward" sideways step can still carry somebody farther away and
      // keep them orbiting the same occupied point indefinitely.
      const forwardProgress = (distance - Math.hypot(target.x - candidate.x, target.y - candidate.y)) / step;
      // Small differences in crowd scores should not reverse a pedestrian's
      // passing direction every frame. Keep a gentle preference for their
      // previous movement, while still allowing an immediate clear straight
      // route through the fast path above.
      const turnCost = previousLength > 1e-8
        ? 0.18 * (1 - (Math.cos(angle) * previousDirection.x + Math.sin(angle) * previousDirection.y) / previousLength)
        : 0;
      const score = forwardProgress
        - crowdCost * (overlapping && allowSqueezing ? 0.04 : 1.1)
        - Math.abs(offset) / 900
        - turnCost
        - (offset * preferredSide < 0 ? 0.01 : 0)
        - (isWalkable(ahead) ? 0 : 0.8);
      const choice = {
        position: candidate, blocked: false, turnAngle: offset, speedFactor,
        squeezing: speedFactor < 1, score, forwardProgress,
      };
      if (choice.squeezing) {
        if (!bestSqueeze || score > bestSqueeze.score) bestSqueeze = choice;
      } else {
        if (!bestClear || score > bestClear.score) bestClear = choice;
        if (forwardProgress > minimumForwardProgress
          && (!bestForwardClear || score > bestForwardClear.score)) bestForwardClear = choice;
      }
    }
    // In a confirmed choke point the caller can reject near-perpendicular
    // shuffling: otherwise it repeatedly beats a slow but useful squeeze.
    // Waiting briefly behind a person is preferable to repeatedly backing
    // away and returning to the same spot. Retreat is still necessary when
    // it releases an overlap that already exists.
    return bestForwardClear ?? bestSqueeze ?? (currentlyOverlapping ? bestClear : null)
      ?? { position: { ...current }, blocked: true, turnAngle: 0, speedFactor: 0, squeezing: false };
  }

  // Pedestrians choose a direction AND a speed. The old model only tested a
  // full stride against frozen neighbors, so people met at contact and then
  // crawled through each other. Here headway sets a continuous speed limit,
  // and predicted closest approach encourages an early, consistent sidestep.
  // This is a small velocity-sampling model inspired by the collision-free
  // speed / anticipation models, not an implementation of ORCA or a fitted
  // model of a particular building. Distances are pixels, times are seconds.
  function chooseAnticipatoryStep({ current, target, maximumStep, neighbors, occupiedPositions,
    spacing, sidePreference, isWalkable, timeStep, previousVelocity,
    previousDirection, allowRetreat }) {
    const dx = target.x - current.x, dy = target.y - current.y;
    const distance = Math.hypot(dx, dy);
    const dt = Math.max(0.001, timeStep);
    const freeSpeed = maximumStep / dt;
    const stopped = { position: { ...current }, velocity: { x: 0, y: 0 },
      blocked: true, turnAngle: 0, speedFactor: 0, squeezing: false };
    if (distance < 1e-6 || freeSpeed < 1e-6) return stopped;
    const goalAngle = Math.atan2(dy, dx);
    // Visibility controls anticipation, not solidity. A routing-only door
    // barrier or an aisle corner must never hide a body from collision tests.
    const positions = occupiedPositions ?? neighbors.map(other => other.position);
    const predictionTime = 1.35;
    const timeGap = 0.65;
    const preferredSide = sidePreference < 0 ? -1 : 1;
    const oldVelocity = previousVelocity ?? { x: 0, y: 0 };
    const oldSpeed = Math.hypot(oldVelocity.x, oldVelocity.y);
    const oldDirection = oldSpeed > freeSpeed * 0.08 ? oldVelocity : previousDirection;
    const oldLength = oldDirection ? Math.hypot(oldDirection.x, oldDirection.y) : 0;
    const overlapping = positions.some(other => Math.hypot(other.x-current.x, other.y-current.y) < spacing - 1e-6);
    const straightVelocity = { x:dx/distance*Math.min(freeSpeed,distance/dt), y:dy/distance*Math.min(freeSpeed,distance/dt) };
    const straight = { x:current.x+straightVelocity.x*dt, y:current.y+straightVelocity.y*dt };
    const forecast = Math.min(predictionTime,distance/freeSpeed);
    if (isWalkable(straight) && !movementWouldOverlap(current,straight,positions,spacing)
      && neighbors.every(other => {
      const rx=other.position.x-current.x, ry=other.position.y-current.y;
      const vx=(other.velocity?.x??0)-straightVelocity.x, vy=(other.velocity?.y??0)-straightVelocity.y;
      const t=clamp(-(rx*vx+ry*vy)/Math.max(1e-8,vx*vx+vy*vy),0,forecast);
      return Math.hypot(rx+vx*t,ry+vy*t) > spacing+freeSpeed*timeGap;
    })) return { position:straight,velocity:straightVelocity,blocked:false,turnAngle:0,
      speedFactor:Math.hypot(straightVelocity.x,straightVelocity.y)/freeSpeed,squeezing:false };
    const offsets = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90];
    if (allowRetreat || overlapping) offsets.push(110, -110, 135, -135, 180);
    // Include the previous heading so small changes in a neighbor's position
    // do not force an immediate jump to another discrete angle.
    if (oldLength > 1e-6) {
      const angle = Math.atan2(oldDirection.y, oldDirection.x) - goalAngle;
      const degrees = Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI;
      if (Math.abs(degrees) <= 95 || allowRetreat || overlapping) offsets.push(degrees / preferredSide);
    }

    let best = null;
    for (const rawOffset of offsets) {
      const offset = rawOffset * preferredSide;
      const angle = goalAngle + offset * Math.PI / 180;
      const ux = Math.cos(angle), uy = Math.sin(angle);
      let speed = Math.min(freeSpeed, distance / dt);
      // The available forward gap / time gap gives smooth following. A
      // moving leader contributes its speed; an oncoming body does not.
      for (const other of neighbors) {
        const rx = other.position.x-current.x, ry = other.position.y-current.y;
        const ahead = rx*ux + ry*uy;
        const lateral = Math.abs(rx*uy - ry*ux);
        if (ahead <= 0 || lateral >= spacing + 1) continue;
        const gap = Math.max(0, ahead - Math.sqrt((spacing+1)**2 - lateral**2));
        const leaderSpeed = Math.max(0, (other.velocity?.x ?? 0)*ux + (other.velocity?.y ?? 0)*uy);
        speed = Math.min(speed, leaderSpeed + gap / timeGap);
      }
      // Test a second, slower speed as well: crossing behind someone can be
      // more useful than taking a large lateral detour in a crowded aisle.
      for (const factor of [1, 0.5]) {
        let candidateSpeed = speed * factor;
        if (candidateSpeed < freeSpeed * 0.008) continue;
        let candidate = { x: current.x + ux*candidateSpeed*dt, y: current.y + uy*candidateSpeed*dt };
        if (!isWalkable(candidate)) continue;
        if (movementWouldOverlap(current, candidate, positions, spacing)) {
          // Find the actual remaining safe step, instead of turning a small
          // numerical contact into a whole-frame stop or allowing penetration.
          let low = 0, high = candidateSpeed;
          for (let iteration = 0; iteration < 8; iteration += 1) {
            const middle = (low+high)/2;
            const point = { x:current.x+ux*middle*dt, y:current.y+uy*middle*dt };
            if (movementWouldOverlap(current, point, positions, spacing)) high = middle;
            else low = middle;
          }
          candidateSpeed = low;
          if (candidateSpeed < freeSpeed * 0.008) continue;
          candidate = { x: current.x+ux*candidateSpeed*dt, y: current.y+uy*candidateSpeed*dt };
        }
        const vx = ux*candidateSpeed, vy = uy*candidateSpeed;
        let risk = 0;
        for (const other of neighbors) {
          const rx = other.position.x-current.x, ry = other.position.y-current.y;
          const rvx = (other.velocity?.x ?? 0)-vx, rvy = (other.velocity?.y ?? 0)-vy;
          const closing = rx*rvx + ry*rvy;
          if (closing >= 0) continue;
          const relativeSpeedSquared = rvx*rvx + rvy*rvy;
          const t = clamp(-closing / Math.max(1e-8, relativeSpeedSquared), 0, forecast);
          const separation = Math.hypot(rx+rvx*t, ry+rvy*t);
          // Only future conflicts matter here. Current bodies are handled by
          // the swept hard-body test above, even during an overlap escape.
          const proximity = clamp((spacing+8-separation)/(spacing+8), 0, 1);
          risk += proximity*proximity * (1.8-t/predictionTime);
        }
        const progress = (distance-Math.hypot(target.x-candidate.x,target.y-candidate.y)) / maximumStep;
        const turn = oldLength > 1e-6 ? 1-(ux*oldDirection.x+uy*oldDirection.y)/oldLength : 0;
        const lookDistance = Math.min(distance, Math.max(spacing, candidateSpeed*0.45));
        const ahead = { x:current.x+ux*lookDistance, y:current.y+uy*lookDistance };
        const wallCost = isWalkable(ahead) ? 0 : 0.22;
        const sideCost = offset*preferredSide < -1 ? 0.025 : 0;
        const score = progress - risk*2.2 - turn*0.1 - Math.abs(offset)/1800 - wallCost - sideCost;
        // A sideways yield is allowed when it actually releases a conflict.
        // Unnecessary backwards wandering never beats standing still.
        if (progress < -0.02 && !allowRetreat && !overlapping) continue;
        if (!best || score > best.score) best = { position:candidate, velocity:{x:vx,y:vy},
          blocked:false, turnAngle:offset, speedFactor:candidateSpeed/freeSpeed,
          squeezing:false, score, forwardProgress:progress };
      }
    }
    return best ?? stopped;
  }

  // A tiny spatial index avoids comparing every walker with the entire crowd.
  // A Map holds square buckets; a nearby query only visits neighboring buckets.
  function createSpatialIndex(items, cellSize = 64) {
    const buckets = new Map();
    const locations = new Map();
    const keyFor = point => `${Math.floor(point.x / cellSize)},${Math.floor(point.y / cellSize)}`;
    const remove = id => {
      const key = locations.get(id);
      if (key === undefined) return;
      buckets.get(key)?.delete(id);
      locations.delete(id);
    };
    const update = item => {
      remove(item.id);
      const key = keyFor(item.position);
      if (!buckets.has(key)) buckets.set(key, new Map());
      buckets.get(key).set(item.id, item);
      locations.set(item.id, key);
    };
    items.forEach(update);
    return { remove, update, nearby(point, radius) {
      const found = [];
      for (let x = Math.floor((point.x - radius) / cellSize); x <= Math.floor((point.x + radius) / cellSize); x += 1) {
        for (let y = Math.floor((point.y - radius) / cellSize); y <= Math.floor((point.y + radius) / cellSize); y += 1) {
          for (const item of buckets.get(`${x},${y}`)?.values() ?? []) {
            if (Math.hypot(item.position.x - point.x, item.position.y - point.y) <= radius) found.push(item);
          }
        }
      }
      return found;
    } };
  }

  function setBoundedCache(cache, key, value, limit = 2048) {
    if (!cache.has(key) && cache.size >= limit) cache.delete(cache.keys().next().value);
    cache.set(key, value);
  }

  // Cast short rays in all directions, stopping at the FIRST solid obstacle.
  // This visualizes what a person can see; it never changes their decisions.
  function visibilityPolygon(origin, obstacles, radius, rayCount = 96) {
    return Array.from({ length: rayCount }, (_, index) => {
      const angle = index * Math.PI * 2 / rayCount;
      const direction = { x: Math.cos(angle), y: Math.sin(angle) };
      let distance = radius;
      for (const rectangle of obstacles) {
        let near = 0;
        let far = distance;
        for (const [axis, size] of [["x", "width"], ["y", "height"]]) {
          if (Math.abs(direction[axis]) < 1e-9) {
            if (origin[axis] < rectangle[axis] || origin[axis] > rectangle[axis] + rectangle[size]) far = -1;
          } else {
            const a = (rectangle[axis] - origin[axis]) / direction[axis];
            const b = (rectangle[axis] + rectangle[size] - origin[axis]) / direction[axis];
            near = Math.max(near, Math.min(a, b));
            far = Math.min(far, Math.max(a, b));
          }
        }
        if (near <= far && far >= 0) distance = Math.min(distance, near);
      }
      return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
    });
  }

  function distanceToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1) : 0;
    return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
  }

  // Exact segment/rectangle intersection. Sampling every few pixels can miss
  // a thin wall, particularly on a diagonal or at high simulation speed.
  function segmentIntersectsRectangle(start, end, rectangle, clearance = 0) {
    let entry = 0;
    let exit = 1;
    for (const [axis, size] of [["x", "width"], ["y", "height"]]) {
      const minimum = rectangle[axis] - clearance;
      const maximum = rectangle[axis] + rectangle[size] + clearance;
      const delta = end[axis] - start[axis];
      if (Math.abs(delta) < 1e-10) {
        if (start[axis] < minimum || start[axis] > maximum) return false;
      } else {
        const first = (minimum - start[axis]) / delta;
        const last = (maximum - start[axis]) / delta;
        entry = Math.max(entry, Math.min(first, last));
        exit = Math.min(exit, Math.max(first, last));
        if (entry > exit) return false;
      }
    }
    return true;
  }

  function reviewForPerson({ waitingSeconds = 0, patienceSeconds = 120,
    squeezingSeconds = 0, exitDelaySeconds = 0, privacyExposed = false,
    routeFailed = false } = {}) {
    const patience = Math.max(1, patienceSeconds);
    const thresholds = [1, 1.5, 1.75, 1.875].map((multiple) => multiple * patience);
    let stars = 5 - thresholds.filter((threshold) => waitingSeconds >= threshold).length;
    const complaints = [];
    if (stars < 5) complaints.push("wait");
    let reason = stars < 5 ? "wait" : "smooth";
    let message = stars === 5 ? "Easy visit. Everything flowed well."
      : stars === 4 ? "A little longer in line than I wanted."
        : stars === 3 ? "The wait was frustrating."
          : stars === 2 ? "Far too much of my break was spent waiting."
            : "The wait was unbearable. I missed too much of the event.";
    const cap = (limit, code, text) => {
      complaints.push(code);
      if (limit <= stars) { stars = limit; reason = code; message = text; }
    };
    if (squeezingSeconds >= 8) cap(3, "squeezing", "The crowded aisles made it difficult to move.");
    if (exitDelaySeconds >= 30) cap(2, "exit", "Getting out was a bottleneck. Incoming traffic kept crowding the exit.");
    if (routeFailed) cap(1, "lost", "I could not find a usable route to finish my visit.");
    if (privacyExposed) cap(1, "privacy", "The stall doorway was visible from the public concourse. I did not feel private.");
    return { stars, reason, message, complaints };
  }

  function hasLineOfSight(start, end, obstacles) {
    return Boolean(start && end) && !obstacles.some((obstacle) =>
      segmentIntersectsRectangle(start, end, obstacle));
  }

  function utilizationRate(useMilliseconds, observationMilliseconds) {
    return observationMilliseconds > 0 ? clamp(useMilliseconds / observationMilliseconds, 0, 1) : 0;
  }

  function summarizeValues(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    const quantile = (fraction) => {
      if (!sorted.length) return 0;
      const position = (sorted.length - 1) * fraction;
      const lower = Math.floor(position);
      return sorted[lower] + (sorted[Math.ceil(position)] - sorted[lower]) * (position - lower);
    };
    return { count: sorted.length, mean: sorted.length ? sorted.reduce((sum, x) => sum + x, 0) / sorted.length : 0,
      median: quantile(0.5), p95: quantile(0.95), maximum: sorted.at(-1) ?? 0 };
  }

  // The front edge contains the door. A real stall is installed with its back
  // against a wall; allowing either side to count as support made rotated
  // stalls look detached even though the old validator accepted them.
  function solidStallSides(rotation = 0) {
    const sides = ["top", "right", "bottom", "left"];
    const back = sides[(rotation / 90) % 4];
    return [back];
  }

  function wallSnapCandidates({ x, y, width, height, rotation = 0, walls, maximumDistance = 64, snapStep = 8 }) {
    const allowedSides = solidStallSides(rotation);
    const candidates = [];
    for (const wall of walls) {
      if (wall.width >= width && wall.width > wall.height) {
        const snappedX = clamp(wall.x + Math.round((x - wall.x) / snapStep) * snapStep, wall.x, wall.x + wall.width - width);
        for (let offset = -64; offset <= 64; offset += snapStep) {
          const along = snappedX + offset;
          if (along < wall.x || along + width > wall.x + wall.width) continue;
          if (allowedSides.includes("top")) candidates.push({ x: along, y: wall.y + wall.height });
          if (allowedSides.includes("bottom")) candidates.push({ x: along, y: wall.y - height });
        }
      }
      if (wall.height >= height && wall.height > wall.width) {
        const snappedY = clamp(wall.y + Math.round((y - wall.y) / snapStep) * snapStep, wall.y, wall.y + wall.height - height);
        for (let offset = -64; offset <= 64; offset += snapStep) {
          const along = snappedY + offset;
          if (along < wall.y || along + height > wall.y + wall.height) continue;
          if (allowedSides.includes("left")) candidates.push({ x: wall.x + wall.width, y: along });
          if (allowedSides.includes("right")) candidates.push({ x: wall.x - width, y: along });
        }
      }
    }
    return candidates.filter((point) => Math.hypot(point.x - x, point.y - y) <= maximumDistance)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  }

  function isWallAttached(rectangle, rotation, walls, tolerance = 0.01) {
    const sides = solidStallSides(rotation);
    return walls.some((wall) => {
      const coversWidth = wall.x <= rectangle.x + tolerance
        && wall.x + wall.width >= rectangle.x + rectangle.width - tolerance;
      const coversHeight = wall.y <= rectangle.y + tolerance
        && wall.y + wall.height >= rectangle.y + rectangle.height - tolerance;
      return (coversWidth && sides.includes("top") && Math.abs(rectangle.y - wall.y - wall.height) < tolerance)
        || (coversWidth && sides.includes("bottom") && Math.abs(rectangle.y + rectangle.height - wall.y) < tolerance)
        || (coversHeight && sides.includes("left") && Math.abs(rectangle.x - wall.x - wall.width) < tolerance)
        || (coversHeight && sides.includes("right") && Math.abs(rectangle.x + rectangle.width - wall.x) < tolerance);
    });
  }

  function findPortalCrossings(path, portals) {
    const crossings = [];
    for (const portal of portals) {
      const vertical = portal.orientation === "vertical";
      const normal = vertical ? "x" : "y";
      const tangent = vertical ? "y" : "x";
      const plane = portal[normal] + (portal.thickness ?? 8) / 2;
      let travelled = 0;
      let previousCrossing = -Infinity;
      for (let index = 1; index < path.length; index += 1) {
        const a = path[index - 1];
        const b = path[index];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const delta = b[normal] - a[normal];
        const t = delta ? (plane - a[normal]) / delta : -1;
        if (t >= 0 && t <= 1) {
          let before = index - 1;
          let after = index;
          while (before >= 0 && Math.abs(path[before][normal] - plane) < 1e-6) before -= 1;
          while (after < path.length && Math.abs(path[after][normal] - plane) < 1e-6) after += 1;
          const fromSide = before >= 0 ? Math.sign(path[before][normal] - plane) : 0;
          const toSide = after < path.length ? Math.sign(path[after][normal] - plane) : 0;
          const lateral = a[tangent] + (b[tangent] - a[tangent]) * t;
          const distance = travelled + t * length;
          if (fromSide && toSide && fromSide !== toSide
            && lateral >= portal[tangent] && lateral <= portal[tangent] + portal.length
            && distance - previousCrossing > 1e-6) {
            crossings.push({ doorId: portal.id, pathDistance: distance, fromSide });
            previousCrossing = distance;
          }
        }
        travelled += length;
      }
    }
    return crossings.sort((a, b) => a.pathDistance - b.pathDistance);
  }

  function segmentAllowsDirection(start, end, portals = []) {
    return portals.every((portal) => {
      const axis = portal.orientation === "vertical" ? "x" : "y";
      const lateral = axis === "x" ? "y" : "x";
      const delta = end[axis] - start[axis];
      if (!delta || Math.sign(delta) === portal.allowedSign) return true;
      const t = (portal[axis] + (portal.thickness ?? 8) / 2 - start[axis]) / delta;
      if (t < 0 || t > 1) return true;
      const crossing = start[lateral] + (end[lateral] - start[lateral]) * t;
      return crossing < portal[lateral] || crossing > portal[lateral] + portal.length;
    });
  }

  function getDoorPassDelay(isHeldOpen, openDelay, holdDelay) {
    if (openDelay < 0 || holdDelay < 0) throw new RangeError("door delays cannot be negative");
    return isHeldOpen ? holdDelay : openDelay;
  }

  // -------------------------------------------------------------------------
  // RESOURCE OWNERSHIP
  // -------------------------------------------------------------------------

  function createPersonTraits({
    femaleChance,
    stallNeedChance,
    washAfterStallChance,
    random = Math.random,
  }) {
    const gender = random() < femaleChance ? "female" : "male";
    const needsStall = random() < stallNeedChance;

    return {
      gender,
      needsStall,
      // A wash-only visitor always needs a sink. A stall visitor makes the
      // separate post-stall hand-washing decision.
      willWash: !needsStall || random() < washAfterStallChance,
    };
  }

  function doorAllowsGender(door, gender) {
    return door.access === "all" || door.access === gender;
  }

  function releaseOwnedResource(resources, resourceId, personId) {
    const resource = resources.find((item) => item.id === resourceId);
    if (!resource || resource.occupiedBy !== personId) return false;
    resource.occupiedBy = null;
    return true;
  }

  // -------------------------------------------------------------------------
  // A* PATHFINDING
  // -------------------------------------------------------------------------

  // Every person uses the same walls. Remember grid visibility, not a person's
  // route, so hundreds of searches can share the expensive geometry checks.
  // The key includes all geometry and clearance; edited layouts cannot reuse
  // stale results. A bounded cache also keeps long builder sessions small.
  const navigationGrids = new Map();

  function findWalkablePath({
    start,
    end,
    fixtures,
    pedestrians = [],
    ignoredFixtureKeys = [],
    floor,
    gridSize = 12,
    clearance = 9,
    fallbackClearance = clearance,
    directedPortals = [],
    maximumSearchNodes = Infinity,
  }) {
    // Try a comfortable person-sized clearance first. A second search permits
    // a tight aisle while still treating every fixture interior as solid.
    return searchPathGrid({
      start, end, fixtures, pedestrians, ignoredFixtureKeys, floor, gridSize, clearance, directedPortals, maximumSearchNodes,
    }) ?? searchPathGrid({
      start,
      end,
      fixtures,
      pedestrians,
      ignoredFixtureKeys,
      floor,
      gridSize: fallbackClearance === clearance ? Math.max(2, gridSize / 2) : gridSize,
      clearance: fallbackClearance,
      directedPortals,
      maximumSearchNodes,
    });
  }

  function searchPathGrid({ start, end, fixtures, pedestrians, ignoredFixtureKeys, floor, gridSize, clearance, directedPortals, maximumSearchNodes }) {
    const ignored = new Set(ignoredFixtureKeys);
    const columnCount = Math.ceil(floor.width / gridSize);
    const rowCount = Math.ceil(floor.height / gridSize);
    const graphKey = JSON.stringify([floor, gridSize, clearance, ignoredFixtureKeys, directedPortals,
      fixtures.map((item) => [item.type, item.id, item.x, item.y, item.width, item.height]),
      pedestrians.map((person) => [person.id, person.x, person.y, person.radius])]);
    let graph = navigationGrids.get(graphKey);
    if (!graph) {
      const size = (columnCount + 1) * (rowCount + 1);
      graph = { points: new Int8Array(size).fill(-1), checked: new Uint8Array(size),
        edges: new Uint8Array(size), components: new Uint32Array(size), nextComponent: 1 };
      if (navigationGrids.size >= 64) navigationGrids.delete(navigationGrids.keys().next().value);
      navigationGrids.set(graphKey, graph);
    }
    const cellIndex = (column, row) => row * (columnCount + 1) + column;
    const inBounds = (point) => Number.isFinite(point.x) && Number.isFinite(point.y)
      && point.x >= floor.x + clearance && point.x <= floor.x + floor.width - clearance
      && point.y >= floor.y + clearance && point.y <= floor.y + floor.height - clearance;
    // A pedestrian's radius is already the required CENTER separation,
    // including this walker. Adding wall clearance would turn human bodies
    // into oversized squares and reject safe starts beside a bent queue.
    const crossesPedestrian = (a, b) => pedestrians.some((person) =>
      distanceToSegment(person, a, b) <= person.radius);
    const segmentClear = (a, b) => inBounds(a) && inBounds(b) && segmentAllowsDirection(a, b, directedPortals)
      && !fixtures.some((fixture) => !ignored.has(fixtureKey(fixture.type, fixture.id))
        && segmentIntersectsRectangle(a, b, fixture, clearance))
      && !crossesPedestrian(a, b);
    const gridPointClear = (column, row) => {
      const index = cellIndex(column, row);
      if (graph.points[index] === -1) {
        const point = cellToPoint(column, row, floor, gridSize);
        graph.points[index] = Number(inBounds(point) && !pointIsBlocked(point, ignored, clearance, fixtures)
          && !crossesPedestrian(point, point));
      }
      return graph.points[index] === 1;
    };
    if (!inBounds(start) || !inBounds(end)
      || pointIsBlocked(start, ignored, clearance, fixtures)
      || pointIsBlocked(end, ignored, clearance, fixtures)
      || crossesPedestrian(start, start) || crossesPedestrian(end, end)) return null;
    if (segmentClear(start, end)) return joinPathParts([start], [end]);

    // Attach exact endpoints to nearby visible grid nodes. Merely rounding an
    // endpoint can put its cell inside a wall even when the endpoint is clear.
    const connectors = (point, isGoal = false) => {
      const cell = pointToCell(point, floor, gridSize, columnCount, rowCount);
      const found = [];
      for (let dx = -2; dx <= 2; dx += 1) {
        for (let dy = -2; dy <= 2; dy += 1) {
          const column = cell.column + dx;
          const row = cell.row + dy;
          if (column < 0 || row < 0 || column > columnCount || row > rowCount) continue;
          const candidate = cellToPoint(column, row, floor, gridSize);
          const connects = isGoal ? segmentClear(candidate, point) : segmentClear(point, candidate);
          if (gridPointClear(column, row) && connects) found.push({ column, row, key: cellKey(column, row), point: candidate });
        }
      }
      return found;
    };
    const starts = connectors(start);
    const goalCells = connectors(end, true);
    const goals = new Set(goalCells.map((cell) => cell.key));
    if (!starts.length || !goals.size) return null;
    // Connected-component shortcuts only apply to an undirected graph.
    const knownComponent = directedPortals.length ? 0 : graph.components[cellIndex(starts[0].column, starts[0].row)];
    if (knownComponent && starts.every((cell) => graph.components[cellIndex(cell.column, cell.row)] === knownComponent)
      && !goalCells.some((cell) => graph.components[cellIndex(cell.column, cell.row)] === knownComponent)) return null;
    const frontier = [];
    const cameFrom = new Map();
    const costSoFar = new Map();
    for (const cell of starts) {
      const travelCost = Math.hypot(cell.point.x - start.x, cell.point.y - start.y);
      costSoFar.set(cell.key, travelCost);
      pushPriority(frontier, { ...cell, priority: travelCost + Math.hypot(end.x - cell.point.x, end.y - cell.point.y), travelCost });
    }

    const directions = [
      [-1, 0], [1, 0], [0, -1], [0, 1],
      [-1, -1], [-1, 1], [1, -1], [1, 1],
    ];

    let searchedNodes = 0;
    while (frontier.length) {
      // Optional LOCAL traffic detours get a work budget. Exceeding it means
      // "keep the existing route", not "this restroom is unreachable". Do
      // not cache a disconnected component from this incomplete search.
      if (searchedNodes++ >= maximumSearchNodes) return null;
      const current = popPriority(frontier);
      if (goals.has(current.key)) {
        let startKey = current.key;
        while (cameFrom.has(startKey)) startKey = cameFrom.get(startKey);
        const path = rebuildGridPath({
          cameFrom, startKey, endKey: current.key, exactStart: start, exactEnd: end, floor, gridSize,
        });
        return smoothPath(path, segmentClear);
      }

      const knownCost = costSoFar.get(current.key);
      if (current.travelCost > knownCost) continue;

      for (let direction = 0; direction < directions.length; direction += 1) {
        const [columnStep, rowStep] = directions[direction];
        const column = current.column + columnStep;
        const row = current.row + rowStep;
        if (column < 0 || row < 0 || column > columnCount || row > rowCount) continue;

        const nextKey = cellKey(column, row);
        const nextPoint = cellToPoint(column, row, floor, gridSize);
        const currentPoint = cellToPoint(current.column, current.row, floor, gridSize);
        const index = cellIndex(current.column, current.row);
        const bit = 1 << direction;
        if (!(graph.checked[index] & bit)) {
          const sideCellsClear = !(columnStep && rowStep)
            || (gridPointClear(current.column + columnStep, current.row)
              && gridPointClear(current.column, current.row + rowStep));
          if (gridPointClear(column, row) && sideCellsClear && segmentClear(currentPoint, nextPoint)) graph.edges[index] |= bit;
          graph.checked[index] |= bit;
        }
        if (!(graph.edges[index] & bit)) continue;

        const stepCost = (columnStep && rowStep ? Math.SQRT2 : 1) * gridSize;
        const newCost = knownCost + stepCost;
        if (newCost >= (costSoFar.get(nextKey) ?? Infinity)) continue;

        costSoFar.set(nextKey, newCost);
        cameFrom.set(nextKey, current.key);
        const heuristic = Math.hypot(end.x - nextPoint.x, end.y - nextPoint.y);
        pushPriority(frontier, {
          column,
          row,
          key: nextKey,
          travelCost: newCost,
          priority: newCost + heuristic,
        });
      }
    }

    const component = graph.nextComponent++;
    for (const key of costSoFar.keys()) {
      const [column, row] = key.split(",").map(Number);
      graph.components[cellIndex(column, row)] = component;
    }
    return null;
  }

  function pointToCell(point, floor, gridSize, columnCount, rowCount) {
    return {
      column: Math.round(clamp((point.x - floor.x) / gridSize, 0, columnCount)),
      row: Math.round(clamp((point.y - floor.y) / gridSize, 0, rowCount)),
    };
  }

  function cellToPoint(column, row, floor, gridSize) {
    return {
      x: Math.min(floor.x + column * gridSize, floor.x + floor.width),
      y: Math.min(floor.y + row * gridSize, floor.y + floor.height),
    };
  }

  function cellKey(column, row) {
    return `${column},${row}`;
  }

  function pointIsBlocked(point, ignored, clearance, fixtures) {
    return fixtures.some((fixture) => {
      if (ignored.has(fixtureKey(fixture.type, fixture.id))) return false;
      return point.x >= fixture.x - clearance
        && point.x <= fixture.x + fixture.width + clearance
        && point.y >= fixture.y - clearance
        && point.y <= fixture.y + fixture.height + clearance;
    });
  }

  function rebuildGridPath({ cameFrom, startKey, endKey, exactStart, exactEnd, floor, gridSize }) {
    const keys = [endKey];
    while (keys.at(-1) !== startKey) {
      const previous = cameFrom.get(keys.at(-1));
      if (!previous) return null;
      keys.push(previous);
    }
    keys.reverse();

    const gridPoints = keys.map((key) => {
      const [column, row] = key.split(",").map(Number);
      return cellToPoint(column, row, floor, gridSize);
    });

    // Keep only corners instead of returning one point per grid square.
    const corners = gridPoints.filter((point, index, points) => {
      if (index === 0 || index === points.length - 1) return true;
      const previous = points[index - 1];
      const next = points[index + 1];
      const before = [Math.sign(point.x - previous.x), Math.sign(point.y - previous.y)];
      const after = [Math.sign(next.x - point.x), Math.sign(next.y - point.y)];
      return before[0] !== after[0] || before[1] !== after[1];
    });
    return joinPathParts([exactStart], corners, [exactEnd]);
  }

  function smoothPath(path, segmentClear) {
    if (!path || path.length < 3) return path;
    const smoothed = [path[0]];
    let index = 0;
    while (index < path.length - 1) {
      let next = path.length - 1;
      // The grid finds a safe corridor. Within that corridor, walk toward the
      // farthest visible corner instead of tracing its 45-degree staircase.
      // Reuse the exact collision and one-way checks from A*, including body
      // clearance; a visually clear shortcut need not be physically usable.
      while (next > index + 1 && !segmentClear(path[index], path[next])) next -= 1;
      smoothed.push(path[next]);
      index = next;
    }
    return smoothed;
  }

  // A binary min-heap is the priority queue used by A*.
  function pushPriority(heap, item) {
    heap.push(item);
    let index = heap.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (heap[parent].priority <= heap[index].priority) break;
      [heap[parent], heap[index]] = [heap[index], heap[parent]];
      index = parent;
    }
  }

  function popPriority(heap) {
    const first = heap[0];
    const last = heap.pop();
    if (heap.length && last) {
      heap[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < heap.length && heap[left].priority < heap[smallest].priority) smallest = left;
        if (right < heap.length && heap[right].priority < heap[smallest].priority) smallest = right;
        if (smallest === index) break;
        [heap[index], heap[smallest]] = [heap[smallest], heap[index]];
        index = smallest;
      }
    }
    return first;
  }

  return {
    calculateTravelMilliseconds,
    chooseSteeringStep,
    createSpatialIndex,
    setBoundedCache,
    visibilityPolygon,
    clamp,
    createPersonTraits,
    distributionDensity,
    doorAllowsGender,
    findWalkablePath,
    fixtureKey,
    findPortalCrossings,
    getSkewParameters,
    getDoorPassDelay,
    joinPathParts,
    pathLength,
    pointAlongPath,
    movementWouldOverlap,
    reviewForPerson,
    segmentIntersectsRectangle,
    segmentAllowsDirection,
    hasLineOfSight,
    utilizationRate,
    summarizeValues,
    wallSnapCandidates,
    isWallAttached,
    releaseOwnedResource,
    sampleDistribution,
  };
}));
