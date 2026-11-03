// Hand-built layouts and fixed visit plans keep regression runs repeatable.
const simpleRoom = `
  state.stalls = Array.from({length: 4}, (_, i) => ({id: i + 1, name: 'Stall ' + (i + 1),
    x: 232 + i * 80, y: 80, rotation: 0, occupiedBy: null}));
  state.sinks = [{id: 1, name: 'Sink 1', x: 600, y: 480, rotation: 0, occupiedBy: null}];
`;

const stadium = `
  const shell = createStarterShell();
  state.walls = shell.walls;
  state.doors = shell.doors;
  state.nextWallId = shell.nextWallId;
  state.nextDoorId = shell.nextDoorId;
  addWall(448, 72, 'vertical', 512);
  addWall(816, 72, 'vertical', 512);
  addDoor(640, 580);
  addDoor(976, 580);
  state.doors[0].access = 'all';
  state.doors[1].access = 'female';
  state.doors[2].access = 'male';
  let id = 0;
  const stall = (x, y, rotation = 0) => ({id: ++id, name: 'Stall ' + id, x, y, rotation, occupiedBy: null});
  state.stalls = [
    ...[232,296,360].map(x => stall(x, 88)),
    ...[248,312,376,440,504].map(y => stall(232, y, 270)),
    ...[464,528,592,656,720].map(x => stall(x, 88)),
    ...[248,408].flatMap(y => [464,528,656,720].map(x => stall(x, y))),
    ...[832,896,960,1024].map(x => stall(x, 88)),
    ...[248,408].flatMap(y => [832,896,960].map(x => stall(x, y))),
  ];
  state.sinks = Array.from({length: 13}, (_, i) => ({id: i + 1, name: 'Sink ' + (i + 1),
    x: 432 + i * 48, y: 632, rotation: 180, occupiedBy: null}));
  // Every island now has a real backing wall, matching the builder rule.
  state.stalls.forEach(s => state.walls.push({ id: state.nextWallId++,
    x: s.rotation === 270 ? s.x - 8 : s.x, y: s.rotation === 270 ? s.y : s.y - 8,
    orientation: s.rotation === 270 ? 'vertical' : 'horizontal', length: 64 }));
`;

function fixedCrowd(count) {
  return `
    state.crowdConfig.count = ${count};
    generatePeople();
    state.people.forEach((person, index) => Object.assign(person, {
      gender: index % 2 ? 'female' : 'male', needsStall: index % 5 !== 0,
      willWash: index % 3 !== 0 || index % 5 === 0,
      duration: 10 + index % 7, washDuration: 3 + index % 4,
      walkingSpeed: 1.1 + (index % 5) * 0.1, patienceSeconds: 120 + (index % 5) * 15,
    }));
    state.mode = 'test';
    runSimulation();
  `;
}

function runUntilFinished(harness, seconds = 900) {
  return harness.snapshot(`(() => {
    let invalidOccupancies = 0;
    let invalidSinkOccupancies = 0;
    for (let step = 0; step < ${seconds * 20} && state.simulationRunning; step += 1) {
      stepSimulation(50);
      for (const stall of step % 20 === 0 ? state.stalls : []) {
        const users = state.people.filter(p => p.status === 'usingStall' && p.assignedStallId === stall.id);
        if (users.length > 1 || (users.length && stall.occupiedBy !== users[0].id)) invalidOccupancies += 1;
      }
      for (const sink of step % 20 === 0 ? state.sinks : []) {
        const users = state.people.filter(p => p.status === 'usingSink' && p.assignedSinkId === sink.id);
        if (users.length > 1 || (users.length && sink.occupiedBy !== users[0].id)) invalidSinkOccupancies += 1;
      }
    }
    const counts = {};
    state.people.forEach(p => counts[p.status] = (counts[p.status] || 0) + 1);
    return {seconds: state.simulationTime / 1000, counts, invalidOccupancies, invalidSinkOccupancies,
      pending: state.people.filter(p => p.status !== 'done').slice(0, 12).map(p => ({id:p.id,status:p.status,
        position:p.currentPosition,target:p.movementPath?.[p.movementWaypointIndex],stall:p.assignedStallId,
        sink:p.assignedSinkId,doors:p.movementDoors}))};
  })()`);
}

module.exports = { simpleRoom, stadium, fixedCrowd, runUntilFinished };
