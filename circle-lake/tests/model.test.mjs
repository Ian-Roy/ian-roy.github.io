import { test } from 'node:test';
import assert from 'node:assert/strict';
import { race, signedAngle } from '../src/model.ts';

test('shortest route wraps across the angle boundary', () => {
  assert.ok(Math.abs(signedAngle(0.1, 2 * Math.PI - 0.1) + 0.2) < 1e-12);
});
test('opposite shore beats 2x and 3x, but not 3.25x', () => {
  assert.equal(race(0, Math.PI, 2).escaped, true);
  assert.equal(race(0, Math.PI, 3).escaped, true);
  assert.equal(race(0, Math.PI, 3.25).escaped, false);
});
test('a simultaneous arrival is a capture and the boundary is strict', () => {
  assert.equal(race(0, 2, 2).escaped, false);
  assert.equal(race(0, 2 + 1e-8, 2).escaped, true);
  assert.equal(race(0, Math.PI, Math.PI).escaped, false);
  assert.equal(race(0, Math.PI, Math.PI - 1e-8).escaped, true);
});
test('monster arrival time uses its shortest arc and speed', () => {
  const result = race(0, -2.4, 3);
  assert.ok(Math.abs(result.monsterTime - 0.8) < 1e-12);
  assert.equal(result.boatTime, 1);
});

test('free movement stops at the exact shore crossing and catches a tie', async () => {
  const { stepFree } = await import('../src/model.ts');
  const state = { x: 0.9, y: 0, monster: 0, outcome: null };
  const result = stepFree(state, [1, 0], 4, 0.5);
  assert.ok(Math.abs(result.x - 1) < 1e-12);
  assert.equal(result.outcome, 'caught');
});
test('monster follows at bounded speed and cannot enter the lake', async () => {
  const { stepFree } = await import('../src/model.ts');
  const result = stepFree({x: 0, y: 0, monster: 0, outcome: null}, [0, 1], 4, 0.1);
  assert.ok(Math.abs(result.monster - 0.4) < 1e-12);
  assert.ok(Math.abs(result.y - 0.1) < 1e-12);
  assert.equal(result.outcome, null);
});
for (const speed of [3.25, 3.5, 4]) test(`a legal inner-circle strategy can escape a ${speed}x pursuer`, async () => {
  const { stepFree } = await import('../src/model.ts');
  let state = {x: 0, y: 0, monster: 0, outcome: null};
  const dt = 1 / 120;
  for (let i=0; i<28; i++) state=stepFree(state,[-1,0],speed,dt);
  let steps=0;
  while (Math.abs(signedAngle(state.monster,Math.atan2(state.y,state.x))) < Math.PI-0.05 && steps++ < 8000) {
    const a=Math.atan2(state.y,state.x), r=Math.hypot(state.x,state.y);
    const sign=Math.sign(signedAngle(state.monster,a)), b=a+sign*dt/r;
    state=stepFree(state,[(r*Math.cos(b)-state.x)/dt,(r*Math.sin(b)-state.y)/dt],speed,dt);
  }
  assert.ok(steps < 8000, 'boat can reach near-opposition');
  const a=Math.atan2(state.y,state.x);
  for(let i=0;i<200 && !state.outcome;i++) state=stepFree(state,[Math.cos(a),Math.sin(a)],speed,dt);
  assert.equal(state.outcome,'escaped');
});

test('each record race stays below the mark and admits a legal escape', async () => {
  const {nextChallengeSpeed, stepFree, point}=await import('../src/model.ts');
  const mark=1+Math.PI, radius=.22, dt=1/120;
  assert.equal(nextChallengeSpeed(null),4);
  for(let speed=4, round=0; ; round++) {
    assert.ok(round<100 && speed<mark,'the finite record board settles below the mark');
    let boat={x:0,y:0,monster:0,outcome:null};
    for(let i=0;i<Math.ceil(radius/dt);i++) {
      boat=stepFree(boat,[-Math.min(1,(radius+boat.x)/dt),0],speed,dt);
    }
    let bearing=Math.atan2(boat.y,boat.x);
    const sign=Math.sign(signedAngle(boat.monster,bearing));
    for(let tick=0;Math.abs(signedAngle(boat.monster,bearing))<3.04;tick++) {
      assert.ok(tick<8000,'the loop reaches its takeoff position');
      const [x,y]=point(bearing+sign*dt/radius,radius);
      boat=stepFree(boat,[(x-boat.x)/dt,(y-boat.y)/dt],speed,dt);
      bearing=Math.atan2(boat.y,boat.x);
    }
    const heading=point(bearing+sign*Math.PI/2);
    for(let tick=0;!boat.outcome && tick<125;tick++) boat=stepFree(boat,heading,speed,dt);
    assert.equal(boat.outcome,'escaped',`the tangent is playable at ${speed}×`);
    const next=nextChallengeSpeed(speed);
    assert.ok(Math.abs((mark-next)-(mark-speed)/2)<1e-15,'each win halves the remaining gap to floating-point precision');
    if(next===speed) break;
    assert.ok(next>speed);
    speed=next;
  }
});

test('the two journal exits leave the illustrated shore gaps after a legal approach from the center', async () => {
  const {stepFree, point} = await import('../src/model.ts');
  const {exitRadius, exitGap} = await import('../src/field-guide.ts');
  const dt = 1/120, speed = 4;
  let boat = {x:0, y:0, monster:0, outcome:null};
  for (let tick=0; tick<Math.ceil(exitRadius/dt); tick++) {
    boat = stepFree(boat, [-Math.min(1,(exitRadius + boat.x)/dt),0], speed, dt);
  }
  let bearing = Math.atan2(boat.y, boat.x);
  const sign = Math.sign(signedAngle(boat.monster,bearing));
  for (let tick=0; tick<2000 && Math.abs(signedAngle(boat.monster,bearing))<exitGap; tick++) {
    const [x,y] = point(bearing + sign*dt/exitRadius, exitRadius);
    boat = stepFree(boat, [(x-boat.x)/dt,(y-boat.y)/dt], speed, dt);
    bearing = Math.atan2(boat.y, boat.x);
  }
  assert.ok(Math.abs(Math.abs(signedAngle(boat.monster,bearing))-exitGap)<.002);
  for (const [heading, expectedGap] of [[bearing,.04],[bearing+sign*Math.PI/2,.526]]) {
    let dash=boat;
    for (let tick=0; tick<125 && !dash.outcome; tick++) dash=stepFree(dash,point(heading),speed,dt);
    assert.equal(dash.outcome,'escaped');
    const gap=Math.abs(signedAngle(dash.monster,Math.atan2(dash.y,dash.x)));
    assert.ok(Math.abs(gap-expectedGap)<.002);
  }
});
