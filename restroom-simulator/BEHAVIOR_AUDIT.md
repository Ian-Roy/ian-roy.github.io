# Restroom behavior review

This review covers the existing stalls, sinks, walls, portals, queues, visitors,
and reports. The goal is coherent physical behavior and honest measurements.
Service distributions and behavioral thresholds have not been fitted to
observed restroom data.

## 2026-11-01: current movement and queue behavior

This section supersedes the movement descriptions and verification results in
the earlier review below. See [MOVEMENT_MODEL.md](MOVEMENT_MODEL.md) for the
research, algorithm choices, and repeatable checks.

The live movement model selects both heading and speed using measured neighbor
velocities and available forward space. It anticipates encounters instead of
waiting for bodies to touch. Every proposed movement segment still respects
walls and 32px separation between people. Congestion slows or stops walking;
it does not authorize overlap. Visibility controls anticipation separately from
physical collision checks, so a routing restriction cannot hide a nearby body
from those checks.

A* retains body clearance, gender access, and one-way portal constraints.
Crowd detours use circular center-separation obstacles rather than padded
rectangles. Exact endpoints, full segments, smoothing, and waypoint capture
respect these circles. The top and right drawing margins are fixed closed
site areas shared by routing, movement, and report maps; editing a shell wall
does not turn them into a public aisle.

| Failure addressed | Current behavior |
| --- | --- |
| Walkers met at contact, oscillated, or slowly overlapped to escape congestion. | Anticipatory steering adjusts direction and following speed while swept collision checks retain body separation. |
| Opposing journeys occupied a one-person aisle with no passing space. | New journeys wait before entering a shared narrow section. Visitors already in conflict can physically retreat to a reachable bay that leaves a passing route. |
| Arrival queues sealed the lane beside the shell or a local exit beside a sink bank. | Lines prefer a 64px shell offset and retain entrants' departure gaps until they clear the doorway. A line that blocks local basin egress can turn outward, keeping excess arrivals offstage. |
| Indoor holding slots or exploratory moves blocked stall exits and stationary followers. | Queue candidates preserve stall approaches and departure routes; alternate lanes are tried. Search routes avoid waiting followers, and a displaced searcher physically rejoins the line. |
| A crowded sink queue stopped growing despite usable floor farther away. | Holding-space searches can extend farther through actual walkable floor. Temporary bodies do not permanently exhaust a queue plan; visitors without a safe slot remain at their physical positions. |
| An occupied public-edge target trapped a departing walker. | Crowd-aware departures compare alternative reachable edge points while retaining the concourse route scope. They cannot cut back through the restroom. |
| Admission throttling made a legitimate waiting head appear to have no service explanation. | Fresh admission decisions identify the actual blocking visitors. Their service or recent route progress can explain the wait; a frozen body cannot renew that exemption indefinitely. |

FIFO service queues, FILO returns after a lost stall race, visible-doorway stall
selection, and physical-arrival fixture ownership remain in force. Cooperation
changes temporary walking targets, not queue order or a visitor's planned wash.
The live model no longer uses the older position-only steering helper's squeeze
fallback. The report's crowding complaint still measures sustained difficulty
moving; it does not require bodies to penetrate each other.

The strict stadium commands use seed 217, fixed 50ms physics, and a 3,600-second
simulation budget. They check body separation, closed site bounds, and fixture
ownership at every step, plus completion, planned washing, reviews, released
claims and doorway leases, and zero safeguard removals. The Chromium command
disables rendering, so it does not measure display performance.

### Verification of the November revision

All **193 regular tests** passed, along with syntax checks for `app.js`,
`simulation-core.js`, and `report.js`. The strict seed-217 Chromium stadium
command completed **320 successful visits**, **235/235 planned washes**, and
**320 reviews** in **2,991.4 simulated seconds**. Across **59,829 sampled
states** (the initial state and every 50ms step), minimum body separation was
**32.000000079px**, with **zero overlaps, closed-boundary violations, fixture
ownership violations, failed visits, or safeguard removals**. All fixture
claims and doorway leases released, and the route cache reached its
2,048-entry limit.

The stadium run recorded **13 moving-route retries and six stationary
wayfinding retries**. Those diagnostics remain part of the result. A separate
rendered 24-person browser check exercised Run, 4× speed, Pause, Follow, Resume,
and Report; all **24 visits** and **20/20 planned washes** completed in
**250.5 simulated seconds**, with no retries, failed visits, or removals.
These checks cover the tested scenarios; they do not establish calibrated
pedestrian behavior or guarantee every builder layout will clear.

## Earlier review: 2026-10-11

The following records the previous implementation and its verification. Its
descriptions of slow squeezing and its test counts are historical.

### Movement and knowledge

The app already used A*; much of the apparent indecision came after route
planning. Grid routes retained unnecessary diagonal turns, and local avoidance
could keep switching sides or retreating from a blocked aisle. Routes now join
the farthest safely visible corners, with the same body clearance and one-way
constraints. Steering gives a small preference to its previous direction and
waits when no useful step fits. Existing overlap escape and slow passing at
physical bottlenecks remain possible. Collision checks also consider the whole
movement segment, preventing a long step from jumping through another body.

Visitors still select only visible free stall doorways. They remember where
they previously saw another bank and can return to that observation point.
Visible **To stalls** arrows guide the head toward an aisle at normal walking
speed; they do not expose hidden occupancy. Visible **Exit** arrows guide a
complete physical route out. Signs are nonphysical, can be rotated, and cannot
override walls, body clearance, gender access, or portal direction.

### Queue faults corrected

| Failure | Resulting behavior |
| --- | --- |
| A queue head was placed on the clear side of an entrance while its tail was planned inside a stall on the opposite side. | The tail stays in the head's usable aisle; valid holding capacity is retained. |
| Equal distances along a bent line placed bodies too close across its corner. | Indoor slots require actual physical separation from earlier slots. |
| A visitor already standing at a newly advanced slot continued walking to an obsolete target. | Indoor and sink queues cancel that obsolete movement and hold their new slot. |
| An entrant still clearing its doorway counted as the head of a shared indoor queue while being ineligible to choose a stall. | It joins indoor ordering after clearing its doorway lease; a ready visitor at another entrance can proceed. |
| A steering candidate failed the narrow-aisle progress rule, hiding another valid forward candidate. | Steering selects the best candidate that meets the rule, letting a doorway owner finish clearing its threshold. |
| Activity in another room indefinitely exempted a stationary queue head from progress checks. | Only its own queue's service explains the wait. An unexplained head retries discovery, then physically leaves if it still cannot find an option. |
| Outdoor sink waiters counted toward indoor holding capacity. | Only bodies inside the room and already admitted entrants consume that capacity. |

FIFO service order, coordinated approaches, physical-arrival fixture claims,
and FILO returns after a lost stall race are retained. Approaching a fixture
does not mark it occupied. Followers wait for their own queue's progress.

### Washing and exit faults corrected

A planned washer with no reachable sink could stay inside their completed
stall indefinitely: the missing sink-bank lookup bypassed the route-failure
branch. They now leave physically, retain the incomplete wash in the report,
and receive a failed-visit result. Ownership releases as they clear the fixture.
An unrelated occupied sink cannot postpone this diagnosis.

Trips to a concourse sink previously selected the nearest exit before checking
whether its outside landing could reach that sink. They now compare complete
journeys across compatible exits, so a partitioned concourse can require a
longer exit route without creating a false failure.

Sink-queue retargeting also retained an obsolete permission for a stall the
visitor had already left. Exit planning interpreted that historical permission
as the trip's origin and could send them back through their former stall, even
after it was reassigned. Routes now use only fixtures the visitor is still
physically clearing. Releasing a stall also removes its waiting-route permission.
This eliminates both the backtracking and the doorway lease it could strand.

At basin-side door landings, an arriving visitor can yield along the existing
clear aisle when backing farther from the doorway would enter a basin. Yielding
still checks walls, body separation, and the outgoing visitor's path.

### Behaviors and measurements retained

- Stall and wash-only visitors keep their sampled visit purpose; a planned
  wash counts as completed only after actual sink service.
- Stall and sink timers start on physical arrival. Only the current owner may
  release a resource. Completing service and clearing its access space are
  distinct events.
- Outgoing traffic has shared-doorway priority. Doors, passage directions,
  gender restrictions, and full-size bodies constrain routes.
- Utilization counts actual service milliseconds. Wait statistics measure
  arrival to first service, and finite-batch throughput includes startup and
  drain-down. These are not steady-state measurements.
- Failures and safeguard removals remain visible. Removing a frozen body is
  not a successful visit or a customer review. Privacy checks describe an open
  stall doorway's view to the concourse, not transparency through a closed door.

### Remaining assumptions

All visitors arrive at simulated time zero. This measures a finite rush, not a
continuous arrival process. Patience changes reviews; it does not cause line
abandonment. The current population describes male/female access and visit
intent, without modeling groups, accessibility needs, emergencies, cleaning,
broken fixtures, soap, drying, or urinals.

People do not block one another's sightlines. Occupancy recognition is idealized,
as if visible doors clearly signal availability. Local avoidance, slow squeezing,
door times, queue capacity, and exploratory limits remain heuristics. Visitors
know exit and sink geometry more fully than hidden stall locations. Signs convey
one direction at a time and do not implement a complete building signage system.

These limits matter when comparing layouts. The regression suite checks
physical routes, state transitions, ownership, queue progress, and reports; it
does not establish calibrated crowd-flow predictions for an actual building.

### Historical verification

At that revision, all **140 regular tests** passed. A fixed-step Chromium stadium run completed all
**320 visitors** in **3,046.8 simulated seconds**, including all **235 planned
washes** and **320 reviews**, with no failed visits, safeguard removals, or
observed fixture-ownership violations. Rendering was disabled for this stress
run. Final checks confirmed all fixtures and door leases released and the route
cache stayed within its 2,048-entry limit. A separate rendered 24-person run
completed all visits and planned washes.
Builder sign placement/actions and report sign snapshots were also checked in
the browser. These results cover the tested scenarios, not every possible layout.
