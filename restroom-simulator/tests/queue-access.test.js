const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { stadium, fixedCrowd } = require('./scenarios.cjs');

test('each stadium room has a waiting line that keeps stall door access clear', () => {
  const h=createHarness({seed:217});
  h.evaluate(stadium);
  const plans=h.snapshot(`state.doors.map(door=>{
    const person={id:999,gender:door.access==='female'?'female':'male'};
    const plan=getIndoorQueuePlan(door,person);
    return {door:door.id,capacity:plan?.capacity,clear:plan?.slots.every(slot=>
      state.stalls.every(stall=>{
        const approach=getStallDoorApproach(stall.id);
        return Math.hypot(slot.x-approach.x,slot.y-approach.y)>=PERSON_SPACING+8;
      }))};
  })`);
  assert.equal(plans.length,3);
  for(const plan of plans){
    assert.ok(plan.capacity>0,JSON.stringify(plan));
    assert.equal(plan.clear,true,JSON.stringify(plan));
  }
});

test('a line may not seal an aisle even when its head is clear of fixture interiors', () => {
  const h=createHarness({seed:217});
  h.evaluate(stadium);
  assert.equal(h.evaluate(`indoorQueueLeavesExitRoutes(state.doors[2],{gender:'male'},
    [{x:932,y:368},{x:979.87,y:371.55},{x:1027.74,y:375.09}])`),false);
  assert.equal(h.evaluate(`(()=>{const person={id:999,gender:'male'};
    const plan=getIndoorQueuePlan(state.doors[2],person);
    return indoorQueueLeavesExitRoutes(state.doors[2],person,plan.slots);})()`),true);
});

test('a stall visitor physically leaves past a full stationary indoor queue', () => {
  const h=createHarness({seed:217});
  h.evaluate(stadium+fixedCrowd(1));
  const result=h.snapshot(`(()=>{
    const person=state.people[0],door=state.doors[2];
    state.people.forEach(clearDoorTransit);
    state.stalls.forEach(stall=>stall.occupiedBy=null);
    state.sinks.forEach(sink=>sink.occupiedBy=null);
    Object.assign(person,{status:'exiting',gender:'male',assignedStallId:27,
      assignedSinkId:null,completedStall:true,walkingSpeed:1.3,trafficYield:null,
      currentPosition:getStallCenter(27),watchdog:{since:0}});
    state.stalls.find(stall=>stall.id===27).occupiedBy=person.id;
    const plan=getIndoorQueuePlan(door,person);
    const queue=plan.slots.map((point,index)=>({id:100+index,status:'waitingInside',
      gender:'male',currentPosition:{...point},movementDoors:[],movementPath:null}));
    state.people.push(...queue);
    startMovement(person,createExitPath(person,person.currentPosition,['stall:27']),0);
    let closest=Infinity;
    for(let now=50;now<=120000&&!hasReachedPublicEdge(person.currentPosition);now+=50){
      advanceFreeMovement(now,50);
      for(const other of queue) closest=Math.min(closest,
        Math.hypot(person.currentPosition.x-other.currentPosition.x,
          person.currentPosition.y-other.currentPosition.y));
    }
    return {closest,left:hasReachedPublicEdge(person.currentPosition),
      position:person.currentPosition,queueUnchanged:queue.every((other,index)=>
        other.currentPosition.x===plan.slots[index].x&&other.currentPosition.y===plan.slots[index].y)};
  })()`);
  assert.equal(result.left,true,JSON.stringify(result));
  assert.ok(result.closest>=32-0.001,JSON.stringify(result));
  assert.equal(result.queueUnchanged,true);
});
