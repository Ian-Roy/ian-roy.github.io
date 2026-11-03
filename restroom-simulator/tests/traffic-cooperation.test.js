"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./simulation-harness.cjs");

function corridorHarness() {
  const harness = createHarness();
  harness.evaluate(`
    state.stalls = []; state.sinks = []; state.doors = [];
    state.walls = [
      { id:1,x:300,y:300,orientation:'horizontal',length:400 },
      { id:2,x:300,y:356,orientation:'horizontal',length:400 },
    ];
    state.directedPortals = [];
    state.simulationRunning = false;
    navigationCache.clear();
    state.people = [
      { id:1,status:'exiting',gender:'male',walkingSpeed:1.2,currentPosition:{x:490,y:332},
        moveTo:{x:780,y:332},movementDoors:[],movementIgnoredFixtureKeys:[],velocity:{x:0,y:0} },
      { id:2,status:'enteringRestroom',gender:'male',walkingSpeed:1.2,currentPosition:{x:550,y:332},
        moveTo:{x:240,y:332},movementDoors:[],movementIgnoredFixtureKeys:[],velocity:{x:0,y:0} },
    ];
    state.people.forEach(person => startMovement(person,[person.currentPosition,person.moveTo],0));
  `);
  return harness;
}

test("head-on narrow traffic yields through a real bay without changing service order", () => {
  const harness = corridorHarness();
  const result = harness.snapshot(`(() => {
    const person = state.people[1], originalPath = person.movementPath;
    person.indoorQueueOrder = 7;
    const cooperation = getTrafficCooperation(person,1000);
    return { cooperation,owner:person.trafficYield?.forPersonId,
      bay:person.trafficYield?.path.at(-1),samePath:originalPath===person.movementPath,
      queueOrder:person.indoorQueueOrder,
      clear:person.trafficYield?.path.every((point,index,path) => !index
        || movementSegmentIsWalkable(person,path[index-1],point)) };
  })()`);
  assert.equal(result.owner,1);
  assert.equal(result.cooperation.retreating,true);
  assert.ok(Math.abs(result.bay.y-332)>=32);
  assert.equal(result.samePath,true);
  assert.equal(result.queueOrder,7);
  assert.equal(result.clear,true);
  assert.equal(harness.evaluate("getTrafficCooperation(state.people[0],1000)"),null);
});

test("opposing walkers in an open room continue with ordinary local steering", () => {
  const harness = corridorHarness();
  harness.evaluate("state.walls=[]; navigationCache.clear(); state.people.forEach(person=>person.movementObstacles=[]);");
  assert.equal(harness.evaluate("getTrafficCooperation(state.people[1],1000)"),null);
});

test("a yielding walker waits in its bay until the priority visitor has passed", () => {
  const harness = corridorHarness();
  const result = harness.snapshot(`(() => {
    const person = state.people[1], owner=state.people[0];
    getTrafficCooperation(person,1000);
    person.currentPosition = {...person.trafficYield.path.at(-1)};
    person.trafficYield.index = person.trafficYield.path.length-1;
    const waiting = getTrafficCooperation(person,2000);
    owner.currentPosition = {x:person.currentPosition.x+PERSON_SPACING*2,y:332};
    const resumed = getTrafficCooperation(person,3000);
    return {waiting,resumed,hasYield:Boolean(person.trafficYield),
      clear:person.movementPath.every((point,index,path)=>!index
        || movementSegmentIsWalkable(person,path[index-1],point))};
  })()`);
  assert.equal(result.waiting.holding,true);
  assert.equal(result.hasYield,false);
  assert.equal(result.resumed.retreating,false);
  assert.equal(result.clear,true);
});

test("opposing streams finish a single-file corridor without body overlap", () => {
  const harness = corridorHarness();
  const result = harness.snapshot(`(() => {
    let closest = Infinity;
    for (let now=50; now<=30000; now+=50) {
      advanceFreeMovement(now,50);
      const [a,b]=state.people;
      closest=Math.min(closest,Math.hypot(a.currentPosition.x-b.currentPosition.x,
        a.currentPosition.y-b.currentPosition.y));
    }
    return {closest,finished:state.people.every(person=>Number.isFinite(person.movementEndsAt)),
      positions:state.people.map(person=>person.currentPosition)};
  })()`);
  assert.ok(result.closest>=32-1e-6,JSON.stringify(result));
  assert.equal(result.finished,true);
  assert.ok(result.positions[0].x>=777);
  assert.ok(result.positions[1].x<=243);
});

test("admission waits before launching an opposing stream into a single-file aisle", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    const [outbound,inbound]=state.people;
    inbound.currentPosition={x:760,y:332};
    const route=[inbound.currentPosition,{x:240,y:332}];
    const opposite=singleFileTrafficWouldConflict(inbound,route);
    outbound.currentPosition={x:720,y:410};
    outbound.movementPath=[outbound.currentPosition,{x:780,y:410}];
    outbound.movementWaypointIndex=1;
    const cleared=singleFileTrafficWouldConflict(inbound,route);
    return {opposite,cleared};
  })()`);
  assert.equal(result.opposite,true);
  assert.equal(result.cleared,false);
});

test("admission preserves room for a same-direction sink user to depart", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    const [user,newcomer]=state.people;
    user.status='movingToSink';user.moveTo={x:600,y:332};
    user.movementPath=[user.currentPosition,user.moveTo];user.movementWaypointIndex=1;
    newcomer.currentPosition={x:240,y:332};
    const route=[newcomer.currentPosition,{x:650,y:332}];
    const approaching=singleFileTrafficWouldConflict(newcomer,route);
    user.status='usingSink';user.currentPosition={x:600,y:332};
    const using=singleFileTrafficWouldConflict(newcomer,route);
    return {approaching,using};
  })()`);
  assert.equal(result.approaching,true);
  assert.equal(result.using,true);
});

test("single-file admission meters a same-direction convoy until the previous journey clears", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    const [leader,follower]=state.people;
    leader.status='enteringRestroom';
    follower.currentPosition={x:240,y:332};
    const route=[follower.currentPosition,{x:850,y:332}];
    const following=singleFileTrafficWouldConflict(follower,route);
    leader.currentPosition={x:760,y:410};
    leader.movementPath=[leader.currentPosition,{x:820,y:410}];leader.movementWaypointIndex=1;
    return {following,cleared:singleFileTrafficWouldConflict(follower,route)};
  })()`);
  assert.equal(result.following,true);
  assert.equal(result.cleared,false);
});

test("a retreat bay leaves a full passing gap beside stationary queue members", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    const person=state.people[1];
    state.people.push({id:3,status:'waiting',currentPosition:{x:600,y:274}});
    const cooperation=getTrafficCooperation(person,1000);
    const bay=person.trafficYield?.path.at(-1);
    return {cooperation,bay,gap:bay&&Math.hypot(bay.x-600,bay.y-274)};
  })()`);
  assert.equal(result.cooperation.retreating,true);
  assert.ok(result.gap>=72,JSON.stringify(result));
});

test("a retreating convoy clears a single-file aisle without collisions", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    state.people=[{id:1,status:'enteringRestroom',x:480,target:780},
      {id:2,status:'enteringRestroom',x:440,target:850},
      {id:3,status:'enteringRestroom',x:400,target:920},
      {id:4,status:'exiting',x:550,target:240}].map(person=>({...person,
        gender:'male',walkingSpeed:1.2,currentPosition:{x:person.x,y:332},
        moveTo:{x:person.target,y:332},movementDoors:[],movementIgnoredFixtureKeys:[],velocity:{x:0,y:0}}));
    state.people.forEach(person=>startMovement(person,[person.currentPosition,person.moveTo],0));
    let closest=Infinity;
    for(let now=50;now<=30000;now+=50){
      advanceFreeMovement(now,50);
      state.people.forEach((person,index)=>state.people.slice(index+1).forEach(other=>{
        closest=Math.min(closest,Math.hypot(person.currentPosition.x-other.currentPosition.x,
          person.currentPosition.y-other.currentPosition.y));
      }));
    }
    return {closest,finished:state.people.every(person=>Number.isFinite(person.movementEndsAt))};
  })()`);
  assert.ok(result.closest>=32-1e-6,JSON.stringify(result));
  assert.equal(result.finished,true);
});

test("a visitor outside an aisle mouth yields to a visitor already in its narrow section", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    const [outbound,inbound]=state.people;
    outbound.currentPosition={x:320,y:332};outbound.moveTo={x:240,y:332};
    inbound.currentPosition={x:280,y:332};inbound.moveTo={x:780,y:332};
    state.people.forEach(person=>startMovement(person,[person.currentPosition,person.moveTo],0));
    const outsideNarrow=isNarrowPassage(inbound,inbound.currentPosition,inbound.moveTo,inbound.movementObstacles);
    const cooperation=getTrafficCooperation(inbound,1000);
    return {outsideNarrow,cooperation,owner:inbound.trafficYield?.forPersonId};
  })()`);
  assert.equal(result.owner,1);
  assert.equal(result.cooperation.retreating,true);
});

test("a short backward step lets an admitted neighbor turn into a narrow doorway", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    state.walls=[{id:1,x:300,y:300,orientation:'horizontal',length:232},
      {id:2,x:580,y:300,orientation:'horizontal',length:120},
      {id:3,x:300,y:356,orientation:'horizontal',length:400}];
    state.doors=[{id:1,x:532,y:300,orientation:'horizontal',length:48,access:'all',flow:'both'}];
    navigationCache.clear();
    const [outbound,inbound]=state.people;
    outbound.currentPosition={x:542,y:334};outbound.moveTo={x:780,y:334};
    inbound.currentPosition={x:574,y:332};inbound.moveTo={x:556,y:240};
    startMovement(outbound,[outbound.currentPosition,outbound.moveTo],0);
    startMovement(inbound,[inbound.currentPosition,{x:556,y:304},inbound.moveTo],0);
    state.doors[0].inTransitBy=inbound.id;
    const cooperation=getTrafficCooperation(outbound,1000);
    const bay=outbound.trafficYield?.path.at(-1);
    return {cooperation,bay,inline:outbound.trafficYield?.inline,priority:compareTrafficPriority(inbound,outbound)};
  })()`);
  assert.equal(result.cooperation.retreating,true);
  assert.equal(result.inline,true);
  assert.ok(result.bay.x<542);
  assert.ok(Math.abs(result.bay.y-334)<3);
  assert.ok(result.priority<0);
});

test("a stale door lease outside its approach does not override outbound traffic", () => {
  const harness=corridorHarness();
  harness.evaluate(`state.doors=[{id:1,x:532,y:300,orientation:'horizontal',length:48,inTransitBy:2}];
    state.people[1].currentPosition={x:556,y:420};`);
  assert.ok(harness.evaluate("compareTrafficPriority(state.people[0],state.people[1])")<0);
});

test("a route access barrier does not hide a legitimate pedestrian from cooperation", () => {
  const harness=corridorHarness();
  const result=harness.snapshot(`(() => {
    const person=state.people[1];
    person.moveTo={x:545,y:332};
    startMovement(person,[person.currentPosition,person.moveTo],0);
    person.movementObstacles.push({type:'routeBoundary',id:99,x:515,y:300,width:8,height:64});
    const before=hasLineOfSight(person.currentPosition,state.people[0].currentPosition,person.movementObstacles);
    const cooperation=getTrafficCooperation(person,1000);
    return {before,cooperation,owner:person.trafficYield?.forPersonId,
      clear:person.trafficYield?.path.every((point,index,path)=>!index
        || movementSegmentIsWalkable(person,path[index-1],point))};
  })()`);
  assert.equal(result.before,false);
  assert.equal(result.owner,1);
  assert.equal(result.cooperation.retreating,true);
  assert.equal(result.clear,true,'yielding still obeys its own doorway access restriction');
});
