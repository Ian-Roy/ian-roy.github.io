const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd } = require('./scenarios.cjs');

test('an 80-person rush finishes without body overlap, lost washes, or safeguard removals', () => {
  const h = createHarness({seed:217});
  h.evaluate(simpleRoom + fixedCrowd(80));
  const result = h.snapshot(`(() => {
    let closest=Infinity,overlaps=0;
    for(let step=0;step<24000 && state.simulationRunning;step++) {
      stepSimulation(50);
      if(step%20) continue;
      const bodies=state.people.filter(person=>!terminalStatuses.has(person.status)
        && person.status!=='usingStall' && person.currentPosition && !person.currentPosition.offstage);
      for(let a=0;a<bodies.length;a++) for(let b=a+1;b<bodies.length;b++) {
        const distance=Math.hypot(bodies[a].currentPosition.x-bodies[b].currentPosition.x,
          bodies[a].currentPosition.y-bodies[b].currentPosition.y);
        closest=Math.min(closest,distance);
        if(distance<PERSON_SPACING-0.001) overlaps++;
      }
    }
    return {closest,overlaps,seconds:state.simulationTime/1000,
      done:state.people.filter(person=>person.status==='done').length,
      removals:state.diagnostics.filter(event=>event.action==='removed').length,
      failed:state.people.filter(person=>person.routeFailed).length,
      washes:state.people.filter(person=>person.completedWash).length,
      plannedWashes:state.people.filter(person=>person.willWash).length};
  })()`);
  assert.equal(result.done,80,JSON.stringify(result));
  assert.equal(result.overlaps,0,JSON.stringify(result));
  assert.equal(result.removals,0,JSON.stringify(result));
  assert.equal(result.failed,0,JSON.stringify(result));
  assert.equal(result.washes,result.plannedWashes,JSON.stringify(result));
});
