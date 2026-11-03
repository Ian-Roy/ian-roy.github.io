const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd, runUntilFinished } = require('./scenarios.cjs');

test('a concourse handwasher can use a longer exit when the closest exit cannot reach the sink', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `
    addDoor(700,580,'opening');
    state.walls.push(
      {id:90,x:500,y:584,length:104,orientation:'vertical'},
      {id:91,x:32,y:72,length:184,orientation:'horizontal'});
    state.sinks=[{id:1,x:1000,y:632,rotation:180,occupiedBy:null}];
    routeCache.clear();navigationCache.clear();
  `);
  const route = h.snapshot(`(() => {
    const person={gender:'male'};
    const start=getStallCenter(1), target=getSinkUsePosition(1);
    const closestExit=createExitPath(person,start,['stall:1'],true);
    const sinkRoute=createRouteLeavingFixture(person,start,target,['stall:1']);
    return {closestDoors:findDoorsOnPath(closestExit).map(d=>d.doorId),
      sinkDoors:sinkRoute && findDoorsOnPath(sinkRoute).map(d=>d.doorId),
      destination:sinkRoute?.at(-1),target};
  })()`);
  assert.deepEqual(route.closestDoors, [1]);
  assert.deepEqual(route.sinkDoors, [2]);
  assert.deepEqual(route.destination, route.target);
});

test('retargeting a cleared stall visitor toward a concourse sink cannot send them back into their old stall', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `
    state.sinks=[{id:1,x:1000,y:632,rotation:180,occupiedBy:null}];
    state.stalls[0].occupiedBy=99;
    routeCache.clear();navigationCache.clear();
  `);
  const routes = h.snapshot(`(() => {
    const person={id:1,gender:'male'},start={x:280,y:250},target=getSinkUsePosition(1);
    const stale=createRouteLeavingFixture(person,start,target,['stall:1']);
    const clean=createRouteLeavingFixture(person,start,target,[]);
    const departing=createRouteLeavingFixture({id:99,gender:'male'},getStallCenter(1),target,['stall:1']);
    return {start,stale,clean,ignored:stale.ignoredFixtureKeys,
      departurePrefix:departing.slice(0,3),departureIgnored:departing.ignoredFixtureKeys};
  })()`);
  assert.deepEqual(routes.stale, routes.clean);
  assert.deepEqual(routes.stale[0], routes.start);
  assert.deepEqual(routes.ignored, []);
  assert.deepEqual(routes.departurePrefix, [
    {x:264,y:139.51999999999998},{x:280,y:157},{x:280,y:196},
  ], 'a person actually inside the stall still leaves through its real doorway');
  assert.deepEqual(routes.departureIgnored, ['stall:1']);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'), 99);
});

test('releasing a historical stall clears waiting permissions while preserving its new owner', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(1));
  h.evaluate(`
    const person=state.people[0];
    Object.assign(person,{assignedStallId:1,waitingIgnoredFixtureKeys:['stall:1']});
    state.stalls[0].occupiedBy=99;
    releaseStall(person);
  `);
  assert.equal(h.evaluate('state.people[0].assignedStallId'), null);
  assert.deepEqual(h.snapshot('state.people[0].waitingIgnoredFixtureKeys'), []);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'), 99);
});

test('an inaccessible planned wash ends as a failed visit without trapping the person inside a stall', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `
    state.walls.push({id:90,x:800,y:72,length:512,orientation:'vertical'});
    state.sinks=[{id:1,name:'Sink 1',x:1000,y:200,rotation:0,occupiedBy:null}];
  ` + fixedCrowd(1));
  h.evaluate(`Object.assign(state.people[0],{needsStall:true,willWash:true});runSimulation();`);
  const result = runUntilFinished(h, 90);
  assert.equal(result.counts.done, 1, JSON.stringify(result));
  assert.equal(h.evaluate('state.people[0].completedStall'), true);
  assert.equal(h.evaluate('state.people[0].completedWash'), false);
  assert.equal(h.evaluate('state.report.failed'), 1);
  assert.equal(h.evaluate('state.report.plannedWashes'), 1);
  assert.equal(h.evaluate('state.report.completedWashes'), 0);
  assert.equal(h.evaluate('state.diagnostics.length'), 0);
  assert.equal(h.evaluate('state.stalls.every(s=>s.occupiedBy===null)'), true);
});

test('unrelated occupied sinks do not postpone an inaccessible washing route diagnosis', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(2));
  h.evaluate(`
    state.walls.push({id:90,x:800,y:72,length:512,orientation:'vertical'});
    state.sinks=[{id:1,name:'Sink 1',x:1000,y:200,rotation:0,occupiedBy:2}];
    routeCache.clear();navigationCache.clear();
    Object.assign(state.people[0],{needsStall:true,willWash:true,completedStall:true,
      status:'waitingForSink',sinkQueuedAt:0,nextSinkDecisionAt:0,sinkQueueKey:null,assignedStallId:1,
      currentPosition:getStallCenter(1),waitingIgnoredFixtureKeys:['stall:1']});
    state.stalls[0].occupiedBy=1;
    Object.assign(state.people[1],{status:'usingSink',assignedSinkId:1});
    assignWaitingToSinks(0);
  `);
  assert.equal(h.evaluate('state.people[0].status'), 'exiting');
  assert.equal(h.evaluate('state.people[0].routeFailed'), true);
  assert.equal(h.evaluate('state.sinks[0].occupiedBy'), 2);
});

function hiddenStallHead(position, extraLayout = '') {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.walls.push({id:90,x:216,y:300,length:400,orientation:'horizontal'});` + extraLayout + fixedCrowd(2));
  h.evaluate(`
    state.stalls.forEach(stall=>stall.occupiedBy=null);
    state.doors.forEach(door=>{door.inTransitBy=null;door.occupiedBy=null;});
    Object.assign(state.people[0],{needsStall:false,willWash:true,status:'usingSink',
      assignedStallId:null,assignedSinkId:1,currentPosition:getSinkUsePosition(1),
      startedAt:0,washDuration:900,movementPath:null,movementDoors:[]});
    state.sinks[0].occupiedBy=1;
    Object.assign(state.people[1],{needsStall:true,willWash:false,status:'waitingInside',
      assignedStallId:null,assignedSinkId:null,currentPosition:${JSON.stringify(position)},
      lookoutPosition:${JSON.stringify(position)},entryDoorId:1,indoorQueueKey:getIndoorQueueKey(1,'female'),
      indoorQueueOrder:1,queueSearching:true,searchCue:null,readyToChooseAt:0,
      explorationCount:12,nextExploreAt:0,searchOpeningsVisited:[],stallSightings:[],
      movementPath:null,movementDoors:[],movementEndsAt:Infinity,watchdog:null});
  `);
  return h;
}

test('an unrelated long wash cannot stop a stalled stall-queue head from retrying its search', () => {
  const h = hiddenStallHead({x:360,y:480});
  assert.equal(h.evaluate('waitingHasServiceExplanation(state.people[1])'), false);
  assert.equal(h.evaluate('state.stalls.some(stall=>canSeeStall(state.people[1],stall))'), false);
  runUntilFinished(h, 90);
  assert.equal(h.evaluate('state.people[0].status'), 'usingSink', 'the unrelated service has not drained');
  assert.equal(h.evaluate('state.people[1].status'), 'done', 'a real search and physical visit can resume');
  assert.equal(h.evaluate('state.people[1].completedStall'), true);
  assert.equal(h.evaluate('state.people[1].routeFailed'), false);
  assert.equal(h.evaluate('state.diagnostics.some(event=>event.action==="repath" && event.reason.includes("Wayfinding"))'), true);
  assert.equal(h.evaluate('state.diagnostics.some(event=>event.action==="removed")'), false);
});

test('a head with no discoverable opening eventually walks out instead of disappearing or freezing its line', () => {
  const position = {x:592,y:368};
  const h = hiddenStallHead(position, `
    state.doors[0].x=612;
    state.walls[3].length=396;
    state.walls[4].x=660;state.walls[4].length=452;
    state.sinks[0].x=400;
  `);
  assert.deepEqual(h.snapshot('getIndoorQueuePlan(state.doors[0],state.people[1]).slots[0]'), position);
  assert.ok(h.evaluate('createStallEntryRoute(state.people[1],state.people[1].currentPosition,state.stalls[0])'),
    'the hidden stall is physically reachable; this is a wayfinding failure');
  assert.equal(h.evaluate('getVisibleSearchOpenings({...state.people[1],explorationCount:0}).length'), 0);
  runUntilFinished(h, 150);
  assert.equal(h.evaluate('state.people[0].status'), 'usingSink');
  assert.equal(h.evaluate('state.people[1].status'), 'done');
  assert.equal(h.evaluate('state.people[1].routeFailed'), true);
  assert.equal(h.evaluate('state.people[1].completedStall'), false);
  assert.equal(h.evaluate('state.people[1].review.stars'), 1);
  assert.equal(h.evaluate('hasReachedPublicEdge(state.people[1].currentPosition)'), true);
  assert.equal(h.evaluate('state.diagnostics.some(event=>event.action==="removed")'), false);
});

test('walking between unsuccessful search episodes cannot grant endless fresh wayfinding retries', () => {
  const h = hiddenStallHead({x:592,y:368}, `
    state.doors[0].x=612;
    state.walls[3].length=396;
    state.walls[4].x=660;state.walls[4].length=452;
    state.sinks[0].x=400;
  `);
  runUntilFinished(h, 31);
  assert.equal(h.evaluate('state.people[1].wayfindingRetryUsed'), true);
  h.evaluate(`
    const person=state.people[1];
    person.status='exploring';person.queueSearching=false;
    startMovement(person,[person.currentPosition,{x:592,y:416}],state.simulationTime);
  `);
  runUntilFinished(h, 150);
  assert.equal(h.evaluate('state.people[1].status'), 'done');
  assert.equal(h.evaluate('state.people[1].routeFailed'), true);
  assert.equal(h.evaluate('state.diagnostics.filter(event=>event.reason.includes("Wayfinding retry")).length'), 1);
  h.evaluate('runSimulation();');
  assert.equal(h.evaluate('state.people[1].wayfindingRetryUsed'), false);
});

function sinkWaitersBeforeAdmission(inside) {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.sinks=[{id:1,x:600,y:632,rotation:180,occupiedBy:null}];` + fixedCrowd(6));
  h.evaluate(`
    state.people.forEach(person=>clearDoorTransit(person));
    state.people.slice(0,5).forEach((person,index)=>Object.assign(person,{
      status:index%2?'movingToSinkWait':'waitingForSink',assignedStallId:null,assignedSinkId:null,
      currentPosition:${inside ? '{x:760,y:320+index*48}' : '{x:760+index*48,y:640}'},movementDoors:[],
      // These synthetic waiters have left their original arrival journey.
      // Keeping that stale path would reserve a doorway they are not using.
      movementPath:null,movementWaypointIndex:1}));
    Object.assign(state.people[5],{status:'waiting',needsStall:true,willWash:false,gender:'female',
      assignedStallId:null,assignedSinkId:null,entryDoorId:null,queueDoorId:1,
      lineDistance:0,currentPosition:{...getArrivalLinePath(1)[0]},movementDoors:[]});
    admitWaitingPeople(1000);
  `);
  return h;
}

test('five sink waiters on the concourse cannot fill an empty room holding area', () => {
  const h = sinkWaitersBeforeAdmission(false);
  assert.equal(h.evaluate('getInsideHoldingCapacity()'), 5);
  assert.equal(h.evaluate('state.people[5].status'), 'enteringRestroom');
});

test('sink waiters still physically inside the restroom consume its holding capacity', () => {
  const h = sinkWaitersBeforeAdmission(true);
  assert.equal(h.evaluate('state.people[5].status'), 'waiting');
});
