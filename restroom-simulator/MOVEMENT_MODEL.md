# Pedestrian movement review — 2026-11-01

The goal is walking that keeps physical congestion visible without manufacturing
jams through reactive steering, impossible queue positions, or overlapping bodies.
This remains an explanatory sandbox; its behavioral parameters have not been
calibrated against a particular restroom or pedestrian dataset.

## What caused the clumping

The former steering algorithm saw neighbors as frozen points. It selected a
full-speed heading, stopped, or enabled a slow overlap fallback after sustained
congestion. Passing was often decided only at contact. Completion and fixture
ownership tests could pass even while people visibly stopped or overlapped.

The ordinary arrival line also occupied the only passing lane beside the shell.
Its y=624 centerline was too close to the wall for a 32px collision body to walk
between it and the building. Some visitors leaving a rear queue position became
trapped on the wall side. Advancing the line while an entrant stepped aside could
close their return gap. Square pedestrian detour obstacles compounded the problem:
a safely separated start near a square's corner caused that obstacle to be dropped,
so repeated routes could cross the same real body.

The stadium stress layout exposes a different problem: the front-facing basin
bank leaves an aisle only one body wide. Opposing streams and someone standing
at a sink cannot physically pass. Local sidestepping alone cannot solve that
geometry. Realistic behavior requires waiting before entering or retreating to
space where another body can pass.

Finally, the rectangular site bounds included the drawing margins above and
right of the building. Those margins now have immutable navigation obstacles,
matching the intended left/bottom public concourse.

## Research and choice

| Source | Useful idea | Application here |
| --- | --- | --- |
| [Tordeux, Chraibi & Seyfried, collision-free speed model](https://arxiv.org/abs/1512.05597) | Separate direction choice from speed; available headway determines speed. | Continuously limit forward speed using the gap and the leader's velocity. |
| [Xu et al., anticipation velocity model](https://doi.org/10.1016/j.trc.2021.103464), [authors' explanation](https://pedestriandynamics.org/models/anticipation_velocity_model/) | Predicted encounters matter; opposing streams need early avoidance. | Score predicted closest approaches using measured neighbor velocities. |
| [JuPedSim collision-free speed model V3](https://www.jupedsim.org/stable/pedestrian_models/collision_free_speed_model_v3.html) | Heading memory, wall occlusion, and limited reverse motion help avoid jitter and contact deadlocks. | Preserve passing direction, exclude bodies behind solid geometry, and explicitly yield to a reachable bay. |
| [ORCA](https://gamma-web.iacs.umd.edu/ORCA/) | Reciprocal velocity constraints provide a stronger formal collision-avoidance approach. | Considered; the app uses simpler velocity sampling plus hard swept collision checks. It does not implement ORCA or claim its guarantees. |

The implementation borrows these principles; it is not a reproduction or
empirical validation of any published model. A* still handles static routes.
FIFO queues, physical fixture entry, gender access, and directed portals retain
their existing responsibilities.

## How a physical step works

1. Follow a body-clear static route toward the next useful waypoint.
2. Respect doorway ownership and outgoing priority. Before starting a new journey,
   wait if it would occupy a single-file section already in use. Wide aisles and
   independent narrow sections remain concurrent.
3. If opposing traffic is already in a single-file aisle, the lower-priority
   visitor walks to a reachable passing bay. The bay must leave room around other
   bodies and a route for the priority visitor. Queue order stays unchanged.
4. Observe nearby positions and measured velocities through unobstructed sightlines.
   Evaluate headings and speeds using a 1.35s prediction horizon and a 0.65s headway
   parameter. These are implementation settings, not calibrated constants.
5. Test the complete movement segment against walls and 32px body separation.
   Available clearance can shorten a step. Congestion cannot enable penetration.
6. When local avoidance cannot make useful progress, try a bounded A* detour around
   circular pedestrian obstacles. Waypoint capture cannot shortcut those circles.
   Final destination snapping also respects bodies.

Outside lines prefer a 64px wall offset, leaving a walking lane where space
exists. Incoming doorway visitors prefer the side opposite the arrival line.
An entrant's departure gap remains open until they clear the entrance. Egress
targets are points on an open edge, so a newly occupied target can be replaced
by another reachable edge point.

Indoor waiting places also keep clear of stall approaches. Each candidate line
is checked with full-size waiting bodies: every reachable stall must retain an
exit route. Unsafe slots are omitted, and nearby alternate lanes are tried when
the usual lane blocks an aisle junction. A preempted searcher physically rejoins
the line; exploratory routes respect stationary followers instead of walking
into them. Sink queues can search farther into available floor when nearby
space is full, preserving passing space beside arrival lines. If no safe holding
place fits, the visitor remains at their actual position until service advances.

Visibility affects anticipation, independently of hard collisions. Virtual
route restrictions and walls cannot make a nearby body intangible. This
distinction matters at a doorway that one visitor may cross while another
visitor's route is confined to the concourse.

## Validation

Run `npm test` for pure movement, actual-app state-machine, routing, queue,
ownership, builder, and reporting regressions. The suite includes repeated
head-on passing, slower-leader following, stationary-body detours, impossible
body-wide passages, retreating convoys, queue-gap retention, circular detours,
closed site boundaries, and a seeded 80-person rush checking completion, body
separation, and completed washing.

`npm run test:stadium` remains the separate large, strict whole-model check.
`npm run test:stadium:browser` runs the same seed-217 scenario in Chromium with
rendering disabled. Both check separation, site bounds, and ownership at every
50 ms physics step, not just once per second or at the end of a visit.
Removals never count as successful visits. The report retains diagnostics and
failed visits; passing a test does not establish that every arbitrary layout is
deadlock-free.

Final November 1 verification: **193/193 tests pass**. The strict Chromium
stadium command served all **320 visitors** and completed all **235 planned
washes** in **2,991.4 simulated seconds**. Across **59,829 physics-step
observations**, it recorded zero body overlaps, closed-site crossings, fixture
ownership errors, failed visits, or safeguard removals. All fixture claims and
door leases were released. The report preserves 13 moving-route repaths and six
stationary wayfinding retries, so this demonstrates completion with physical
constraints rather than uninterrupted travel through the narrowest aisles.
The separate rendered 24-person playthrough completed all visits and all 20
planned washes with no retries, failures, or removals; Pause, follow-person,
Resume, and the completed report were checked through the browser controls.

Baseline comparison used the actual app VM, seed 217, the shared `simpleRoom`
layout, and `fixedCrowd(80)`. The previous model completed in 596.35 simulated
seconds but sampled overlapping bodies and a 39-second stationary traveling
spell. After fixing the arrival geometry and introducing velocity-aware movement,
the corresponding diagnostic run finished in 589.85 seconds with no sampled
body overlap, no route retries or removals, and a maximum sampled stationary
traveling spell of two seconds. These are deterministic scenario comparisons,
not predictions of real building throughput. Later conservative admission
changes can alter completion times; the executable regression checks behavior
and completion rather than pinning that timing.
