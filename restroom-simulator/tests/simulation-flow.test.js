const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd, runUntilFinished } = require('./scenarios.cjs');

test('a mixed crowd finishes without duplicate stall occupancy or abandoned reservations', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(16));
  const result = runUntilFinished(h, 500);
  assert.equal(result.counts.done, 16, JSON.stringify(result));
  assert.equal(result.invalidOccupancies, 0);
  assert.equal(result.invalidSinkOccupancies, 0);
  assert.equal(h.evaluate('state.stalls.every(s => s.occupiedBy === null) && state.sinks.every(s => s.occupiedBy === null)'), true);
  assert.equal(h.evaluate('state.people.every(p => p.review.stars >= 1 && p.review.stars <= 5)'), true);
});

test('a paused model changes neither time, position, nor review', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate('state.simulationPaused = true');
  const before = h.snapshot('({time:state.simulationTime,people:state.people})');
  h.evaluate('stepSimulation(5000)');
  assert.deepEqual(h.snapshot('({time:state.simulationTime,people:state.people})'), before);
});

test('a setup validation error stays on Test and explains what needs attention', () => {
  const h = createHarness();
  h.evaluate(`state.stalls=[];state.sinks=[];state.mode='test';state.crowdConfig.count=2;
    generatePeople();state.people.forEach(person=>person.needsStall=true);
    state.mode='test';runSimulation();`);
  assert.equal(h.evaluate('state.mode'), 'test');
  assert.equal(h.evaluate('state.simulationRunning'), false);
  assert.match(h.evaluate('state.runValidationMessage'), /needs a stall/);
});

test('choosing a stall does not reserve it; physical entry claims it', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate(`state.people.forEach((p,i) => {
    p.status='waitingInside'; p.currentPosition={x:300+i*50,y:350}; p.lookoutPosition=p.currentPosition;
    p.readyToChooseAt=0; p.needsStall=true;
  }); assignWaitingPeople(0);`);
  assert.equal(h.evaluate('state.stalls.every(s => s.occupiedBy === null)'), true);
  assert.equal(h.evaluate('state.people.every(p => p.status === "enteringStall")'), true);
  h.evaluate('state.people[0].currentPosition=getStallCenter(state.people[0].assignedStallId); claimStallAfterEntry(state.people[0]);');
  assert.equal(h.evaluate('state.stalls.find(s => s.id===state.people[0].assignedStallId).occupiedBy'), 1);
});

test('arrivals yield to nearby departures at the shared doorway', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate(`state.doors[0].kind='opening'; state.doors[0].inTransitBy=null;
    state.people[0].status='enteringRestroom'; state.people[1].status='exiting';
    startMovement(state.people[0],[{x:368,y:624},{x:368,y:520}],0);
    startMovement(state.people[1],[{x:368,y:536},{x:368,y:632}],0);`);
  assert.equal(h.evaluate('handleDoorForStep(state.people[0],state.people[0].currentPosition,{x:368,y:520},0,50)'), true);
  assert.ok(h.evaluate('state.people[0].doorYieldTarget'));
  assert.equal(h.evaluate('handleDoorForStep(state.people[1],state.people[1].currentPosition,{x:368,y:632},0,50)'), false);
});

test('a sufficiently long privacy baffle blocks the concourse sightline', () => {
  const h = createHarness();
  h.evaluate(`state.stalls=[{id:1,x:400,y:88,rotation:0,occupiedBy:null}];`);
  assert.equal(h.evaluate('stallHasPublicSightline(1)'), true);
  h.evaluate(`state.walls.push({id:99,x:320,y:400,length:24,orientation:'horizontal'});`);
  assert.equal(h.evaluate('stallHasPublicSightline(1)'), true);
  h.evaluate('state.walls.at(-1).length=192');
  assert.equal(h.evaluate('stallHasPublicSightline(1)'), false);
});

test('a concourse sink route uses an exit rather than an entry-only door', () => {
  const h = createHarness();
  h.evaluate(simpleRoom);
  h.evaluate(`addDoor(216,360,'opening'); state.doors[0].flow='entry'; state.doors[1].flow='exit';
    state.sinks=[{id:1,x:80,y:400,rotation:0,occupiedBy:null}];`);
  const result = h.snapshot(`(() => { const person={gender:'male'};
    const route=createRouteLeavingFixture(person,getStallCenter(1),getSinkUsePosition(1),['stall:1']);
    return {exists:!!route,doors:route?findDoorsOnPath(route).map(d=>d.doorId):[]}; })()`);
  assert.equal(result.exists, true);
  assert.deepEqual(result.doors, [2]);
});

test('internal one-way maze portals constrain routes in the same direction as their labels', () => {
  const h = createHarness();
  h.evaluate(`addWall(600,72,'vertical',512);addDoor(600,400,'opening');
    state.doors[1].flow='exit';routeCache.clear();`);
  assert.ok(h.evaluate('findWalkablePath({x:700,y:400},{x:500,y:400},[],"male","inside")'));
  assert.equal(h.evaluate('findWalkablePath({x:500,y:400},{x:700,y:400},[],"male","inside")'), null);
});

test('sinks beyond a door do not invalidate a clear exit landing', () => {
  const h = createHarness();
  h.evaluate(simpleRoom);
  h.evaluate(`state.sinks=[{id:1,x:344,y:632,rotation:180,occupiedBy:null}];`);
  const result = h.snapshot(`(() => {
    const path = createExitPath({gender:'male'},getStallCenter(1),['stall:1']);
    return {exists:!!path,exit:path?.at(-1),crossings:path?findDoorsOnPath(path).length:0};
  })()`);
  assert.equal(result.exists, true);
  assert.equal(result.crossings, 1);
  assert.ok(result.exit.y > 660 || result.exit.x < 60);
});

test('a missing exit produces a finished failed review instead of an endless queue', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.doors[0].flow='entry';` + fixedCrowd(2));
  h.evaluate('stepSimulation(50)');
  assert.equal(h.evaluate('state.simulationRunning'), false);
  assert.equal(h.evaluate('state.people.every(p => p.status === "routeBlocked" && p.review.stars === 1)'), true);
});

test('returners join the front of their indoor queue in FILO order', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(3));
  h.evaluate(`state.people.forEach((p,i) => Object.assign(p, {
    status:'waitingInside',entryDoorId:1,currentPosition:{x:350+i*32,y:400},
    lookoutPosition:{x:350+i*32,y:400},returnQueueOrder:[0,1,2][i]}));
    reflowIndoorQueue(1,100);`);
  const positions = h.snapshot('state.people.map(p=>p.lookoutPosition)');
  assert.equal(h.evaluate('state.people[2].status'), 'returningToQueue');
  assert.equal(positions[0].x, positions[1].x);
  assert.equal(positions[1].x, positions[2].x);
  assert.ok(positions[2].y < positions[1].y && positions[1].y < positions[0].y);
});
