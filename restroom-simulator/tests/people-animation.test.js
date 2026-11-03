const test = require('node:test');
const assert = require('node:assert/strict');
const { createAnimator, stepFrame } = require('../people-animation.js');
const { createHarness } = require('./simulation-harness.cjs');

test('a stride has grounded support and lifted recovery for both legs', () => {
  for (let frame = 0; frame < 8; frame += 1) {
    const left = stepFrame(frame * 5, 40);
    const right = stepFrame(frame * 5, 40, 0.5);
    assert.ok(left.planted || right.planted, `no supporting foot in frame ${frame}`);
    for (const foot of [left, right]) {
      assert.ok(Number.isFinite(foot.reach));
      if (foot.planted) assert.equal(foot.lift, 0);
      else assert.ok(foot.lift > 0 && foot.lift <= 4);
    }
  }
});

test('a supporting foot stays fixed on the floor in all eight travel directions', () => {
  for (let angle = 0; angle < 360; angle += 45) {
    const animator = createAnimator(40);
    const person = { heading: angle + 90 };
    const direction = { x: Math.cos(angle * Math.PI / 180), y: Math.sin(angle * Math.PI / 180) };
    animator.poseFor(person, { x: 100, y: 100 }, 0);
    const first = animator.poseFor(person, { x: 100 + direction.x, y: 100 + direction.y }, 50);
    const next = animator.poseFor(person, { x: 100 + direction.x * 2, y: 100 + direction.y * 2 }, 100);
    assert.equal(first.feet[0].planted, true);
    assert.equal(next.feet[0].planted, true);
    assert.deepEqual(next.feet[0].contact, first.feet[0].contact);
    assert.ok(Math.abs(next.feet[0].x + 100 + direction.x * 2 - first.feet[0].contact.x) < 1e-9);
    assert.ok(Math.abs(next.feet[0].y + 100 + direction.y * 2 - first.feet[0].contact.y) < 1e-9);
  }
});

test('turning leaves a supporting foot planted while changing the facing direction', () => {
  const animator = createAnimator(40);
  const person = { heading: 90 };
  animator.poseFor(person, { x: 100, y: 100 }, 0);
  const first = animator.poseFor(person, { x: 101, y: 100 }, 50);
  const turned = animator.poseFor(person, { x: 101, y: 101 }, 100);
  assert.deepEqual(turned.direction, { x: 0, y: 1 });
  assert.deepEqual(turned.feet[0].contact, first.feet[0].contact);
});

test('pausing freezes the exact pose, and a queue stop grounds the swinging shoe', () => {
  const animator = createAnimator(40);
  const person = { heading: 90 };
  animator.poseFor(person, { x: 100, y: 100 }, 0);
  const moving = animator.poseFor(person, { x: 101, y: 100 }, 50);
  assert.ok(moving.feet.some(foot => foot.lift > 0));
  assert.strictEqual(animator.poseFor(person, { x: 101, y: 100 }, 50), moving);
  const stopped = animator.poseFor(person, { x: 101, y: 100 }, 100);
  assert.equal(stopped.walking, false);
  assert.equal(stopped.armSwing, 0);
  stopped.feet.forEach((foot, index) => {
    assert.equal(foot.lift, 0);
    assert.deepEqual(foot.contact, moving.feet[index].contact);
  });
  const waiting = animator.poseFor(person, { x: 101, y: 100 }, 10000);
  assert.deepEqual(waiting, stopped);
});

test('step progression follows distance regardless of playback speed', () => {
  const person = {};
  function poseAtSpeed(milliseconds) {
    const animator = createAnimator(40);
    animator.poseFor(person, { x: 0, y: 0 }, 0);
    animator.poseFor(person, { x: 2, y: 0 }, milliseconds);
    return animator.poseFor(person, { x: 4, y: 0 }, milliseconds * 2);
  }
  assert.deepEqual(poseAtSpeed(50), poseAtSpeed(200));
});

test('animation is read-only, and restarting or a fixture snap resets old contacts', () => {
  const animator = createAnimator(40);
  const person = Object.freeze({ id: 1, heading: 90, status: 'waiting' });
  animator.poseFor(person, Object.freeze({ x: 100, y: 100 }), 0);
  animator.poseFor(person, Object.freeze({ x: 101, y: 100 }), 50);
  const snapped = animator.poseFor(person, { x: 300, y: 300 }, 100);
  assert.equal(snapped.walking, false);
  assert.ok(snapped.feet.every(foot => Math.hypot(foot.x, foot.y) < 6));
  const sinkUser = { status: 'usingSink' };
  const atSink = animator.poseFor(sinkUser, { x: 100, y: 100 }, 0);
  const smallSnap = animator.poseFor(sinkUser, { x: 105, y: 100 }, 50);
  assert.equal(smallSnap.walking, false);
  assert.deepEqual(smallSnap.feet.map(foot => [foot.x, foot.y]), atSink.feet.map(foot => [foot.x, foot.y]));
  const restarted = animator.poseFor(person, { x: 0, y: 0 }, 0);
  assert.equal(restarted.walking, false);
  assert.ok(restarted.feet.every(foot => Math.hypot(foot.x, foot.y) < 6));
  animator.reset();
  assert.equal(animator.poseFor(person, { x: 1, y: 0 }, 50).walking, false);
  assert.deepEqual(person, { id: 1, heading: 90, status: 'waiting' });
});

test('a stationary arrival keeps its last heading instead of turning on a zero-length step', () => {
  const h = createHarness();
  h.evaluate(`state.people = [{id:1, status:'waiting', queueDoorId:1, lineDistance:0,
    walkingSpeed:1, heading:255}];
    state.arrivalLinePaths = new Map([[1, [{x:100,y:100},{x:100,y:300}]]]);
    state.people[0].currentPosition = getArrivalLinePosition(0,1);
    advanceArrivalLine(50);`);
  assert.equal(h.evaluate('state.people[0].heading'), 255);
});
