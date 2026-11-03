const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd } = require('./scenarios.cjs');
const { createStressMonitor, assertStressResult } = require('./stress-metrics.cjs');

test('the stress observer validates real completed visits and resource cleanup', () => {
  const h = createHarness({ seed: 217 });
  h.evaluate(simpleRoom + fixedCrowd(8));
  h.evaluate(`const monitor=(${createStressMonitor.toString()})();monitor.sample();
    for(let step=0;step<12000 && state.simulationRunning;step+=1){stepSimulation(50);monitor.sample();}`);
  const result = h.snapshot('monitor.snapshot()');
  assertStressResult(result, 8);
  assert.ok(result.steps > 100);
  assert.ok(result.minimumSeparation >= 31.999);
  assert.equal(result.report.completedWashes, 6);
});

test('the stress observer retains transient body, boundary, and ownership violations after they clear', () => {
  const h = createHarness({ seed: 217 });
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate(`
    const monitor=(${createStressMonitor.toString()})();
    state.people.forEach((person,index)=>Object.assign(person,{status:'waiting',
      currentPosition:{x:600+index*16,y:48},assignedStallId:null,assignedSinkId:null}));
    state.stalls[0].occupiedBy=1;
    monitor.sample();
    state.people.forEach((person,index)=>person.currentPosition={x:600+index*48,y:300});
    state.stalls[0].occupiedBy=null;
    monitor.sample();
  `);
  const result = h.snapshot('monitor.snapshot()');
  assert.equal(result.steps, 2);
  assert.equal(result.bodyOverlapSamples, 1);
  assert.equal(result.minimumSeparation, 16);
  assert.equal(result.boundaryViolations, 2);
  assert.equal(result.ownershipViolations, 1);
  assert.deepEqual(result.firstOverlap.people.map(person => person.id), [1, 2]);
  assert.equal(result.firstBoundaryViolation.position.y, 48);
  assert.equal(result.firstOwnershipViolation.fixtureId, 1);
});
