const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, stadium, fixedCrowd, runUntilFinished } = require('./scenarios.cjs');
const { chooseSteeringStep, createSpatialIndex, setBoundedCache, visibilityPolygon, movementWouldOverlap, findWalkablePath } = require('../simulation-core.js');

test('a useful clear detour wins over squeezing; moving out of an overlap is full speed', () => {
  const options = {current:{x:0,y:0},target:{x:100,y:0},maximumStep:3,spacing:32,occupiedPositions:[{x:33,y:0}],allowSqueezing:true};
  const detour = chooseSteeringStep(options);
  assert.equal(detour.squeezing, false);
  assert.equal(detour.speedFactor, 1);
  assert.ok(Math.abs(detour.position.y)>0);
  const escape = chooseSteeringStep({...options,occupiedPositions:[{x:-20,y:0}]});
  assert.equal(escape.speedFactor,1);
  assert.ok(escape.position.x>0);
});

test('a compressed group can unpack without requiring escape from every old overlap at once', () => {
  const neighbors=[{x:20,y:0},{x:-20,y:0}];
  assert.equal(movementWouldOverlap({x:0,y:0},{x:0,y:3},neighbors,32),false);
  // Total overlap falls, even though the nearer person's gap closes a little.
  assert.equal(movementWouldOverlap({x:0,y:0},{x:0.1,y:3},neighbors,32),false);
  assert.equal(movementWouldOverlap({x:0,y:0},{x:3,y:0},[{x:33,y:0}],32),true);
});

test('the local collision index updates moving bodies and excludes distant people', () => {
  const index = createSpatialIndex([{id:1,position:{x:0,y:0}},{id:2,position:{x:1000,y:0}}]);
  assert.deepEqual(index.nearby({x:1,y:0},40).map(p=>p.id),[1]);
  index.update({id:1,position:{x:100,y:0}});
  assert.deepEqual(index.nearby({x:1,y:0},40),[]);
  index.remove(1);
  assert.deepEqual(index.nearby({x:100,y:0},40),[]);
});

test('route caching has a hard size limit', () => {
  const cache = new Map();
  for(let i=0;i<10000;i++) setBoundedCache(cache,i,[{x:i,y:0}],32);
  assert.equal(cache.size,32);
  assert.equal(cache.has(0),false);
  assert.equal(cache.has(9999),true);
});

test('a bounded traffic search cannot poison a later full reachability search', () => {
  const options={start:{x:20,y:100},end:{x:180,y:100},floor:{x:0,y:0,width:200,height:200},
    fixtures:[{type:'wall',id:1,x:90,y:40,width:20,height:120}],gridSize:8,clearance:5};
  assert.equal(findWalkablePath({...options,maximumSearchNodes:1}),null);
  assert.ok(findWalkablePath(options));
});

test('sight rays stop at a wall instead of showing through it', () => {
  const points = visibilityPolygon({x:0,y:0},[{x:20,y:-50,width:8,height:100}],100,4);
  assert.ok(Math.abs(points[0].x-20)<1e-6);
  assert.ok(Math.abs(points[2].x+100)<1e-6);
});

test('the arrival line has human-length spacing and only a small entrance approach group', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(100));
  const result=h.snapshot(`(() => {
    const people=state.people.filter(p=>p.status==='waiting'&&!p.currentPosition.offstage);
    let closest=Infinity;for(let a=0;a<people.length;a++)for(let b=a+1;b<people.length;b++)
      closest=Math.min(closest,Math.hypot(people[a].currentPosition.x-people[b].currentPosition.x,people[a].currentPosition.y-people[b].currentPosition.y));
    return {closest,load:getIncomingDoorLoad(1),spacing:getQueueLayout().spacing};
  })()`);
  assert.ok(result.closest>=32);
  assert.ok(result.spacing>=42);
  assert.ok(result.load<=2);
});

test('queue advancement stops for a person crossing its next slot', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(2));
  h.evaluate(`state.arrivalLinePath=[{x:100,y:600},{x:100,y:300}];
    state.arrivalLinePaths.set(state.people[0].queueDoorId,state.arrivalLinePath);
    Object.assign(state.people[0],{status:'waiting',lineDistance:48,currentPosition:{x:100,y:552},lineDeparturePosition:null});
    Object.assign(state.people[1],{status:'usingSink',currentPosition:{x:100,y:584},lineDeparturePosition:null});
    advanceArrivalLine(50);`);
  assert.equal(h.evaluate('state.people[0].lineDistance'),48);
});

test('eligible visitors are distributed evenly across separate entrance queues', () => {
  const h=createHarness();h.evaluate(simpleRoom+`addDoor(700,580);`+fixedCrowd(24));
  const loads=h.snapshot(`getEntranceDoors().map(d=>
    state.people.filter(p=>p.queueDoorId===d.id).length)`);
  assert.equal(loads.length,2);
  assert.ok(Math.max(...loads)-Math.min(...loads)<=1,JSON.stringify(loads));
  assert.equal(h.evaluate('state.arrivalLinePaths.size'),2);
});

test('entrance assignment weights headcount by reachable fixture capacity', () => {
  const h=createHarness();h.evaluate(stadium+fixedCrowd(50));
  const loads=h.snapshot(`getEntranceDoors().map(d=>({id:d.id,
    count:state.people.filter(p=>p.queueDoorId===d.id).length}))`);
  assert.equal(loads.reduce((sum,item)=>sum+item.count,0),50);
  assert.ok(loads.find(item=>item.id===1).count < loads.find(item=>item.id===2).count,JSON.stringify(loads));
  const tails=h.snapshot(`[...state.arrivalLinePaths.values()].map(path=>path.at(-1))`);
  assert.equal(new Set(tails.map(point=>`${point.x}:${point.y}`)).size,3,'entrance lines should not merge into one lane');
});

test('sink-bound traffic is metered at a shared exit', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(3));
  h.evaluate(`state.people.slice(0,2).forEach(p=>Object.assign(p,{status:'movingToSink',movementDoors:[
    {doorId:1,outbound:true,complete:false}]}));`);
  assert.equal(h.evaluate('getSinkExitApproachLoad(1)'),2);
});

test('one sink bank meters simultaneous approaches and departures', () => {
  const h=createHarness();h.evaluate(stadium+fixedCrowd(12));
  h.evaluate(`state.people.forEach((p,index)=>Object.assign(p,{status:'waitingForSink',
    currentPosition:{x:300+index*3,y:400},needsSinkHoldingSpot:false,assignedSinkId:null}));
    assignWaitingToSinks(1000);`);
  const result=h.snapshot(`({moving:state.people.filter(p=>p.status==='movingToSink').length,
    limit:getSinkBankTrafficLimit(1),bank:getSinkBankIds(1).length})`);
  assert.equal(result.bank,13);
  assert.equal(result.limit,4);
  assert.ok(result.moving<=result.limit,JSON.stringify(result));
});

test('queue routing avoids the sink standing area when another concourse route fits', () => {
  const h=createHarness();h.evaluate(simpleRoom+`state.sinks=[{id:1,x:144,y:360,rotation:270,occupiedBy:null}];initializeArrivalLine();`);
  const distances=h.snapshot(`(() => { const sink=getSinkUsePosition(1);return Array.from({length:80},(_,i)=>pointAlongPath(state.arrivalLinePath,i/79)).map(p=>Math.hypot(p.x-sink.x,p.y-sink.y)); })()`);
  assert.ok(Math.min(...distances)>=46);
});

test('a visible free stall interrupts an exploration route immediately at normal walking speed', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`Object.assign(state.people[0],{needsStall:true,willWash:false,status:'exploring',currentPosition:{x:400,y:300},lookoutPosition:{x:700,y:400},movementDoors:[],walkingSpeed:1.4});
    assignWaitingPeople(50);`);
  assert.equal(h.evaluate('state.people[0].status'),'enteringStall');
  assert.equal(h.evaluate('state.people[0].walkingSpeed'),1.4);
});

test('seeing only busy stalls leads to waiting, not arbitrary exploratory walks', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`state.stalls.forEach(s=>s.occupiedBy=99);Object.assign(state.people[0],{status:'waitingInside',currentPosition:{x:400,y:300},readyToChooseAt:0});assignWaitingPeople(50);`);
  assert.equal(h.evaluate('state.people[0].status'),'waitingInside');
  assert.equal(h.evaluate('state.people[0].explorationCount'),0);
});

test('sinks remain unoccupied during approach and all planned washers actually wash', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(6));
  assert.equal(h.evaluate('state.sinks[0].occupiedBy'),null);
  assert.ok(h.evaluate('state.people.some(p=>p.status==="movingToSink")'));
  const result=runUntilFinished(h,400);
  assert.equal(result.counts.done,6,JSON.stringify(result));
  assert.equal(h.evaluate('state.people.filter(p=>p.willWash).every(p=>p.completedWash)'),true);
});

test('the safeguard retries a frozen walker then removes its body and all claims without rating it', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0];p.status='exiting';startMovement(p,[{x:400,y:300},{x:600,y:300}],0);
    state.stalls[0].occupiedBy=p.id;state.sinks[0].occupiedBy=p.id;state.doors[0].inTransitBy=p.id;
    checkForStuckPeople(0);checkForStuckPeople(31000);checkForStuckPeople(121000);refreshPersonReview(p);
    state.report=captureRunReport();`);
  assert.equal(h.evaluate('state.people[0].status'),'recovered');
  assert.equal(h.evaluate('state.people[0].review'),null);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'),null);
  assert.equal(h.evaluate('state.sinks[0].occupiedBy'),null);
  assert.equal(h.evaluate('state.doors[0].inTransitBy'),null);
  assert.equal(h.evaluate('state.report.reviews.length'),0);
  assert.equal(h.evaluate('state.report.recovered'),1);
  assert.equal(h.evaluate('state.report.served'),0);
  assert.deepEqual(h.snapshot('state.diagnostics.map(d=>d.action)'),['repath','removed']);
});

test('long normal service and the people waiting for it are not frozen visitors', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(2));
  h.evaluate(`Object.assign(state.people[0],{status:'usingStall',assignedStallId:1,duration:900,startedAt:0});
    state.stalls[0].occupiedBy=state.people[0].id;
    Object.assign(state.people[1],{status:'waitingInside',currentPosition:{x:400,y:300}});
    checkForStuckPeople(0);checkForStuckPeople(600000);`);
  assert.equal(h.evaluate('state.diagnostics.length'),0);
  assert.equal(h.evaluate('state.people[0].status'),'usingStall');
  assert.equal(h.evaluate('state.people[1].status'),'waitingInside');
});

test('following a visitor is UI-only and retains identity through status changes', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(2));
  h.evaluate('followPerson(2);state.people[1].status="usingSink"');
  assert.equal(h.evaluate('getFollowedPerson().id'),2);
  h.evaluate('state.people[1].status="done"');
  assert.equal(h.evaluate('getFollowedPerson().id'),2);
  assert.equal(h.evaluate('Object.hasOwn(state,"followedPersonId")'),false);
  h.evaluate('clearFollowedPerson()');
  assert.equal(h.evaluate('getFollowedPerson()'),null);
});

test('following a person cannot change deterministic simulation outcomes', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(6));
  h.evaluate('for(let step=0;step<1600;step+=1)stepSimulation(50)');
  const withoutFollow=h.snapshot(`state.people.map(p=>({id:p.id,status:p.status,
    position:p.currentPosition,stall:p.assignedStallId,sink:p.assignedSinkId,finished:p.finishedAt}))`);
  h.evaluate('runSimulation();followPerson(3);for(let step=0;step<1600;step+=1)stepSimulation(50)');
  const whileFollowing=h.snapshot(`state.people.map(p=>({id:p.id,status:p.status,
    position:p.currentPosition,stall:p.assignedStallId,sink:p.assignedSinkId,finished:p.finishedAt}))`);
  assert.deepEqual(whileFollowing,withoutFollow);
});

test('a walker within three pixels of a valid destination completes the route', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0];Object.assign(p,{status:'movingToSink',
    currentPosition:{x:598,y:612},movementPath:[{x:500,y:612},{x:600,y:612}],
    movementWaypointIndex:1,movementWaypointDistances:[0,100],movementDistance:98,
    movementLength:100,movementEndsAt:Infinity});advanceReachedWaypoints(p);`);
  assert.equal(h.evaluate('state.people[0].movementWaypointIndex'),2);
  assert.deepEqual(h.snapshot('state.people[0].currentPosition'),{x:600,y:612});
});

test('replanning keeps the current door lease exactly once and does not restart its opening timer', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0],door=state.doors[0],center=getDoorCenter(door);
    p.status='exiting';
    const route=[{x:center.x,y:center.y-40},{x:center.x,y:center.y+30}];
    startMovement(p,route,0);door.inTransitBy=p.id;
    p.movementDoors[0].readyAt=1100;
    startMovement(p,route,500);startMovement(p,route,750);`);
  assert.equal(h.evaluate('state.people[0].movementDoors.length'),1);
  assert.equal(h.evaluate('state.people[0].movementDoors[0].readyAt'),1100);
});

test('a door releases after a body radius clears it, even in a narrow sink-side aisle', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0],door=state.doors[0],center=getDoorCenter(door);
    p.status='exiting';startMovement(p,[{x:center.x,y:center.y-40},{x:center.x,y:center.y+24}],0);
    door.inTransitBy=p.id;p.movementDoors[0].complete=true;
    p.currentPosition={x:center.x,y:center.y+20};
    handleDoorForStep(p,p.currentPosition,{x:center.x+100,y:center.y+20},1000,50);`);
  assert.equal(h.evaluate('state.doors[0].inTransitBy'),null);
});

test('a departing sink-line walker can finish clearing its threshold beside waiting entrants', () => {
  const h=createHarness();
  h.evaluate(simpleRoom+`state.sinks=Array.from({length:13},(_,index)=>
    ({id:index+1,x:160+index*48,y:632,rotation:180,occupiedBy:null}));`+fixedCrowd(4));
  h.evaluate(`state.people.forEach(person=>clearDoorTransit(person));
    const owner=state.people[0];
    Object.assign(owner,{status:'movingToSinkWait',walkingSpeed:1.2,preferredSide:1,
      heading:192.62087293314835});
    startMovement(owner,[{x:376.4227239863832,y:598.8947627597767},{x:112,y:616}],1000);
    owner.movementDoors=[{doorId:1,fromSide:-1,outbound:true,complete:true,readyAt:0}];
    state.doors[0].inTransitBy=owner.id;
    const waitingPositions=[{x:318.0284117260006,y:599.7379908321259},
      {x:315.5467991447247,y:615.9031420022659},{x:406.3329603776943,y:610.4295877683943}];
    state.people.slice(1).forEach((person,index)=>Object.assign(person,
      {status:'waitingInside',currentPosition:waitingPositions[index],movementPath:null}));
    for(let step=0;step<10;step+=1)advanceFreeMovement(1050+step*50,50);`);
  assert.ok(h.evaluate('state.people[0].currentPosition.x < 376'), 'the owner makes useful forward progress');
  assert.ok(h.evaluate('state.people[0].currentPosition.y > 599'), 'the owner clears the shell by a body radius');
  assert.equal(h.evaluate('state.doors[0].inTransitBy'),null, 'a valid landing step releases the waiting queue');
});

test('an entrant yields sideways along a basin-side landing when deeper retreat is blocked', () => {
  const h=createHarness();
  h.evaluate(simpleRoom+`state.sinks=Array.from({length:13},(_,index)=>
    ({id:index+1,x:160+index*48,y:632,rotation:180,occupiedBy:null}));`+fixedCrowd(2));
  const result=h.snapshot(`(() => {
    state.people.forEach(person=>clearDoorTransit(person));
    const owner=state.people[0],entrant=state.people[1],door=state.doors[0];
    Object.assign(owner,{status:'movingToSinkWait',walkingSpeed:1.5,preferredSide:1,heading:207.64178741846587});
    startMovement(owner,[{x:359.7294516084695,y:594.6216217861797},{x:368,y:600},{x:112,y:616}],1000);
    owner.movementDoors=[{doorId:1,fromSide:-1,outbound:true,complete:true,readyAt:0}];
    entrant.status='enteringRestroom';
    startMovement(entrant,[{x:384.0020491812666,y:616.0000126424782},{x:376,y:600},{x:376,y:552}],1000);
    door.inTransitBy=owner.id;
    const target=getDoorYieldPosition(entrant,door,{fromSide:1,outbound:false});
    const result={target,walkable:movementSegmentIsWalkable(entrant,entrant.currentPosition,target),
      overlaps:movementWouldOverlap(entrant.currentPosition,target,[owner.currentPosition],PERSON_SPACING),
      currentGap:Math.hypot(entrant.currentPosition.x-owner.currentPosition.x,entrant.currentPosition.y-owner.currentPosition.y),
      targetGap:Math.hypot(target.x-owner.currentPosition.x,target.y-owner.currentPosition.y)};
    for(let step=0;step<40;step+=1)advanceFreeMovement(1050+step*50,50);
    return {...result,ownerCleared:door.inTransitBy!==owner.id,ownerPosition:owner.currentPosition};
  })()`);
  assert.ok(result.target.x >= 416, 'the entrant steps to the open side of the landing');
  assert.ok(Math.abs(result.target.y-616) < 0.01, 'the waiter stays in the clear aisle rather than entering a basin');
  assert.equal(result.walkable,true);
  assert.equal(result.overlaps,false);
  assert.ok(result.targetGap > result.currentGap+16, 'yielding gives the door owner usable space');
  assert.equal(result.ownerCleared,true, 'real movement releases the outbound owner after the entrant yields');
  assert.ok(result.ownerPosition.y > 599, 'the departing body fully clears the shell');
});

test('the person nearest the door gets its next crossing ahead of someone behind them', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(2));
  h.evaluate(`const door=state.doors[0],center=getDoorCenter(door);door.inTransitBy=null;
    state.people.forEach((p,i)=>{p.status='exiting';startMovement(p,[{x:center.x,y:center.y-(i?24:56)},{x:center.x,y:center.y+40}],0);});
    handleDoorForStep(state.people[0],state.people[0].currentPosition,state.people[0].moveTo,500,50);
    handleDoorForStep(state.people[1],state.people[1].currentPosition,state.people[1].moveTo,500,50);`);
  assert.equal(h.evaluate('state.doors[0].inTransitBy'),2);
});

test('an indoor reroute cannot take a shortcut out through an unplanned exterior door', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0];p.status='exploring';clearDoorTransit(p);
    startMovement(p,[{x:400,y:300},{x:700,y:300}],0);`);
  assert.equal(h.evaluate('state.people[0].movementObstacles.filter(f=>f.type==="routeBoundary").length'),1);
  assert.equal(h.evaluate(`movementSegmentIsWalkable(state.people[0],{x:getDoorCenter(state.doors[0]).x,y:550},{x:getDoorCenter(state.doors[0]).x,y:620})`),false);
});

test('an exiting person may leave anywhere along the open public edge, not only an exact target pixel', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0];p.status='exiting';
    startMovement(p,[{x:400,y:672},{x:184,y:671}],0);stepSimulation(50);`);
  assert.equal(h.evaluate('state.people[0].status'),'done');
});

test('sink waiters choose space near the sink rather than collecting across stall doors', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  const result=h.snapshot(`(() => {const p=state.people[0];p.currentPosition=getStallCenter(1);
    p.waitingIgnoredFixtureKeys=['stall:1'];const choice=findSinkHoldingRoute(p);
    const sink=getSinkUsePosition(1);return {found:!!choice,distance:Math.hypot(choice.target.x-sink.x,choice.target.y-sink.y)};})()`);
  assert.equal(result.found,true);
  assert.ok(result.distance>=48&&result.distance<=120);
});

test('concourse departures use the open edge beside a sink bank, not a remote point across the line', () => {
  const h=createHarness();h.evaluate(stadium);
  const result=h.snapshot(`findConcourseExitPath({gender:'male'},{x:456,y:612}).at(-1)`);
  assert.ok(result.x>=400&&result.x<432,JSON.stringify(result));
  assert.ok(result.y>=670);
});

test('a long door wait is legitimate while completed crossings keep the service moving', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`const p=state.people[0];p.status='enteringRestroom';
    startMovement(p,[{x:400,y:620},{x:400,y:300}],0);p.waitingDoorId=1;
    checkForStuckPeople(0);state.doors[0].lastClearedAt=120000;checkForStuckPeople(121000);`);
  assert.equal(h.evaluate('state.people[0].status'),'enteringRestroom');
  assert.equal(h.evaluate('state.diagnostics.length'),0);
});

test('doorway yielding backs out of a jamb before trying to move sideways through its wall', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  const result=h.snapshot(`(() => {const p=state.people[0],door=state.doors[0],center=getDoorCenter(door);
    p.status='enteringRestroom';startMovement(p,[{x:center.x,y:center.y+4},{x:center.x,y:center.y-80}],0);
    const target=getDoorYieldPosition(p,door,{fromSide:1});
    return {straight:target.x===center.x,backsOut:target.y>center.y+32,walkable:movementSegmentIsWalkable(p,p.currentPosition,target)};})()`);
  assert.deepEqual(result,{straight:true,backsOut:true,walkable:true});
});

test('rerunning clears traffic timers and old door-yield targets', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(1));
  h.evaluate(`Object.assign(state.people[0],{nextTrafficDetourAt:900000,waitingDoorId:1,doorYieldTarget:{x:1,y:2}});runSimulation();`);
  assert.equal(h.evaluate('state.people[0].nextTrafficDetourAt'),0);
  assert.equal(h.evaluate('state.people[0].waitingDoorId'),null);
  assert.equal(h.evaluate('state.people[0].doorYieldTarget'),null);
});

test('an impossible terminal route releases its own fixtures without releasing another visitor’s', () => {
  const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(2));
  h.evaluate(`state.stalls[0].occupiedBy=1;state.stalls[1].occupiedBy=2;state.sinks[0].occupiedBy=1;
    pauseForBlockedRoute(state.people[0],{x:400,y:300});`);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'),null);
  assert.equal(h.evaluate('state.stalls[1].occupiedBy'),2);
  assert.equal(h.evaluate('state.sinks[0].occupiedBy'),null);
});

test('playback speed changes presentation, not fixed-step physics or service outcomes', () => {
  const snapshots=[1,4].map(speed=>{
    const h=createHarness();h.evaluate(simpleRoom+fixedCrowd(6));
    h.evaluate(`state.simulationSpeed=${speed}`);runUntilFinished(h,400);
    return h.snapshot(`({time:state.simulationTime,people:state.people.map(p=>({id:p.id,status:p.status,
      finished:p.finishedAt,washed:p.completedWash})),fixtures:state.report.fixtures.map(f=>f.serviceMs)})`);
  });
  assert.deepEqual(snapshots[0],snapshots[1]);
});
