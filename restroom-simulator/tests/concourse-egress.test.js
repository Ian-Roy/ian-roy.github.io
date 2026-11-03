const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, stadium, fixedCrowd } = require('./scenarios.cjs');

test('a departing walker chooses another open public edge when the arrival queue occupies its original exit', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate(`
    const walker=state.people[0],queuedVisitor=state.people[1];
    state.people.forEach(person=>{clearDoorTransit(person);person.status='done';});
    Object.assign(walker,{status:'exiting',currentPosition:{x:368,y:612},
      assignedStallId:null,assignedSinkId:null});
    const originalExit=findConcourseExitPath(walker,walker.currentPosition);
    startMovement(walker,originalExit,0);
    Object.assign(queuedVisitor,{status:'waiting',currentPosition:{x:368,y:660},
      movementPath:null,assignedStallId:null,assignedSinkId:null});
    walker.watchdog={since:0};walker.nextTrafficDetourAt=0;
    state.foundAlternativeExit=tryTrafficDetour(walker,3000);
  `);
  assert.equal(h.evaluate('state.foundAlternativeExit'), true);
  assert.deepEqual(h.snapshot('originalExit.at(-1)'), { x: 368, y: 671 });
  assert.notDeepEqual(h.snapshot('walker.moveTo'), h.snapshot('originalExit.at(-1)'));
  assert.equal(h.evaluate('hasReachedPublicEdge(walker.moveTo)'), true);
  assert.equal(h.evaluate('walker.movementTrafficCircles.length'), 1,
    'the arrival queue is represented by a physical round body in the detour');
  assert.equal(h.evaluate(`walker.movementPath.slice(1).every((point,index)=>{
    const start=walker.movementPath[index];
    return walker.movementTrafficCircles.every(body=>distanceToSegment(body,start,point)>body.radius)
      && !segmentIntersectsRectangle(start,point,ROOM,PERSON_CLEARANCE)
      && CLOSED_SITE_AREAS.every(area=>!segmentIntersectsRectangle(start,point,area,PERSON_CLEARANCE));
  })`), true, 'the entire alternate route clears the queue and remains on public concourse floor');

  h.evaluate(`
    state.departureStayedClear=true;
    for(let step=0;step<200;step+=1){
      advanceFreeMovement(3050+step*50,50);
      state.departureStayedClear &&= Math.hypot(walker.currentPosition.x-queuedVisitor.currentPosition.x,
        walker.currentPosition.y-queuedVisitor.currentPosition.y)>=PERSON_SPACING-1e-7
        && !pointIsInsideRoom(walker.currentPosition);
    }
  `);
  assert.equal(h.evaluate('state.departureStayedClear'), true,
    'actual motion preserves body separation without entering the restroom');
  assert.equal(h.evaluate('hasReachedPublicEdge(walker.currentPosition)'), true,
    'the walker physically reaches the alternative edge without removing either person');
  assert.equal(h.evaluate('queuedVisitor.status'), 'waiting');
  assert.deepEqual(h.snapshot('queuedVisitor.currentPosition'), { x: 368, y: 660 });
  assert.equal(h.evaluate('state.diagnostics.length'), 0);
});

test('crowd-aware public egress cannot escape a sealed concourse pocket by reentering an open shell', () => {
  const h = createHarness();
  h.evaluate(`
    state.stalls=[];state.sinks=[];state.doors=[];
    state.walls=[
      {id:1,x:216,y:584,orientation:'vertical',length:72},
      {id:2,x:400,y:584,orientation:'vertical',length:72},
      {id:3,x:216,y:648,orientation:'horizontal',length:192}
    ];
    routeCache.clear();navigationCache.clear();
  `);
  const result = h.snapshot(`(() => {
    const start={x:368,y:612};
    const pedestrians=[{id:901,x:368,y:660,radius:32}];
    const unrestricted=findCorePath({start,end:{x:49,y:612},fixtures:getNavigationFixtures(),
      pedestrians,floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE});
    return {wouldEscapeThroughRoom:!!unrestricted && unrestricted.some(point=>pointIsInsideRoom(point)),
      publicRoute:findConcourseExitPath({gender:'female'},start,pedestrians)};
  })()`);
  assert.deepEqual(result, { wouldEscapeThroughRoom: true, publicRoute: null },
    'crowd detours keep the concourse route scope even when shell walls were removed');
});

test('the stadium end-bay arrival line keeps local sink egress open and holds excess arrivals offstage', () => {
  const h = createHarness();
  h.evaluate(stadium);
  h.evaluate(`
    const endBayDoor=state.doors[2];
    const parallelLine=[{x:1080,y:640},{x:1144,y:640}];
    const parallelBodies=[
      {id:'first-arrival',x:1080,y:640,radius:PERSON_SPACING},
      {id:'second-arrival',x:1128,y:640,radius:PERSON_SPACING}
    ];
    const endBasinPosition=getSinkUsePosition(13);
    const ordinaryDeparture=findConcourseExitPath({gender:null},endBasinPosition);
    const departureBehindParallelLine=findConcourseExitPath({gender:null},endBasinPosition,parallelBodies);
    const chosenLine=createArrivalLinePath(endBayDoor);
    const chosenBodies=[{id:'first-arrival',...chosenLine[0],radius:PERSON_SPACING}];
    const preservedDeparture=findConcourseExitPath({gender:null},endBasinPosition,chosenBodies);
    state.arrivalLinePath=chosenLine;
    state.arrivalLinePaths.set(endBayDoor.id,chosenLine);
  `);
  assert.equal(h.evaluate('state.people.length'), 0, 'this checks actual stadium geometry without a simulated crowd');
  assert.equal(h.evaluate('state.sinks.length'), 13, 'the entire connected basin bank constrains the departure');
  assert.equal(h.evaluate('arrivalLineBlocksPublicExit(parallelLine)'), true);
  assert.ok(h.evaluate('departureBehindParallelLine && pathLength(departureBehindParallelLine) > pathLength(ordinaryDeparture)+128'),
    'finding only the remote end of a long basin bank does not preserve local egress');
  assert.ok(h.evaluate('departureBehindParallelLine.at(-1).x < state.sinks[0].x'),
    'the full parallel queue would force a departure around the far end of the bank');
  assert.ok(h.evaluate('chosenLine.length>=2 && pathLength(chosenLine)>0 && pathLength(chosenLine)<QUEUE_SPACING'),
    'the constrained bay retains one full-size on-plan arrival slot');
  assert.equal(h.evaluate('chosenLine.every(point=>point.x===chosenLine[0].x) && chosenLine.at(-1).y>chosenLine[0].y'), true,
    'the safe line extends outward toward the bottom public edge');
  assert.equal(h.evaluate('arrivalLineBlocksPublicExit(chosenLine)'), false);
  assert.ok(h.evaluate('preservedDeparture && pathLength(preservedDeparture)<=pathLength(ordinaryDeparture)+128'));
  assert.ok(h.evaluate('preservedDeparture.at(-1).x > state.sinks.at(-1).x+SINK_WIDTH'),
    'one waiting body leaves a reachable local exit beside the same end of the bank');
  assert.equal(h.evaluate(`preservedDeparture.slice(1).every((point,index)=>
    chosenBodies.every(body=>distanceToSegment(body,preservedDeparture[index],point)>body.radius)
    && !segmentIntersectsRectangle(preservedDeparture[index],point,ROOM,PERSON_CLEARANCE))`), true,
  'the preserved route clears the arrival body and remains in the concourse');
  assert.equal(h.evaluate('Boolean(getArrivalLinePosition(0,endBayDoor.id).offstage)'), false);
  assert.equal(h.evaluate('getArrivalLinePosition(QUEUE_SPACING,endBayDoor.id).offstage'), true,
    'the next arrival waits offstage instead of filling the local escape lane');
});
