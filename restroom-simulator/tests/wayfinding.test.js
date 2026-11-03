const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd, runUntilFinished } = require('./scenarios.cjs');

const signedMaze = simpleRoom + `
  state.stalls = state.stalls.slice(0, 1);
  state.walls.push(
    {id:90,x:216,y:300,length:400,orientation:'horizontal'},
    {id:91,x:448,y:200,length:656,orientation:'horizontal'}
  );
  state.signs = [
    {id:1,kind:'stalls',x:520,y:400,rotation:0},
    {id:2,kind:'stalls',x:650,y:240,rotation:180}
  ];
`;

const waitingVisitor = `
  Object.assign(state.people[0], {needsStall:true,willWash:false,status:'waitingInside',assignedSinkId:null,
    currentPosition:{x:360,y:480},lookoutPosition:{x:360,y:480},readyToChooseAt:0});
  state.sinks.forEach(sink => sink.occupiedBy = null);
`;

test('a chain of visible arrows guides a complete visit through alternating blind aisles', () => {
  const h = createHarness();
  h.evaluate(signedMaze + fixedCrowd(1) + waitingVisitor);
  assert.equal(h.evaluate('state.stalls.some(stall => canSeeStall(state.people[0], stall))'), false);
  assert.deepEqual(h.snapshot('getVisibleWayfindingRoutes(state.people[0], "stalls").map(option => option.sign.id)'), [1]);
  h.evaluate(`
    state.unseenStallChoices = 0;
    const originalWayfindingStart = startMovement;
    startMovement = (person, route, now) => {
      if (person.status === 'enteringStall'
        && !canSeeStall(person, state.stalls.find(stall => stall.id === person.assignedStallId))) {
        state.unseenStallChoices += 1;
      }
      originalWayfindingStart(person, route, now);
    };
    assignWaitingPeople(0);
  `);
  assert.equal(h.evaluate('state.people[0].status'), 'exploring');
  assert.equal(h.evaluate('state.people[0].purposefulSearch'), true);
  assert.equal(h.evaluate('state.people[0].assignedStallId'), null);
  const result = runUntilFinished(h, 180);
  assert.equal(result.counts.done, 1, JSON.stringify(result));
  assert.equal(result.invalidOccupancies, 0);
  assert.equal(h.evaluate('state.unseenStallChoices'), 0);
  assert.equal(h.evaluate('state.people[0].routeFailed'), false);
  assert.equal(h.evaluate('state.people[0].explorationCount'), 0);
  assert.deepEqual(h.snapshot('state.people[0].wayfindingSignsVisited'), [1, 2]);
  assert.equal(h.evaluate('state.report.fixtures.find(fixture => fixture.type === "stall").visits'), 1);
});

test('reading a stalls arrow does not reveal whether a hidden stall is free', () => {
  const decisions = [null, 999].map(occupiedBy => {
    const h = createHarness();
    h.evaluate(signedMaze + fixedCrowd(1) + waitingVisitor + `
      state.stalls[0].occupiedBy = ${occupiedBy};
      assignWaitingPeople(0);
    `);
    return h.snapshot(`({status:state.people[0].status,stall:state.people[0].assignedStallId,
      path:state.people[0].movementPath,signs:state.people[0].wayfindingSignsVisited})`);
  });
  assert.equal(decisions[0].status, 'exploring');
  assert.equal(decisions[0].stall, null);
  assert.deepEqual(decisions[0], decisions[1]);
});

test('a visible wall-adjacent arrow can be read without walking into its wall clearance', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(1) + `
    state.simulationRunning = false;
    state.stalls = []; state.sinks = [];
    state.walls.push({id:90,x:400,y:300,length:300,orientation:'horizontal'});
    state.signs = [{id:1,kind:'stalls',x:480,y:308,rotation:0}];
    Object.assign(state.people[0], {gender:'female',currentPosition:{x:500,y:400}});
  `);
  assert.equal(h.evaluate('hasLineOfSight(state.people[0].currentPosition, {x:516,y:322}, getNavigationFixtures("female"))'), true);
  assert.equal(h.evaluate('findWalkablePath(state.people[0].currentPosition, {x:516,y:322}, [], "female", "inside")'), null);
  const route = h.snapshot('getVisibleWayfindingRoutes(state.people[0], "stalls")[0]?.route');
  assert.ok(route);
  assert.ok(route.at(-1).x > 516);
  assert.ok(h.evaluate(`(() => {
    const route = getVisibleWayfindingRoutes(state.people[0], 'stalls')[0].route;
    return route.slice(1).every((point, index) => movementSegmentIsWalkable(state.people[0], route[index], point));
  })()`));
});

test('remembered stalls guide visitors back to an observation point without revealing current occupancy', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.walls.push({id:90,x:216,y:300,length:400,orientation:'horizontal'});`
    + fixedCrowd(1) + waitingVisitor + `
      state.people[0].currentPosition = {x:680,y:240};
      state.people[0].lookoutPosition = {x:680,y:240};
      state.stalls.forEach(stall => stall.occupiedBy = 999);
      assignWaitingPeople(0);
    `);
  assert.equal(h.evaluate('state.people[0].status'), 'waitingInside');
  assert.ok(h.evaluate('state.people[0].stallSightings.length') > 0);
  assert.deepEqual(h.snapshot('state.people[0].stallSightings[0].position'), { x:680, y:240 });
  h.evaluate(`
    state.people[0].currentPosition = {x:360,y:480};
    state.people[0].explorationCount = 12;
    state.stalls.forEach(stall => stall.occupiedBy = null);
    assignWaitingPeople(50);
  `);
  assert.equal(h.evaluate('state.people[0].status'), 'exploring');
  assert.equal(h.evaluate('state.people[0].assignedStallId'), null);
  assert.equal(h.evaluate('state.people[0].purposefulSearch'), true);
  assert.deepEqual(h.snapshot('state.people[0].movementPath.at(-1)'), { x:680, y:240 });
  assert.match(h.evaluate('state.people[0].searchOpeningsVisited.at(-1)'), /^remembered:/);
});

test('signs support preview, move, rotate, duplicate and delete without becoming obstacles', () => {
  const h = createHarness();
  h.evaluate(`
    state.stalls = []; state.sinks = []; state.walls = []; state.doors = []; state.signs = [];
    const originalSign = createWayfindingSign(480, 320, 'exit', 270);
    state.selectedFixture = {type:'sign', id:originalSign.id};
    rotateSelectedFixture();
    state.builderGesture = {type:'sign',fixture:originalSign,offset:{x:12,y:10},pointerId:1,moved:true};
    updateBuilderPreview(state.builderGesture, {x:652,y:370});
  `);
  assert.deepEqual(h.snapshot('({x:state.signs[0].x,y:state.signs[0].y,rotation:state.signs[0].rotation})'),
    { x:480, y:320, rotation:0 });
  assert.deepEqual(h.snapshot('state.builderGesture.placement'), { x:640, y:360, rotation:0 });
  h.evaluate('commitBuilderGesture(state.builderGesture);cancelBuilderGesture();duplicateSelectedFixture();');
  assert.deepEqual(h.snapshot('state.signs.map(sign => ({x:sign.x,y:sign.y,rotation:sign.rotation,kind:sign.kind}))'), [
    { x:640, y:360, rotation:0, kind:'exit' }, { x:720, y:360, rotation:0, kind:'exit' },
  ]);
  assert.equal(h.evaluate('getNavigationFixtures().some(fixture => fixture.type === "sign")'), false);
  assert.deepEqual(h.snapshot('findWalkablePath({x:600,y:374},{x:840,y:374})'), [{ x:600, y:374 }, { x:840, y:374 }]);
  h.evaluate('deleteSelectedFixture();');
  assert.equal(h.evaluate('state.signs.length'), 1);
  assert.equal(h.evaluate('state.signs[0].x'), 640);
  assert.equal(h.evaluate('state.selectedFixture'), null);
});

test('an exit arrow preserves the stall doorway prefix, ownership clearance and real exit crossing', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(1) + `
    state.simulationRunning = false;
    state.signs = [{id:1,kind:'exit',x:650,y:300,rotation:90}];
    const exitingVisitor = state.people[0];
    exitingVisitor.assignedStallId = 1;
    exitingVisitor.currentPosition = getStallCenter(1);
    state.stalls[0].occupiedBy = exitingVisitor.id;
    state.testExitRoute = createExitPath(exitingVisitor, exitingVisitor.currentPosition, [fixtureKey('stall', 1)]);
  `);
  assert.ok(h.evaluate('state.testExitRoute'));
  assert.deepEqual(h.snapshot('state.testExitRoute[0]'), h.snapshot('getStallCenter(1)'));
  assert.deepEqual(h.snapshot('state.testExitRoute[2]'), h.snapshot('getStallDoorApproach(1)'));
  assert.deepEqual(h.snapshot('state.testExitRoute.ignoredFixtureKeys'), ['stall:1']);
  assert.deepEqual(h.snapshot('state.testExitRoute.exitPoint'), h.snapshot('state.testExitRoute.at(-1)'));
  assert.equal(h.evaluate('pointIsInsideRoom(state.testExitRoute.exitPoint)'), false);
  assert.ok(h.evaluate(`(() => {
    const waypoint = getVisibleWayfindingRoutes(state.people[0], 'exit', getStallDoorApproach(1))[0].route.at(-1);
    return state.testExitRoute.some(point => point.x === waypoint.x && point.y === waypoint.y);
  })()`));
  assert.deepEqual(h.snapshot('findPortalCrossings(state.testExitRoute,state.doors).map(crossing => crossing.doorId)'), [1]);
});
