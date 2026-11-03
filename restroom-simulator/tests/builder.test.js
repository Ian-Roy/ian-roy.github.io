const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');

test('wall drawing and moving share the half-foot grid and can make sealed joints', () => {
  const h = createHarness();
  const wall = h.snapshot(`getDrawnWall({x:600,y:80},{x:600,y:400})`);
  assert.deepEqual(wall, { x:600, y:80, length:320, orientation:'vertical' });
  const placement = h.snapshot(`findBuilderPlacement('wall',600,72,
    {id:99,x:600,y:200,length:320,orientation:'vertical'})`);
  assert.deepEqual(placement, { x:600, y:72, length:320, orientation:'vertical' });
  assert.equal(h.evaluate(`isBuilderPlacementOpen('wall',getDrawnWall({x:600,y:72},{x:600,y:400}))`), true);
});

test('nearby fixture edges snap flush even when an old piece is off the grid', () => {
  const h = createHarness();
  h.evaluate(`state.sinks=[{id:1,x:500,y:300,rotation:0,occupiedBy:null}];`);
  const placement = h.snapshot(`findBuilderPlacement('sink',549,300)`);
  assert.deepEqual(placement, { x:548, y:300, rotation:0 });
});

test('adjusting and cancelling a preview never changes layout geometry', () => {
  const h = createHarness();
  h.evaluate(`state.sinks=[{id:1,x:500,y:300,rotation:0,occupiedBy:null}];
    state.builderGesture={type:'sink',fixture:state.sinks[0],offset:{x:0,y:0},pointerId:1,moved:true};
    updateBuilderPreview(state.builderGesture,{x:640,y:360});`);
  assert.deepEqual(h.snapshot('state.sinks[0]'), { id:1,x:500,y:300,rotation:0,occupiedBy:null });
  assert.deepEqual(h.snapshot('state.builderGesture.placement'), { x:640,y:360,rotation:0 });
  h.evaluate('cancelBuilderGesture()');
  assert.equal(h.evaluate('state.builderGesture'), null);
  assert.equal(h.evaluate('state.sinks[0].x'), 500);
});

test('moving a doorway repairs its old opening and preserves its access rules', () => {
  const h = createHarness();
  h.evaluate(`state.doors[0].access='female';state.doors[0].flow='entry';
    const movingDoor=state.doors[0];
    const nextDoorPlacement=findDoorPlacement(500,580,'door',movingDoor);
    commitDoorPlacement(nextDoorPlacement,'door',movingDoor);`);
  assert.equal(h.evaluate('state.doors.length'), 1);
  assert.equal(h.evaluate('state.doors[0].id'), 1);
  assert.equal(h.evaluate('state.doors[0].access'), 'female');
  assert.equal(h.evaluate('state.doors[0].flow'), 'entry');
  assert.equal(h.evaluate(`mergeWallObstacles(state.walls).some(w=>
    w.y===576 && w.x<=344 && w.x+w.width>=392)`), true, 'the old opening is sealed');
  assert.equal(h.evaluate(`state.walls.some(w=>rectanglesOverlap(
    {...state.doors[0],...getWallDimensions(state.doors[0])},
    {...w,...getWallDimensions(w)}))`), false, 'the new opening is clear');
  assert.equal(h.evaluate(`findDoorPlacement(500,72,'door',state.doors[0])`), null,
    'the closed stadium side cannot gain an entrance');
});
