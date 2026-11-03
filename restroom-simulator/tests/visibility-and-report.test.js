const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd, runUntilFinished } = require('./scenarios.cjs');

test('a reachable stall behind a baffle cannot be selected before it is seen', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.walls.push({id:90,x:216,y:300,length:400,orientation:'horizontal'});` + fixedCrowd(1));
  h.evaluate(`Object.assign(state.people[0], {needsStall:true,willWash:false,status:'waitingInside',
    currentPosition:{x:360,y:480},lookoutPosition:{x:360,y:480},readyToChooseAt:0});`);
  assert.equal(h.evaluate('state.stalls.some(s => canSeeStall(state.people[0],s))'), false);
  assert.ok(h.evaluate('createStallEntryRoute(state.people[0],state.people[0].currentPosition,state.stalls[0])'));
  h.evaluate('assignWaitingPeople(0)');
  assert.equal(h.evaluate('state.people[0].assignedStallId'), null);
  assert.equal(h.evaluate('state.people[0].status'), 'exploring');
});

test('bounded exploration can discover a stall around a corner without choosing it through a wall', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.walls.push({id:90,x:216,y:300,length:240,orientation:'horizontal'});` + fixedCrowd(1));
  h.evaluate(`Object.assign(state.people[0], {needsStall:true,willWash:false,status:'waitingInside',assignedSinkId:null,
    currentPosition:{x:350,y:420},lookoutPosition:{x:350,y:420},readyToChooseAt:0});
    state.sinks.forEach(s=>s.occupiedBy=null);
    const originalStart = startMovement;
    state.unseenChoices=0;
    startMovement=(person,route,now)=>{
      if(person.status==='enteringStall' && !canSeeStall(person,state.stalls.find(s=>s.id===person.assignedStallId))) state.unseenChoices++;
      originalStart(person,route,now);
    };`);
  const result = runUntilFinished(h, 250);
  assert.equal(result.counts.done, 1, JSON.stringify(result));
  assert.equal(h.evaluate('state.unseenChoices'), 0);
  assert.equal(h.evaluate('state.people[0].routeFailed'), false);
  assert.ok(h.evaluate('state.people[0].explorationCount') <= 6);
});

test('sightlines respect all four rotations of the stall shell', () => {
  const h = createHarness();
  const visible = h.snapshot(`(() => {
    state.walls=[];state.doors=[];state.sinks=[];
    return [0,90,180,270].map(rotation=>{
      const stall={id:1,x:500,y:300,rotation,occupiedBy:null};state.stalls=[stall];
      const front={gender:'female',currentPosition:fixtureLocalPoint(stall,64,96,48,150)};
      const back={gender:'female',currentPosition:fixtureLocalPoint(stall,64,96,48,-60)};
      return [canSeeStall(front,stall),canSeeStall(back,stall)];
    });
  })()`);
  assert.deepEqual(visible, [[true,false],[true,false],[true,false],[true,false]]);
});

test('a clear stall door remains visible across the full room', () => {
  const h = createHarness();
  const result = h.snapshot(`(() => {
    state.walls=[];state.doors=[];state.sinks=[];
    const stall={id:1,x:1000,y:80,rotation:0,occupiedBy:null};state.stalls=[stall];
    const person={gender:'female',currentPosition:{x:240,y:178}};
    return {visible:canSeeStall(person,stall),distance:Math.hypot(240-1048,178-178),range:SIGHT_DISTANCE};
  })()`);
  assert.ok(result.distance > 500);
  assert.ok(result.range > result.distance);
  assert.equal(result.visible,true);
});

test('without another visible search opening a person waits instead of wandering or inventing a review penalty', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.walls.push({id:90,x:216,y:300,length:400,orientation:'horizontal'});` + fixedCrowd(1));
  h.evaluate(`Object.assign(state.people[0], {needsStall:true,willWash:false,status:'waitingInside',
    currentPosition:{x:360,y:480},lookoutPosition:{x:360,y:480},readyToChooseAt:0,explorationCount:12});
    assignWaitingPeople(0);`);
  assert.equal(h.evaluate('state.people[0].routeFailed'), false);
  assert.equal(h.evaluate('state.people[0].assignedStallId'), null);
  assert.equal(h.evaluate('state.people[0].status'), 'waitingInside');
  assert.equal(h.evaluate('state.people[0].review.stars'), 5);
});

test('a route failure after the decision phase cannot leave a stale five-star final review', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(1));
  h.evaluate('pauseForBlockedRoute(state.people[0],state.people[0].currentPosition);state.report=captureRunReport("complete");');
  assert.equal(h.evaluate('state.report.reviews[0].stars'), 1);
  assert.equal(h.evaluate('state.report.failed'), 1);
});

test('the snap preview can find a free neighboring wall slot, but not a floating slot', () => {
  const h = createHarness();
  h.evaluate('addStall(232,80);');
  const placement = h.snapshot('findStallPlacement(280,80)');
  assert.deepEqual(placement, { x:296, y:80, rotation:0 });
  assert.equal(h.evaluate('findStallPlacement(600,350)'), null);
});

test('stall placement turns automatically so only its back touches the nearest wall', () => {
  const h = createHarness();
  h.evaluate(`state.stalls=[];state.sinks=[];state.doors=[];
    state.walls=[{id:1,x:216,y:72,length:512,orientation:'vertical'}];`);
  const placement = h.snapshot('findStallPlacement(230,240)');
  assert.equal(placement.rotation,270);
  h.evaluate(`state.stalls=[{id:1,name:'Stall 1',...findStallPlacement(230,240),occupiedBy:null}];`);
  assert.equal(h.evaluate('isStallWallAttached(state.stalls[0])'),true);
});

test('only real walls provide support; contiguous wall fragments can support one side together', () => {
  const h = createHarness();
  assert.equal(h.evaluate('createFixtureAt("stall",500,300)'), null);
  assert.ok(h.evaluate('createFixtureAt("sink",500,300)'));
  h.evaluate(`state.walls=[{id:1,x:400,y:200,length:32,orientation:'horizontal'},
    {id:2,x:432,y:200,length:32,orientation:'horizontal'}];`);
  assert.ok(h.evaluate('createFixtureAt("stall",400,208)'));
  assert.equal(h.evaluate('createFixtureAt("stall",464,208)'), null, 'adjacent stall is not a real supporting wall');
  h.evaluate('state.walls[1].x+=1');
  assert.equal(h.evaluate('isStallWallAttached(state.stalls[0])'), false, 'even a one-pixel wall gap breaks full support');
});

test('wall deletion flags an orphaned stall and refuses the next test without moving it', () => {
  const h = createHarness();
  h.evaluate(simpleRoom);
  const before = h.snapshot('state.stalls');
  h.evaluate('state.walls=state.walls.filter(w=>!(w.orientation==="horizontal" && w.y===ROOM.y));runSimulation();');
  assert.equal(h.evaluate('state.simulationRunning'), false);
  assert.match(h.evaluate('state.lastTestMessage'), /Attach every stall/);
  assert.deepEqual(h.snapshot('state.stalls'), before);
});

test('usage counts actual service, not a reservation, approach, or overrun past service end', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate(`Object.assign(state.people[0],{status:'usingStall',assignedStallId:1,startedAt:0,duration:2});
    Object.assign(state.people[1],{status:'waiting',needsStall:true});
    state.sinks[0].occupiedBy=2;
    recordFixtureUsage(1000);state.simulationTime=1000;recordFixtureUsage(5000);`);
  assert.equal(h.evaluate('state.metrics.fixtures[0].serviceMs'), 2000);
  assert.equal(h.evaluate('state.metrics.fixtures[0].demandServiceMs'), 2000);
  assert.equal(h.evaluate('state.metrics.stallDemandMs'), 6000);
  assert.equal(h.evaluate('state.metrics.fixtures.find(f=>f.type==="sink").serviceMs'), 0);
});

test('finished reports account for every service and preserve the geometry of the experiment', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `createWayfindingSign(800,400,'stalls',180);` + fixedCrowd(6));
  const result = runUntilFinished(h, 300);
  assert.equal(result.counts.done, 6, JSON.stringify(result));
  const report = h.snapshot('state.report');
  assert.equal(report.status, 'complete');
  assert.equal(report.reviews.length, 6);
  assert.equal(report.unfinished, 0);
  assert.equal(report.fixtures.filter(f=>f.type==='stall').reduce((n,f)=>n+f.visits,0), 4);
  assert.equal(report.fixtures.filter(f=>f.type==='sink').reduce((n,f)=>n+f.visits,0), 5);
  // A completed service should accrue its duration to within one 50ms step.
  const stallMs = report.fixtures.filter(f=>f.type==='stall').reduce((n,f)=>n+f.serviceMs,0);
  assert.ok(Math.abs(stallMs - 50000) <= 200, `measured ${stallMs}ms`);
  const geometry = report.fixtures.map(f=>[f.x,f.y]);
  assert.equal(report.signs.length, 1);
  const signs = report.signs;
  h.evaluate('state.stalls[0].x+=150;state.sinks=[];state.signs[0].x+=96;state.signs[0].rotation=90;state.signs=[];');
  assert.deepEqual(h.snapshot('state.report.fixtures.map(f=>[f.x,f.y])'), geometry);
  assert.deepEqual(h.snapshot('state.report.signs'), signs);
  assert.deepEqual(h.snapshot('captureRunReport().signs'), signs, 'the run snapshot also owns its original sign geometry');
});

test('opening a live report pauses without clearing occupancy; returning permits resume', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate('state.stalls[0].occupiedBy=2;setMode("report")');
  assert.equal(h.evaluate('state.simulationPaused'), true);
  assert.equal(h.evaluate('state.simulationRunning'), true);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'), 2);
  assert.equal(h.evaluate('state.report.status'), 'paused');
  const before = h.snapshot('state.metrics');
  h.evaluate('stepSimulation(5000);setMode("test")');
  assert.deepEqual(h.snapshot('state.metrics'), before);
  assert.equal(h.evaluate('state.simulationRunning'), true);
  assert.equal(h.evaluate('state.simulationPaused'), true);
});

test('rerunning resets every unit counter and demand window', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate('state.metrics.fixtures[0].serviceMs=5000;state.metrics.stallDemandMs=8000;runSimulation();');
  assert.equal(h.evaluate('state.metrics.fixtures.every(f=>f.serviceMs===0 && f.visits===0)'), true);
  assert.equal(h.evaluate('state.metrics.stallDemandMs'), 0);
});
