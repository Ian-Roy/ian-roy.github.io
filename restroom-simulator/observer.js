/* Read-only observer UI. Selection lives outside `state`, so following a
 * person cannot become an input to the simulation model. D3 binds their
 * current sight rays to one polygon and visible stall doors to a few lines. */
let followedPersonId = null;

function followPerson(personId) {
  followedPersonId = personId;
}

function clearFollowedPerson() {
  followedPersonId = null;
}

function getFollowedPerson() {
  return state.people.find(person => person.id === followedPersonId) ?? null;
}

function getSightObstacles(person) {
  const position = person.currentPosition;
  const ownStall = state.stalls.find(stall => stall.occupiedBy === person.id);
  const obstacles = getNavigationFixtures(person.gender).filter(fixture =>
    !(ownStall && fixture.type === "stall" && fixture.id === ownStall.id));
  if (ownStall) {
    obstacles.push(...getStallShell(ownStall));
    if (person.status === "usingStall") {
      const a = fixtureLocalPoint(ownStall, STALL_WIDTH, STALL_HEIGHT, 32, 96);
      const b = fixtureLocalPoint(ownStall, STALL_WIDTH, STALL_HEIGHT, 64, 96);
      obstacles.push({ x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y) });
    }
  }
  // The drawing ends at the site boundary, even when the concourse is open.
  obstacles.push({x:FLOOR.x,y:FLOOR.y,width:FLOOR.width,height:0},
    {x:FLOOR.x,y:FLOOR.y+FLOOR.height,width:FLOOR.width,height:0},
    {x:FLOOR.x,y:FLOOR.y,width:0,height:FLOOR.height},
    {x:FLOOR.x+FLOOR.width,y:FLOOR.y,width:0,height:FLOOR.height});
  return position ? obstacles : [];
}

function renderFollowedPerson() {
  const person = getFollowedPerson();
  const following = state.mode === "test" && person;
  const panel = document.querySelector("#follow-panel");
  panel.hidden = !following;
  const visible = following && person.currentPosition && !person.currentPosition.offstage && !terminalStatuses.has(person.status);
  const polygon = visible ? visibilityPolygon(person.currentPosition, getSightObstacles(person), SIGHT_DISTANCE) : [];
  sightLayer.selectAll(".sight-area").data(polygon.length ? [polygon] : []).join("polygon")
    .attr("class", "sight-area").attr("points", points => points.map(p=>`${p.x},${p.y}`).join(" "));
  const stalls = visible && person.status !== "usingStall" ? state.stalls.filter(stall => canSeeStall(person, stall)) : [];
  sightLayer.selectAll(".sight-ray").data(stalls, stall => stall.id).join("line").attr("class", "sight-ray")
    .classed("is-busy", stall => stall.occupiedBy !== null)
    .attr("x1", person?.currentPosition?.x ?? 0).attr("y1", person?.currentPosition?.y ?? 0)
    .attr("x2", stall => fixtureLocalPoint(stall,64,96,48,98).x)
    .attr("y2", stall => fixtureLocalPoint(stall,64,96,48,98).y);
  peopleLayer.selectAll(".person").classed("is-followed", item => item.id === followedPersonId);
  if (!following) return;
  document.querySelector("#follow-title").textContent = `Following person ${person.id}`;
  const labels = { waiting:"In an entrance line",waitingInside:"In the stall line",exploring:"Looking around an opening",
    enteringRestroom:"Entering the room",enteringStall:"Walking to a visible stall",usingStall:"Using a stall",
    waitingForSink:"In the sink line",movingToSinkWait:"Joining or advancing in the sink line",movingToSink:"Walking to a sink",usingSink:"Washing hands",
    returningToQueue:"Joining or advancing in the stall line",exiting:"Leaving",done:"Visit complete",routeBlocked:"No usable route",recovered:"Recovered by safeguard — no rating" };
  document.querySelector("#follow-detail").textContent = `${labels[person.status] ?? person.status} · ${person.walkingSpeed.toFixed(2)} m/s walking speed · ${stalls.length} visible stalls`;
  document.querySelector("#follow-review").textContent = person.status === "recovered"
    ? "Removed from the floor; the diagnostic is on the Report card. No review was submitted."
    : `${person.review?.stars ?? 5}/5 ★ — ${person.review?.message ?? "Visit not started."}`;
}

document.querySelector('[data-action="stop-following"]').addEventListener("click", () => {
  clearFollowedPerson();
  renderFollowedPerson();
});
