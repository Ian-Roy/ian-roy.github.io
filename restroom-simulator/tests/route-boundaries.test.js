const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { simpleRoom, fixedCrowd } = require('./scenarios.cjs');

test('a blocked concourse cannot be bypassed around the closed top and right of the site', () => {
  const h = createHarness();
  h.evaluate(`
    state.stalls=[];state.sinks=[];
    state.walls.push({id:900,x:400,y:584,orientation:'vertical',length:104});
  `);
  const result = h.snapshot(`(() => {
    const start={x:160,y:300},end={x:900,y:610};
    const formerRoute=findCorePath({start,end,floor:FLOOR,gridSize:16,clearance:PERSON_CLEARANCE,
      fixtures:getNavigationFixtures().filter(f=>f.type!=='siteBoundary').concat(
        getExteriorDoors().map(door=>({...door,...getWallDimensions(door),type:'routeBoundary'})))});
    return {formerlyCircledBuilding:!!formerRoute && formerRoute.some(p=>p.y<ROOM.y)
      && formerRoute.some(p=>p.x>ROOM.x+ROOM.width),
      route:findWalkablePath(start,end,[],'female','concourse')};
  })()`);
  assert.equal(result.formerlyCircledBuilding, true, 'the regression layout exposes the former back-of-building shortcut');
  assert.equal(result.route, null, 'a sealed public aisle must remain physically blocked');
});

test('site routes reject endpoints above and to the right of the shell', () => {
  const h = createHarness();
  for (const point of [{ x: 600, y: 48 }, { x: 1140, y: 300 }]) {
    h.evaluate(`state.closedEndpoint=${JSON.stringify(point)}`);
    assert.equal(h.evaluate('findWalkablePath({x:160,y:300},state.closedEndpoint)'), null);
    assert.equal(h.evaluate('findWalkablePath(state.closedEndpoint,{x:160,y:300})'), null);
    assert.equal(h.evaluate('isMovementPointWalkable({},state.closedEndpoint,[])'), false,
      'endpoint-only checks retain the fixed site boundary');
  }
});

test('ordinary left and bottom concourse routes retain full body clearance', () => {
  const h = createHarness();
  const result = h.snapshot(`(() => {
    const route=findWalkablePath({x:160,y:160},{x:1000,y:612},[],'female','concourse');
    return {exists:!!route,clear:route?.slice(1).every((point,index)=>
      CLOSED_SITE_AREAS.every(area=>!segmentIntersectsRectangle(route[index],point,area,PERSON_CLEARANCE)))};
  })()`);
  assert.deepEqual(result, { exists: true, clear: true });
});

test('movement and route repair keep a removed top shell wall closed to the public site', () => {
  const h = createHarness();
  h.evaluate(simpleRoom + fixedCrowd(1));
  h.evaluate(`
    state.walls=state.walls.filter(w=>!(w.orientation==='horizontal'&&w.y===ROOM.y));
    navigationCache.clear();routeCache.clear();
    const walker=state.people[0];walker.status='exploring';
    startMovement(walker,[{x:700,y:110},{x:700,y:48}],0);
    state.directedPortals=[];
  `);
  assert.equal(h.evaluate('movementSegmentIsWalkable(state.people[0],{x:700,y:110},{x:700,y:48})'), false);
  assert.equal(h.evaluate('state.people[0].movementObstacles.filter(f=>f.type==="siteBoundary").length'), 2);
  h.evaluate(`
    repairMovementRoute(state.people[0],3000);
    state.stayedOnAccessibleFloor=true;
    for(let step=0;step<160;step+=1){
      advanceFreeMovement(3050+step*50,50);
      state.stayedOnAccessibleFloor &&= isMovementPointWalkable(walker,walker.currentPosition,[]);
    }
  `);
  assert.equal(h.evaluate('state.stayedOnAccessibleFloor'), true,
    'a stale route and repeated steering cannot carry a body into the drawing margin');
});
