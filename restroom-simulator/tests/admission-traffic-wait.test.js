"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./simulation-harness.cjs");
const { stadium, fixedCrowd } = require("./scenarios.cjs");

function sharedConcourseWait(count = 2) {
  const harness = createHarness();
  harness.evaluate(stadium + fixedCrowd(count));
  harness.evaluate(`
    state.people.forEach(person => clearDoorTransit(person));
    state.stalls.forEach(stall => stall.occupiedBy=null);
    state.sinks.forEach(sink => sink.occupiedBy=null);
    state.people.forEach(person => Object.assign(person,{
      assignedStallId:null,assignedSinkId:null,indoorQueueKey:null,indoorQueueOrder:null,
      sinkQueueKey:null,movementDoors:[],trafficYield:null,watchdog:null,wayfindingRetryUsed:false,
      completedStall:false,completedWash:false,routeFailed:false,admissionTraffic:null
    }));
    const [traveler,head]=state.people;
    Object.assign(head,{status:'waiting',needsStall:true,willWash:true,gender:'female',
      queueDoorId:2,entryDoorId:null,lineDistance:0,currentPosition:{...getArrivalLinePath(2)[0]},
      movementPath:null,movementEndsAt:null});
    Object.assign(traveler,{status:'exiting',gender:'male',needsStall:true,
      queueDoorId:3,entryDoorId:3,currentPosition:{x:1032,y:612},moveTo:{x:415,y:671}});
    startMovement(traveler,[traveler.currentPosition,{x:416,y:616},traveler.moveTo],1000);
    state.simulationTime=1000;
  `);
  return harness;
}

test("actual shared-aisle admission traffic explains a long wait while another room's traveler progresses", () => {
  const h=sharedConcourseWait();
  const result=h.snapshot(`(() => {
    const [traveler,head]=state.people;
    // Measured, slow physical progress through the narrow concourse lasts
    // longer than the normal safeguard window. Neither room has stall use.
    let recorded=false;
    for(let now=1000;now<=125000;now+=1000){
      state.simulationTime=now;
      traveler.currentPosition={x:1032-(now-1000)*0.0035,y:612};
      admitWaitingPeople(now);
      recorded ||= head.admissionTraffic?.people.includes(traveler.id);
      checkForStuckPeople(now);
    }
    const waiting={status:head.status,retry:head.wayfindingRetryUsed,
      failed:head.routeFailed,recorded,evidence:head.admissionTraffic,
      explanation:waitingHasServiceExplanation(head,125000)};
    traveler.status='done';traveler.currentPosition.offstage=true;
    state.simulationTime=126000;admitWaitingPeople(126000);
    return {waiting,afterClear:head.status,evidenceAfterClear:head.admissionTraffic,
      failed:head.routeFailed,removed:state.diagnostics.filter(event=>event.action==='removed').length};
  })()`);
  assert.equal(result.waiting.recorded,true,'the real admission gate identifies the traveler from another room');
  assert.equal(result.waiting.status,'waiting');
  assert.equal(result.waiting.explanation,true);
  assert.equal(result.waiting.retry,false);
  assert.equal(result.waiting.failed,false);
  assert.equal(result.afterClear,'enteringRestroom');
  assert.equal(result.evidenceAfterClear,null);
  assert.equal(result.failed,false);
  assert.equal(result.removed,0);
});

test("a frozen shared-aisle blocker cannot keep renewing a head's waiting exemption", () => {
  const h=sharedConcourseWait();
  const result=h.snapshot(`(() => {
    const [traveler,head]=state.people;
    // This traveler already had a route retry and has not advanced since.
    // Repeated admission checks must not count as movement by that traveler.
    traveler.watchdog={key:'exiting:415:671',bestRemaining:700,since:1000,repaired:true};
    let blocked=false;
    for(let now=1000;now<=45000;now+=1000){
      state.simulationTime=now;
      admitWaitingPeople(now);
      blocked ||= head.admissionTraffic?.people.includes(traveler.id);
      checkForStuckPeople(now);
    }
    return {blocked,status:head.status,retry:head.wayfindingRetryUsed,
      explanation:waitingHasServiceExplanation(head,45000),
      evidence:head.admissionTraffic,diagnostics:state.diagnostics.filter(event=>event.personId===head.id)};
  })()`);
  assert.equal(result.blocked,true);
  assert.equal(result.explanation,false,'fresh admission metadata is not evidence that a frozen blocker moved');
  assert.equal(result.status,'waiting');
  assert.equal(result.retry,true);
  assert.ok(result.diagnostics.some(event=>event.action==='repath'));
});

test("unrelated busy fixtures and expired traffic evidence cannot explain the idle room's head", () => {
  const h=sharedConcourseWait();
  const result=h.snapshot(`(() => {
    const [traveler,head]=state.people;
    admitWaitingPeople(1000);
    const recorded=head.admissionTraffic?.people.includes(traveler.id);
    const stale=waitingHasServiceExplanation(head,2501);
    traveler.status='usingSink';traveler.currentPosition={x:1032,y:612};
    traveler.assignedSinkId=13;
    const staleSink=waitingHasServiceExplanation(head,2501);
    traveler.status='usingStall';traveler.assignedStallId=22;
    traveler.currentPosition=getStallCenter(22);
    head.admissionTraffic=null;
    const unrelated=waitingHasServiceExplanation(head,3000);
    return {recorded,stale,staleSink,unrelated};
  })()`);
  assert.equal(result.recorded,true);
  assert.equal(result.stale,false);
  assert.equal(result.staleSink,false,'a sink cannot renew an expired route-conflict observation');
  assert.equal(result.unrelated,false,'the male room has no service relationship with the female room queue');
});

test("actual doorway approach backpressure records the pending crossing visitors", () => {
  const h=sharedConcourseWait(3);
  const result=h.snapshot(`(() => {
    const head=state.people[1];
    for(const [index,traveler] of [state.people[0],state.people[2]].entries()){
      clearDoorTransit(traveler);
      Object.assign(traveler,{status:'exiting',gender:'female',entryDoorId:2,
        currentPosition:{x:640+index*40,y:548-index*12},moveTo:{x:415,y:671}});
      startMovement(traveler,[traveler.currentPosition,{x:640,y:548},{x:640,y:580},
        {x:640,y:612},{x:416,y:616},traveler.moveTo],1000);
    }
    const approachLoad=getDoorApproachLoad(2);
    admitWaitingPeople(1000);
    return {approachLoad,status:head.status,people:head.admissionTraffic?.people,
      explained:waitingHasServiceExplanation(head,1000)};
  })()`);
  assert.ok(result.approachLoad>=2);
  assert.equal(result.status,'waiting');
  assert.deepEqual([...new Set(result.people)].sort((a,b)=>a-b),[1,3]);
  assert.equal(result.explained,true);
});

test("rerunning clears admission-conflict evidence from the previous experiment", () => {
  const h=sharedConcourseWait();
  const result=h.snapshot(`(() => {
    const head=state.people[1];
    head.admissionTraffic={at:900000,people:[99999]};
    const old=head.admissionTraffic;
    runSimulation();
    return {same:head.admissionTraffic===old,oldId:state.people.some(person=>
      person.admissionTraffic?.people.includes(99999)),times:state.people.map(person=>person.admissionTraffic?.at ?? 0)};
  })()`);
  assert.equal(result.same,false);
  assert.equal(result.oldId,false);
  assert.ok(result.times.every(time=>time===0));
});
