# Stall Lab

A beginner-friendly D3 restroom builder and queue simulation. Build a floor plan, shape a population with interactive distributions, test the rush, then inspect its report card.

## Run it locally

From the repository root, start any static file server. For example:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/restroom-simulator/>.

The app has no build step. It loads D3 v7 from jsDelivr, so an internet connection is needed on first load.

## Run the unit tests

The core tests use Node's built-in test runner, so there are no packages to install:

```bash
cd restroom-simulator
npm test
```

`simulation-core.js` is deliberately independent of D3 and the browser. It contains distribution sampling, movement math, A* pathfinding, and fixture-ownership rules. `app.js` connects those tested rules to the page and SVG rendering.

The state-machine tests run the actual app in a small Node VM with inert rendering; they do not substitute a simplified movement model. They cover physical fixture claims, FIFO service queues, FILO returns, single-file arrival spacing, sink access, doorway priorities and lease cleanup, route boundaries, sightlines, departure-cued exploration, builder previews and snapping, wall attachment, review thresholds, utilization, follow selection, and neutral recovery diagnostics. Service queues coordinate approaches without reserving fixtures as occupied.

For the slower 320-person / 31-stall / 13-sink / three-room regression:

```bash
npm run test:stadium
```

This uses seed 217 and short, deterministic service times to stress movement and turnover. Every 50 ms step checks body separation, closed site boundaries, and fixture ownership. Completion checks require completed washing, consistent report counts, and released fixture claims and doorway leases. It intentionally requires **zero safeguard removals**: removing a frozen person does not make this strict regression pass. It can take several minutes in the Node VM, so it is separate from the fast default suite. Neither command needs browser-test packages.

The same strict scenario can run in an existing Chromium session with remote debugging on port 9222 (Node 22 or later):

```bash
STALL_LAB_URL=http://localhost:8000/restroom-simulator/ npm run test:stadium:browser
```

Use `http://localhost:8000/` instead when serving directly from this folder. The runner creates its own tab, disables rendering for model-test speed, preserves failed runs for inspection, and reports the first violation. It exercises the actual app and the same 50 ms physics; it does not measure rendering performance. `STALL_LAB_COUNT` and `STALL_LAB_SEED` can select smaller diagnostic runs without weakening the default 320-person check.

## Where to start learning

Open `app.js` and read it from top to bottom. It is organized as a small lesson:

1. Constants
2. Application state
3. D3 selections and SVG layers
4. Static room and grid drawing
5. Fixture data joins and builder previews
6. People data and simulation
7. HTML interface rendering
8. D3 distribution editors
9. User input and zoom
10. Small helpers

For D3, start with `renderStalls()` and `renderPeople()`. Both use the data join pattern to turn JavaScript objects into SVG groups. For simulation logic, read `simulation-core.js` and its matching tests in `tests/simulation-core.test.js` side by side.

`people-animation.js` keeps walking poses separate from the simulation. Steps follow actual distance traveled, with a supporting shoe held at its floor coordinate while the body passes over it. `renderPersonPose()` draws those poses as upright SVG figures; facing direction changes their profile rather than rotating the whole person.

Then read `report.js`: it demonstrates nested HTML joins, a fixed-domain color scale, a rating histogram, and a spatial heatmap without mixing rendering with measurement.

`observer.js` is another small D3 example: select a person to keep their live details and a wall-clipped sight polygon on screen. Green rays identify visible free stall doors; amber rays identify busy ones. Clicking empty floor or **Stop following** deselects them. Following is read-only and does not influence the simulation.

## Current scope

- Placeable standard stalls, hand sinks, continuous walls, doors, open passages, and directional signs
- A corner stadium site with an enclosed starter restroom and public concourse on the left and bottom
- Click-and-drag walls with half-foot snapping, so dividers can end exactly at another wall
- Doors/passages that cut a true opening in a wall, filter gender, and support entry-only, exit-only, or both directions
- Reachability-based floor tiles: blue, pink, charcoal, or a mixed pattern make each room's access visible
- Sinks can be placed inside a restroom or out in the concourse beside the queues
- Back-to-wall stalls that turn automatically during snapping, with a live drop preview; sinks can stand freely
- Duplicate, fill-row, fill-column, and clearly exposed delete tools
- Quarter-turn rotation for sinks and walls, plus reversible door handing
- Animated entrance doors and stall doors drawn as moving physical leaves
- Closed-door and held-open passage delays, including one-person doorway service
- Crowds from 1–1,000 people, with a stadium-oriented default of 200
- An editable male/female crowd percentage and gender-aware entrance routing
- An editable visit-purpose split between stall visitors and wash-only visitors
- Full-scale two-color human figures with a head, torso, and legs; overflow crowds remain off-plan instead of shrinking
- Upright front/back/side walking poses anchored at the shoes, with floor shadows and distance-driven steps; supporting feet stay planted and queued visitors stop stepping
- Continuous left-tail-to-right-tail controls for stall time, hand-washing time, walking speed, and waiting patience
- Draggable tail, mean, and standard-deviation controls directly on each D3 curve
- Editable time-axis maximums for broader scenarios
- A draggable binary distribution for hand-washing probability
- A pre-generated visit plan for every person
- Human-scale walking speeds (metres per second) sampled separately for every person
- A* pathfinding around stalls and sinks, with body-width clearance and a clear warning for fully blocked layouts
- Direct paths between visible corners, anticipatory steering, steady passing direction, and purposeful travel to remembered observation points
- Placeable **To stalls** and **Exit** arrows; select and rotate an arrow to point along an aisle
- People keep separate collision bodies, slow continuously behind leaders, and anticipate approaching traffic rather than walking through one another
- Single-file aisles meter new journeys; opposing visitors can retreat into a real passing bay without changing queue order
- Closed top/right site margins shared by routing, movement, and report maps
- Outbound priority at shared doorways; incoming visitors sidestep when possible
- Stable, physically spaced indoor stall and sink queues, distinct from traveling to a fixture
- Only the queue head chooses the next fixture; others advance along a real walkable line instead of swarming toward openings
- Visible free stalls interrupt searching at the person's normal walking speed; occupied visible stalls prompt waiting, and visible aisle openings guide bounded exploration
- Seeing someone leave a stall aisle can cue the queue head to search that broad area slowly, without knowing an unseen stall's exact state
- Physical-entry stall claims; race losers reconsider and rejoin the indoor line's front in FILO order
- A visible first-in, first-out arrival queue at every usable entrance, with stadium-scale overflow kept in data
- Multi-qualified visitors are distributed by assigned visitors per reachable fixture, with evenly randomized tie-breaking
- Wash-only visitors follow their visit intent/signage to a reachable open sink instead of requiring a short-range sighting
- Entering, stall use, sink use, and exiting movement states
- Pause plus 1×, 2×, and 4× simulation speeds
- Hover details plus persistent click-to-follow sightlines and live reviews
- Live and final reviews, individualized patience thresholds, and privacy/traffic/access complaints
- A fourth Report card workspace with ratings, frequent complaints, throughput, mean/median/p95 wait, and per-fixture utilization heatmaps
- Engine-health diagnostics for route retries, safeguard removals, and planned/completed hand washes

## Builder rules

Choose a piece in the tool palette, then press on the plan to see its snapped preview. Drag to adjust and release to commit. The tool stays selected for repeated placement. **Select & move** inspects pieces and moves them with the same preview workflow; Escape cancels a gesture or returns to Select. Blue previews are valid and red previews cannot be committed. Previewing never mutates the underlying layout.

Walls use the same half-foot (8-pixel) grid as other pieces. Nearby fixture edges snap exactly flush, including older off-grid pieces. Walls may join and intersect without artificial spacer gaps. Moving a doorway seals its previous opening before cutting the new one. Floor-access colors have no white tile borders, and corner tiles embedded in walls inherit the adjoining room color.

A stall must attach along its entire back side to a real wall. A neighboring stall is not a supporting wall. Draw backing walls for island banks. Positioning within about four feet of a valid slot shows a blue outline and automatically turns the stall so its back faces that wall; outside that range placement is refused. An invalid release leaves an existing piece at its original position.

Duplicate and fill obey the same rule. Stall rotation is automatic rather than a separate command. Removing or moving a supporting wall marks orphaned stalls red and prevents the next test until they are fixed. Sinks deliberately have no wall-attachment requirement.

On this corner site, “out” means left through vertical portals and down through horizontal portals, including internal maze portals. Open passages have no leaf-opening delay. For a zigzag that needs travel in both directions, use a two-way opening.

## Reading the report card

- **Whole-test utilization:** actual service milliseconds divided by total elapsed simulated milliseconds, separately for every fixture. Approaches, sink reservations, and time spent clearing a stall do not count as use.
- **While demand remained:** service time only during periods when someone was still waiting, searching, or approaching that type of fixture, divided by that same demand window. This is a **site-wide, per-type** measure, not room- or gender-specific. No observed demand is shown as N/A.
- **Visits:** completed service sessions at that fixture. An in-progress session contributes use time but not a completed visit yet.
- **Wait:** time from arrival until first service; includes queueing, searching, and walking. Mean/median/p95 exclude visitors who never reached service. Failures and still-active visitors are listed separately.
- **Throughput:** successfully completed visits per simulated minute across this finite batch, including startup and drain-down. It is not a steady-state flow measurement.
- **Reviews:** submitted on finishing or failing a visit; active visitors still have live hover reviews. Complaint counts include every triggered category, even if a different complaint determined the final rating. One review can have multiple complaints.
- **Engine health:** a walker with no meaningful route progress gets a retry after 30 simulated seconds. After 120 seconds without progress, the safeguard removes their body and releases their claims. Normal service and explained queue waits are exempt, including admission waits caused by identified visitors whose service or route still progresses. A stationary head with no local service or discoverable option gets one fresh search after 30 seconds, then physically leaves with a failed visit if still unable to proceed after 120 seconds. Frozen traveling bodies retain the removal safeguard. Removals submit no review and do not count as successful visits; affected runs are flagged because removing a blockage can still change everybody else's times.

Opening Report card during a run pauses it without clearing occupancy. Return to Test and press Resume to continue. Reports copy the experiment's geometry; editing the next layout does not silently move the previous run's heatmap. Starting a new test resets all usage counters.

## Modeling assumptions and limitations

This is an explanatory design sandbox, not calibrated crowd-engineering or life-safety guidance. Dimensions and walking speed have physical units; behavioral thresholds remain adjustable-code heuristics.

Visitors recognize stall doorways anywhere across the room when the sightline is unobstructed. Walls, stalls, and sinks block sight; other people do not. Only the indoor queue head searches or selects a stall. Seeing only busy stalls prompts waiting, unless a visible arrow, a remembered view of another bank, or a recent departing visitor supplies a useful direction. A remembered view identifies a place to look again; it does not reveal the current occupancy of hidden stalls. A departure gives one person a short-lived, broad-area search hint. Each search episode allows up to twelve slower exploratory moves toward visible wall ends or openings that reveal another aisle, biased toward that hint. Following a known direction or a sign uses normal walking speed. Seeing an actual free doorway switches immediately to direct fixture travel. Entrances/exits and sink routing use known geometry. Recognizing a doorway is distinct from knowing a route around an obstacle.

Directional signs are nonphysical markings. Choose **To stalls arrow** or **Exit arrow**, place it in a visible aisle, then select it and use **Rotate** to change its direction. Visitors read an arrow from the aisle and follow it toward a body-clear observation point; they need not stand directly under it. Walls still block the sign's visibility, and arrows cannot override gender access or one-way openings. Exit arrows guide a complete usable exit route. A misplaced arrow can add travel and does not guarantee discovery of every hidden stall.

Stalls and sinks are occupied only on physical arrival. Other people respect an active approach without marking the fixture busy or holding a resource lock. Stall-race losers try another visible free stall first; otherwise they physically return to the queue front in FILO order. Each compatible entrance has a 48-pixel-spaced outside line; entrances serving overlapping stall pools share an indoor line. Outside lines sit far enough from the shell to leave a walking lane where the geometry permits it, and retain an entrant's gap until they clear the doorway. A line that would block local sink egress can turn toward the public edge, with additional arrivals kept offstage. The indoor line follows a stable walkable path beside its entrance and admits only as many waiting bodies as fit. Each connected sink bank has its own FIFO line. Targets remain stable between changes in membership, and queued walkers move slowly without squeezing through their neighbors. Lines occupy real space and slow crossing traffic, so a tight or badly placed queue still hurts throughput. Offstage overflow retains hundreds of visitors in data without packing shrunken figures into the canvas.

Sink-bound traffic is metered at shared exits and along a connected sink bank. Journeys sharing a single-file aisle take turns; a sink approach leaves room for its later departure. Walkers anticipate their neighbors' measured velocities over a short horizon and select their speed from available headway. Walls hide bodies from behavioral steering but still block every physical step. Sustained opposing traffic can yield into a body-clear passing bay, then resume its original journey. Crowd detours use circular bodies, including near their start, and departures can choose another free point on the public edge. Congestion never authorizes body overlap. A sink line extends its tail into safe available floor space without moving its established slots. Only when no safe continuation fits do overflow visitors wait where they are until the line advances; the queue never teleports people into a nonexistent slot. Walkers clear doorway thresholds before choosing a new sink route, so crossing the shell is not mistaken for a route failure.

Following a person is a read-only visualization. The selected person is stored outside the simulation state, and clicking, keyboard-selecting, or clearing the follow view cannot change routes, assignments, timing, or outcomes.

Doorway service, anticipatory steering, single-file admission, and finite indoor holding capacity approximate traffic; they do not model biomechanics. Unresolvable layouts retain the recovery safeguard; do not interpret a run with removals as a clean design comparison. Route caches have fixed size limits, collision checks use nearby spatial buckets, optional crowd detours have search budgets, and rendering omits offstage people. The animation loop limits catch-up work so an overloaded device slows playback instead of changing the 50 ms physics step. These safeguards are not a guarantee against every browser or memory failure.

See [MOVEMENT_MODEL.md](MOVEMENT_MODEL.md) for the pedestrian-model research, the clumping failure mechanisms, algorithm choices, and repeatable validation.

Privacy complaints test a sightline from the **open stall doorway** into the concourse. They do not imply that a closed solid door is transparent. Patience loses stars at T, 1.5T, 1.75T, and 1.875T of accumulated queuing, searching, and travel (including the sink leg), with separate caps for crowding, slow exits, privacy, or route failure. Losing a stall on approach is a behavior issue and does not create a design complaint or rating penalty.

See [BEHAVIOR_AUDIT.md](BEHAVIOR_AUDIT.md) for the movement, queue, washing, and reporting review, the concrete failure cases addressed, and the remaining behavioral assumptions.

The floor colors are a simulator legend, not a code-compliance convention. The
[U.S. Access Board signage guidance](https://www.access-board.gov/ada/guides/chapter-7-signs/)
does not prescribe an all-gender color; it emphasizes contrast and accessible
text/pictograms. Stall Lab therefore uses labels and patterns in addition to color.
