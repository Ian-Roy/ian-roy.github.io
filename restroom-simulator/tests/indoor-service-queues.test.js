const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, stadium, fixedCrowd } = require('./scenarios.cjs');

// Start with real generated visitors and real navigation, then put them in a
// known service line. Rendering and browser timing stay out of these checks.
function indoorLine(count, extraLayout = '') {
  const h = createHarness();
  h.evaluate(simpleRoom + extraLayout + fixedCrowd(count));
  h.evaluate(`
    state.stalls.forEach(stall => stall.occupiedBy = 900);
    state.sinks.forEach(sink => sink.occupiedBy = null);
    state.indoorQueuePlans.clear();
    state.departureCues = [];
    state.people.forEach(person => {
      clearDoorTransit(person);
      Object.assign(person, {gender:'female', needsStall:true, willWash:false,
        status:'waitingInside', assignedStallId:null, assignedSinkId:null,
        entryDoorId:state.doors[0].id, indoorQueueKey:null, sinkQueueKey:null,
        returnQueueOrder:0, readyToChooseAt:0, queueSearching:false, searchCue:null,
        movementPath:null, movementDoors:[], movementEndsAt:Infinity,
        nextExploreAt:0, explorationCount:0, searchOpeningsVisited:[],
        waitingIgnoredFixtureKeys:[], walkingSpeed:1.4});
    });
    const plan = getIndoorQueuePlan(state.doors[0], state.people[0]);
    state.people.forEach((person, index) => {
      person.indoorQueueKey = plan.key;
      person.currentPosition = serviceQueueSlot(plan, index);
      person.lookoutPosition = {...person.currentPosition};
    });
  `);
  return h;
}

test('a line whose head uses the other entrance side keeps its tail in that clear aisle', () => {
  const h = createHarness();
  h.evaluate(stadium + fixedCrowd(40));
  const plan = h.snapshot(`(() => {
    const person=state.people.find(person=>person.entryDoorId===1);
    const plan=getIndoorQueuePlan(state.doors[0],person);
    return {head:plan.path[0],tail:plan.path.at(-1),capacity:plan.capacity,
      slots:Array.from({length:plan.capacity},(_,index)=>serviceQueueSlot(plan,index))};
  })()`);
  assert.equal(plan.head.x, 412, 'stall banks force the head to the right of this entrance');
  assert.equal(plan.tail.x, 412);
  assert.ok(plan.capacity >= 4, 'the clear aisle accommodates more than a single waiter');
  assert.ok(plan.slots.every(slot => slot.x === 412));
});

test('a bent indoor line leaves real body space between its slots', () => {
  const h = createHarness();
  const slots = h.snapshot(`createServiceQueueSlots([
    {x:400,y:300},{x:424,y:300},{x:424,y:400},{x:400,y:400},{x:400,y:500}])`);
  assert.ok(slots.length >= 4, 'the line can use the available aisle');
  for (let a = 0; a < slots.length; a += 1) {
    for (let b = a + 1; b < slots.length; b += 1) {
      assert.ok(Math.hypot(slots[a].x-slots[b].x,slots[a].y-slots[b].y) >= 47.99,
        'distance along a corner must not compress two waiting bodies together');
    }
  }
});

test('a waiter already at its newly advanced slot cancels its obsolete route', () => {
  const h = indoorLine(2);
  h.evaluate(`const person=state.people[1];
    const currentPlan=getIndoorQueuePlan(state.doors[0],person);
    const head=serviceQueueSlot(currentPlan,0),oldSlot=serviceQueueSlot(currentPlan,1);
    state.people[0].status='done';
    person.status='returningToQueue';
    startMovement(person,[head,oldSlot],900);
    reflowIndoorQueue(state.doors[0].id,1000);
    state.positionBeforeObsoleteRouteStep={...person.currentPosition};
    advanceFreeMovement(1050,50);`);
  assert.equal(h.evaluate('state.people[1].status'), 'waitingInside');
  assert.deepEqual(h.snapshot('state.people[1].currentPosition'), h.snapshot('state.positionBeforeObsoleteRouteStep'));
  assert.equal(h.evaluate('state.people[1].movementLength'), 0);
});

test('one stall opening releases only the indoor queue head and keeps followers still', () => {
  const h = indoorLine(3);
  const followers = h.snapshot('state.people.slice(1).map(p=>({position:p.currentPosition,lookout:p.lookoutPosition}))');
  h.evaluate('state.stalls[0].occupiedBy=null;assignWaitingPeople(1000);assignWaitingPeople(1250);');
  assert.deepEqual(h.snapshot('state.people.map(p=>p.status)'), ['enteringStall', 'waitingInside', 'waitingInside']);
  assert.deepEqual(h.snapshot('state.people.slice(1).map(p=>({position:p.currentPosition,lookout:p.lookoutPosition}))'), followers);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'), null, 'walking is an intention, not physical occupancy');
});

test('the next head respects an approach intention without reserving its stall', () => {
  const h = indoorLine(2);
  h.evaluate(`state.stalls[0].occupiedBy=null;
    Object.assign(state.people[0],{status:'enteringStall',assignedStallId:1});
    assignWaitingPeople(1000);`);
  assert.equal(h.evaluate('state.people[1].status'), 'waitingInside');
  assert.equal(h.evaluate('state.people[1].assignedStallId'), null);
  assert.equal(h.evaluate('state.stalls[0].occupiedBy'), null);
});

test('a delayed entrant at one door cannot idle the ready indoor head from another door', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + 'addDoor(700,580);' + fixedCrowd(2));
  h.evaluate(`state.stalls.forEach(stall=>stall.occupiedBy=null);
    state.people.forEach((person,index)=>{
      clearDoorTransit(person);
      Object.assign(person,{gender:'female',needsStall:true,willWash:false,
        assignedStallId:null,assignedSinkId:null,entryDoorId:state.doors[index].id,
        indoorQueueKey:getIndoorQueueKey(state.doors[index].id,'female'),returnQueueOrder:0,
        status:index?'waitingInside':'enteringRestroom',readyToChooseAt:0,movementDoors:[],
        currentPosition:index?{x:700,y:350}:{x:368,y:624}});
    });assignWaitingPeople(1000);`);
  assert.equal(h.evaluate('state.people[0].indoorQueueKey===state.people[1].indoorQueueKey'), true);
  assert.equal(h.evaluate('state.people[0].status'), 'enteringRestroom');
  assert.equal(h.evaluate('state.people[1].status'), 'enteringStall', 'the ready indoor visitor can use a visible free stall');
  assert.equal(h.evaluate('state.stalls.every(stall=>stall.occupiedBy===null)'), true);
});

test('an entrant still clearing its threshold cannot hold up a ready indoor head', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + 'addDoor(700,580);' + fixedCrowd(2));
  h.evaluate(`state.stalls.forEach(stall=>stall.occupiedBy=null);
    state.people.forEach((person,index)=>{
      clearDoorTransit(person);
      Object.assign(person,{gender:'female',needsStall:true,willWash:false,
        assignedStallId:null,assignedSinkId:null,entryDoorId:state.doors[index].id,
        indoorQueueKey:getIndoorQueueKey(state.doors[index].id,'female'),returnQueueOrder:0,
        indoorQueueOrder:index+1,status:index?'waitingInside':'enteringRestroom',
        readyToChooseAt:0,movementDoors:index?[]:[{doorId:1,complete:true}],
        currentPosition:index?{x:700,y:350}:{x:368,y:578}});
    });
    state.doors[0].inTransitBy=state.people[0].id;
    assignWaitingPeople(1000);`);
  assert.equal(h.evaluate('hasJoinedIndoorQueue(state.people[0])'), false);
  assert.equal(h.evaluate('state.people[0].status'), 'enteringRestroom');
  assert.equal(h.evaluate('state.people[1].status'), 'enteringStall');
  assert.equal(h.evaluate('state.doors[0].inTransitBy'), 1, 'the active crossing keeps its own lease');
});

test('a stall race loser switches directly to a visible alternative before returning to line', () => {
  const h = indoorLine(2);
  h.evaluate(`state.stalls[1].occupiedBy=null;
    Object.assign(state.people[0],{status:'enteringStall',assignedStallId:1,
      currentPosition:{x:300,y:260}});
    reconsiderTakenStalls(1000);`);
  assert.equal(h.evaluate('state.people[0].status'), 'enteringStall');
  assert.equal(h.evaluate('state.people[0].assignedStallId'), 2);
  assert.equal(h.evaluate('state.stalls[1].occupiedBy'), null);
  assert.equal(h.evaluate('state.people[0].queueSearching'), false);
});

test('race losers with no free alternative walk back to the indoor front in FILO order', () => {
  const h = indoorLine(3);
  h.evaluate(`state.people.slice(1).forEach((person,index)=>Object.assign(person,
    {status:'enteringStall',assignedStallId:1,currentPosition:{x:650+index*60,y:260}}));
    reconsiderTakenStalls(1000);`);
  assert.deepEqual(h.snapshot('getIndoorQueueMembers(state.people[0].indoorQueueKey).map(p=>p.id)'), [3, 2, 1]);
  assert.deepEqual(h.snapshot('state.people.slice(1).map(p=>p.status)'), ['returningToQueue', 'returningToQueue']);
  assert.equal(h.evaluate('state.people.every(p=>!p.queueSearching)'), true);
  const targets = h.snapshot('state.people.map(p=>p.moveTo??p.currentPosition)');
  for (let a = 0; a < targets.length; a += 1) {
    for (let b = a + 1; b < targets.length; b += 1) {
      assert.ok(Math.hypot(targets[a].x-targets[b].x, targets[a].y-targets[b].y) >= 47);
    }
  }
});

test('only a visible departure cues the head to search slowly, then visible stalls restore direct normal travel', () => {
  const h = indoorLine(3, `state.walls.push({id:90,x:216,y:300,length:400,orientation:'horizontal'});`);
  h.evaluate(`
    const head=state.people[0],follower=state.people[1],departing=state.people[2];
    head.currentPosition={x:360,y:420};head.lookoutPosition={...head.currentPosition};
    follower.currentPosition={x:360,y:468};follower.lookoutPosition={...follower.currentPosition};
    head.explorationCount=12;
    Object.assign(departing,{status:'exiting',currentPosition:{x:360,y:240},movementPath:null});
    state.stalls[0].occupiedBy=null;
    state.departureCues=[{personId:departing.id,at:0,area:{x:288,y:192},claimedBy:null}];
    assignWaitingPeople(1000);
  `);
  assert.equal(h.evaluate('state.people[0].searchCue'), null, 'a hidden departing person cannot provide evidence');
  assert.equal(h.evaluate('state.departureCues[0].claimedBy'), null);
  assert.equal(h.evaluate('state.people[0].status'), 'waitingInside');
  assert.equal(h.evaluate('state.stalls.some(stall=>canSeeStall(state.people[0],stall))'), false);

  const follower = h.snapshot('state.people[1].currentPosition');
  h.evaluate(`state.people[2].currentPosition={x:650,y:420};assignWaitingPeople(1250);`);
  assert.equal(h.evaluate('state.people[0].status'), 'exploring');
  assert.equal(h.evaluate('state.people[0].assignedStallId'), null, 'the cue does not identify an unseen free stall');
  assert.equal(h.evaluate('state.departureCues[0].claimedBy'), 1);
  assert.equal(h.evaluate('state.people[1].searchCue'), null);
  assert.deepEqual(h.snapshot('state.people[1].currentPosition'), follower);
  h.evaluate(`const searchStart={...state.people[0].currentPosition};advanceFreeMovement(1300,50);
    state.searchStep=Math.hypot(state.people[0].currentPosition.x-searchStart.x,state.people[0].currentPosition.y-searchStart.y);
    state.normalStep=PIXELS_PER_METRE*state.people[0].walkingSpeed*0.05;`);
  assert.ok(h.evaluate('state.searchStep > 0 && state.searchStep <= state.normalStep * 0.73'));
  h.evaluate(`state.people[0].currentPosition={x:650,y:240};assignWaitingPeople(1500);
    const directStart={...state.people[0].currentPosition};advanceFreeMovement(1550,50);
    state.directStep=Math.hypot(state.people[0].currentPosition.x-directStart.x,state.people[0].currentPosition.y-directStart.y);`);
  assert.equal(h.evaluate('state.people[0].status'), 'enteringStall');
  assert.equal(h.evaluate('state.people[0].assignedStallId'), 1);
  assert.equal(h.evaluate('state.people[0].walkingSpeed'), 1.4);
  assert.ok(h.evaluate('state.directStep >= state.normalStep * 0.9 && state.directStep > state.searchStep * 1.2'));
});

test('sink waiters keep spaced stable targets and dispatch by FIFO rather than visitor id', () => {
  const h = indoorLine(3);
  h.evaluate(`state.sinks[0].occupiedBy=900;
    state.people.forEach((person,index)=>Object.assign(person,{status:'waitingForSink',
      currentPosition:{x:750,y:330+index*60},needsSinkHoldingSpot:true,
      sinkQueuedAt:[300,100,200][index],sinkQueueKey:null,nextSinkDecisionAt:0}));
    moveSinkWaitersToHoldingSpots(1000);`);
  assert.equal(h.evaluate('state.people.every(p=>p.status==="movingToSinkWait")'), true);
  const targets = h.snapshot('state.people.map(p=>p.moveTo)');
  assert.ok(targets.every(Boolean), 'every waiter has a physical queue slot');
  for (let a = 0; a < targets.length; a += 1) {
    for (let b = a + 1; b < targets.length; b += 1) {
      assert.ok(Math.hypot(targets[a].x-targets[b].x, targets[a].y-targets[b].y) >= 42,
        `waiters ${a+1} and ${b+1} target the same place: ${JSON.stringify(targets)}`);
    }
  }
  const stable = h.snapshot('state.people.map(p=>({target:p.moveTo,started:p.movementStartedAt}))');
  h.evaluate('moveSinkWaitersToHoldingSpots(1250);');
  assert.deepEqual(h.snapshot('state.people.map(p=>({target:p.moveTo,started:p.movementStartedAt}))'), stable,
    'an unchanged line must not restart its routes each decision');
  h.evaluate('state.sinks[0].occupiedBy=null;assignWaitingToSinks(1500);assignWaitingToSinks(2000);');
  assert.deepEqual(h.snapshot('state.people.filter(p=>p.status==="movingToSink").map(p=>p.id)'), [2]);
  assert.equal(h.evaluate('state.sinks[0].occupiedBy'), null);
  h.evaluate(`Object.assign(state.people[1],{status:'done',assignedSinkId:null});assignWaitingToSinks(2500);`);
  assert.deepEqual(h.snapshot('state.people.filter(p=>p.status==="movingToSink").map(p=>p.id)'), [3]);
});

test('a sink waiter stops at its advanced slot instead of continuing toward an old tail', () => {
  const h = indoorLine(2);
  h.evaluate(`state.sinks[0].occupiedBy=900;
    state.people.forEach((person,index)=>Object.assign(person,{status:'waitingForSink',
      currentPosition:{x:750,y:330+index*60},needsSinkHoldingSpot:true,
      sinkQueuedAt:100+index,sinkQueueKey:null,nextSinkDecisionAt:0}));
    moveSinkWaitersToHoldingSpots(1000);
    const oldHeadPosition={...state.people[0].moveTo};
    state.people[0].status='done';
    state.people[1].currentPosition=oldHeadPosition;
    state.sinkPositionBeforeObsoleteRouteStep={...state.people[1].currentPosition};
    moveSinkWaitersToHoldingSpots(1250);
    advanceFreeMovement(1300,50);`);
  assert.equal(h.evaluate('state.people[1].status'), 'waitingForSink');
  assert.equal(h.evaluate('state.people[1].needsSinkHoldingSpot'), false);
  assert.equal(h.evaluate('state.people[1].movementLength'), 0);
  assert.deepEqual(h.snapshot('state.people[1].currentPosition'), h.snapshot('state.sinkPositionBeforeObsoleteRouteStep'));
});

test('an open room lets the sink line grow without moving its established queue slots', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.stalls=Array.from({length:10},(_,index)=>({id:index+1,
    x:232+index*64,y:80,rotation:0,occupiedBy:null}));` + fixedCrowd(10));
  h.evaluate(`state.sinks[0].occupiedBy=900;
    state.people.forEach((person,index)=>{
      clearDoorTransit(person);
      Object.assign(person,{gender:'female',status:index<6?'waitingForSink':'done',
        needsStall:true,willWash:true,completedStall:true,assignedStallId:index+1,
        assignedSinkId:null,currentPosition:getStallCenter(index+1),sinkQueuedAt:100+index,
        waitingIgnoredFixtureKeys:['stall:'+(index+1)],sinkQueueKey:null,
        needsSinkHoldingSpot:true,movementPath:null,movementDoors:[]});
      state.stalls[index].occupiedBy=person.id;
    });moveSinkWaitersToHoldingSpots(1000);`);
  const established = h.snapshot('state.people.slice(0,6).map(p=>({target:p.moveTo,started:p.movementStartedAt}))');
  h.evaluate(`state.people.slice(6).forEach(person=>person.status='waitingForSink');
    moveSinkWaitersToHoldingSpots(1250);`);
  assert.equal(h.evaluate('state.people.every(p=>p.status==="movingToSinkWait")'), true,
    'open floor space can accommodate later washers instead of holding them in their stalls');
  assert.deepEqual(h.snapshot('state.people.slice(0,6).map(p=>({target:p.moveTo,started:p.movementStartedAt}))'), established);
  const targets = h.snapshot('state.people.map(p=>p.moveTo)');
  for (let a = 0; a < targets.length; a += 1) {
    for (let b = a + 1; b < targets.length; b += 1) {
      assert.ok(Math.hypot(targets[a].x-targets[b].x,targets[a].y-targets[b].y) >= 41.99,
        `the extended line folds waiters ${a+1} and ${b+1} together`);
    }
  }
  assert.equal(h.evaluate('state.people.every(p=>movementSegmentIsWalkable(p,p.moveTo,p.moveTo))'), true);
  assert.equal(h.evaluate('state.stalls.every((stall,index)=>stall.occupiedBy===state.people[index].id)'), true,
    'adding queue space does not release fixtures before their users physically leave');
});

test('a wash-only arrival cannot bypass people already in the sink line', () => {
  const h = indoorLine(2);
  h.evaluate(`
    Object.assign(state.people[0],{status:'waiting',needsStall:false,lineDistance:0,
      queuedAt:0,currentPosition:{x:368,y:624},nextSinkDecisionAt:0});
    Object.assign(state.people[1],{status:'waitingForSink',sinkQueuedAt:1000,
      currentPosition:{x:560,y:430},nextSinkDecisionAt:0});
    assignWaitingToSinks(2000);
  `);
  assert.equal(h.evaluate('state.people[0].status'), 'waiting');
  assert.equal(h.evaluate('state.people[1].status'), 'movingToSink');
  assert.equal(h.evaluate('state.sinks[0].occupiedBy'), null);
});

test('a sink-line walker clears the doorway before selecting a concourse-only sink route', () => {
  const h = indoorLine(1);
  h.evaluate(`state.sinks=[{id:1,x:600,y:632,rotation:180,occupiedBy:null}];
    navigationCache.clear();routeCache.clear();
    Object.assign(state.people[0],{status:'movingToSinkWait',sinkQueuedAt:1000,
      currentPosition:{x:368,y:590},moveTo:{x:400,y:666},movementDoors:[],
      nextSinkDecisionAt:0,waitingIgnoredFixtureKeys:[]});
    assignWaitingToSinks(2000);`);
  assert.equal(h.evaluate('state.people[0].status'), 'movingToSinkWait');
  assert.equal(h.evaluate('state.people[0].routeFailed'), false);
  h.evaluate(`state.people[0].currentPosition={x:368,y:608};assignWaitingToSinks(2250);`);
  assert.equal(h.evaluate('state.people[0].status'), 'movingToSink');
  assert.equal(h.evaluate('state.people[0].assignedSinkId'), 1);
});

test('a crowded outdoor sink bank keeps its queue head and growing tail on the concourse', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + `state.sinks=[{id:1,x:600,y:616,rotation:180,occupiedBy:null}];` + fixedCrowd(6));
  h.evaluate(`state.sinkQueuePlans.clear();
    const crossingPositions=[{x:584,y:640},{x:664,y:640},{x:568,y:600},{x:680,y:600},{x:624,y:666}];
    state.people.forEach((person,index)=>{
      clearDoorTransit(person);
      Object.assign(person,{status:index?'waiting':'waitingForSink',assignedStallId:null,
        assignedSinkId:null,movementDoors:[],waitingIgnoredFixtureKeys:[],
        sinkQueueKey:index?null:'1',currentPosition:index?crossingPositions[index-1]:{x:400,y:400}});
    });
    const head=state.people[0];
    state.holdingChoice=findSinkHoldingRoute(head);
    const bank=getPersonSinkBank(head);
    state.outdoorPlan=getSinkQueuePlan(head,bank);
    state.extendedOutdoorSlot=getExpandableSinkQueueSlot(state.outdoorPlan,7,head,bank);
  `);
  assert.equal(h.evaluate('pointIsInsideRoom(getSinkUsePosition(1))'), false);
  assert.ok(h.evaluate('state.holdingChoice'));
  assert.equal(h.evaluate('pointIsInsideRoom(state.holdingChoice.target)'), false,
    'a tempting free spot inside the room is not the head of an outdoor bank line');
  assert.ok(h.evaluate('state.extendedOutdoorSlot'), 'the outdoor head leaves room for the tail to continue');
  assert.equal(h.evaluate('state.outdoorPlan.path.every(point=>!pointIsInsideRoom(point))'), true);
  assert.equal(h.evaluate(`state.outdoorPlan.slots.slice(0,8).every((slot,index,slots)=>
    slots.slice(0,index).every(other=>Math.hypot(slot.x-other.x,slot.y-other.y)>=QUEUE_SPACING-0.01)
    && state.people.slice(1).every(other=>Math.hypot(slot.x-other.currentPosition.x,
      slot.y-other.currentPosition.y)>=PERSON_SPACING*2+8-0.01))`), true,
  'the wider search retains full queue spacing and passing room beside the existing arrival bodies');
});

test('a crossing body can delay sink-tail growth without permanently filling its plan', () => {
  const h=createHarness({seed:217});
  const result=h.snapshot(`(() => {
    state.stalls=[];state.walls=[];state.doors=[];
    state.sinks=[{id:1,x:1000,y:500,rotation:0,occupiedBy:900}];
    state.directedPortals=[];navigationCache.clear();
    const person={id:1,gender:'male',status:'waitingForSink',sinkQueueKey:'1',currentPosition:{x:400,y:300}};
    const crossing={id:2,status:'waiting',currentPosition:{x:640,y:300}};
    state.people=[person,crossing];
    const plan={path:[{x:400,y:300},{x:640,y:300}],key:'1'};
    const bank={key:'1',ids:[1]};
    const before=JSON.stringify(plan.path);
    const blocked=getExpandableSinkQueueSlot(plan,6,person,bank);
    const unchanged=JSON.stringify(plan.path)===before;
    const permanentlyFull=Boolean(plan.full);
    crossing.currentPosition={x:900,y:400};
    const cleared=getExpandableSinkQueueSlot(plan,6,person,bank);
    return{blocked,unchanged,permanentlyFull,cleared,spacing:Math.hypot(
      cleared.x-plan.slots[5].x,cleared.y-plan.slots[5].y)};
  })()`);
  assert.equal(result.blocked,null);
  assert.equal(result.unchanged,true,'temporary traffic cannot move established queue places');
  assert.equal(result.permanentlyFull,false);
  assert.ok(result.cleared,'the tail can grow after the crossing clears');
  assert.ok(result.spacing>=48-0.01);
});

test('without safe concourse holding space a washer stays in its physical stall until service can dispatch', () => {
  const h=createHarness({seed:217});
  h.evaluate(simpleRoom+`state.sinks=[{id:1,x:600,y:632,rotation:180,occupiedBy:900}];`+fixedCrowd(1));
  const result=h.snapshot(`(() => {
    const person=state.people[0];clearDoorTransit(person);
    Object.assign(person,{status:'waitingForSink',gender:'male',sinkQueueKey:'1',
      currentPosition:getStallCenter(1),assignedStallId:1,assignedSinkId:null,
      waitingIgnoredFixtureKeys:['stall:1'],needsSinkHoldingSpot:true,movementPath:null});
    state.stalls[0].occupiedBy=person.id;
    state.sinkQueuePlans.clear();
    const fixtures=getNavigationFixtures('male');
    let id=2;
    for(let y=48;y<=672;y+=48)for(let x=64;x<=1120;x+=48){
      const point={x,y};
      if(!pointIsInsideRoom(point)&&isMovementPointWalkable({status:'waiting'},point,fixtures))
        state.people.push({id:id++,status:'waiting',currentPosition:point});
    }
    const before={...person.currentPosition};
    const bank={key:'1',ids:[1]};
    const plan=getSinkQueuePlan(person,bank);
    const overflow=getExpandableSinkQueueSlot(plan,0,person,bank);
    moveSinkWaitersToHoldingSpots(1000);
    return{plan,overflow,before,after:person.currentPosition,status:person.status,
      stallOwner:state.stalls[0].occupiedBy,retainsStall:person.assignedStallId===1};
  })()`);
  assert.equal(result.plan,null);
  assert.equal(result.overflow,null);
  assert.deepEqual(result.after,result.before);
  assert.equal(result.status,'waitingForSink');
  assert.equal(result.stallOwner,1);
  assert.equal(result.retainsStall,true);
});

test('an explorer preempted by a FILO returner walks back to its new indoor place', () => {
  const h=indoorLine(3);
  const result=h.snapshot(`(() => {
    const previousHead=state.people[0],returner=state.people[2];
    state.people.forEach((person,index)=>person.indoorQueueOrder=index+1);
    const originalPosition={...previousHead.currentPosition};
    previousHead.status='exploring';previousHead.queueSearching=true;
    previousHead.moveTo={x:originalPosition.x+64,y:originalPosition.y};
    startMovement(previousHead,[originalPosition,previousHead.moveTo],0);
    returner.returnQueueOrder=1;
    reflowIndoorQueue(previousHead.entryDoorId,1000);
    const plan=getIndoorQueuePlan(state.doors[0],previousHead);
    return {order:getIndoorQueueMembers(plan.key).map(person=>person.id),
      status:previousHead.status,searching:previousHead.queueSearching,
      position:previousHead.currentPosition,originalPosition,
      target:previousHead.moveTo,slot:serviceQueueSlot(plan,1)};
  })()`);
  assert.deepEqual(result.order,[3,1,2]);
  assert.equal(result.status,'returningToQueue');
  assert.equal(result.searching,false);
  assert.deepEqual(result.position,result.originalPosition,'rejoining does not teleport the former head');
  assert.deepEqual(result.target,result.slot);
});

test('exploration waits instead of routing through stationary followers in a single-file aisle', () => {
  const h=createHarness();
  const result=h.snapshot(`(() => {
    state.stalls=[];state.sinks=[];state.doors=[];
    state.walls=[{id:1,x:300,y:300,orientation:'horizontal',length:400},
      {id:2,x:300,y:356,orientation:'horizontal',length:400}];
    state.directedPortals=[];navigationCache.clear();
    state.people=[{id:1,gender:'male',status:'waitingInside',indoorQueueKey:'test',
      currentPosition:{x:460,y:332},indoorQueueOrder:1},
      {id:2,gender:'male',status:'waitingInside',indoorQueueKey:'test',
        currentPosition:{x:500,y:332},indoorQueueOrder:2}];
    const head=state.people[0];
    const route=getQueueClearExplorationRoute(head,[head.currentPosition,{x:680,y:332}]);
    state.people[1].currentPosition={x:500,y:430};
    const clear=getQueueClearExplorationRoute(head,[head.currentPosition,{x:680,y:332}]);
    return {route,clear};
  })()`);
  assert.equal(result.route,null);
  assert.deepEqual(result.clear,[{x:460,y:332},{x:680,y:332}]);
});
