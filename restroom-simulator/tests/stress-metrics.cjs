const assert = require('node:assert/strict');

// This function is injected unchanged into the browser or VM. It observes the
// real application; it does not replace routing, collision, or decision code.
function createStressMonitor() {
  const metrics = { steps: 0, minimumSeparation: Infinity, bodyOverlapSamples: 0,
    boundaryViolations: 0, ownershipViolations: 0, maximumRouteCacheSize: 0,
    firstOverlap: null, firstBoundaryViolation: null, firstOwnershipViolation: null };
  const tolerance = 0.001;
  function sample() {
    metrics.steps += 1;
    metrics.maximumRouteCacheSize = Math.max(metrics.maximumRouteCacheSize, routeCache.size);
    // Include people using a stall: separate compartments do not excuse
    // overlapping floor coordinates. Offstage and terminal people have left.
    const bodies = state.people.filter(person => !terminalStatuses.has(person.status)
      && person.currentPosition && !person.currentPosition.offstage)
      .sort((a, b) => a.currentPosition.x - b.currentPosition.x);
    for (let a = 0; a < bodies.length; a += 1) {
      const first = bodies[a], point = first.currentPosition;
      const outsideFloor = point.x < FLOOR.x + PERSON_CLEARANCE - tolerance
        || point.x > FLOOR.x + FLOOR.width - PERSON_CLEARANCE + tolerance
        || point.y < FLOOR.y + PERSON_CLEARANCE - tolerance
        || point.y > FLOOR.y + FLOOR.height - PERSON_CLEARANCE + tolerance;
      if (outsideFloor || CLOSED_SITE_AREAS.some(area =>
        segmentIntersectsRectangle(point, point, area, PERSON_CLEARANCE - tolerance))) {
        metrics.boundaryViolations += 1;
        metrics.firstBoundaryViolation ??= { atSeconds: state.simulationTime / 1000,
          id: first.id, status: first.status, position: { ...point } };
      }
      for (let b = a + 1; b < bodies.length; b += 1) {
        const other = bodies[b], second = other.currentPosition;
        // Exact distance only needs pairs whose x gap could improve the
        // smallest observed gap or violate the physical body spacing.
        if (second.x - point.x > Math.max(PERSON_SPACING, metrics.minimumSeparation)) break;
        const distance = Math.hypot(second.x - point.x, second.y - point.y);
        metrics.minimumSeparation = Math.min(metrics.minimumSeparation, distance);
        if (distance < PERSON_SPACING - tolerance) {
          metrics.bodyOverlapSamples += 1;
          metrics.firstOverlap ??= { atSeconds: state.simulationTime / 1000, distance,
            people: [first, other].map(person => ({ id: person.id, status: person.status,
              position: { ...person.currentPosition } })) };
        }
      }
    }
    for (const [kind, fixtures] of [['Stall', state.stalls], ['Sink', state.sinks]]) {
      for (const fixture of fixtures) {
        const users = state.people.filter(person => person.status === `using${kind}`
          && person[`assigned${kind}Id`] === fixture.id);
        const owner = fixture.occupiedBy === null ? null : state.people.find(person => person.id === fixture.occupiedBy);
        if (users.length > 1 || (users.length && fixture.occupiedBy !== users[0].id)
          || (fixture.occupiedBy !== null && (!owner || terminalStatuses.has(owner.status)
            || owner[`assigned${kind}Id`] !== fixture.id))) {
          metrics.ownershipViolations += 1;
          metrics.firstOwnershipViolation ??= { atSeconds: state.simulationTime / 1000,
            kind, fixtureId: fixture.id, ownerId: fixture.occupiedBy, userIds: users.map(person => person.id) };
        }
      }
    }
  }
  function snapshot() {
    const counts = {};
    state.people.forEach(person => { counts[person.status] = (counts[person.status] ?? 0) + 1; });
    return { ...metrics, minimumSeparation: Number.isFinite(metrics.minimumSeparation) ? metrics.minimumSeparation : null,
      seconds: state.simulationTime / 1000, finished: !state.simulationRunning, counts,
      fixtureClaimsReleased: [...state.stalls, ...state.sinks].every(fixture => fixture.occupiedBy === null),
      doorLeasesReleased: state.doors.every(door => door.inTransitBy === null && door.occupiedBy === null),
      report: state.report && { status: state.report.status, served: state.report.served, failed: state.report.failed,
        recovered: state.report.recovered, reviews: state.report.reviews.length,
        plannedWashes: state.report.plannedWashes, completedWashes: state.report.completedWashes },
      diagnostics: state.diagnostics,
      pending: state.people.filter(person => person.status !== 'done').slice(0, 12).map(person => ({
        id: person.id, status: person.status, position: person.currentPosition, target: person.moveTo,
        nextWaypoint: person.movementPath?.[person.movementWaypointIndex], watchdog: person.watchdog,
        assignedStallId: person.assignedStallId, assignedSinkId: person.assignedSinkId,
        waitingDoorId: person.waitingDoorId, trafficYieldFor: person.trafficYield?.forPersonId })) };
  }
  return { sample, snapshot };
}

function assertStressResult(result, count = 320) {
  const detail = JSON.stringify(result);
  assert.equal(result.finished, true, `Simulation exceeded 3,600 simulated seconds: ${detail}`);
  assert.equal(result.counts.done, count, detail);
  assert.equal(result.bodyOverlapSamples, 0, detail);
  assert.equal(result.boundaryViolations, 0, detail);
  assert.equal(result.ownershipViolations, 0, detail);
  assert.equal(result.report?.reviews, count, detail);
  assert.equal(result.report?.failed, 0, detail);
  assert.equal(result.report?.recovered, 0, detail);
  assert.equal(result.report?.completedWashes, result.report?.plannedWashes, detail);
  assert.ok(result.maximumRouteCacheSize <= 2048, detail);
  assert.equal(result.fixtureClaimsReleased, true, detail);
  assert.equal(result.doorLeasesReleased, true, detail);
}

module.exports = { createStressMonitor, assertStressResult };
