const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseSteeringStep, segmentIntersectsRectangle } = require('../simulation-core.js');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd } = require('./scenarios.cjs');

const SPACING = 32;
const TIME_STEP = 0.05;

// Exercise repeated physical steps. All pedestrians see the same snapshot of
// their neighbours for a step; measured velocity comes from actual movement.
function walk(people, seconds, isWalkable = () => true) {
  const samples = [];
  let minimumSeparation = Infinity;
  for (let frame = 0; frame < Math.round(seconds / TIME_STEP); frame += 1) {
    const before = people.map(person => ({ ...person, position: { ...person.position },
      velocity: { ...(person.velocity ?? { x: 0, y: 0 }) } }));
    for (let index = 0; index < people.length; index += 1) {
      const person = before[index];
      if (!person.target) continue;
      const step = chooseSteeringStep({
        current: person.position,
        target: person.target,
        maximumStep: person.speed * TIME_STEP,
        timeStep: TIME_STEP,
        spacing: SPACING,
        previousVelocity: person.velocity,
        sidePreference: 1,
        neighbors: before.filter(other => other.id !== person.id)
          .map(other => ({ id: other.id, position: other.position, velocity: other.velocity })),
        isWalkable: point => isWalkable(person.position, point),
      });
      assert.ok(Number.isFinite(step.position.x) && Number.isFinite(step.position.y));
      people[index].position = step.position;
      people[index].velocity = {
        x: (step.position.x - person.position.x) / TIME_STEP,
        y: (step.position.y - person.position.y) / TIME_STEP,
      };
      assert.ok(Math.hypot(people[index].velocity.x, people[index].velocity.y) <= person.speed + 1e-7,
        'avoidance cannot exceed the pedestrian’s walking speed');
    }
    for (let first = 0; first < people.length; first += 1) {
      for (let second = first + 1; second < people.length; second += 1) {
        minimumSeparation = Math.min(minimumSeparation,
          Math.hypot(people[first].position.x - people[second].position.x,
            people[first].position.y - people[second].position.y));
      }
    }
    samples.push(people.map(person => ({ position: { ...person.position },
      velocity: { ...(person.velocity ?? { x: 0, y: 0 }) } })));
  }
  return { people, samples, minimumSeparation };
}

function walker(id, x, y, targetX, targetY, speed = 60) {
  return { id, position: { x, y }, target: { x: targetX, y: targetY }, speed,
    velocity: { x: Math.sign(targetX - x) * speed, y: 0 } };
}

function reached(person, tolerance = 2) {
  return Math.hypot(person.position.x - person.target.x,
    person.position.y - person.target.y) <= tolerance;
}

test('opposing pedestrians anticipate each other and pass without overlapping in an open corridor', () => {
  const result = walk([walker(1, 0, 0, 600, 0), walker(2, 600, 0, 0, 0)], 16,
    (_start, point) => Math.abs(point.y) <= 60);
  assert.ok(result.minimumSeparation >= SPACING - 1e-6,
    `minimum body separation was ${result.minimumSeparation}`);
  assert.ok(result.people.every(person => reached(person)),
    `opposing walkers failed to pass: ${JSON.stringify(result.people)}`);
});

test('a faster follower slows continuously behind a slower leader in a single-file aisle', () => {
  const result = walk([walker(1, 0, 0, 700, 0), walker(2, 64, 0, 700, 0, 30)], 8,
    (_start, point) => Math.abs(point.y) <= 3);
  const following = result.samples.slice(80).map(sample => Math.hypot(sample[0].velocity.x, sample[0].velocity.y));
  const meanSpeed = following.reduce((sum, speed) => sum + speed, 0) / following.length;
  assert.ok(result.minimumSeparation >= SPACING - 1e-6,
    `follower overlapped its leader: ${result.minimumSeparation}`);
  assert.ok(following.filter(speed => speed > 5).length >= following.length * 0.75,
    'following traffic should move steadily rather than repeatedly stop for its leader');
  assert.ok(meanSpeed >= 20 && meanSpeed <= 40,
    `the follower should adapt to the 30 px/s leader, but averaged ${meanSpeed}`);
  assert.ok(result.people[0].position.x < result.people[1].position.x,
    'the narrow aisle must retain the physical order of its pedestrians');
});

test('a stationary pedestrian causes an early open-space detour with full body separation', () => {
  const result = walk([walker(1, 0, 0, 240, 0),
    { id: 2, position: { x: 100, y: 0 }, velocity: { x: 0, y: 0 } }], 8,
  (_start, point) => Math.abs(point.y) <= 80);
  assert.ok(result.minimumSeparation >= SPACING - 1e-6,
    `the detour crossed the stationary body: ${result.minimumSeparation}`);
  assert.ok(reached(result.people[0]), 'a body on an otherwise open floor should not trap a walker');
  const earlyDetour = result.samples.some(sample => sample[0].position.x < 68
    && Math.abs(sample[0].position.y) > 4);
  assert.ok(earlyDetour, 'a walker should start making passing room before reaching body contact');
});

test('passing a stationary body respects a nearby solid wall throughout the detour', () => {
  const wall = { x: -40, y: 20, width: 340, height: 40 };
  const result = walk([walker(1, 0, 0, 240, 0),
    { id: 2, position: { x: 100, y: 0 }, velocity: { x: 0, y: 0 } }], 10,
  (start, point) => point.y >= -80 && !segmentIntersectsRectangle(start, point, wall, 15));
  assert.ok(result.minimumSeparation >= SPACING - 1e-6);
  assert.ok(reached(result.people[0]), 'the open side of a wall should permit a physical detour');
  for (let index = 1; index < result.samples.length; index += 1) {
    assert.equal(segmentIntersectsRectangle(result.samples[index - 1][0].position,
      result.samples[index][0].position, wall, 15), false,
    'no avoidance step may cut through the wall');
  }
});

test('a genuinely blocked body-wide passage makes the walker wait without squeezing through', () => {
  const result = walk([walker(1, 0, 0, 240, 0),
    { id: 2, position: { x: 100, y: 0 }, velocity: { x: 0, y: 0 } }], 12,
  (_start, point) => Math.abs(point.y) <= 3);
  assert.ok(result.minimumSeparation >= SPACING - 1e-6,
    'congestion must never authorize movement through another body');
  assert.ok(result.people[0].position.x < 100 - SPACING + 1,
    'a walker must remain upstream when no body-clear passing path exists');
  assert.ok(result.people[0].position.x > 30,
    'the walker should approach the obstruction before waiting');
});

test('incoming doorway yield spots prefer the free side of the actual arrival line', () => {
  for (const queueSide of [-1, 1]) {
    const harness = createHarness();
    harness.evaluate(simpleRoom + fixedCrowd(1));
    const result = harness.snapshot(`(() => {
      const person=state.people[0],door=state.doors[0],center=getDoorCenter(door);
      clearDoorTransit(person);
      state.arrivalLinePaths=new Map([[door.id,[
        {x:center.x+${queueSide}*64,y:center.y+44},
        {x:center.x+${queueSide}*240,y:center.y+44},
      ]]]);
      person.status='enteringRestroom';
      startMovement(person,[{x:center.x+${queueSide}*38,y:center.y+44},
        {x:center.x,y:center.y-80}],0);
      const target=getDoorYieldPosition(person,door,{fromSide:1,outbound:false});
      return {side:Math.sign(target.x-center.x),
        walkable:movementSegmentIsWalkable(person,person.currentPosition,target)};
    })()`);
    assert.equal(result.side, -queueSide,
      'the closest pixel beside the queue must not lure an entrant behind its bodies');
    assert.equal(result.walkable, true);
  }
});

test('a line extending straight out from a doorway retains the nearest valid side yield', () => {
  const harness = createHarness();
  harness.evaluate(simpleRoom + fixedCrowd(1));
  const result = harness.snapshot(`(() => {
    const person=state.people[0],door=state.doors[0],center=getDoorCenter(door);
    clearDoorTransit(person);
    state.arrivalLinePaths=new Map([[door.id,[
      {x:center.x,y:center.y+44},{x:center.x,y:center.y+88},
    ]]]);
    person.status='enteringRestroom';
    startMovement(person,[{x:center.x-38,y:center.y+44},{x:center.x,y:center.y-80}],0);
    const target=getDoorYieldPosition(person,door,{fromSide:1,outbound:false});
    return {side:Math.sign(target.x-center.x),
      walkable:movementSegmentIsWalkable(person,person.currentPosition,target)};
  })()`);
  assert.equal(result.side, -1);
  assert.equal(result.walkable, true);
});

test('the arrival queue keeps an entrant’s return space until their body clears the doorway', () => {
  const harness = createHarness();
  harness.evaluate(simpleRoom + fixedCrowd(4));
  harness.evaluate(`
    state.people.forEach((person,index)=>{
      clearDoorTransit(person);
      Object.assign(person,{status:'waiting',queueDoorId:1,needsStall:true,
        lineDeparturePosition:null,lineGapReleased:false,lineDistance:index*48,
        currentPosition:{x:300-index*48,y:640}});
    });
    state.arrivalLinePaths=new Map([[1,[{x:300,y:640},{x:100,y:640}]]]);
    const entrant=state.people[0];
    beginLineDeparture(entrant,entrant.currentPosition);
    entrant.status='enteringRestroom';
    entrant.currentPosition={x:368,y:624};
    entrant.movementDoors=[{doorId:1,outbound:false,complete:false}];
    advanceArrivalLine(1000);
  `);
  assert.equal(harness.evaluate('state.people[0].lineGapReleased'), false,
    'a long sideways yield must not allow the next arrival into the return space');
  assert.equal(harness.evaluate('state.people[1].lineDistance'), 48);
  harness.evaluate(`
    entrant.currentPosition={x:368,y:552};
    entrant.movementDoors[0].complete=true;
    state.doors[0].inTransitBy=entrant.id;
    advanceArrivalLine(1000);
  `);
  assert.equal(harness.evaluate('state.people[0].lineGapReleased'), false,
    'the entrant still owns the narrow crossing while their body is clearing it');
  harness.evaluate(`state.doors[0].inTransitBy=null;
    for(let frame=0;frame<20;frame++)advanceArrivalLine(50);`);
  const result = harness.snapshot(`({released:entrant.lineGapReleased,
    queue:state.people.filter(person=>person.status==='waiting').map(person=>({
      id:person.id,distance:person.lineDistance,position:person.currentPosition}))})`);
  assert.equal(result.released, true);
  assert.ok(result.queue[0].distance < 48, 'the line advances after the crossing clears');
  for (let index = 1; index < result.queue.length; index += 1) {
    assert.ok(result.queue[index].id > result.queue[index - 1].id, 'FIFO order remains intact');
    assert.ok(result.queue[index].distance - result.queue[index - 1].distance >= 48 - 1e-6);
    assert.ok(Math.hypot(result.queue[index].position.x - result.queue[index - 1].position.x,
      result.queue[index].position.y - result.queue[index - 1].position.y) >= SPACING);
  }
});

test('a wash-only arrival releases its place after physically clearing the line', () => {
  const harness = createHarness();
  harness.evaluate(simpleRoom + fixedCrowd(2));
  harness.evaluate(`
    state.people.forEach((person,index)=>{
      clearDoorTransit(person);
      Object.assign(person,{status:'waiting',queueDoorId:1,lineDeparturePosition:null,
        lineGapReleased:false,lineDistance:index*48,currentPosition:{x:300-index*48,y:640}});
    });
    state.arrivalLinePaths=new Map([[1,[{x:300,y:640},{x:100,y:640}]]]);
    const washer=state.people[0];
    beginLineDeparture(washer,washer.currentPosition);
    Object.assign(washer,{status:'movingToSink',needsStall:false,currentPosition:{x:368,y:624}});
    advanceArrivalLine(1000);
  `);
  assert.equal(harness.evaluate('state.people[0].lineGapReleased'), true);
  assert.ok(harness.evaluate('state.people[1].lineDistance < 48'));
});

test('destination tolerance cannot snap a walker into another body and completes once the body clears', () => {
  const harness = createHarness({ seed: 217 });
  harness.evaluate(simpleRoom + fixedCrowd(2));
  harness.evaluate(`
    state.people.forEach(person=>clearDoorTransit(person));
    const walker=state.people[0],blocker=state.people[1];
    walker.status='exiting';
    startMovement(walker,[{x:598,y:300},{x:600,y:300}],0);
    Object.assign(blocker,{status:'waitingInside',currentPosition:{x:631,y:300}});
    advanceReachedWaypoints(walker);
  `);
  assert.deepEqual(harness.snapshot('walker.currentPosition'), { x: 598, y: 300 });
  assert.equal(harness.evaluate('walker.movementWaypointIndex'), 1,
    'a point within arrival tolerance still needs full body separation');
  harness.evaluate(`blocker.status='done';advanceReachedWaypoints(walker);`);
  assert.deepEqual(harness.snapshot('walker.currentPosition'), { x: 600, y: 300 });
  assert.equal(harness.evaluate('walker.movementWaypointIndex === walker.movementPath.length'), true,
    'a completed visitor no longer obstructs an otherwise valid destination');
});

test('hard collision bodies remain solid when excluded from behavioral anticipation', () => {
  const current = { x: 0, y: 0 };
  const body = { x: 33, y: 0 };
  const step = chooseSteeringStep({ current, target: { x: 100, y: 0 }, maximumStep: 3,
    spacing: SPACING, timeStep: TIME_STEP, neighbors: [], occupiedPositions: [body] });
  assert.ok(Math.hypot(step.position.x - body.x, step.position.y - body.y) >= SPACING - 1e-6,
    'the empty-perception fast path must still respect a physical collision body');
});

test('a virtual route boundary cannot hide a pedestrian legitimately clearing its doorway', () => {
  const harness = createHarness({ seed: 217 });
  harness.evaluate(simpleRoom + fixedCrowd(2));
  const result = harness.snapshot(`(() => {
    state.people.forEach(person=>clearDoorTransit(person));
    const outside=state.people[0],departing=state.people[1];
    Object.assign(outside,{status:'exiting',walkingSpeed:1.3});
    startMovement(outside,[{x:373.44394763200484,y:606.1593842192275},{x:200,y:600}],0);
    Object.assign(departing,{status:'movingToSinkWait',walkingSpeed:1.3});
    startMovement(departing,[{x:363.7991800474895,y:575.578622226382},
      {x:368,y:580},{x:368,y:608},{x:371.1471862576143,y:666}],0);
    const virtualBarrier=outside.movementObstacles.some(fixture=>fixture.type==='routeBoundary'&&fixture.id===1);
    const hiddenByRoute= !hasLineOfSight(outside.currentPosition,departing.currentPosition,outside.movementObstacles);
    let closest=Infinity;
    for(let now=50;now<=1500;now+=50){
      advanceFreeMovement(now,50);
      closest=Math.min(closest,Math.hypot(outside.currentPosition.x-departing.currentPosition.x,
        outside.currentPosition.y-departing.currentPosition.y));
    }
    return{virtualBarrier,hiddenByRoute,closest};
  })()`);
  assert.equal(result.virtualBarrier, true, 'the outside journey must retain its door restriction');
  assert.equal(result.hiddenByRoute, true, 'this reproduces a body hidden only by routing metadata');
  assert.ok(result.closest >= SPACING - 1e-6,
    `the open doorway made a physical body intangible: minimum gap ${result.closest}`);
});

test('a new sink queue head leaves passing space beside an existing arrival body', () => {
  const harness = createHarness({ seed: 217 });
  harness.evaluate(simpleRoom + `
    state.sinks=Array.from({length:13},(_,index)=>({id:index+1,
      x:432+index*48,y:632,rotation:180,occupiedBy:null}));
    state.crowdConfig.count=2;generatePeople();
  `);
  const result = harness.snapshot(`(() => {
    const waiter=state.people[0],arrival=state.people[1];
    Object.assign(waiter,{status:'waitingForSink',gender:'male',
      currentPosition:getStallCenter(1),waitingIgnoredFixtureKeys:['stall:1']});
    Object.assign(arrival,{status:'done',currentPosition:{x:408,y:640}});
    const otherwise=findSinkHoldingRoute(waiter);
    arrival.status='waiting';
    const choice=findSinkHoldingRoute(waiter);
    return{otherwise:otherwise?.target,choice:choice?.target,
      current:waiter.currentPosition,start:getStallCenter(1),
      gap:choice&&Math.hypot(choice.target.x-arrival.currentPosition.x,
        choice.target.y-arrival.currentPosition.y)};
  })()`);
  assert.ok(result.otherwise, 'the unoccupied concourse offers a physical holding place');
  assert.ok(Math.hypot(result.otherwise.x - 408, result.otherwise.y - 640) < SPACING * 2 + 8,
    'the original nearest queue head would seal the pocket beside this arrival');
  assert.ok(!result.choice || result.gap >= SPACING * 2 + 8 - 1e-6,
    `a new holding head leaves no room for a passing third body: ${JSON.stringify(result)}`);
  assert.deepEqual(result.current, result.start,
    'without a safe holding place the visitor remains at their physical position');
});
