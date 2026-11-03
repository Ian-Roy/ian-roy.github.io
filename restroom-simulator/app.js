/*
 * STALL LAB — BEGINNER-FRIENDLY D3 RESTROOM SIMULATOR
 * --------------------------------------------------------------------------
 * This file intentionally favors readable steps over clever shortcuts.
 *
 * The central D3 idea in this app is:
 *
 *     data (JavaScript arrays)  →  elements (SVG shapes on the screen)
 *
 * We never manually keep a separate SVG element for each stall or person.
 * Instead, we update our arrays and call a render function. D3's `.data()` and
 * `.join()` methods then make the screen match the data.
 */

// The HTML loads D3 before this file, so `d3` is available as a global variable.
// If this message appears, the CDN may be unavailable or you may be offline.
if (typeof d3 === "undefined") {
  throw new Error("D3 did not load. Check your internet connection and refresh.");
}
if (typeof SimulationCore === "undefined") {
  throw new Error("The simulation core did not load. Refresh the page and try again.");
}

// These are pure, testable functions from simulation-core.js. `app.js` keeps
// responsibility for the page, SVG rendering, and mutable application state.
const {
  chooseSteeringStep,
  clamp,
  createPersonTraits,
  distributionDensity: durationDensity,
  doorAllowsGender,
  findWalkablePath: findCorePath,
  findPortalCrossings,
  fixtureKey,
  getDoorPassDelay,
  joinPathParts,
  pathLength,
  pointAlongPath,
  releaseOwnedResource,
  reviewForPerson,
  sampleDistribution,
  segmentIntersectsRectangle,
  segmentAllowsDirection,
  hasLineOfSight,
  utilizationRate,
  summarizeValues,
  wallSnapCandidates,
  isWallAttached,
  createSpatialIndex,
  setBoundedCache,
  visibilityPolygon,
  movementWouldOverlap,
} = SimulationCore;

// The UI historically calls this a duration sampler. This tiny adapter keeps
// those readable positional calls while the reusable core uses named options.
function sampleDuration(mean, deviation, family, minimum, maximum, decimalPlaces = 1) {
  return sampleDistribution({ mean, deviation, family, minimum, maximum, decimalPlaces });
}

// ---------------------------------------------------------------------------
// 1. CONSTANTS
// ---------------------------------------------------------------------------

// FLOOR is now the whole stadium restroom site: enclosed rooms plus the open
// concourse where queues form. ROOM is the starter rectangle inside that site.
const FLOOR = { x: 32, y: 24, width: 1136, height: 664 };
const ROOM = { x: 216, y: 72, width: 896, height: 512 };
// This is a corner site: public floor exists to the LEFT and BELOW the
// restroom. The drawing margin above/right is a closed site boundary, not
// another aisle around the building. Keep it solid even if a shell wall moves.
const CLOSED_SITE_AREAS = [
  { type: "siteBoundary", id: "top", x: ROOM.x, y: FLOOR.y,
    width: FLOOR.x + FLOOR.width - ROOM.x, height: ROOM.y - FLOOR.y },
  { type: "siteBoundary", id: "right", x: ROOM.x + ROOM.width, y: ROOM.y,
    width: FLOOR.x + FLOOR.width - ROOM.x - ROOM.width, height: ROOM.height },
];
// Each usable exterior entrance receives its own stadium line. Wash-only
// visitors follow their assigned entrance/signage toward an open sink.
const RESTROOM_QUEUE_ZONE = { x: 72, y: 608, width: 1056, height: 64 };
const GRID_SIZE = 16;
const WALL_SNAP = 8;

// A 4 × 6 foot stall is roughly proportional to our 42 × 25 foot room. The
// exact pixel values are also convenient: stalls can tile side-by-side cleanly.
const STALL_WIDTH = 64;
const STALL_HEIGHT = 96;
const STALL_DOOR_WIDTH = 32;
const SINK_WIDTH = 48;
const SINK_HEIGHT = 32;
const SIGN_WIDTH = 72;
const SIGN_HEIGHT = 28;
const WALL_LENGTH = 64;
const WALL_THICKNESS = 8;
const DOOR_LENGTH = 48;

// An adult's floor footprint is about 57 cm wide by 80 cm front-to-back.
// The upright drawing extends above that floor point on screen.
// PERSON_SPACING is also used by the traffic model, so the picture and the
// collision rule describe the same physical body.
const PERSON_WIDTH = 30;
const PERSON_LENGTH = 42;
const PERSON_SPACING = 32;
const QUEUE_SPACING = 48; // Full 42px figure length, plus a small personal gap.
const DOOR_OPEN_DELAY = 1_100;
const DOOR_HOLD_DELAY = 380;
const DOOR_HOLD_WINDOW = 1_800;

// The drawing says the room is 56 feet wide. That gives us a real-world scale:
// SVG pixels → feet → metres. A person's travel time can now be calculated as
// distance / walking speed instead of using the same animation time for all.
const ROOM_WIDTH_FEET = 56;
const FEET_PER_METRE = 3.28084;
const PIXELS_PER_METRE = (ROOM.width / ROOM_WIDTH_FEET) * FEET_PER_METRE;
const peopleAnimator = PeopleAnimation.createAnimator(PIXELS_PER_METRE * 0.85);
// Sight fills the entire room unless a wall or fixture blocks it. The previous
// eight-metre cap made a clear, open restroom behave as if distant stall doors
// were invisible.
const SIGHT_DISTANCE = Math.hypot(ROOM.width, ROOM.height) + PERSON_SPACING;
const ROUTE_CACHE_LIMIT = 2048;
const STUCK_REPAIR_MS = 30_000;
const STUCK_REMOVAL_MS = 120_000;
const MAX_SINK_BANK_TRAFFIC = 4;
const terminalStatuses = new Set(["done", "routeBlocked", "recovered"]);

// A* searches a small invisible grid laid over the room. The clearance is a
// half a person's body width, so routes do not scrape walls.
const PATH_GRID_SIZE = 16;
const PERSON_CLEARANCE = PERSON_WIDTH / 2;
// Departures peel off to the right side of the concourse. Keeping the exit
// destination away from the incoming line avoids an artificial permanent
// head-on conflict while the shared restroom door remains a real bottleneck.
const EXIT = { x: FLOOR.x + FLOOR.width - 18, y: FLOOR.y + FLOOR.height - 18 };

// Routes can be reused by many people while a simulation is running. The
// cache is cleared before each run because the builder may have moved pieces.
const routeCache = new Map();
const navigationCache = new Map();

// Clothes are deliberately independent of gender. Each person receives two
// repeatable colors from their id, giving us variety without colors jumping
// around whenever D3 redraws the people.
const clothingColors = [
  "#245dff", "#e44b3f", "#17a673", "#8d54d8", "#ec8f2e",
  "#167b9f", "#d14886", "#64712f", "#7046a8", "#d15e35",
];

function personPalette(person) {
  const topIndex = (person.id * 7) % clothingColors.length;
  let bottomIndex = (person.id * 3 + 2) % clothingColors.length;
  if (bottomIndex === topIndex) bottomIndex = (bottomIndex + 1) % clothingColors.length;
  return {
    top: clothingColors[topIndex],
    bottom: clothingColors[bottomIndex],
  };
}

function createStarterShell() {
  // Walls are continuous variable-length segments now. The bottom edge is
  // split around the starter door; there is no requirement that a room edge
  // happen to be an integer number of palette pieces.
  const doorX = ROOM.x + 2 * WALL_LENGTH;
  const rawWalls = [
    { x: ROOM.x, y: ROOM.y, orientation: "horizontal", length: ROOM.width },
    { x: ROOM.x, y: ROOM.y, orientation: "vertical", length: ROOM.height },
    { x: ROOM.x + ROOM.width - WALL_THICKNESS, y: ROOM.y, orientation: "vertical", length: ROOM.height },
    { x: ROOM.x, y: ROOM.y + ROOM.height - WALL_THICKNESS, orientation: "horizontal", length: doorX - ROOM.x },
    { x: doorX + DOOR_LENGTH, y: ROOM.y + ROOM.height - WALL_THICKNESS, orientation: "horizontal", length: ROOM.x + ROOM.width - doorX - DOOR_LENGTH },
  ];
  const walls = rawWalls.map((wall, index) => ({
    ...wall,
    id: index + 1,
    name: `Wall ${String(index + 1).padStart(2, "0")}`,
  }));
  const nextWallId = walls.length + 1;

  return {
    walls,
    doors: [{
      id: 1,
      name: "Door 01",
      x: doorX,
      y: ROOM.y + ROOM.height - WALL_THICKNESS,
      orientation: "horizontal",
      length: DOOR_LENGTH,
      access: "all",
      swingSign: 1,
      availableAt: 0,
      openUntil: 0,
      lastPassAt: -Infinity,
      inTransitBy: null,
    }],
    nextWallId,
    nextDoorId: 2,
  };
}

const starterShell = createStarterShell();

// ---------------------------------------------------------------------------
// 2. APPLICATION STATE
// ---------------------------------------------------------------------------

// Keeping changeable values together in a single object makes it clear what
// the app knows at any moment. UI event handlers update this object, then call
// one or more render functions.
const state = {
  mode: "build",
  stalls: [],
  sinks: [],
  signs: [],
  walls: starterShell.walls,
  doors: starterShell.doors,
  people: [],
  selectedFixture: null,
  builderTool: "select",
  builderGesture: null,
  nextStallId: 1,
  nextSinkId: 1,
  nextSignId: 1,
  nextWallId: starterShell.nextWallId,
  nextDoorId: starterShell.nextDoorId,
  crowdConfig: {
    count: 200,
    stallMean: 90,
    stallDeviation: 30,
    stallRangeMax: 300,
    stallDistribution: 0,
    washChance: 0.72,
    washMean: 20,
    washDeviation: 8,
    washRangeMax: 90,
    washDistribution: 0,
    walkingMean: 1.3,
    walkingDeviation: 0.2,
    walkingRangeMax: 2.2,
    walkingDistribution: 0,
    patienceMean: 120,
    patienceDeviation: 35,
    patienceRangeMax: 600,
    patienceDistribution: 0,
    femaleChance: 0.5,
    stallNeedChance: 0.85,
  },
  simulationRunning: false,
  simulationPaused: false,
  simulationSpeed: 1,
  simulationTime: 0,
  simulationAccumulator: 0,
  nextDecisionAt: 0,
  lastFrameTime: null,
  lastPeopleListFrame: 0,
  simulationStartedAt: null,
  animationFrameId: null,
  routeWarningShown: false,
  returnQueueSequence: 0,
  indoorQueueSequence: 0,
  metrics: null,
  report: null,
  diagnostics: [],
  runValidationMessage: null,
  arrivalLinePath: null,
  arrivalLinePaths: new Map(),
  indoorQueuePlans: new Map(),
  sinkQueuePlans: new Map(),
  departureCues: [],
};

// ---------------------------------------------------------------------------
// 3. SELECT THE HTML AND CREATE SVG LAYERS
// ---------------------------------------------------------------------------

// D3 can select ordinary HTML as well as SVG. A leading # means "this id" and
// a leading . means "this class", just like CSS selectors.
const svg = d3.select("#floor-plan");
const canvasWrap = d3.select("#canvas-wrap");

// SVG draws later elements on top of earlier ones. Separate groups (or layers)
// give us predictable stacking: grid at the back, then stalls, then people.
const viewport = svg.append("g").attr("class", "viewport");
const backgroundLayer = viewport.append("g").attr("class", "background-layer");
const genderFloorLayer = viewport.append("g").attr("class", "gender-floor-layer");
const wallLayer = viewport.append("g").attr("class", "wall-layer");
const doorLayer = viewport.append("g").attr("class", "door-layer");
const stallLayer = viewport.append("g").attr("class", "stall-layer");
const sinkLayer = viewport.append("g").attr("class", "sink-layer");
const signLayer = viewport.append("g").attr("class", "sign-layer");
const sightLayer = viewport.append("g").attr("class", "sight-layer").attr("pointer-events", "none");
const peopleLayer = viewport.append("g").attr("class", "people-layer");
// A preview is separate from the actual fixture data. Moving the pointer never
// changes the layout; releasing commits a valid position for the chosen tool.
const builderPreview = viewport.append("g").attr("class", "builder-preview")
  .attr("pointer-events", "none").style("display", "none");
builderPreview.append("rect");
builderPreview.append("text").attr("class", "builder-preview-label");

drawRoom();

// ---------------------------------------------------------------------------
// 4. DRAW THE STATIC ROOM AND GRID
// ---------------------------------------------------------------------------

function drawRoom() {
  backgroundLayer
    .append("rect")
    .attr("class", "room-floor site-floor")
    .attr("x", FLOOR.x)
    .attr("y", FLOOR.y)
    .attr("width", FLOOR.width)
    .attr("height", FLOOR.height)
    .attr("rx", 4);

  backgroundLayer
    .append("rect")
    .attr("class", "restroom-zone")
    .attr("x", ROOM.x)
    .attr("y", ROOM.y)
    .attr("width", ROOM.width)
    .attr("height", ROOM.height);

  backgroundLayer.selectAll(".queue-zone")
    .data([
      { ...RESTROOM_QUEUE_ZONE, label: "SHARED PUBLIC CONCOURSE · QUEUES + SINKS" },
      { x: 48, y: 96, width: 144, height: 480, label: "PUBLIC CONCOURSE" },
    ])
    .join("g")
    .attr("class", "queue-zone")
    .each(function (zone) {
      const group = d3.select(this);
      group.append("rect")
        .attr("x", zone.x).attr("y", zone.y)
        .attr("width", zone.width).attr("height", zone.height);
      group.append("text").attr("x", zone.x + 10).attr("y", zone.y + 16).text(zone.label);
    });

  // `d3.range(start, stop, step)` makes a simple array of evenly spaced
  // numbers. We bind those numbers to lines to draw the graph-paper grid.
  backgroundLayer
    .selectAll(".vertical-grid-line")
    .data(d3.range(FLOOR.x + GRID_SIZE, FLOOR.x + FLOOR.width, GRID_SIZE))
    .join("line")
    .attr("class", "grid-line vertical-grid-line")
    .attr("x1", (x) => x)
    .attr("x2", (x) => x)
    .attr("y1", FLOOR.y)
    .attr("y2", FLOOR.y + FLOOR.height);

  backgroundLayer
    .selectAll(".horizontal-grid-line")
    .data(d3.range(FLOOR.y + GRID_SIZE, FLOOR.y + FLOOR.height, GRID_SIZE))
    .join("line")
    .attr("class", "grid-line horizontal-grid-line")
    .attr("x1", FLOOR.x)
    .attr("x2", FLOOR.x + FLOOR.width)
    .attr("y1", (y) => y)
    .attr("y2", (y) => y);

  const closedPattern = svg.append("defs").append("pattern")
    .attr("id", "closed-site-hatch").attr("patternUnits", "userSpaceOnUse")
    .attr("width", 8).attr("height", 8);
  closedPattern.append("rect").attr("width", 8).attr("height", 8).attr("fill", "#e0e2dc");
  closedPattern.append("path").attr("d", "M-2 2 L2 -2 M0 8 L8 0 M6 10 L10 6")
    .attr("stroke", "#c7cbc2").attr("stroke-width", 1);
  backgroundLayer.selectAll(".closed-site-area").data(CLOSED_SITE_AREAS).join("rect")
    .attr("class", "closed-site-area").attr("fill", "url(#closed-site-hatch)")
    .attr("x", area => area.x).attr("y", area => area.y)
    .attr("width", area => area.width).attr("height", area => area.height)
    .attr("aria-label", "Closed site boundary, no pedestrian access");
  backgroundLayer.append("text").attr("class", "closed-site-label")
    .attr("x", ROOM.x + ROOM.width / 2).attr("y", ROOM.y - 19)
    .attr("text-anchor", "middle").text("NO PUBLIC ACCESS");

  backgroundLayer
    .append("text")
    .attr("class", "room-label")
    .attr("x", ROOM.x + 16)
    .attr("y", ROOM.y + 24)
    .text("STARTER RESTROOM SHELL · DIVIDE INTO UP TO 3 ROOMS");

  const scaleBar = backgroundLayer.append("g").attr("class", "scale-bar");
  scaleBar.append("line").attr("x1", 56).attr("x2", 152).attr("y1", 52).attr("y2", 52);
  scaleBar.selectAll(".scale-tick")
    .data([56, 152])
    .join("line")
    .attr("class", "scale-tick")
    .attr("x1", (x) => x).attr("x2", (x) => x)
    .attr("y1", 47).attr("y2", 57);
  scaleBar.append("text").attr("x", 104).attr("y", 45).attr("text-anchor", "middle").text("6 FT / 1.8 M");
}

let genderFloorSignature = "";

function renderGenderFloor() {
  const signature = JSON.stringify({
    walls: state.walls.map(({ x, y, orientation, length }) => [x, y, orientation, length]),
    doors: state.doors.map(({ x, y, orientation, access, flow }) => [x, y, orientation, access, flow]),
  });
  if (signature === genderFloorSignature) return;
  genderFloorSignature = signature;

  const columns = Math.floor(ROOM.width / GRID_SIZE);
  const rows = Math.floor(ROOM.height / GRID_SIZE);
  const wallRectangles = mergeWallObstacles(state.walls);
  const tiles = d3.range(rows * columns).map((index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      index, column, row,
      x: ROOM.x + column * GRID_SIZE,
      y: ROOM.y + row * GRID_SIZE,
      access: new Set(),
    };
  });

  const tileAtPoint = (point) => {
    const column = Math.floor((point.x - ROOM.x) / GRID_SIZE);
    const row = Math.floor((point.y - ROOM.y) / GRID_SIZE);
    if (column < 0 || row < 0 || column >= columns || row >= rows) return null;
    return tiles[row * columns + column];
  };
  const center = (tile) => ({ x: tile.x + GRID_SIZE / 2, y: tile.y + GRID_SIZE / 2 });
  const crossingIsBlocked = (first, second) => {
    const a = center(first);
    const b = center(second);
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return wallRectangles.some((wall) =>
      midpoint.x >= wall.x && midpoint.x <= wall.x + wall.width
        && midpoint.y >= wall.y && midpoint.y <= wall.y + wall.height);
  };

  getEntranceDoors().forEach((door) => {
    const doorway = getDoorCenter(door);
    const offsets = door.orientation === "horizontal"
      ? [{ x: 0, y: -GRID_SIZE }, { x: 0, y: GRID_SIZE }]
      : [{ x: -GRID_SIZE, y: 0 }, { x: GRID_SIZE, y: 0 }];
    const seeds = offsets.map((offset) => tileAtPoint({
      x: doorway.x + offset.x,
      y: doorway.y + offset.y,
    })).filter(Boolean);
    const visited = new Set();
    const queue = [...seeds];
    while (queue.length) {
      const tile = queue.shift();
      if (visited.has(tile.index)) continue;
      visited.add(tile.index);
      tile.access.add(door.access);
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => {
        const nextColumn = tile.column + dx;
        const nextRow = tile.row + dy;
        if (nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows) return;
        const next = tiles[nextRow * columns + nextColumn];
        if (!visited.has(next.index) && !crossingIsBlocked(tile, next)) queue.push(next);
      });
    }
  });

  // A half-foot wall can run through the centre of a one-foot color tile.
  // At a corner that centre is isolated by both walls, although the exposed
  // quarter of the tile belongs to the neighboring room. Borrow that room's
  // color only for wall-embedded tiles; truly inaccessible floor stays neutral.
  tiles.filter((tile) => !tile.access.size && wallRectangles.some((wall) => {
    const point = center(tile);
    return point.x >= wall.x && point.x <= wall.x + wall.width
      && point.y >= wall.y && point.y <= wall.y + wall.height;
  })).forEach((tile) => {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const neighbor = tileAtPoint({ x: tile.x + (dx + 0.5) * GRID_SIZE,
          y: tile.y + (dy + 0.5) * GRID_SIZE });
        neighbor?.access.forEach((access) => tile.access.add(access));
      }
    }
  });

  const palette = { male: "#9fc5ff", female: "#f5afd4", all: "#50575f" };
  genderFloorLayer.selectAll(".gender-tile")
    .data(tiles, (tile) => tile.index)
    .join("rect")
    .attr("class", "gender-tile")
    .attr("x", (tile) => tile.x)
    .attr("y", (tile) => tile.y)
    .attr("width", GRID_SIZE)
    .attr("height", GRID_SIZE)
    .attr("fill", (tile) => {
      const access = [...tile.access].sort();
      if (!access.length) return "#e7e9e5";
      return palette[access[(tile.row + tile.column) % access.length]];
    })
    .attr("data-access", (tile) => [...tile.access].sort().join("-"));
}

// ---------------------------------------------------------------------------
// 5. STALL DATA + DATA JOIN
// ---------------------------------------------------------------------------

function addStall(x, y) {
  const placement = findStallPlacement(x, y);
  if (!placement) {
    showToast("Stalls need their full back against a wall. Drag closer to a wall, or draw one first.");
    return;
  }

  const id = state.nextStallId;
  state.nextStallId += 1;

  state.stalls.push({
    id,
    name: `Stall ${String(id).padStart(2, "0")}`,
    x: placement.x,
    y: placement.y,
    rotation: placement.rotation,
    occupiedBy: null,
  });
  state.selectedFixture = { type: "stall", id };

  renderFixtures();
  renderInterface();
  showToast("Stall attached to the wall. Duplicate or fill a row to extend it.");
}

function isStallWallAttached(stall) {
  return isWallAttached({ ...stall, ...getFixtureDimensions(stall, "stall") },
    stall.rotation ?? 0, mergeWallObstacles(state.walls));
}

function findStallPlacement(x, y, preferredRotation = null, ignoredFixture = null) {
  // A stall's supporting wall determines its orientation. Try the current
  // orientation first while moving an existing stall, then the other walls.
  const rotations = preferredRotation === null
    ? [0, 90, 180, 270]
    : [preferredRotation, 0, 90, 180, 270].filter((value, index, values) => values.indexOf(value) === index);
  const candidates = rotations.flatMap((rotation) => {
    const dimensions = getRotatedDimensions(STALL_WIDTH, STALL_HEIGHT, rotation);
    return wallSnapCandidates({ x, y, ...dimensions, rotation, walls: mergeWallObstacles(state.walls) })
      .filter((point) => isPlacementOpen(point.x, point.y, dimensions.width, dimensions.height, ROOM, ignoredFixture))
      .map((point) => ({ ...point, rotation, ...dimensions, distance: Math.hypot(point.x - x, point.y - y) }));
  });
  candidates.sort((a, b) => a.distance - b.distance);
  if (!candidates.length) return null;
  const { distance, width, height, ...placement } = candidates[0];
  return placement;
}

function addSink(x, y) {
  const placement = findNearestOpenSlot(x, y, SINK_WIDTH, SINK_HEIGHT);
  if (!placement) {
    showToast("The floor plan is full.");
    return;
  }

  const id = state.nextSinkId;
  state.nextSinkId += 1;
  state.sinks.push({
    id,
    name: `Sink ${String(id).padStart(2, "0")}`,
    x: placement.x,
    y: placement.y,
    rotation: 0,
    occupiedBy: null,
  });
  state.selectedFixture = { type: "sink", id };
  renderSinks();
  renderInterface();
  showToast("Sink added — people can wash after visiting a stall.");
}

function getWallDimensions(wall) {
  const length = wall.length ?? WALL_LENGTH;
  return wall.orientation === "vertical"
    ? { width: WALL_THICKNESS, height: length }
    : { width: length, height: WALL_THICKNESS };
}

function getRotatedDimensions(width, height, rotation = 0) {
  return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}

// Rotating a top-left anchored SVG group normally swings it into negative
// coordinates. These translate/rotate pairs keep its bounding box anchored at
// fixture.x / fixture.y, which makes collision checks and snapping intuitive.
function fixtureTransform(fixture, width, height) {
  const rotation = fixture.rotation ?? 0;
  if (rotation === 90) return `translate(${fixture.x + height} ${fixture.y}) rotate(90)`;
  if (rotation === 180) return `translate(${fixture.x + width} ${fixture.y + height}) rotate(180)`;
  if (rotation === 270) return `translate(${fixture.x} ${fixture.y + width}) rotate(270)`;
  return `translate(${fixture.x} ${fixture.y})`;
}

function getFixtureDimensions(fixture, type) {
  if (type === "stall") return getRotatedDimensions(STALL_WIDTH, STALL_HEIGHT, fixture.rotation);
  if (type === "sink") return getRotatedDimensions(SINK_WIDTH, SINK_HEIGHT, fixture.rotation);
  if (type === "sign") return { width: SIGN_WIDTH, height: SIGN_HEIGHT };
  return getWallDimensions(fixture);
}

function addWall(x, y, orientation = "horizontal", length = WALL_LENGTH) {
  const safeLength = Math.max(WALL_SNAP, Math.round(length / WALL_SNAP) * WALL_SNAP);
  const dimensions = getWallDimensions({ orientation, length: safeLength });
  const snappedX = clamp(Math.round(x / WALL_SNAP) * WALL_SNAP, FLOOR.x, FLOOR.x + FLOOR.width - dimensions.width);
  const snappedY = clamp(Math.round(y / WALL_SNAP) * WALL_SNAP, FLOOR.y, FLOOR.y + FLOOR.height - dimensions.height);

  const id = state.nextWallId++;
  state.walls.push({
    id,
    name: `Wall ${String(id).padStart(2, "0")}`,
    x: snappedX,
    y: snappedY,
    orientation,
    length: safeLength,
  });
  state.selectedFixture = { type: "wall", id };
  renderFixtures();
  renderInterface();
  showToast("Wall added. Keep drawing, or choose Select to move pieces.");
}

function findDoorPlacement(x, y, kind = "door", movingDoor = null) {
  const portalLength = kind === "opening" ? 96 : DOOR_LENGTH;
  // Include the old opening as support while moving it. The original gap is
  // repaired on commit, so a portal can slide along a wall without leaving holes.
  const support = movingDoor ? [...state.walls, movingDoor] : state.walls;
  const candidates = mergeWallObstacles(support).flatMap((wall) => {
    const length = wall.orientation === "horizontal" ? wall.width : wall.height;
    if (length < portalLength) return [];
    const side = getExteriorDoorSide({ ...wall, length: portalLength });
    if (["top", "right"].includes(side)) return [];
    const wallStart = wall.orientation === "horizontal" ? wall.x : wall.y;
    const pointer = wall.orientation === "horizontal" ? x : y;
    const gapStart = clamp(Math.round((pointer - portalLength / 2) / WALL_SNAP) * WALL_SNAP,
      wallStart, wallStart + length - portalLength);
    const placement = {
      x: wall.orientation === "horizontal" ? gapStart : wall.x,
      y: wall.orientation === "vertical" ? gapStart : wall.y,
      orientation: wall.orientation,
      length: portalLength,
    };
    const dimensions = getWallDimensions(placement);
    const dx = Math.max(placement.x - x, 0, x - placement.x - dimensions.width);
    const dy = Math.max(placement.y - y, 0, y - placement.y - dimensions.height);
    const overlapsPiece = getAllFixtures().some((fixture) => fixture.type !== "wall"
      && !(fixture.type === "door" && fixture.id === movingDoor?.id)
      && rectanglesOverlap({ ...placement, ...dimensions }, fixture));
    return Math.hypot(dx, dy) <= 32 && !overlapsPiece
      ? [{ ...placement, distance: Math.hypot(dx, dy) }] : [];
  });
  candidates.sort((a, b) => a.distance - b.distance);
  if (!candidates.length) return null;
  const { distance, ...placement } = candidates[0];
  return placement;
}

function appendWallSegment(segment) {
  const id = state.nextWallId++;
  state.walls.push({ id, name: `Wall ${String(id).padStart(2, "0")}`, ...segment });
}

function commitDoorPlacement(placement, kind = "door", movingDoor = null) {
  if (movingDoor) {
    appendWallSegment({ x: movingDoor.x, y: movingDoor.y,
      orientation: movingDoor.orientation, length: movingDoor.length ?? DOOR_LENGTH });
    state.doors = state.doors.filter((door) => door.id !== movingDoor.id);
  }
  const gapStart = placement.orientation === "horizontal" ? placement.x : placement.y;
  const gapEnd = gapStart + placement.length;
  // Cut every touching wall fragment, rather than only the first one. Joined
  // segments then behave like a continuous backing wall in the editor.
  state.walls = state.walls.flatMap((wall) => {
    const sameLine = wall.orientation === placement.orientation
      && (wall.orientation === "horizontal" ? wall.y === placement.y : wall.x === placement.x);
    const start = wall.orientation === "horizontal" ? wall.x : wall.y;
    const end = start + (wall.length ?? WALL_LENGTH);
    if (!sameLine || end <= gapStart || start >= gapEnd) return [wall];
    return [
      { start, length: gapStart - start },
      { start: gapEnd, length: end - gapEnd },
    ].filter((piece) => piece.length > 0).map((piece) => ({
      ...wall,
      id: state.nextWallId++,
      x: wall.orientation === "horizontal" ? piece.start : wall.x,
      y: wall.orientation === "vertical" ? piece.start : wall.y,
      length: piece.length,
    }));
  });
  const id = movingDoor?.id ?? state.nextDoorId++;
  const door = {
    id,
    name: `${kind === "opening" ? "Passage" : "Door"} ${String(id).padStart(2, "0")}`,
    kind,
    flow: "both",
    access: "all",
    swingSign: 1,
    availableAt: 0,
    openUntil: 0,
    lastPassAt: -Infinity,
    inTransitBy: null,
    ...movingDoor,
    ...placement,
  };
  state.doors.push(door);
  state.selectedFixture = { type: "door", id };
  return door;
}

function addDoor(x, y, kind = "door") {
  const placement = findDoorPlacement(x, y, kind);
  if (!placement) {
    showToast("Place the opening on a long enough wall along the left/bottom concourse or an internal divider.");
    return;
  }
  commitDoorPlacement(placement, kind);
  renderFixtures();
  renderInterface();
  showToast("Opening added. Set its gender access and entry/exit direction in the inspector.");
}

function selectFixture(event, type, fixture) {
  if (state.mode !== "build") return;
  if (state.builderTool !== "select" || suppressCanvasClick) return;
  event.stopPropagation();
  state.selectedFixture = { type, id: fixture.id };
  renderFixtures();
  renderInterface();
}

function renderWalls() {
  const walls = wallLayer.selectAll(".wall-piece")
    .data(state.walls, (wall) => wall.id)
    .join((enter) => enter.append("g").attr("class", "wall-piece").attr("tabindex", 0)
      .call((group) => group.append("rect").attr("class", "wall-block")));

  walls
    .attr("transform", (wall) => `translate(${wall.x} ${wall.y})`)
    .classed("is-selected", (wall) => state.selectedFixture?.type === "wall" && state.selectedFixture.id === wall.id)
    .on("click", (event, wall) => selectFixture(event, "wall", wall));
  walls.select("rect")
    .attr("width", (wall) => getWallDimensions(wall).width)
    .attr("height", (wall) => getWallDimensions(wall).height);
}

function renderDoors() {
  const doors = doorLayer.selectAll(".room-door")
    .data(state.doors, (door) => door.id)
    .join((enter) => {
      const group = enter.append("g").attr("class", "room-door").attr("tabindex", 0);
      group.append("rect").attr("class", "door-opening");
      group.append("path").attr("class", "room-door-leaf");
      group.append("text").attr("class", "room-door-label").attr("text-anchor", "middle");
      return group;
    });

  doors
    .attr("transform", (door) => `translate(${door.x} ${door.y})`)
    .classed("is-selected", (door) => state.selectedFixture?.type === "door" && state.selectedFixture.id === door.id)
    .classed("is-male", (door) => door.access === "male")
    .classed("is-female", (door) => door.access === "female")
    .classed("is-open", (door) => state.simulationRunning
      && (state.simulationTime < door.openUntil || door.inTransitBy !== null))
    .on("click", (event, door) => selectFixture(event, "door", door));

  doors.select(".door-opening")
    .attr("width", (door) => getWallDimensions(door).width)
    .attr("height", (door) => getWallDimensions(door).height);
  doors.select(".room-door-leaf")
    .style("display", (door) => door.kind === "opening" ? "none" : null)
    .attr("d", (door) => door.orientation === "vertical"
      ? `M 4 0 V ${door.length ?? DOOR_LENGTH}`
      : `M 0 4 H ${door.length ?? DOOR_LENGTH}`)
    .each(function (door) {
      const leaf = d3.select(this);
      const isOpen = state.simulationRunning
        && (state.simulationTime < door.openUntil || door.inTransitBy !== null);
      const doorState = isOpen ? "open" : "closed";
      if (leaf.attr("data-state") === doorState) return;
      leaf.attr("data-state", doorState)
        .interrupt()
        .transition()
        .duration(280 / state.simulationSpeed)
        .ease(d3.easeCubicInOut)
        .attr("transform", isOpen
          ? door.orientation === "vertical"
            ? `rotate(${-86 * (door.swingSign ?? 1)} 4 0)`
            : `rotate(${-86 * (door.swingSign ?? 1)} 0 4)`
          : "rotate(0)");
    });
  doors.select(".room-door-label")
    .attr("x", (door) => door.orientation === "vertical" ? 18 : (door.length ?? DOOR_LENGTH) / 2)
    .attr("y", (door) => door.orientation === "vertical" ? (door.length ?? DOOR_LENGTH) / 2 : -10)
    .text((door) => `${door.access === "all" ? "ALL" : door.access === "female" ? "F" : "M"} · ${door.flow === "exit" ? "OUT" : door.flow === "entry" ? "IN" : "IN/OUT"}`);
}

function renderStalls() {
  // This is the key D3 "data join":
  // 1. Select every existing group with class .stall-piece.
  // 2. Match it to an object in state.stalls, using the stall id as a key.
  // 3. `.join()` creates missing groups and removes groups with missing data.
  const stalls = stallLayer
    .selectAll(".stall-piece")
    .data(state.stalls, (stall) => stall.id)
    .join((enter) => {
      const group = enter
        .append("g")
        .attr("class", "stall-piece")
        .attr("role", "button")
        .attr("tabindex", 0);

      // The rectangle supplies the stall's background color. The separate path
      // supplies its walls, including a deliberate gap for the door.
      group
        .append("rect")
        .attr("class", "stall-fill")
        .attr("width", STALL_WIDTH)
        .attr("height", STALL_HEIGHT);

      group
        .append("path")
        .attr("class", "stall-body")
        .attr("d", stallBodyPath());

      // A deliberately simple top-down toilet icon. The human figure remains
      // the strongest visual element when this compact stall is occupied.
      const toilet = group
        .append("g")
        .attr("class", "toilet-icon")
        .attr("transform", `translate(${STALL_WIDTH / 2} 25)`);
      toilet
        .append("rect")
        .attr("class", "toilet-bowl")
        .attr("x", -12)
        .attr("y", -9)
        .attr("width", 24)
        .attr("height", 9)
        .attr("rx", 2);
      toilet
        .append("ellipse")
        .attr("class", "toilet-bowl")
        .attr("cy", 8)
        .attr("rx", 12)
        .attr("ry", 16);
      toilet
        .append("ellipse")
        .attr("cx", 0)
        .attr("cy", 7)
        .attr("rx", 6)
        .attr("ry", 9)
        .attr("fill", "#dbe2de");

      group
        .append("path")
        .attr("class", "stall-door")
        .attr("d", `M ${STALL_WIDTH} ${STALL_HEIGHT} H ${STALL_WIDTH - STALL_DOOR_WIDTH}`);
      group
        .append("text")
        .attr("class", "stall-label")
        .attr("x", 6)
        .attr("y", STALL_HEIGHT - 6);

      return group;
    });

  // These attributes can change, so they are applied after `.join()` to both
  // newly created stalls and stalls that already existed.
  stalls
    .attr("transform", (stall) => fixtureTransform(stall, STALL_WIDTH, STALL_HEIGHT))
    .attr("aria-label", (stall) => `${stall.name}. Drag to move.`)
    .classed("is-selected", (stall) => state.selectedFixture?.type === "stall" && stall.id === state.selectedFixture.id)
    .classed("is-occupied", (stall) => stall.occupiedBy !== null)
    .classed("is-unattached", (stall) => state.mode === "build" && !isStallWallAttached(stall))
    .on("click", (event, stall) => selectFixture(event, "stall", stall))
    .on("keydown", (event, stall) => {
      if (state.mode !== "build") return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        state.selectedFixture = { type: "stall", id: stall.id };
        renderFixtures();
        renderInterface();
      }
      if ((event.key === "Delete" || event.key === "Backspace") && stall.id === state.selectedFixture?.id) {
        deleteSelectedFixture();
      }
    });

  stalls.select(".stall-label").text((stall) => stall.name.toUpperCase());

  // Occupancy also drives a physical door animation. We store the last door
  // state on its SVG group so ordinary render calls do not restart a transition.
  stalls.each(function (stall) {
    const group = d3.select(this);
    const occupant = state.people.find((person) => person.id === stall.occupiedBy);
    const doorState = occupant?.status === "usingStall" ? "closed" : "open";
    const previousState = group.attr("data-door-state");
    if (doorState === previousState) return;

    group.attr("data-door-state", doorState);
    const duration = previousState === null ? 0 : 460 / state.simulationSpeed;
    group.select(".stall-door")
      .interrupt()
      .transition()
      .duration(duration)
      .ease(d3.easeBackInOut.overshoot(1.1))
      .attr(
        "transform",
        doorState === "closed"
          ? `rotate(0 ${STALL_WIDTH} ${STALL_HEIGHT})`
          : `rotate(86 ${STALL_WIDTH} ${STALL_HEIGHT})`,
      );
  });
}

function stallBodyPath() {
  // The gap along the bottom right is the stall door. An SVG path lets us draw
  // all three solid walls plus only the solid portion of the fourth wall.
  return `M 0 ${STALL_HEIGHT} V 0 H ${STALL_WIDTH} V ${STALL_HEIGHT} M 0 ${STALL_HEIGHT} H ${STALL_WIDTH - STALL_DOOR_WIDTH}`;
}

function renderSinks() {
  const sinks = sinkLayer
    .selectAll(".sink-piece")
    .data(state.sinks, (sink) => sink.id)
    .join((enter) => {
      const group = enter.append("g").attr("class", "sink-piece").attr("tabindex", 0);
      group.append("rect").attr("class", "sink-fill").attr("width", SINK_WIDTH).attr("height", SINK_HEIGHT).attr("rx", 5);
      group.append("ellipse").attr("class", "sink-basin").attr("cx", SINK_WIDTH / 2).attr("cy", 19).attr("rx", 14).attr("ry", 8);
      group.append("path").attr("class", "sink-faucet").attr("d", `M ${SINK_WIDTH / 2} 14 V 7 Q ${SINK_WIDTH / 2} 3 ${SINK_WIDTH / 2 + 7} 3 V 10`);
      group.append("text").attr("class", "sink-label").attr("x", 3).attr("y", SINK_HEIGHT - 2);
      return group;
    });

  sinks
    .attr("transform", (sink) => fixtureTransform(sink, SINK_WIDTH, SINK_HEIGHT))
    .classed("is-selected", (sink) => state.selectedFixture?.type === "sink" && sink.id === state.selectedFixture.id)
    .classed("is-occupied", (sink) => sink.occupiedBy !== null)
    .on("click", (event, sink) => selectFixture(event, "sink", sink))
    .on("keydown", (event, sink) => {
      if (state.mode !== "build") return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        state.selectedFixture = { type: "sink", id: sink.id };
        renderFixtures();
        renderInterface();
      }
      if (event.key === "Delete" || event.key === "Backspace") deleteSelectedFixture();
    });

  sinks.select(".sink-label").text((sink) => sink.name.toUpperCase());
}

function renderSigns() {
  const signs = signLayer.selectAll(".wayfinding-sign")
    .data(state.signs, sign => sign.id)
    .join(enter => {
      const group = enter.append("g").attr("class", "wayfinding-sign").attr("tabindex", 0);
      group.append("rect").attr("width", SIGN_WIDTH).attr("height", SIGN_HEIGHT).attr("rx", 4);
      group.append("text").attr("class", "sign-arrow").attr("x", 14).attr("y", 19);
      group.append("text").attr("class", "sign-label").attr("x", 28).attr("y", 18);
      return group;
    })
    .attr("transform", sign => `translate(${sign.x} ${sign.y})`)
    .attr("aria-label", sign => `${sign.kind === "exit" ? "Exit" : "To stalls"}, arrow ${["right", "down", "left", "up"][(sign.rotation ?? 0) / 90]}`)
    .classed("is-exit-sign", sign => sign.kind === "exit")
    .classed("is-selected", sign => state.selectedFixture?.type === "sign" && state.selectedFixture.id === sign.id)
    .on("click", (event, sign) => selectFixture(event, "sign", sign))
    .on("keydown", (event, sign) => {
      if (state.mode !== "build") return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        state.selectedFixture = { type: "sign", id: sign.id };
        renderFixtures();
        renderInterface();
      }
      if (event.key === "Delete" || event.key === "Backspace") deleteSelectedFixture();
    });
  signs.select(".sign-arrow").text(sign => ["→", "↓", "←", "↑"][(sign.rotation ?? 0) / 90]);
  signs.select(".sign-label").text(sign => sign.kind === "exit" ? "EXIT" : "STALLS");
}

function renderFixtures() {
  renderGenderFloor();
  renderWalls();
  renderDoors();
  renderStalls();
  renderSinks();
  renderSigns();
}

function createWayfindingSign(x, y, kind = "stalls", rotation = 0) {
  const placement = findBuilderPlacement("sign", x, y, { rotation });
  if (!placement) return null;
  const sign = { id: state.nextSignId++, name: kind === "exit" ? "Exit arrow" : "To stalls arrow",
    ...placement, rotation, kind };
  state.signs.push(sign);
  return sign;
}

function getAllFixtures() {
  return [
    ...state.stalls.map((item) => ({ ...item, type: "stall", ...getFixtureDimensions(item, "stall") })),
    ...state.sinks.map((item) => ({ ...item, type: "sink", ...getFixtureDimensions(item, "sink") })),
    ...state.walls.map((item) => ({ ...item, type: "wall", ...getWallDimensions(item) })),
    ...state.doors.map((item) => ({ ...item, type: "door", ...getWallDimensions(item) })),
  ];
}

function getNavigationFixtures(gender = null) {
  if (state.simulationRunning && navigationCache.has(gender)) return navigationCache.get(gender);
  // Compatible doors stay open. A gender-restricted door becomes a temporary
  // wall for people who cannot use it, so routes cannot sneak through it.
  const fixtures = getAllFixtures().filter((fixture) => !["door", "wall"].includes(fixture.type));
  const closedDoors = gender
    ? state.doors
      .filter((door) => !doorAllowsGender(door, gender))
      .map((door) => ({ ...door, type: "closedDoor", ...getWallDimensions(door) }))
    : [];
  const result = [...fixtures, ...mergeWallObstacles(state.walls), ...closedDoors, ...CLOSED_SITE_AREAS];
  if (state.simulationRunning) navigationCache.set(gender, result);
  return result;
}

function mergeWallObstacles(walls) {
  const merged = [];
  for (const orientation of ["horizontal", "vertical"]) {
    const groups = d3.group(
      walls.filter((wall) => wall.orientation === orientation),
      (wall) => orientation === "horizontal" ? wall.y : wall.x,
    );
    groups.forEach((group, fixedCoordinate) => {
      const sorted = [...group].sort((a, b) =>
        orientation === "horizontal" ? a.x - b.x : a.y - b.y);
      let current = null;
      sorted.forEach((wall) => {
        const start = orientation === "horizontal" ? wall.x : wall.y;
        const end = start + (wall.length ?? WALL_LENGTH);
        if (current && start <= current.end) {
          current.end = Math.max(current.end, end);
          return;
        }
        current = { start, end };
        merged.push({
          type: "wall",
          id: `${orientation}-${fixedCoordinate}-${start}`,
          orientation,
          x: orientation === "horizontal" ? start : fixedCoordinate,
          y: orientation === "horizontal" ? fixedCoordinate : start,
          width: orientation === "horizontal" ? (wall.length ?? WALL_LENGTH) : WALL_THICKNESS,
          height: orientation === "horizontal" ? WALL_THICKNESS : (wall.length ?? WALL_LENGTH),
          _span: current,
        });
      });
    });
  }
  // The temporary span object lets the loop extend a rectangle in place.
  merged.forEach((wall) => {
    if (wall.orientation === "vertical") wall.height = wall._span.end - wall._span.start;
    else wall.width = wall._span.end - wall._span.start;
    delete wall._span;
  });
  return merged;
}

function findNearestOpenSlot(targetX, targetY, width, height, ignoredFixture = null, bounds = FLOOR) {
  const fixtures = getAllFixtures().filter(
    (fixture) => !(fixture.type === ignoredFixture?.type && fixture.id === ignoredFixture?.id)
      && !(ignoredFixture?.type === "wall" && fixture.type === "wall"),
  );
  const columnCount = Math.floor((bounds.width - width) / WALL_SNAP) + 1;
  const rowCount = Math.floor((bounds.height - height) / WALL_SNAP) + 1;

  const slots = [];
  for (let row = 0; row < rowCount; row += 1) {
    for (let column = 0; column < columnCount; column += 1) {
      const x = bounds.x + column * WALL_SNAP;
      const y = bounds.y + row * WALL_SNAP;
      const overlaps = fixtures.some((fixture) =>
        rectanglesOverlap({ x, y, width, height }, fixture),
      );
      if (!overlaps) {
        slots.push({ x, y });
      }
    }
  }

  // Sorting by squared distance is enough; a square root would not change the
  // ordering. The first item is the closest collision-free placement.
  slots.sort(
    (a, b) =>
      (a.x - targetX) ** 2 + (a.y - targetY) ** 2 -
      ((b.x - targetX) ** 2 + (b.y - targetY) ** 2),
  );
  return slots[0] ?? null;
}

function getSelectedFixture() {
  if (!state.selectedFixture) return null;
  const { type, id } = state.selectedFixture;
  const collections = { stall: state.stalls, sink: state.sinks, wall: state.walls, door: state.doors, sign: state.signs };
  const item = collections[type]?.find((fixture) => fixture.id === id);
  if (!item) return null;
  const dimensions = getFixtureDimensions(item, type);
  return {
    ...item,
    type,
    ...dimensions,
  };
}

function isPlacementOpen(x, y, width, height, bounds = FLOOR, ignoredFixture = null) {
  const insideRoom =
    x >= bounds.x && y >= bounds.y &&
    x + width <= bounds.x + bounds.width &&
    y + height <= bounds.y + bounds.height;
  if (!insideRoom) return false;

  const candidate = { x, y, width, height };
  return !getAllFixtures().some((fixture) =>
    !(fixture.type === ignoredFixture?.type && fixture.id === ignoredFixture?.id)
      && rectanglesOverlap(candidate, fixture));
}

function rectanglesOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

function createFixtureAt(type, x, y, orientation = "horizontal", rotation = 0, length = WALL_LENGTH) {
  const dimensions = type === "stall"
    ? getRotatedDimensions(STALL_WIDTH, STALL_HEIGHT, rotation)
    : type === "sink"
      ? getRotatedDimensions(SINK_WIDTH, SINK_HEIGHT, rotation)
      : getWallDimensions({ orientation, length });
  const bounds = type === "stall" ? ROOM : FLOOR;
  if (!isPlacementOpen(x, y, dimensions.width, dimensions.height, bounds)) return null;
  if (type === "stall" && !isWallAttached({ x, y, ...dimensions }, rotation, mergeWallObstacles(state.walls))) return null;

  const id = type === "stall"
    ? state.nextStallId++
    : type === "sink"
      ? state.nextSinkId++
      : state.nextWallId++;
  const fixture = {
    id,
    name: `${type === "stall" ? "Stall" : type === "sink" ? "Sink" : "Wall"} ${String(id).padStart(2, "0")}`,
    x,
    y,
    occupiedBy: null,
    ...(["stall", "sink"].includes(type) ? { rotation } : {}),
    ...(type === "wall" ? { orientation, length } : {}),
  };
  if (type === "stall") state.stalls.push(fixture);
  else if (type === "sink") state.sinks.push(fixture);
  else state.walls.push(fixture);
  return fixture;
}

function duplicateSelectedFixture() {
  const selected = getSelectedFixture();
  if (!selected || state.mode !== "build") return;
  if (selected.type === "door") return showToast("Add another door by dropping one onto a wall segment.");
  if (selected.type === "sign") {
    const copy = createWayfindingSign(selected.x + SIGN_WIDTH + 8, selected.y, selected.kind, selected.rotation);
    if (copy) state.selectedFixture = { type: "sign", id: copy.id };
    renderFixtures();
    renderInterface();
    return;
  }

  const candidates = [
    { x: selected.x + selected.width, y: selected.y },
    { x: selected.x - selected.width, y: selected.y },
    { x: selected.x, y: selected.y + selected.height },
    { x: selected.x, y: selected.y - selected.height },
  ];
  const bounds = selected.type === "stall" ? ROOM : FLOOR;
  let placement = candidates.find((point) =>
    isPlacementOpen(point.x, point.y, selected.width, selected.height, bounds)
      && (selected.type !== "stall" || isWallAttached({ ...point, width: selected.width, height: selected.height },
        selected.rotation, mergeWallObstacles(state.walls))),
  );
  if (!placement) {
    placement = selected.type === "stall" ? findStallPlacement(selected.x + selected.width, selected.y, selected.rotation) : findNearestOpenSlot(
      selected.x + selected.width,
      selected.y,
      selected.width,
      selected.height,
      null,
      bounds,
    );
  }
  if (!placement) return showToast("There is no open space for another piece.");

  const copy = createFixtureAt(
    selected.type, placement.x, placement.y, selected.orientation, selected.rotation, selected.length,
  );
  if (!copy) return showToast("No wall-attached space for another stall. Extend the wall first.");
  state.selectedFixture = { type: selected.type, id: copy.id };
  renderFixtures();
  renderInterface();
  showToast(`${copy.name} duplicated.`);
}

function fillSelectedLine(direction) {
  const selected = getSelectedFixture();
  if (!selected || state.mode !== "build") return;
  if (selected.type === "door") return showToast("Doors replace wall segments one at a time.");
  if (selected.type === "sign") return;
  const horizontal = direction === "row";
  const step = horizontal ? selected.width : selected.height;
  const start = horizontal ? selected.x : selected.y;
  const bounds = selected.type === "stall" ? ROOM : FLOOR;
  const minimum = horizontal ? bounds.x : bounds.y;
  const maximum = horizontal
    ? bounds.x + bounds.width - selected.width
    : bounds.y + bounds.height - selected.height;
  let added = 0;

  // Walk outward from the selected piece in both directions. Exact fixture-size
  // steps make every copy sit flush against its neighbor.
  for (const sign of [-1, 1]) {
    for (let position = start + sign * step; position >= minimum && position <= maximum; position += sign * step) {
      const x = horizontal ? position : selected.x;
      const y = horizontal ? selected.y : position;
      if (createFixtureAt(
        selected.type, x, y, selected.orientation, selected.rotation, selected.length,
      )) added += 1;
    }
  }

  renderFixtures();
  renderInterface();
  showToast(added ? `${added} pieces added to the ${direction}.` : `No open space in this ${direction}.`);
}

function deleteSelectedFixture() {
  if (!state.selectedFixture || state.simulationRunning) return;
  const { type, id } = state.selectedFixture;
  if (type === "stall") state.stalls = state.stalls.filter((stall) => stall.id !== id);
  if (type === "sink") state.sinks = state.sinks.filter((sink) => sink.id !== id);
  if (type === "sign") state.signs = state.signs.filter(sign => sign.id !== id);
  if (type === "wall") state.walls = state.walls.filter((wall) => wall.id !== id);
  if (type === "door") {
    const door = state.doors.find((item) => item.id === id);
    state.doors = state.doors.filter((item) => item.id !== id);
    if (door) {
      const wallId = state.nextWallId++;
      state.walls.push({
        id: wallId,
        name: `Wall ${String(wallId).padStart(2, "0")}`,
        x: door.x,
        y: door.y,
        orientation: door.orientation,
        length: door.length ?? DOOR_LENGTH,
      });
    }
  }
  state.selectedFixture = null;
  renderFixtures();
  renderInterface();
  showToast("Piece removed.");
}

function rotateSelectedFixture() {
  if (!state.selectedFixture || state.simulationRunning) return;
  const { type, id } = state.selectedFixture;
  const collections = { stall: state.stalls, sink: state.sinks, wall: state.walls, door: state.doors, sign: state.signs };
  const fixture = collections[type]?.find((item) => item.id === id);
  if (!fixture) return;
  if (type === "stall") return showToast("Stalls turn automatically so their back sits against the wall.");
  if (type === "sign") {
    fixture.rotation = ((fixture.rotation ?? 0) + 90) % 360;
    renderFixtures();
    renderInterface();
    return;
  }
  if (type === "door") {
    // The wall determines a doorway's axis. Rotate therefore changes its
    // handing (which side the leaf swings toward) without creating a fake
    // vertical door across a horizontal opening.
    fixture.swingSign = -(fixture.swingSign ?? 1);
    renderFixtures();
    renderInterface();
    return;
  }
  const isWallLike = type === "wall";
  const nextOrientation = fixture.orientation === "horizontal" ? "vertical" : "horizontal";
  const nextRotation = ((fixture.rotation ?? 0) + 90) % 360;
  const { width, height } = isWallLike
    ? getWallDimensions({ ...fixture, orientation: nextOrientation })
    : getRotatedDimensions(type === "stall" ? STALL_WIDTH : SINK_WIDTH, type === "stall" ? STALL_HEIGHT : SINK_HEIGHT, nextRotation);
  const bounds = type === "stall" ? ROOM : FLOOR;
  const placement = type === "stall" ? findStallPlacement(fixture.x, fixture.y, nextRotation, { type, id }) : findNearestOpenSlot(
    fixture.x,
    fixture.y,
    width,
    height,
    { type, id },
    bounds,
  );
  if (!placement) return showToast(type === "stall"
    ? "Rotation needs a free wall-attached position. Move near a side wall or add a backing wall."
    : "There is not enough open space to rotate this piece.");
  if (isWallLike) fixture.orientation = nextOrientation;
  else fixture.rotation = nextRotation;
  Object.assign(fixture, placement);
  routeCache.clear();
  renderFixtures();
  renderInterface();
}

// ---------------------------------------------------------------------------
// 6. PEOPLE DATA + SIMULATION
// ---------------------------------------------------------------------------

function generatePeople() {
  stopSimulation();
  clearFollowedPerson();
  const config = state.crowdConfig;

  // Every uncertain choice is sampled now. Hovering a person can therefore
  // show its complete plan before it reaches a stall or sink.
  state.people = d3.range(config.count).map((index) => {
    const traits = createPersonTraits({
      femaleChance: config.femaleChance,
      stallNeedChance: config.stallNeedChance,
      washAfterStallChance: config.washChance,
    });
    return {
      id: index + 1,
      ...traits,
      duration: sampleDuration(config.stallMean, config.stallDeviation, config.stallDistribution, 10, config.stallRangeMax),
      washDuration: sampleDuration(config.washMean, config.washDeviation, config.washDistribution, 3, config.washRangeMax),
      walkingSpeed: sampleDuration(
        config.walkingMean,
        config.walkingDeviation,
        config.walkingDistribution,
        0.4,
        config.walkingRangeMax,
        2,
      ),
      patienceSeconds: sampleDuration(config.patienceMean, config.patienceDeviation,
        config.patienceDistribution, 10, config.patienceRangeMax),
      // Stall visitors and wash-only visitors begin in an assigned entrance line.
      status: "waiting",
      queuedAt: null,
      startedAt: null,
      finishedAt: null,
      assignedStallId: null,
      assignedSinkId: null,
      entryDoorId: null,
      queueDoorId: null,
      indoorQueueKey: null,
      indoorQueueOrder: null,
      sinkQueueKey: null,
      waitTime: null,
      movementStartedAt: null,
      movementEndsAt: null,
      moveFrom: null,
      moveTo: null,
      exitFrom: null,
      movementPath: null,
      movementLength: 0,
      movementDistance: 0,
      movementWaypointIndex: 1,
      movementWaypointDistances: [],
      movementIgnoredFixtureKeys: [],
      movementOriginFixtureKeys: [],
      movementDestinationFixtureKeys: [],
      movementDoors: [],
      currentPosition: null,
      velocity: { x: 0, y: 0 },
      blockedMilliseconds: 0,
      lookoutPosition: null,
      readyToChooseAt: null,
      sinkQueuedAt: null,
      // A shared passing convention helps opposing streams choose opposite
      // physical sides, instead of repeatedly copying one another's sidestep.
      preferredSide: 1,
      lineDeparturePosition: null,
      lineGapReleased: false,
    };
  });

  renderPeopleList();
  renderPeople();
  renderInterface();
}

function runSimulation() {
  state.runValidationMessage = null;
  if (state.stalls.some((stall) => !isStallWallAttached(stall))) {
    return rejectSimulationStart("Attach every stall to a real wall before testing. Red-outlined stalls need attention.");
  }
  const needsStalls = state.people.some((person) => person.needsStall);
  const needsSinks = state.people.some((person) => person.willWash);
  if (needsStalls && state.stalls.length === 0) {
    return rejectSimulationStart("This crowd includes stall visitors, so the layout needs a stall.");
  }
  if (needsSinks && state.sinks.length === 0) {
    return rejectSimulationStart("This crowd includes hand washers, so the layout needs a sink.");
  }
  const exteriorDoors = getEntranceDoors();
  const hasConcourseSink = state.sinks.some((sink) => !pointIsInsideRoom(getSinkCenter(sink.id)));
  if ((needsStalls || (needsSinks && !hasConcourseSink)) && exteriorDoors.length === 0) {
    return rejectSimulationStart("Add at least one door to the exterior restroom wall before starting a test.");
  }
  const blockedGender = ["female", "male"].find((gender) =>
    state.people.some((person) => person.gender === gender
      && (person.needsStall || (person.willWash && !hasConcourseSink)))
      && !exteriorDoors.some((door) => doorAllowsGender(door, gender)),
  );
  if (blockedGender) {
    return rejectSimulationStart(`Add a ${blockedGender} or all-gender entrance for this crowd.`);
  }

  // Running again is a fresh experiment with the same crowd and visit times.
  stopSimulation();
  routeCache.clear();
  navigationCache.clear();
  const now = performance.now();
  state.people.forEach((person) => {
    person.status = "waiting";
    person.queuedAt = 0;
    person.startedAt = null;
    person.finishedAt = null;
    person.assignedStallId = null;
    person.assignedSinkId = null;
    person.entryDoorId = null;
    person.queueDoorId = null;
    person.indoorQueueKey = null;
    person.indoorQueueOrder = null;
    person.sinkQueueKey = null;
    person.queueSearching = false;
    person.searchCue = null;
    person.waitTime = null;
    person.movementStartedAt = null;
    person.movementEndsAt = null;
    person.moveFrom = null;
    person.moveTo = null;
    person.exitFrom = null;
    person.movementPath = null;
    person.movementLength = 0;
    person.movementDistance = 0;
    person.movementWaypointIndex = 1;
    person.movementWaypointDistances = [];
    person.movementIgnoredFixtureKeys = [];
    person.movementOriginFixtureKeys = [];
    person.movementDestinationFixtureKeys = [];
    person.movementDoors = [];
    person.currentPosition = null;
    person.velocity = { x: 0, y: 0 };
    person.blockedMilliseconds = 0;
    person.lookoutPosition = null;
    person.readyToChooseAt = null;
    person.sinkQueuedAt = null;
    person.lineDeparturePosition = null;
    person.lineGapReleased = false;
    person.waitingMilliseconds = 0;
    person.squeezingMilliseconds = 0;
    person.exitDelayMilliseconds = 0;
    person.privacyExposed = false;
    person.routeFailed = false;
    person.stallDisappointments = 0;
    person.returnQueueOrder = 0;
    person.review = reviewForPerson();
    person.waitingIgnoredFixtureKeys = [];
    person.needsSinkHoldingSpot = false;
    person.stallSightings = [];
    person.explorationCount = 0;
    person.nextExploreAt = 0;
    person.watchdog = null;
    person.wayfindingRetryUsed = false;
    person.nextSinkDecisionAt = 0;
    person.completedStall = false;
    person.completedWash = false;
    person.searchOpeningsVisited = [];
    person.wayfindingSignsVisited = [];
    person.purposefulSearch = false;
    person.waitingDoorId = null;
    person.doorYieldTarget = null;
    person.nextTrafficDetourAt = 0;
    person.nextTrafficCooperationAt = 0;
    person.trafficYield = null;
    person.admissionTraffic = null;
    person.lastRouteRepairAt = 0;
  });
  state.stalls.forEach((stall) => (stall.occupiedBy = null));
  state.sinks.forEach((sink) => (sink.occupiedBy = null));
  state.doors.forEach((door) => {
    door.availableAt = 0;
    door.openUntil = 0;
    door.lastPassAt = -Infinity;
    door.lastClearedAt = -Infinity;
    door.occupiedBy = null;
    door.inTransitBy = null;
  });
  state.simulationRunning = true;
  state.directedPortals = createDirectedPortals();
  state.simulationPaused = false;
  state.simulationTime = 0;
  peopleAnimator.reset();
  state.simulationAccumulator = 0;
  state.nextDecisionAt = 0;
  state.returnQueueSequence = 0;
  state.indoorQueueSequence = 0;
  state.lastFrameTime = now;
  state.simulationStartedAt = 0;
  state.routeWarningShown = false;
  state.diagnostics = [];
  state.indoorQueuePlans = new Map();
  state.sinkQueuePlans = new Map();
  state.departureCues = [];
  clearFollowedPerson();
  state.lastUiFrame = -Infinity;

  // Store the experiment's geometry, not references to editable builder data.
  // Reports remain about this run even after a wall or fixture is moved later.
  state.metrics = {
    stallDemandMs: 0, sinkDemandMs: 0,
    walls: state.walls.map(wall => ({ ...wall, ...getWallDimensions(wall) })),
    doors: state.doors.map(door => ({ ...door, ...getWallDimensions(door) })),
    signs: state.signs.map(sign => ({ ...sign, ...getFixtureDimensions(sign, "sign") })),
    fixtures: [
      ...state.stalls.map(stall => ({ ...stall, type: "stall", ...getFixtureDimensions(stall, "stall") })),
      ...state.sinks.map(sink => ({ ...sink, type: "sink", ...getFixtureDimensions(sink, "sink") })),
    ].map(fixture => ({ ...fixture, serviceMs: 0, demandServiceMs: 0, visits: 0 })),
  };

  initializeArrivalLine();
  validateStartingRoutes();
  assignWaitingToSinks(0);
  admitWaitingPeople(0);
  assignWaitingPeople(0);
  renderFixtures();
  renderPeople();
  renderPeopleList();
  renderInterface();
  tickSimulation(now);
}

function rejectSimulationStart(message) {
  // Validation explains why Run cannot start, but never navigates away from
  // the screen the user deliberately opened. They can inspect the message,
  // then choose Room or Crowd when they are ready to correct it.
  state.runValidationMessage = message;
  showToast(message);
  renderInterface();
  return false;
}

function tickSimulation(now) {
  // requestAnimationFrame asks the browser to call us before its next repaint.
  // It is ideal for smooth visual updates and automatically pauses in a hidden tab.
  if (!state.simulationRunning) return;

  // Browser time always advances normally. Simulation time advances by 0×,
  // 1×, 2×, or 4× depending on the controls.
  // A queued animation-frame callback can occasionally carry a timestamp a
  // fraction earlier than a run started from a click/evaluation in that same
  // frame. Never let that browser scheduling detail run simulation time back.
  const frameDelta = clamp(now - state.lastFrameTime, 0, 100);
  state.lastFrameTime = now;
  if (!state.simulationPaused) {
    state.simulationAccumulator += frameDelta * state.simulationSpeed;
    // Always advance the same 50 ms of simulated time. Speed buttons change
    // how many steps run, not collision distances or the order of decisions.
    const workStarted = performance.now();
    while (state.simulationAccumulator >= 50 && state.simulationRunning) {
      stepSimulation(50);
      state.simulationAccumulator -= 50;
      // On a slow device, give the browser a chance to handle clicks/painting.
      // We slow wall-clock playback rather than changing the physics step.
      if (performance.now() - workStarted > 12) break;
    }
    state.simulationAccumulator = Math.min(state.simulationAccumulator, 400);
  }
  if (state.mode === "test") renderPeople();
  if (!state.simulationRunning || now - state.lastUiFrame >= 150) {
    renderFixtures();
    renderPeopleList();
    renderInterface();
    renderFollowedPerson();
    state.lastUiFrame = now;
  }
  state.animationFrameId = state.simulationRunning ? requestAnimationFrame(tickSimulation) : null;
}

// This function advances only the model. It has no dependence on animation
// frames, so regression tests can run a whole stadium rush deterministically.
function stepSimulation(simulationDelta) {
  if (!state.simulationRunning || state.simulationPaused || simulationDelta <= 0) return;
  recordFixtureUsage(simulationDelta);
  state.simulationTime += simulationDelta;
  const simulationNow = state.simulationTime;

  advanceArrivalLine(simulationDelta);
  advanceFreeMovement(simulationNow, simulationDelta);

  state.people.forEach((person) => {
    if (["waiting", "waitingInside", "returningToQueue", "exploring", "waitingForSink", "enteringRestroom", "enteringStall", "movingToSinkWait", "movingToSink"].includes(person.status)) {
      person.waitingMilliseconds += simulationDelta;
    }
    if (["enteringRestroom", "returningToQueue", "exploring"].includes(person.status) && simulationNow >= person.movementEndsAt) {
      person.status = "waitingInside";
      person.currentPosition = { ...person.moveTo };
      // People take a short, intentionally varied moment to notice and choose
      // an available stall instead of making an omniscient instant decision.
      person.readyToChooseAt = simulationNow;
    } else if (person.status === "enteringStall" && simulationNow >= person.movementEndsAt) {
      // The visit timer starts only after the person has visibly reached their
      // stall. Travel through the room therefore counts as part of waiting.
      person.status = "usingStall";
      person.startedAt = person.movementEndsAt;
      person.waitTime = (person.startedAt - person.queuedAt) / 1000;
      person.privacyExposed = stallHasPublicSightline(person.assignedStallId);
    } else if (person.status === "usingStall") {
      const elapsedSeconds = (simulationNow - person.startedAt) / 1000;
      if (elapsedSeconds >= person.duration) {
        recordCompletedService("stall", person.assignedStallId);
        person.completedStall = true;
        person.moveFrom = getStallCenter(person.assignedStallId);
        const stallKey = fixtureKey("stall", person.assignedStallId);

        if (person.willWash && state.sinks.length) {
          // There is no artificial sink queue outside. The person becomes a
          // local sink waiter, and will either claim an open sink this frame
          // or move to an automatically chosen clear holding spot inside.
          person.status = "waitingForSink";
          person.sinkQueuedAt = simulationNow;
          person.waitingIgnoredFixtureKeys = [stallKey];
          person.needsSinkHoldingSpot = true;
          person.currentPosition = person.moveFrom;
        } else {
          person.status = "exiting";
          person.exitFrom = "stall";
          startMovement(
            person,
            createExitPath(person, person.moveFrom, [stallKey]),
            simulationNow,
          );
        }
      }
    } else if (person.status === "movingToSink" && simulationNow >= person.movementEndsAt) {
      const sink = state.sinks.find(item => item.id === person.assignedSinkId);
      if (!sink || (sink.occupiedBy !== null && sink.occupiedBy !== person.id)) {
        person.assignedSinkId = null;
        person.status = "waitingForSink";
        person.sinkQueuedAt ??= simulationNow;
        person.needsSinkHoldingSpot = true;
        return;
      }
      sink.occupiedBy = person.id; // Physical arrival, never a distant reservation.
      releaseStall(person);
      person.status = "usingSink";
      person.startedAt = person.movementEndsAt;
      if (person.waitTime === null) person.waitTime = (person.startedAt - person.queuedAt) / 1000;
    } else if (person.status === "movingToSinkWait" && simulationNow >= person.movementEndsAt) {
      releaseStall(person);
      person.status = "waitingForSink";
      person.needsSinkHoldingSpot = false;
      person.waitingIgnoredFixtureKeys = [];
      person.currentPosition = person.moveTo;
    } else if (person.status === "usingSink") {
      const elapsedSeconds = (simulationNow - person.startedAt) / 1000;
      if (elapsedSeconds >= person.washDuration) {
        recordCompletedService("sink", person.assignedSinkId);
        person.completedWash = true;
        person.status = "exiting";
        person.exitFrom = "sink";
          person.moveFrom = getSinkUsePosition(person.assignedSinkId);
        startMovement(
          person,
          createExitPath(person, person.moveFrom, []),
          simulationNow,
        );
      }
    } else if (person.status === "exiting" && (simulationNow >= person.movementEndsAt
      || hasReachedPublicEdge(person.currentPosition))) {
      person.status = "done";
      person.finishedAt = simulationNow;
      clearDoorTransit(person);
      releaseStall(person);
      releaseSink(person);
    }
    refreshPersonReview(person);
  });

  if (simulationNow >= state.nextDecisionAt) {
    reconsiderTakenStalls(simulationNow);
    assignWaitingToSinks(simulationNow);
    moveSinkWaitersToHoldingSpots(simulationNow);
    admitWaitingPeople(simulationNow);
    assignWaitingPeople(simulationNow);
    reflowAllIndoorQueues(simulationNow);
    checkForStuckPeople(simulationNow);
    state.nextDecisionAt = simulationNow + 250;
  }

  const noOneCanProgress = state.people.every((person) => terminalStatuses.has(person.status));
  if (noOneCanProgress) {
    const blockedCount = state.people.filter((person) => person.status === "routeBlocked").length;
    state.simulationRunning = false;
    state.simulationPaused = false;
    state.animationFrameId = null;
    state.report = captureRunReport("complete");
    showToast(blockedCount
      ? `Simulation ended with ${blockedCount} people unable to find a physical route.`
      : "Simulation complete — open Report card to inspect utilization and reviews.");
    return;
  }

}

function refreshPersonReview(person) {
  if (person.status === "recovered") { person.review = null; return; }
  person.review = reviewForPerson({
    waitingSeconds: (person.waitingMilliseconds ?? 0) / 1000,
    patienceSeconds: person.patienceSeconds,
    squeezingSeconds: (person.squeezingMilliseconds ?? 0) / 1000,
    exitDelaySeconds: (person.exitDelayMilliseconds ?? 0) / 1000,
    privacyExposed: person.privacyExposed,
    routeFailed: person.routeFailed,
    stallDisappointments: person.stallDisappointments,
  });
}

// Utilization is time actually receiving service / observed simulated time.
// Intentions, sink approaches, and bodies leaving a stall do NOT count as use.
function recordFixtureUsage(delta) {
  if (!state.metrics) return;
  const waitingForStall = new Set(["waiting", "enteringRestroom", "waitingInside", "enteringStall", "returningToQueue", "exploring"]);
  const demand = {
    stall: state.people.some(p => p.needsStall && waitingForStall.has(p.status)),
    sink: state.people.some(p => ["waitingForSink", "movingToSink", "movingToSinkWait"].includes(p.status)
      || (!p.needsStall && p.status === "waiting")),
  };
  for (const type of ["stall", "sink"]) {
    if (demand[type]) state.metrics[`${type}DemandMs`] += delta;
  }
  for (const person of state.people) {
    const type = person.status === "usingStall" ? "stall" : person.status === "usingSink" ? "sink" : null;
    if (!type) continue;
    const id = type === "stall" ? person.assignedStallId : person.assignedSinkId;
    const unit = state.metrics.fixtures.find(f => f.type === type && f.id === id);
    if (!unit) continue;
    const durationMs = (type === "stall" ? person.duration : person.washDuration) * 1000;
    const remaining = Math.max(0, durationMs - (state.simulationTime - person.startedAt));
    const used = Math.min(delta, remaining);
    unit.serviceMs += used;
    if (demand[type]) unit.demandServiceMs += used;
  }
}

function recordCompletedService(type, id) {
  const unit = state.metrics?.fixtures.find(f => f.type === type && f.id === id);
  if (unit) unit.visits += 1;
}

function captureRunReport(status = state.simulationRunning ? "paused" : "complete") {
  if (!state.metrics) return null;
  const finished = state.people.filter(p => ["done", "routeBlocked"].includes(p.status));
  const reviews = finished.map(p => ({ id: p.id, ...p.review, complaints: [...(p.review?.complaints ?? [])],
    failed: p.routeFailed || p.status === "routeBlocked", waitSeconds: p.waitTime,
    visitSeconds: (p.finishedAt ?? state.simulationTime) / 1000 }));
  const complaints = {};
  for (const review of reviews) for (const reason of review.complaints) complaints[reason] = (complaints[reason] ?? 0) + 1;
  const served = reviews.filter(r => !r.failed).length;
  const recovered = state.people.filter(p => p.status === "recovered").length;
  return {
    status, elapsedMs: state.simulationTime, crowdCount: state.people.length,
    served, failed: reviews.length - served, recovered, unfinished: state.people.length - reviews.length - recovered,
    throughput: state.simulationTime ? served / (state.simulationTime / 60000) : 0,
    rating: summarizeValues(reviews.map(r => r.stars)),
    waits: summarizeValues(state.people.filter(p => p.waitTime !== null && p.status !== "recovered").map(p => p.waitTime)),
    visits: summarizeValues(reviews.map(r => r.visitSeconds)),
    reviews, complaints,
    diagnostics: state.diagnostics.map(event => ({ ...event, position: { ...event.position } })),
    routeCacheSize: routeCache.size,
    completedWashes: state.people.filter(p => p.completedWash).length,
    plannedWashes: state.people.filter(p => p.willWash).length,
    stallDemandMs: state.metrics.stallDemandMs, sinkDemandMs: state.metrics.sinkDemandMs,
    fixtures: state.metrics.fixtures.map(f => ({ ...f,
      utilization: utilizationRate(f.serviceMs, state.simulationTime),
      demandUtilization: utilizationRate(f.demandServiceMs, state.metrics[`${f.type}DemandMs`]),
    })),
    walls: state.metrics.walls.map(w => ({ ...w })), doors: state.metrics.doors.map(d => ({ ...d })),
    signs: (state.metrics.signs ?? []).map(sign => ({ ...sign })),
  };
}

function getInsideHoldingCapacity() {
  return Math.max(4, Math.min(24, state.doors.length * 4 + Math.ceil(state.stalls.length / 4)));
}

function validateStartingRoutes() {
  const viability = new Map();
  for (const person of state.people) {
    const head = getArrivalLinePath(person.queueDoorId)?.[0];
    const key = `${person.gender}:${person.needsStall}:${person.queueDoorId}`;
    if (!viability.has(key)) {
      const canVisit = head && (person.needsStall
        ? state.stalls.some((stall) => createGenderedEntryRoute(person, head, getStallDoorApproach(stall.id), [])
          && createExitPath(person, getStallCenter(stall.id), [fixtureKey("stall", stall.id)]))
        : state.sinks.some((sink) => createSinkEntryRoute(person, head, sink)
          && createExitPath(person, getSinkUsePosition(sink.id), [])));
      viability.set(key, Boolean(canVisit));
    }
    if (!viability.get(key)) {
      pauseForBlockedRoute(person, person.currentPosition);
      person.review = reviewForPerson({ routeFailed: true });
    }
  }
}

function doorCanServePerson(door, person) {
  if (!door || !doorAllowsGender(door, person.gender)) return false;
  const doorway = getDoorCenter(door);
  if (person.needsStall) {
    return state.stalls.some((stall) =>
      findWalkablePath(doorway, getStallDoorApproach(stall.id), [], person.gender, `via:${door.id}`));
  }
  return state.sinks.some((sink) => {
    const target = getSinkUsePosition(sink.id);
    return pointIsInsideRoom(target)
      ? findWalkablePath(doorway, target, [], person.gender, `via:${door.id}`)
      : true;
  });
}

function getDoorServiceCapacity(door, person) {
  const doorway = getDoorCenter(door);
  if (person.needsStall) {
    return state.stalls.filter((stall) =>
      findWalkablePath(doorway, getStallDoorApproach(stall.id), [], person.gender, `via:${door.id}`)).length;
  }
  return state.sinks.filter((sink) => {
    const target = getSinkUsePosition(sink.id);
    return !pointIsInsideRoom(target)
      || findWalkablePath(doorway, target, [], person.gender, `via:${door.id}`);
  }).length;
}

function assignArrivalQueues() {
  const doors = getEntranceDoors().sort((a, b) => a.id - b.id);
  const loads = new Map(doors.map((door) => [door.id, 0]));
  const capacityCache = new Map();
  for (const person of state.people) {
    const eligible = doors.filter((door) => doorCanServePerson(door, person));
    if (!eligible.length) {
      person.queueDoorId = null;
      continue;
    }
    const score = (door) => {
      const key = `${door.id}:${person.gender}:${person.needsStall}`;
      if (!capacityCache.has(key)) capacityCache.set(key, Math.max(1, getDoorServiceCapacity(door, person)));
      return loads.get(door.id) / capacityCache.get(key);
    };
    const lightestLoad = Math.min(...eligible.map(score));
    const tied = eligible.filter((door) => Math.abs(score(door) - lightestLoad) < 1e-9);
    // The least-loaded-per-fixture room always wins. A stable hash only breaks
    // ties, giving the visual variety of random choice while keeping expected
    // fixture utilization balanced and regression runs repeatable.
    const tieIndex = Math.abs((person.id * 1103515245 + (person.gender === "female" ? 12345 : 0))) % tied.length;
    const choice = tied[tieIndex];
    person.queueDoorId = choice.id;
    loads.set(choice.id, loads.get(choice.id) + 1);
  }
}

function getLookoutPosition(door, index, person, ignoredPeople = new Set(), reservedPositions = []) {
  const doorway = getDoorCenter(door);
  const normals = { bottom: { x: 0, y: -1 }, left: { x: 1, y: 0 },
    top: { x: 0, y: 1 }, right: { x: -1, y: 0 } };
  const inward = normals[getExteriorDoorSide(door)] ?? { x: 0, y: -1 };
  const sideways = { x: -inward.y, y: inward.x };
  const fixtures = getNavigationFixtures(person.gender);
  const occupiedPositions = state.people
    .filter((other) => other.id !== person.id && !ignoredPeople.has(other.id)
      && !terminalStatuses.has(other.status) && other.status !== "usingStall")
    .flatMap((other) => [other.currentPosition, ["enteringRestroom", "returningToQueue", "exploring", "movingToSinkWait"].includes(other.status)
      ? other.moveTo : null]).filter(Boolean).concat(reservedPositions);

  // One orderly line along one side of the entrance, not four people abreast
  // across the exit lane. People may choose a visible stall before arriving.
  // Try a family of single-file positions, not a rigid grid that might miss
  // every usable aisle between two rows of stalls by just a few pixels.
  const positions = [];
  for (const lane of [-1, 1]) {
    for (let depth = 44; depth <= 308; depth += 24) positions.push({ lane, depth, offset:44, fallback:false });
    // A bank can occupy the usual line beside the entrance. Search a few
    // adjacent lanes before placing a queue in front of a stall doorway.
    for (let offset=48;offset<=176;offset+=8) {
      for (let depth=24;depth<=308;depth+=8) positions.push({lane,depth,offset,fallback:true});
    }
  }
  const score = point => Number(point.fallback)*1000 + (point.lane === -1 ? 0 : 400)
    + Math.abs(point.depth-(224-index*QUEUE_SPACING)) + Math.abs(point.offset-44)*0.1;
  positions.sort((a,b)=>score(a)-score(b));
  for (const { lane, depth, offset } of positions) {
    const candidate = {
      x: clamp(doorway.x + inward.x * depth + sideways.x * lane * offset, ROOM.x + 22, ROOM.x + ROOM.width - 22),
      y: clamp(doorway.y + inward.y * depth + sideways.y * lane * offset, ROOM.y + 22, ROOM.y + ROOM.height - 22),
    };
    const blocked = fixtures.some((fixture) =>
      candidate.x > fixture.x - PERSON_CLEARANCE
        && candidate.x < fixture.x + fixture.width + PERSON_CLEARANCE
        && candidate.y > fixture.y - PERSON_CLEARANCE
        && candidate.y < fixture.y + fixture.height + PERSON_CLEARANCE);
    const crowded = occupiedPositions.some((position) =>
      Math.hypot(candidate.x - position.x, candidate.y - position.y) < QUEUE_SPACING - 1);
    if (!blocked && !crowded && indoorQueuePointLeavesAccess(candidate)
      && findWalkablePath(doorway, candidate, [], person.gender, `via:${door.id}`)
      && indoorQueueLeavesExitRoutes(door,person,[candidate])) return candidate;
  }
  return null;
}

function indoorQueuePointLeavesAccess(point) {
  // A waiting body at a stall's approach can trap its current user inside.
  // Keep the whole access space free, even when the fixture is busy today.
  return state.doors.every(door=>Math.hypot(point.x-getDoorCenter(door).x,
    point.y-getDoorCenter(door).y)>=PERSON_SPACING*1.8)
    && state.stalls.every(stall=>Math.hypot(point.x-getStallDoorApproach(stall.id).x,
    point.y-getStallDoorApproach(stall.id).y)>=PERSON_SPACING+8)
    && state.sinks.every(sink=>Math.hypot(point.x-getSinkUsePosition(sink.id).x,
      point.y-getSinkUsePosition(sink.id).y)>=PERSON_SPACING+8);
}

function indoorQueueLeavesExitRoutes(door,person,positions) {
  const doorway=getDoorCenter(door);
  const fixtures=getNavigationFixtures(person.gender).concat(getExteriorDoors()
    .filter(other=>other.id!==door.id)
    .map(other=>({...other,...getWallDimensions(other),type:"routeBoundary"})));
  const pedestrians=positions.map((position,index)=>({id:`indoor-${index}`,
    x:position.x,y:position.y,radius:PERSON_SPACING-0.001}));
  // Check the whole route, not just distance from each stall door. A body
  // beside a T-junction can seal an aisle even with a clear doorway in front
  // of it. Every added waiting place must leave each usable stall an exit.
  return state.stalls.every(stall=>{
    const start=getStallDoorApproach(stall.id);
    if (!findWalkablePath(doorway,start,[],person.gender,`via:${door.id}`)) return true;
    return Boolean(findCorePath({start,end:doorway,fixtures,pedestrians,
      floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,
      directedPortals:state.directedPortals ?? createDirectedPortals(),maximumSearchNodes:4000}));
  });
}

function getIndoorQueueKey(doorId, gender) {
  const door = state.doors.find(item => item.id === doorId);
  if (!door) return `door:${doorId}`;
  const cacheKey = `queueRoom:${doorId}:${gender}`;
  if (navigationCache.has(cacheKey)) return navigationCache.get(cacheKey);
  const reachable = state.stalls.filter(stall => findWalkablePath(getDoorCenter(door),
    getStallDoorApproach(stall.id), [], gender, `via:${door.id}`)).map(stall => stall.id);
  // The same physical room shares one line even when it has several doors.
  const key = `stalls:${reachable.join(",")}`;
  navigationCache.set(cacheKey, key);
  return key;
}

function initializeServiceQueueGroups() {
  const entries = getEntranceDoors().flatMap(door => ["male", "female"]
    .filter(gender => doorAllowsGender(door, gender)).map(gender => ({ door, gender,
      ids: state.stalls.filter(stall => findWalkablePath(getDoorCenter(door), getStallDoorApproach(stall.id),
        [], gender, `via:${door.id}`)).map(stall => stall.id) })));
  const groups = [];
  for (const entry of entries) {
    const matching = groups.filter(group => entry.ids.some(id => group.ids.has(id)));
    const group = matching.shift() ?? { ids: new Set(), entries: [] };
    if (!groups.includes(group)) groups.push(group);
    for (const merged of matching) {
      merged.ids.forEach(id => group.ids.add(id));
      group.entries.push(...merged.entries);
      groups.splice(groups.indexOf(merged),1);
    }
    entry.ids.forEach(id => group.ids.add(id));
    group.entries.push(entry);
  }
  for (const group of groups) {
    const key = `stalls:${[...group.ids].sort((a,b)=>a-b).join(",")}`;
    group.entries.forEach(({door,gender}) => navigationCache.set(`queueRoom:${door.id}:${gender}`,key));
  }
}

function getIndoorQueueMembers(key) {
  return state.people.filter(person => (person.indoorQueueKey
    ?? getIndoorQueueKey(person.entryDoorId, person.gender)) === key
    && ["enteringRestroom", "waitingInside", "returningToQueue", "exploring"].includes(person.status))
    .sort(compareIndoorQueueOrder);
}

function hasJoinedIndoorQueue(person) {
  return person.status !== "enteringRestroom" || (person.currentPosition
    && pointIsInsideRoom(person.currentPosition)
    && !state.doors.some(door => door.inTransitBy === person.id)
    && !person.movementDoors.some(crossing => !crossing.complete));
}

function compareIndoorQueueOrder(a, b) {
  // Someone still crossing a different entrance must not hold up people who
  // have already reached this shared room. Normal order is joining the indoor
  // line, not the visitor's id or their earlier place at another entrance.
  return Number(!hasJoinedIndoorQueue(a)) - Number(!hasJoinedIndoorQueue(b))
    || (b.returnQueueOrder ?? 0) - (a.returnQueueOrder ?? 0)
    || (a.indoorQueueOrder ?? Infinity) - (b.indoorQueueOrder ?? Infinity)
    || a.id - b.id;
}

function getIndoorQueuePlan(door, person) {
  const key = getIndoorQueueKey(door.id, person.gender);
  if (state.indoorQueuePlans.has(key)) return state.indoorQueuePlans.get(key);
  const ignoredPeople = new Set(state.people.map(other => other.id));
  const head = getLookoutPosition(door, 0, person, ignoredPeople);
  if (!head) return null;
  const center = getDoorCenter(door);
  const inward = getExteriorDoorSide(door) === "left" ? { x: 1, y: 0 } : { x: 0, y: -1 };
  const sideways = { x: -inward.y, y: inward.x };
  // The head may have moved to the other side of the entrance because a bank
  // blocks the preferred side. Keep its tail in that same aisle; a fixed tail
  // on the left used to land inside a stall and collapse a clear room to one
  // waiting place.
  const laneOffset = (head.x-center.x)*sideways.x+(head.y-center.y)*sideways.y;
  let path = [head];
  for (const depth of [44, 68, 92]) {
    const tail = { x: center.x + inward.x * depth + sideways.x * laneOffset,
      y: center.y + inward.y * depth + sideways.y * laneOffset };
    const route = findWalkablePath(head, tail, [], person.gender, "inside");
    if (route) { path = route; break; }
  }
  const slots=[];
  for (const slot of createServiceQueueSlots(path)) {
    if (indoorQueuePointLeavesAccess(slot) && indoorQueueLeavesExitRoutes(door,person,[...slots,slot])) slots.push(slot);
  }
  const plan = { key, doorId: door.id, path, slots, capacity: slots.length };
  state.indoorQueuePlans.set(key, plan);
  return plan;
}

function createServiceQueueSlots(path) {
  const length = pathLength(path);
  const slots = [{ ...path[0] }];
  // Arc length alone is not body space: positions on opposite sides of a
  // bend can be much closer than their distance along the line. Walk forward
  // until each new place has the same personal gap as a straight queue.
  for (let distance = QUEUE_SPACING; distance <= length + 0.01;) {
    const point = pointAlongPath(path, length ? distance / length : 0);
    if (slots.every(slot => Math.hypot(point.x - slot.x, point.y - slot.y) >= QUEUE_SPACING - 0.01)) {
      slots.push(point);
      distance += QUEUE_SPACING;
    } else {
      distance += 0.5;
    }
  }
  return slots;
}

function serviceQueueSlot(plan, index) {
  if (plan.slots) return plan.slots[index] ?? null;
  const distance = index * QUEUE_SPACING;
  const length = pathLength(plan.path);
  return distance <= length + 1 ? pointAlongPath(plan.path, length ? distance / length : 0) : null;
}

function reflowAllIndoorQueues(now) {
  for (const plan of state.indoorQueuePlans.values()) reflowIndoorQueue(plan.doorId, now);
}

function admitWaitingPeople(now) {
  const inside = state.people.filter((person) =>
    ["enteringRestroom", "waitingInside", "returningToQueue", "exploring", "waitingForSink", "movingToSinkWait"].includes(person.status)
    && (person.status === "enteringRestroom" || (person.currentPosition && pointIsInsideRoom(person.currentPosition))));
  let openPlaces = getInsideHoldingCapacity() - inside.length;
  if (openPlaces <= 0) return;
  // Only the first few physical positions may respond to room entrances.
  // Other gender/purpose visitors may pass an ineligible head, but nobody
  // launches out of the back half of a stadium line toward the same doorway.
  const waiting = state.people.filter((person) => person.status === "waiting" && person.needsStall
    && person.lineDistance <= QUEUE_SPACING * 3)
    .sort((a, b) => a.lineDistance - b.lineDistance || a.id - b.id);

  for (let index = 0; index < waiting.length && openPlaces > 0; index += 1) {
    const person = waiting[index];
    const start = person.currentPosition ?? getQueuePosition(person);
    if (start.offstage) break;
    person.admissionTraffic = {at:now,people:[]};
    const options = getEntranceDoors()
      .filter((door) => (!person.queueDoorId || door.id === person.queueDoorId)
        && doorAllowsGender(door, person.gender))
      .map((door) => {
        if (getDoorApproachLoad(door.id)>=2 || getIncomingDoorLoad(door.id)>=2) {
          person.admissionTraffic.people.push(...state.people.filter(other=>other.id!==person.id
            && movingStatuses.has(other.status) && other.movementDoors?.some(crossing=>
              crossing.doorId===door.id && (!crossing.complete || other.waitingDoorId===door.id)))
            .map(other=>other.id));
          return null;
        }
        const plan = getIndoorQueuePlan(door, person);
        if (!plan) return null;
        const members = getIndoorQueueMembers(plan.key);
        const target = serviceQueueSlot(plan, members.length);
        if (!target) return null;
        // Do not fill a room that has no usable stall for this visitor. An
        // indoor route cannot secretly leave and re-enter another restroom.
        const hasStall = state.stalls.some((stall) =>
          findWalkablePath(target, getStallDoorApproach(stall.id), [], person.gender, "inside"));
        if (!hasStall) return null;
        const doorway = getDoorCenter(door);
        const outside = findWalkablePath(start, doorway, [], person.gender, `via:${door.id}`);
        const insidePath = findWalkablePath(doorway, target, [], person.gender, `via:${door.id}`);
        if (!outside || !insidePath) return null;
        const route = joinPathParts(outside, insidePath);
        route.entryDoorId = door.id;
        const blocker=getSingleFileTrafficBlocker(person,route);
        if (blocker) {
          person.admissionTraffic.people.push(blocker.id);
          return null;
        }
        return { route, target, door, plan };
      })
      .filter(Boolean)
      .sort((a, b) => pathLength(a.route) + getEntranceCrowdCost(a.door.id)
        - pathLength(b.route) - getEntranceCrowdCost(b.door.id));
    if (!options.length) continue;
    const choice = options[0];
    person.admissionTraffic = null;
    person.moveFrom = start;
    person.lookoutPosition = choice.target;
    person.entryDoorId = choice.door.id;
    person.indoorQueueKey = choice.plan.key;
    beginLineDeparture(person, start);
    person.status = "enteringRestroom";
    startMovement(person, choice.route, now);
    inside.push(person);
    openPlaces -= 1;
  }
}

function assignWaitingPeople(now) {
  state.people.filter(person => ["enteringRestroom", "waitingInside", "returningToQueue", "exploring"].includes(person.status)
    && hasJoinedIndoorQueue(person) && person.indoorQueueOrder == null)
    .forEach(person => person.indoorQueueOrder = ++state.indoorQueueSequence);
  const openStalls = state.stalls.filter(stall => stall.occupiedBy === null
    && !state.people.some(other => other.status === "enteringStall" && other.assignedStallId === stall.id));
  const waitingPeople = state.people.filter((person) =>
    (person.status === "waitingInside" && now >= person.readyToChooseAt)
      || (["exploring", "enteringRestroom", "returningToQueue"].includes(person.status)
        && person.currentPosition && pointIsInsideRoom(person.currentPosition)
        && !state.doors.some(door => door.inTransitBy === person.id)
        && !person.movementDoors.some(d => !d.complete)))
    .sort(compareIndoorQueueOrder);
  if (!waitingPeople.length) return;

  for (const person of waitingPeople) {
    person.indoorQueueKey ??= getIndoorQueueKey(person.entryDoorId, person.gender);
    const line = getIndoorQueueMembers(person.indoorQueueKey);
    if (line[0]?.id !== person.id) continue;
    person.moveFrom = person.currentPosition ?? person.lookoutPosition;
    const visibleStalls = state.stalls.filter((stall) => canSeeStall(person, stall));
    for (const stall of visibleStalls) {
      if (!person.stallSightings.some((sighting) => sighting.id === stall.id)) {
        person.stallSightings.push({ id: stall.id, position: { ...person.moveFrom } });
      }
    }
    const options = visibleStalls.filter(stall => openStalls.includes(stall))
      .map(stall => ({ stall, route: createStallEntryRoute(person, person.moveFrom, stall) }))
      .filter(option => option.route);
    // Only the head makes this decision. An approach is an intention, not an
    // occupied fixture, but people in a line respect the person already going.
    options.sort((a, b) => {
      const aNoise = 0.86 + ((person.id * 17 + a.stall.id * 31) % 29) / 100;
      const bNoise = 0.86 + ((person.id * 17 + b.stall.id * 31) % 29) / 100;
      return pathLength(a.route) * aNoise - pathLength(b.route) * bNoise;
    });
    if (!options.length) {
      observeStallDeparture(person, now);
      if (person.status === "waitingInside") exploreForStalls(person, visibleStalls, now);
      continue;
    }

    const { stall, route } = options[0];
    openStalls.splice(openStalls.indexOf(stall), 1);
    person.queueSearching = false;
    person.searchCue = null;
    person.status = "enteringStall";
    person.assignedStallId = stall.id;
    startMovement(person, route, now);
  }
}

function observeStallDeparture(person, now) {
  if (person.searchCue && person.searchCue.expiresAt > now) return;
  person.searchCue = null;
  const obstacles = getNavigationFixtures(person.gender);
  const cue = state.departureCues.find(item => !item.claimedBy && now - item.at < 20_000
    && (!item.queueKey || item.queueKey === person.indoorQueueKey)
    && state.people.some(other => other.id === item.personId && other.currentPosition
      && !other.currentPosition.offstage && hasLineOfSight(person.currentPosition, other.currentPosition, obstacles)));
  if (!cue) return;
  cue.claimedBy = person.id;
  // A visible person leaving an aisle is evidence of turnover, not knowledge
  // of a hidden fixture's exact state. Remember only a broad area to inspect.
  person.searchCue = { point: cue.area, expiresAt: now + 20_000 };
  person.nextExploreAt = now;
  person.explorationCount = 0;
  person.searchOpeningsVisited = [];
}

function canSeeStall(person, stall) {
  const start = person.currentPosition;
  // Look at the door, not the toilet through a solid back wall. The target is
  // just outside the doorway, so a closed door can still be recognized.
  const target = fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT,
    STALL_WIDTH - STALL_DOOR_WIDTH / 2, STALL_HEIGHT + 2);
  if (!start || Math.hypot(start.x - target.x, start.y - target.y) > SIGHT_DISTANCE) return false;
  const obstacles = getNavigationFixtures(person.gender).filter((fixture) =>
    !(fixture.type === "stall" && fixture.id === stall.id)).concat(getStallShell(stall));
  return hasLineOfSight(start, target, obstacles);
}

function exploreForStalls(person, visibleStalls, now) {
  if (now < person.nextExploreAt) return;
  const directed = getVisibleWayfindingRoutes(person, "stalls")
    .find(option => !(person.wayfindingSignsVisited ?? []).includes(option.sign.id));
  const remembered = !directed && getRememberedStallRoute(person, visibleStalls);
  if (directed || remembered) {
    const route = getQueueClearExplorationRoute(person,directed?.route ?? remembered.route);
    if (!route) { person.nextExploreAt=now+1500; return; }
    if (directed) (person.wayfindingSignsVisited ??= []).push(directed.sign.id);
    else person.searchOpeningsVisited.push(remembered.key);
    person.queueSearching = true;
    person.purposefulSearch = true;
    person.lookoutPosition = route.at(-1);
    person.status = "exploring";
    person.nextExploreAt = now + 1500;
    startMovement(person, route, now);
    return;
  }
  // Seeing a bank of occupied stalls means WAIT and watch it. Exploring an
  // arbitrary nearby square used to create counterflow for no useful reason.
  if (visibleStalls.length && !person.searchCue) return;
  if (now < person.nextExploreAt) return;
  person.nextExploreAt = now + 1500;
  let opening=null;
  for (const option of getVisibleSearchOpenings(person)) {
    const route=getQueueClearExplorationRoute(person,[person.currentPosition,option.point]);
    if (route) { opening={...option,route}; break; }
  }
  if (!opening) {
    person.queueSearching = false;
    return;
  }
  person.searchOpeningsVisited.push(opening.key);
  person.explorationCount += 1;
  person.queueSearching = true;
  person.purposefulSearch = false;
  person.lookoutPosition = opening.point;
  person.status = "exploring";
  startMovement(person, opening.route, now);
}

function getQueueClearExplorationRoute(person,route) {
  if (!route?.length) return null;
  const blockers=getIndoorQueueMembers(person.indoorQueueKey).filter(other => other.id !== person.id
    && other.status === "waitingInside" && other.currentPosition && !other.currentPosition.offstage);
  const pedestrians=blockers.map(other=>({id:other.id,x:other.currentPosition.x,y:other.currentPosition.y,
    radius:PERSON_SPACING+0.5}));
  if (!pedestrians.some(body=>route.some((end,index)=>index
    && distanceToSegment(body,route[index-1],end)<body.radius))) return route;
  // An observation point is useful only if the head can reach it without
  // walking through its own stationary line. Keep the detour inside this
  // room and bounded; otherwise wait for service instead of starting a trip
  // that cannot progress. This grants no knowledge of hidden fixtures.
  const detour=findCorePath({start:person.currentPosition,end:route.at(-1),
    fixtures:[...getNavigationFixtures(person.gender),...getExteriorDoors().map(door=>({
      ...door,type:"routeBoundary",...getWallDimensions(door)}))],pedestrians,
    floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,directedPortals:state.directedPortals,
    maximumSearchNodes:3000});
  return detour && pathLength(detour)<=pathLength(route)+PERSON_SPACING*6 ? detour : null;
}

// A sign conveys a direction, not hidden occupancy. Follow its arrow to a
// clear observation point; ordinary sight still decides which stall to use.
// Signs are overhead/floor markings and never become physical obstacles.
function getVisibleWayfindingRoutes(person, kind, start = person.currentPosition) {
  if (!start) return [];
  const obstacles = getNavigationFixtures(person.gender);
  const scope = pointIsInsideRoom(start) ? "inside" : "concourse";
  return state.signs.filter(sign => sign.kind === kind).flatMap(sign => {
    const center = { x: sign.x + SIGN_WIDTH / 2, y: sign.y + SIGN_HEIGHT / 2 };
    if (pointIsInsideRoom(center) !== pointIsInsideRoom(start)
      || !hasLineOfSight(start, center, obstacles)) return [];
    const angle = (sign.rotation ?? 0) * Math.PI / 180;
    for (const distance of [128, 96, 64, 48]) {
      // Read the arrow from the aisle. Nobody needs to stand directly under
      // a wall-adjacent sign, whose centre may be too close for a whole body.
      for (const lateral of [0, PERSON_CLEARANCE + 9, -PERSON_CLEARANCE - 9]) {
        const target = { x: center.x + Math.cos(angle) * distance - Math.sin(angle) * lateral,
          y: center.y + Math.sin(angle) * distance + Math.cos(angle) * lateral };
        if (pointIsInsideRoom(target) !== pointIsInsideRoom(start)
          || !hasLineOfSight(center, target, obstacles)) continue;
        // A sign behind the visitor should not send them back over a direction
        // they have already followed. A useful arrow advances at least a body.
        if ((target.x - start.x) * Math.cos(angle) + (target.y - start.y) * Math.sin(angle) < PERSON_SPACING) continue;
        const route = findWalkablePath(start, target, [], person.gender, scope);
        if (!route || pathLength(route) > (Math.hypot(center.x - start.x, center.y - start.y) + distance) * 1.4) continue;
        return [{ sign, route }];
      }
    }
    return [];
  }).sort((a, b) => pathLength(a.route) - pathLength(b.route));
}

function getRememberedStallRoute(person, visibleStalls) {
  const visibleIds = new Set(visibleStalls.map(stall => stall.id));
  return (person.stallSightings ?? []).filter(sighting => !visibleIds.has(sighting.id))
    .map(sighting => ({ key: `remembered:${sighting.id}`, point: sighting.position }))
    .filter(({ key, point }) => !person.searchOpeningsVisited.includes(key)
      && Math.hypot(point.x - person.currentPosition.x, point.y - person.currentPosition.y) >= PERSON_SPACING)
    .map(option => ({ ...option, route: findWalkablePath(person.currentPosition, option.point, [], person.gender, "inside") }))
    .filter(option => option.route)
    .sort((a, b) => pathLength(a.route) - pathLength(b.route))[0] ?? null;
}

function getVisibleSearchOpenings(person) {
  if (!person.currentPosition || person.explorationCount >= 12) return [];
  const start = person.currentPosition;
  const obstacles = getNavigationFixtures(person.gender);
  const candidates = [];
  // Corners at the end of a wall/bank reveal an aisle beyond it. These points
  // are independent of hidden stalls. Every step must itself be visible and
  // body-clear; reaching one corner can reveal the next one around a maze.
  const offset = PERSON_CLEARANCE + 10;
  for (const rectangle of obstacles.filter(f => ["wall", "stall"].includes(f.type))) {
    for (const x of [rectangle.x - offset, rectangle.x + rectangle.width + offset]) {
      for (const y of [rectangle.y - offset, rectangle.y + rectangle.height + offset]) {
        candidates.push({ point: { x, y }, key: `${x}:${y}` });
      }
    }
  }
  for (const door of state.doors.filter(d => !getExteriorDoorSide(d) && doorAllowsGender(d, person.gender))) {
    const center = getDoorCenter(door);
    // Step just through an internal opening only when its mouth is visible.
    if (!hasLineOfSight(start, center, obstacles)) continue;
    candidates.push({ point: center, key: `door:${door.id}` });
  }
  return candidates.filter(({ point, key }) => {
    const distance = Math.hypot(point.x - start.x, point.y - start.y);
    const revealsNewAisle = key.startsWith("door:") || [
      { x: point.x + 80, y: point.y }, { x: point.x - 80, y: point.y },
      { x: point.x, y: point.y + 80 }, { x: point.x, y: point.y - 80 },
    ].some(probe => pointIsInsideRoom(probe) && !hasLineOfSight(start, probe, obstacles)
      && movementSegmentIsWalkable(person, point, probe, obstacles));
    return distance >= 24 && distance <= SIGHT_DISTANCE && pointIsInsideRoom(point)
      && revealsNewAisle
      && !person.searchOpeningsVisited.includes(key)
      && hasLineOfSight(start, point, obstacles)
      && movementSegmentIsWalkable(person, start, point, obstacles)
      && !state.people.some(other => other.id !== person.id && !terminalStatuses.has(other.status)
        && other.currentPosition && Math.hypot(point.x - other.currentPosition.x, point.y - other.currentPosition.y) < QUEUE_SPACING);
  }).sort((a, b) => {
    const score = point => Math.hypot(point.x - start.x, point.y - start.y)
      + (person.searchCue ? Math.hypot(point.x - person.searchCue.point.x, point.y - person.searchCue.point.y) * 1.5 : 0);
    return score(a.point) - score(b.point);
  });
}

function reconsiderTakenStalls(now) {
  state.people.filter((person) => person.status === "enteringStall").forEach((person) => {
    const target = state.stalls.find((stall) => stall.id === person.assignedStallId);
    if (target && (target.occupiedBy === null || target.occupiedBy === person.id)) return;
    person.assignedStallId = null;
    person.stallDisappointments += 1;
    person.returnQueueOrder = ++state.returnQueueSequence;
    person.status = "waitingInside";
    person.readyToChooseAt = now;
    // Reconsider immediately from the real position. If all stalls are busy,
    // walk back to the indoor line and join its front as a FILO returner.
    // A race loser must get the promised front-of-line position if no visible
    // stall is available. Do not turn this specific return into an exploration.
    person.nextExploreAt = now + 4000;
    const alternative = state.stalls.filter(stall => stall.occupiedBy === null && canSeeStall(person, stall)
      && !state.people.some(other => other.status === "enteringStall" && other.assignedStallId === stall.id))
      .map(stall => ({ stall, route: createStallEntryRoute(person, person.currentPosition, stall) }))
      .filter(option => option.route).sort((a, b) => pathLength(a.route) - pathLength(b.route))[0];
    if (alternative) {
      person.status = "enteringStall";
      person.assignedStallId = alternative.stall.id;
      startMovement(person, alternative.route, now);
      return;
    }
    person.queueSearching = false;
    person.searchCue = null;
    reflowIndoorQueue(person.entryDoorId, now);
  });
}

function reflowIndoorQueue(doorId, now) {
  const door = state.doors.find((item) => item.id === doorId);
  if (!door) return;
  const member = state.people.find(person => person.entryDoorId === doorId && !terminalStatuses.has(person.status));
  if (!member) return;
  const plan = getIndoorQueuePlan(door, member);
  if (!plan) return;
  const line = getIndoorQueueMembers(plan.key);
  line.forEach((person, index) => {
    if (index>0 && (person.queueSearching || person.status === "exploring")) {
      // A returning race loser joins the front in FILO order. The former
      // head must then rejoin its assigned place, rather than keep searching
      // while being ineligible to choose any stall as a non-head visitor.
      person.queueSearching=false;
      person.purposefulSearch=false;
      person.trafficYield=null;
      person.status="waitingInside";
      person.movementEndsAt=Infinity;
      person.readyToChooseAt=now;
    }
    if (person.queueSearching || person.status === "enteringRestroom" || person.status === "exploring") return;
    const target = serviceQueueSlot(plan, index);
    if (!target) return;
    if (person.moveTo && person.status === "returningToQueue"
      && Math.hypot(person.moveTo.x - target.x, person.moveTo.y - target.y) < 1) return;
    if (Math.hypot(person.currentPosition.x - target.x, person.currentPosition.y - target.y) < 3) {
      if (person.status === "returningToQueue") {
        // A changed line can put the new slot under somebody already walking
        // toward an old slot. Cancel that old trip instead of letting them
        // walk away from the place they have just reached.
        clearDoorTransit(person);
        startMovement(person, [{ ...person.currentPosition }], now);
        person.status = "waitingInside";
        person.lookoutPosition = target;
        person.readyToChooseAt = now;
      }
      return;
    }
    const route = findWalkablePath(person.currentPosition, target, [], person.gender, "inside");
    if (!route) return;
    person.lookoutPosition = target;
    person.status = "returningToQueue";
    startMovement(person, route, now);
  });
}

function stopSimulation() {
  if (state.animationFrameId !== null) {
    cancelAnimationFrame(state.animationFrameId);
  }
  state.animationFrameId = null;
  state.simulationRunning = false;
  state.simulationPaused = false;
}

function assignWaitingToSinks(now) {
  initializeSinkQueueMembership();
  const openSinks = state.sinks.filter((sink) => sink.occupiedBy === null);
  const waiting = state.people
    .filter((person) => (["waitingForSink", "movingToSinkWait"].includes(person.status)
      || (person.status === "waiting" && !person.needsStall && person.lineDistance <= QUEUE_SPACING * 3))
      && now >= (person.nextSinkDecisionAt ?? 0)
      && !isClearingSinkQueueDoorway(person))
    .sort((a, b) => (a.sinkQueuedAt ?? a.queuedAt ?? 0) - (b.sinkQueuedAt ?? b.queuedAt ?? 0));
  if (!waiting.length) return;

  for (let index = 0; index < waiting.length; index += 1) {
    const person = waiting[index];
    person.nextSinkDecisionAt = now + 500;
    const fromArrivalLine = person.status === "waiting";
    const start = person.currentPosition ?? person.moveTo ?? person.moveFrom;
    if (!start || start.offstage) continue;
    if (!fromArrivalLine) {
      const bank = getPersonSinkBank(person);
      if (!bank) {
        // A finished stall visitor must not hold that stall indefinitely
        // because every sink is behind an inaccessible wall or doorway.
        // This is a failed washing route, even if unrelated sinks are busy.
        failVisitAndExit(person, now);
        continue;
      }
      if (getSinkQueueMembers(bank.key)[0]?.id !== person.id) continue;
    } else {
      // Wash-only visitors peel off in arrival order, never from the back of
      // a line just because a distant sink happens to be available.
      if (waiting.some(other => other.id !== person.id && other.status === "waiting"
        && other.queueDoorId === person.queueDoorId && other.id < person.id)) continue;
    }
    if (!openSinks.length) continue;
    const ignoredStart = person.waitingIgnoredFixtureKeys ?? [];
    const options = openSinks.filter((sink) =>
      // Respect someone already approaching a sink, without calling the sink
      // occupied or leaving a permanent resource lock on a frozen person.
      !state.people.some(other => other.status === "movingToSink" && other.assignedSinkId === sink.id)
      // A long bank is one shared aisle, not thirteen independent teleporting
      // destinations. Meter both approaches and recent departures so opposing
      // waves cannot lock the whole service edge shoulder-to-shoulder.
      && getSinkBankTrafficLoad(sink.id) < getSinkBankTrafficLimit(sink.id)
      // Restroom arrival time is not sink-queue join time. A wash-only visitor
      // outside must not repeatedly cut ahead of the bank's existing line.
      && (!fromArrivalLine || !getSinkQueueMembers(getSinkBankIds(sink.id).sort((a,b)=>a-b).join(",")).length))
      .filter(sink => fromArrivalLine || person.sinkQueueKey === getSinkBankIds(sink.id).sort((a,b)=>a-b).join(","))
      .map((sink) => ({
      sink,
      route: fromArrivalLine
        ? createSinkEntryRoute(person, start, sink)
        : createRouteLeavingFixture(
          person,
          start,
          getSinkUsePosition(sink.id),
          ignoredStart,
          [],
        ),
    })).filter((option) => option.route && !singleFileTrafficWouldConflict(person,option.route)
      && (fromArrivalLine || findDoorsOnPath(option.route)
      .filter((crossing) => crossing.outbound)
      .every((crossing) => getSinkExitApproachLoad(crossing.doorId) < 2)));
    options.sort((a, b) => pathLength(a.route) - pathLength(b.route));
    if (!options.length) {
      if (!fromArrivalLine) {
        const canEverReachSink = state.sinks.some((sink) => createRouteLeavingFixture(
          person, start, getSinkUsePosition(sink.id), ignoredStart, []));
        if (!canEverReachSink) failVisitAndExit(person, now);
      }
      continue;
    }

    const { sink, route } = options[0];
    openSinks.splice(openSinks.indexOf(sink), 1);
    person.assignedSinkId = sink.id;
    person.sinkQueueKey = null;
    person.entryDoorId = fromArrivalLine ? (route.entryDoorId ?? null) : person.entryDoorId;
    if (fromArrivalLine) beginLineDeparture(person, start);
    person.status = "movingToSink";
    person.moveFrom = start;
    person.needsSinkHoldingSpot = false;
    startMovement(person, route, now);
  }
}

function isClearingSinkQueueDoorway(person) {
  if (person.status !== "movingToSinkWait") return false;
  // Finish the current crossing before choosing a new sink route. A body
  // straddling an exterior threshold cannot yet start a concourse-only route;
  // that temporary planning boundary is not a failed restroom design.
  return person.movementDoors.some(crossing => !crossing.complete)
    || state.doors.some(door => segmentIntersectsRectangle(person.currentPosition,
      person.currentPosition, {...door,...getWallDimensions(door)}, PERSON_CLEARANCE));
}

function getSinkBankIds(sinkId) {
  const cacheKey = `sinkBank:${sinkId}`;
  if (navigationCache.has(cacheKey)) return navigationCache.get(cacheKey);
  const byId = new Map(state.sinks.map((sink) => [sink.id, getSinkUsePosition(sink.id)]));
  if (!byId.has(sinkId)) return [];
  const bank = new Set([sinkId]);
  const pending = [sinkId];
  while (pending.length) {
    const currentId = pending.pop();
    const current = byId.get(currentId);
    for (const [otherId, other] of byId) {
      if (bank.has(otherId)) continue;
      if (Math.hypot(current.x - other.x, current.y - other.y) <= QUEUE_SPACING * 1.5
        && hasLineOfSight(current, other, getNavigationFixtures())) {
        bank.add(otherId);
        pending.push(otherId);
      }
    }
  }
  const ids = [...bank];
  ids.forEach(id => navigationCache.set(`sinkBank:${id}`, ids));
  return ids;
}

function getSinkBankTrafficLimit(sinkId) {
  return Math.max(1, Math.min(MAX_SINK_BANK_TRAFFIC, Math.ceil(getSinkBankIds(sinkId).length / 3)));
}

function getSinkBankTrafficLoad(sinkId) {
  const ids = new Set(getSinkBankIds(sinkId));
  return state.people.filter((person) => ids.has(person.assignedSinkId)
    && (person.status === "movingToSink" || person.status === "exiting")).length;
}

function getSinkExitApproachLoad(doorId) {
  // Do not release an entire bank of finished stall visitors through one door
  // at the same instant merely because many sinks are open. Two active sink
  // trips preserve a visible bottleneck while the rest wait naturally nearby.
  return state.people.filter((person) => person.status === "movingToSink"
    && person.movementDoors?.some((crossing) =>
      crossing.doorId === doorId && crossing.outbound && !crossing.complete)).length;
}

function moveSinkWaitersToHoldingSpots(now) {
  initializeSinkQueueMembership();
  state.people
    .filter((person) => ["waitingForSink", "movingToSinkWait"].includes(person.status))
    .forEach((person) => {
      const bank = getPersonSinkBank(person);
      if (!bank) return;
      const line = getSinkQueueMembers(bank.key);
      const plan = getSinkQueuePlan(person, bank);
      const target = plan && getExpandableSinkQueueSlot(plan,
        line.findIndex(other => other.id === person.id), person, bank);
      if (!target) return; // No room for another body: congestion remains real.
      if (person.status === "movingToSinkWait" && person.moveTo
        && Math.hypot(target.x - person.moveTo.x, target.y - person.moveTo.y) < 1) return;
      if (Math.hypot(target.x - person.currentPosition.x, target.y - person.currentPosition.y) < 3) {
        if (person.status === "movingToSinkWait") {
          clearDoorTransit(person);
          startMovement(person, [{ ...person.currentPosition }], now);
          releaseStall(person);
          person.status = "waitingForSink";
          person.waitingIgnoredFixtureKeys = [];
        }
        person.needsSinkHoldingSpot = false;
        return;
      }
      const route = createRouteLeavingFixture(person, person.currentPosition, target, person.waitingIgnoredFixtureKeys ?? []);
      if (!route) return;
      if (singleFileTrafficWouldConflict(person,route)) return;
      person.moveFrom = person.currentPosition;
      person.moveTo = target;
      person.status = "movingToSinkWait";
      startMovement(person, route, now);
    });
}

function initializeSinkQueueMembership() {
  // Establish the complete FIFO order before choosing any physical slots.
  // Otherwise two new arrivals can both think they are first in one frame.
  state.people.filter(person => ["waitingForSink", "movingToSinkWait"].includes(person.status)
    && !person.sinkQueueKey).forEach(getPersonSinkBank);
}

function getSinkQueueMembers(key) {
  return state.people.filter(person => person.sinkQueueKey === key
    && ["waitingForSink", "movingToSinkWait"].includes(person.status))
    .sort((a,b) => (a.sinkQueuedAt ?? a.queuedAt ?? 0) - (b.sinkQueuedAt ?? b.queuedAt ?? 0) || a.id - b.id);
}

function getPersonSinkBank(person) {
  if (person.sinkQueueKey) return { key: person.sinkQueueKey,
    ids: person.sinkQueueKey.split(",").map(Number) };
  const start = person.currentPosition;
  if (!start) return null;
  const nearest = state.sinks.map(sink => ({ sink, route: createRouteLeavingFixture(person, start,
    getSinkUsePosition(sink.id), person.waitingIgnoredFixtureKeys ?? []) }))
    .filter(option => option.route).sort((a,b) => pathLength(a.route)-pathLength(b.route))[0];
  if (!nearest) return null;
  const ids = getSinkBankIds(nearest.sink.id).sort((a,b)=>a-b);
  person.sinkQueueKey = ids.join(",");
  return { key: person.sinkQueueKey, ids };
}

function getSinkQueuePlan(person, bank) {
  const cacheKey = bank.key;
  if (state.sinkQueuePlans.has(cacheKey)) return state.sinkQueuePlans.get(cacheKey);
  const choice = findSinkHoldingRoute(person);
  if (!choice) return null;
  const head = choice.target;
  const service = getSinkUsePosition(bank.ids[0]);
  const inside = pointIsInsideRoom(service);
  const fixtures = [...getNavigationFixtures(person.gender), ...(inside
    ? getExteriorDoors().map(door => ({ ...door, type:"routeBoundary", ...getWallDimensions(door) }))
    : [{ ...ROOM, type:"sinkQueueRoomBoundary", id:0 }])];
  const pedestrians = state.people.filter(other => other.id !== person.id
    && !terminalStatuses.has(other.status) && other.status !== "usingStall"
    && !(other.sinkQueueKey === bank.key && ["waitingForSink","movingToSinkWait"].includes(other.status)))
    .flatMap(other => [other.currentPosition, other.status === "movingToSinkWait" ? other.moveTo : null])
    .filter(position => position && !position.offstage)
    .map((position,index) => ({ id:index, ...position, radius:PERSON_SPACING*2+8-0.001 }));
  const candidates = [];
  // Continue the queue away from the basins along a real walkable path. The
  // path bends around the design's walls, rather than creating a waiter ring.
  for (const radius of [240, 160, 96]) {
    for (const angle of d3.range(0, 360, 45)) {
      const radians = angle * Math.PI / 180;
      const point = { x: head.x + Math.cos(radians)*radius, y: head.y + Math.sin(radians)*radius };
      if (pointIsInsideRoom(point) !== inside || point.x < FLOOR.x+22 || point.y < FLOOR.y+22
        || point.x > FLOOR.x+FLOOR.width-22 || point.y > FLOOR.y+FLOOR.height-22) continue;
      if (fixtures.some(fixture => segmentIntersectsRectangle(point,point,fixture,PERSON_CLEARANCE))) continue;
      candidates.push(point);
    }
  }
  candidates.sort((a,b) => Math.hypot(b.x-service.x,b.y-service.y)-Math.hypot(a.x-service.x,a.y-service.y));
  let path = [head];
  for (const target of candidates) {
    const route = findCorePath({start:head,end:target,fixtures,pedestrians,
      floor:inside ? ROOM : FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,
      directedPortals:state.directedPortals,maximumSearchNodes:4000});
    if (route && pathLength(route) <= 360) { path = route; break; }
  }
  const plan = { path, slots:createServiceQueueSlots(path), key: bank.key };
  state.sinkQueuePlans.set(cacheKey, plan);
  return plan;
}

function getExpandableSinkQueueSlot(plan, index, person, bank) {
  if (!plan || index < 0) return null;
  let target = serviceQueueSlot(plan, index);
  if (target || plan.full) return target;

  const fixtures = getNavigationFixtures(person.gender);
  const service = getSinkUsePosition(bank.ids[0]);
  const inside = pointIsInsideRoom(service);
  const sinkPositions = state.sinks.map(sink => getSinkUsePosition(sink.id));
  const doors = state.doors.map(getDoorCenter);
  const occupied = state.people.filter(other => other.id !== person.id
    && !terminalStatuses.has(other.status) && other.status !== "usingStall"
    && !(other.sinkQueueKey === bank.key && ["waitingForSink","movingToSinkWait"].includes(other.status)))
    .flatMap(other => [other.currentPosition, other.status === "movingToSinkWait" ? other.moveTo : null])
    .filter(position => position && !position.offstage);
  plan.slots ??= createServiceQueueSlots(plan.path);
  // Grow only the tail. Existing visitors keep exactly the same place in
  // line, rather than being sent to a newly generated queue every time its
  // original short path fills. A full tail means the geometry has run out of
  // safe space, not that we reached an arbitrary six-person limit.
  while (!target) {
    const tail = plan.path.at(-1);
    const previous = plan.path.length > 1 ? plan.path.at(-2) : service;
    const heading = Math.atan2(tail.y - previous.y, tail.x - previous.x);
    const slots = plan.slots;
    const structuralOptions = [0, -22.5, 22.5, -45, 45, -67.5, 67.5, -90, 90, -112.5, 112.5, -135, 135]
      .map(turn => {
        const angle = heading + turn * Math.PI / 180;
        const end = {x:tail.x + Math.cos(angle) * QUEUE_SPACING,
          y:tail.y + Math.sin(angle) * QUEUE_SPACING};
        const slot = end;
        const away = Math.hypot(end.x-service.x,end.y-service.y)
          - Math.hypot(tail.x-service.x,tail.y-service.y);
        return {end,slot,score:Math.abs(turn)*0.4-away*0.35};
      }).filter(({end,slot}) => {
        if (end.x < FLOOR.x + PERSON_CLEARANCE || end.y < FLOOR.y + PERSON_CLEARANCE
          || end.x > FLOOR.x + FLOOR.width - PERSON_CLEARANCE
          || end.y > FLOOR.y + FLOOR.height - PERSON_CLEARANCE) return false;
        // The concourse wraps around a corner. Checking intermediate points
        // prevents its tail from cutting through the enclosed room.
        if ([0.25,0.5,0.75,1].some(progress => pointIsInsideRoom({
          x:tail.x+(end.x-tail.x)*progress,y:tail.y+(end.y-tail.y)*progress}) !== inside)) return false;
        if (!segmentAllowsDirection(tail,end,state.directedPortals)
          || fixtures.some(fixture => segmentIntersectsRectangle(tail,end,fixture,PERSON_CLEARANCE))) return false;
        if (sinkPositions.some(position => distanceToSegment(position,tail,end) < QUEUE_SPACING)
          || doors.some(position => distanceToSegment(position,tail,end) < PERSON_SPACING*1.8)) return false;
        // A bent line needs real body space, not merely enough distance along
        // its polyline. Do not fold the next body into an earlier queue slot.
        return slots.every(position => Math.hypot(slot.x-position.x,slot.y-position.y) >= QUEUE_SPACING-0.01)
          && slots.slice(0,-1).every(position => distanceToSegment(position,tail,end) >= PERSON_LENGTH-0.01);
      });
    const options = structuralOptions.filter(({end}) => occupied.every(position =>
      Math.hypot(end.x-position.x,end.y-position.y) >= PERSON_SPACING*2+8
      && distanceToSegment(position,tail,end) >= PERSON_SPACING))
      .sort((a,b) => a.score-b.score);
    if (!options.length) {
      // A crossing pedestrian may clear the tail later. Only permanent floor
      // geometry exhausts the plan; temporary traffic must not freeze it.
      if (!structuralOptions.length) plan.full = true;
      return null;
    }
    plan.path.push(options[0].end);
    plan.slots.push(options[0].slot);
    target = serviceQueueSlot(plan,index);
  }
  return target;
}

function findSinkHoldingRoute(person) {
  const start = person.currentPosition;
  if (!start) return null;
  const ignored = person.waitingIgnoredFixtureKeys ?? [];
  const fixtures = getNavigationFixtures(person.gender);
  const occupied = state.people
    .filter((other) => other.id !== person.id
      && !terminalStatuses.has(other.status) && other.status !== "usingStall")
    .flatMap((other) => [other.currentPosition, other.status === "movingToSinkWait" ? other.moveTo : null])
    .filter(position => position && !position.offstage);
  const candidates = [];

  // Wait near the SERVICE, not just within a small ring around the stall we
  // left. The old ring collected sink waiters across free stall entrances.
  const centers = state.sinks.filter(sink => !person.sinkQueueKey || person.sinkQueueKey.split(",").includes(String(sink.id)))
    .map(sink=>getSinkUsePosition(sink.id))
    .sort((a,b)=>Math.hypot(a.x-start.x,a.y-start.y)-Math.hypot(b.x-start.x,b.y-start.y)).slice(0,3);
  const addCandidates = radii => centers.forEach(center => {
  const bounds = pointIsInsideRoom(center) ? ROOM : FLOOR;
  radii.forEach((radius) => {
    d3.range(0, 360, radius <= 120 ? 45 : 22.5).forEach((degrees) => {
      const radians = degrees * Math.PI / 180;
      const point = {
        x: clamp(center.x + Math.cos(radians) * radius, bounds.x + 22, bounds.x + bounds.width - 22),
        y: clamp(center.y + Math.sin(radians) * radius, bounds.y + 22, bounds.y + bounds.height - 22),
      };
      // An outside bank needs an outside queue head, and an indoor bank an
      // indoor head. Otherwise a nearby spot across the shell could seed a
      // one-person line whose tail can never grow in the bank's route scope.
      if (pointIsInsideRoom(point) !== pointIsInsideRoom(center)) return;
      const staticallyBlocked = fixtures.some((fixture) =>
        point.x >= fixture.x - PERSON_CLEARANCE
          && point.x <= fixture.x + fixture.width + PERSON_CLEARANCE
          && point.y >= fixture.y - PERSON_CLEARANCE
          && point.y <= fixture.y + fixture.height + PERSON_CLEARANCE);
      const blocksDoor = state.doors.some((door) => {
        const center = getDoorCenter(door);
        return Math.hypot(point.x - center.x, point.y - center.y) < PERSON_SPACING * 1.8;
      });
      const blocksSink = state.sinks.some(sink => {
        const position = getSinkUsePosition(sink.id);
        return Math.hypot(point.x - position.x, point.y - position.y) < QUEUE_SPACING;
      });
      const crowded = occupied.some((position) =>
        // Waiting beside another line needs room for a third body to pass
        // between them. Merely keeping two bodies separate can seal a small
        // concourse pocket against the basin bank and public edge.
        Math.hypot(point.x - position.x, point.y - position.y) < PERSON_SPACING * 2 + 8);
      if (!staticallyBlocked && !blocksDoor && !blocksSink && !crowded) candidates.push(point);
    });
  });
  });
  const chooseCandidate = () => {
  candidates.sort((a, b) => {
    const nearestSinkA = d3.min(state.sinks, (sink) => Math.hypot(a.x - getSinkCenter(sink.id).x, a.y - getSinkCenter(sink.id).y));
    const nearestSinkB = d3.min(state.sinks, (sink) => Math.hypot(b.x - getSinkCenter(sink.id).x, b.y - getSinkCenter(sink.id).y));
    return nearestSinkA - nearestSinkB;
  });
  for (const target of candidates) {
    const route = createRouteLeavingFixture(person, start, target, ignored);
    if (route) return { target, route };
  }
  return null;
  };
  addCandidates([56,88,120]);
  const nearby = chooseCandidate();
  if (nearby) return nearby;
  // The closest ring can be occupied even when safe public floor remains
  // around the concourse corner. Search farther before leaving the visitor
  // at their current physical position; never shrink the passing gap.
  candidates.length = 0;
  addCandidates([168,224,288,352,448,576]);
  const farther = chooseCandidate();
  if (farther) return farther;
  return null;
}

function releaseStall(person) {
  // Ownership matters. A person may finish at a sink long after their old
  // stall has been reassigned. Without this id check, that late cleanup could
  // incorrectly mark somebody else's occupied stall as available.
  const releasedId = person.assignedStallId;
  if (releaseOwnedResource(state.stalls, releasedId, person.id) && person.completedStall) {
    const approach = getStallDoorApproach(releasedId);
    if (approach) state.departureCues.push({ personId: person.id, at: state.simulationTime, queueKey: person.indoorQueueKey,
      area: { x: Math.round(approach.x / 96) * 96, y: Math.round(approach.y / 96) * 96 }, claimedBy: null });
    state.departureCues = state.departureCues.filter(cue => state.simulationTime - cue.at < 20_000);
  }
  person.waitingIgnoredFixtureKeys = (person.waitingIgnoredFixtureKeys ?? [])
    .filter(key => key !== fixtureKey("stall", releasedId));
  person.assignedStallId = null;
}

function releaseSink(person) {
  releaseOwnedResource(state.sinks, person.assignedSinkId, person.id);
  person.assignedSinkId = null;
}

function releaseFixtureAfterPersonClears(person, type) {
  const id = type === "stall" ? person.assignedStallId : person.assignedSinkId;
  if (id === null || !person.currentPosition) return;
  const fixtures = type === "stall" ? state.stalls : state.sinks;
  const fixture = fixtures.find((item) => item.id === id);
  if (!fixture) return;
  const dimensions = getFixtureDimensions(fixture, type);
  const point = person.currentPosition;
  const sinkPosition = type === "sink" ? getSinkUsePosition(id) : null;
  const stillOccupiesFixture = sinkPosition
    ? Math.hypot(point.x - sinkPosition.x, point.y - sinkPosition.y) < PERSON_SPACING
    : point.x >= fixture.x - PERSON_CLEARANCE && point.x <= fixture.x + dimensions.width + PERSON_CLEARANCE
      && point.y >= fixture.y - PERSON_CLEARANCE && point.y <= fixture.y + dimensions.height + PERSON_CLEARANCE;
  if (stillOccupiesFixture) return;
  if (type === "stall") releaseStall(person);
  else releaseSink(person);
}

function claimStallAfterEntry(person) {
  if (person.status !== "enteringStall") return;
  const stall = state.stalls.find((item) => item.id === person.assignedStallId);
  if (!stall || stall.occupiedBy !== null) return;
  const dimensions = getFixtureDimensions(stall, "stall");
  const point = person.currentPosition;
  if (point.x > stall.x && point.x < stall.x + dimensions.width
    && point.y > stall.y && point.y < stall.y + dimensions.height) stall.occupiedBy = person.id;
}

function renderPeople() {
  // People only appear on the floor plan while we are in Test mode.
  // Offstage/finished people remain in the data, not as hundreds of invisible
  // SVG nodes that still receive transforms and styles every frame.
  const visiblePeople = state.mode === "test" ? state.people.filter(person =>
    !terminalStatuses.has(person.status) && !person.currentPosition?.offstage) : [];
  const waitingPeople = state.people.filter((person) => person.status === "waiting");
  const waitingPositions = new Map(waitingPeople.map((person) => [
    person.id,
    person.currentPosition ?? getQueuePosition(person),
  ]));

  const people = peopleLayer
    .selectAll(".person")
    .data(visiblePeople, (person) => person.id)
    .join((enter) => {
      const group = enter.append("g").attr("class", "person");
      group.attr("role", "button").attr("tabindex", 0);
      group.append("circle").attr("class", "person-selection-ring").attr("r", 26);
      group.append("ellipse").attr("class", "person-shadow").attr("rx", 13).attr("ry", 4);
      group.append("ellipse")
        .attr("class", "person-hit-area")
        .attr("cy", -12)
        .attr("rx", PERSON_WIDTH / 2)
        .attr("ry", PERSON_LENGTH / 2 + 9);
      for (const side of ["left", "right"]) {
        group.append("path").attr("class", `person-leg person-leg-${side}`);
        group.append("ellipse").attr("class", `person-shoe person-shoe-${side}`).attr("rx", 3.8).attr("ry", 2.5);
      }
      const body = group.append("g").attr("class", "person-upper-body");
      for (const side of ["left", "right"]) {
        body.append("path").attr("class", `person-arm person-arm-${side}`);
        body.append("circle").attr("class", `person-hand person-hand-${side}`).attr("r", 2.1);
      }
      body.append("path").attr("class", "person-top");
      body.append("rect").attr("class", "person-neck").attr("x", -2.5).attr("y", -31).attr("width", 5).attr("height", 6).attr("rx", 2);
      body.append("circle").attr("class", "person-head").attr("cy", -35).attr("r", 6);
      body.append("path").attr("class", "person-hair");
      body.append("path").attr("class", "person-face");
      return group;
    });

  people.each(function (person) {
    const position = getPersonPosition(person, state.simulationTime, waitingPositions);
    const pose = peopleAnimator.poseFor(person, position, state.simulationTime);
    // Physics advances at 20 Hz; browser frames between those updates reuse
    // the same pose without rewriting every arm, leg, and face attribute.
    if (this.__personPose !== pose) {
      renderPersonPose(d3.select(this), person, pose);
      this.__personPose = pose;
    }
  });
  // Someone farther down the screen covers a figure behind them, rather than
  // the crowd's ID order deciding whose shoes are drawn on top of whose head.
  people.sort((a, b) => getPersonPosition(a, state.simulationTime, waitingPositions).y
    - getPersonPosition(b, state.simulationTime, waitingPositions).y);

  // We set positions on every animation frame. Unlike a decorative transition,
  // the movement progress now comes from the simulation's timestamps, so the
  // visual figure and the person's actual state can never drift apart.
  people
    .classed("is-followed", person => person.id === followedPersonId)
    .attr("aria-label", person => `Follow person ${person.id} and show line of sight`)
    .style("opacity", (person) => {
      const position = getPersonPosition(person, state.simulationTime, waitingPositions);
      return person.status === "done" || position?.offstage ? 0 : 1;
    })
    .attr("transform", (person) => {
      const position = getPersonPosition(person, state.simulationTime, waitingPositions);
      // Position is a point on the FLOOR under the shoes. Never rotate this
      // group: direction changes the pose, not which way gravity points.
      return `translate(${position.x} ${position.y})`;
    })
    .on("mouseenter", (event, person) => showPersonTooltip(event, person))
    .on("mousemove", (event, person) => showPersonTooltip(event, person))
    .on("mouseleave", hidePersonTooltip)
    .on("click", (event, person) => {
      event.stopPropagation();
      followPerson(person.id);
      renderFollowedPerson();
    })
    .on("keydown", (event, person) => {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();event.stopPropagation();
      followPerson(person.id);
      renderFollowedPerson();
    });
}

function renderPersonPose(figure, person, pose) {
  const colors = personPalette(person);
  const skin = ["#f2c6a0", "#a96f4c", "#6e4534", "#d99b70"][person.id % 4];
  const { direction, side, feet, bob, armSwing } = pose;
  const profile = Math.abs(direction.x);
  const shoulder = 11 - profile * 4;
  const hip = 7 - profile * 2;
  const lean = direction.x * 0.7;
  figure.attr("data-walk-frame", pose.frame).classed("is-walking", pose.walking);
  figure.select(".person-upper-body").attr("transform", `translate(${lean} ${bob})`);
  figure.select(".person-top").attr("fill", colors.top)
    .attr("d", `M ${-shoulder} -23 Q ${-shoulder} -27 -3 -27 L 3 -27 Q ${shoulder} -27 ${shoulder} -23 L ${hip} -13 Q 0 -11 ${-hip} -13 Z`);
  figure.selectAll(".person-head, .person-hand, .person-neck").attr("fill", skin);
  figure.select(".person-hair").attr("fill", ["#45342b", "#2b2929", "#78503a", "#c29a62"][person.id % 4])
    .attr("d", direction.y < -0.35
      ? "M -6 -35 a 6 6 0 1 1 12 0 a 6 6 0 1 1 -12 0"
      : "M -6 -35 Q -7 -42 0 -42 Q 7 -42 6 -35 L 4 -38 Q 0 -36 -4 -38 Z");
  figure.select(".person-face").attr("d", direction.y < -0.35 ? ""
    : profile > 0.65
      ? `M ${direction.x * 4} -35 l ${direction.x * 2} 2 l ${-direction.x * 1.5} 1`
      : `M ${-2 + direction.x * 2} -34 h 0.3 M ${2 + direction.x * 2} -34 h 0.3`);

  for (const [index, name] of ["left", "right"].entries()) {
    const sign = index === 0 ? -1 : 1;
    const foot = feet[index];
    const hipX = side.x * sign;
    const hipY = -13 + bob + side.y * sign * 0.3;
    const shoeY = foot.y - foot.lift - 1;
    const kneeX = hipX * 0.45 + foot.x * 0.55;
    const kneeY = (hipY + shoeY) / 2 - foot.lift * 0.4;
    figure.select(`.person-leg-${name}`).attr("stroke", colors.bottom)
      .attr("d", `M ${hipX} ${hipY} Q ${kneeX} ${kneeY} ${foot.x} ${shoeY}`);
    figure.select(`.person-shoe-${name}`).attr("cx", foot.x).attr("cy", shoeY);
    // Arms counter-swing against the legs; the torso stays upright.
    const swing = armSwing * sign;
    const handX = sign * (shoulder + 1) - direction.x * swing;
    const handY = -14 - direction.y * swing * 0.5;
    figure.select(`.person-arm-${name}`).attr("stroke", colors.top)
      .attr("d", `M ${sign * (shoulder - 1)} -23 Q ${handX + sign} -18 ${handX} ${handY}`);
    figure.select(`.person-hand-${name}`).attr("cx", handX).attr("cy", handY);
  }
}

function getPersonPosition(person, now, waitingPositions = null) {
  // Every moving state uses the path produced by A*. Keeping one generic
  // interpolation rule makes the displayed person and the simulation agree.
  if (movingStatuses.has(person.status)) {
    return person.currentPosition ?? pointAlongPath(person.movementPath, getMovementProgress(person, now));
  }

  if (person.status === "usingStall") {
    return getStallCenter(person.assignedStallId);
  }

  if (person.status === "waitingForSink") return person.currentPosition ?? person.moveTo ?? person.moveFrom;
  if (person.status === "usingSink") return getSinkUsePosition(person.assignedSinkId);
  if (person.status === "waitingInside") return person.currentPosition ?? person.lookoutPosition;

  if (person.status === "routeBlocked") return person.movementPath?.[0] ?? person.moveFrom ?? EXIT;

  if (person.status === "done") {
    return EXIT;
  }

  return waitingPositions?.get(person.id) ?? getQueuePosition(person);
}

function getQueuePosition(person, knownIndex = null) {
  // Every entrance owns a single-file line. People who qualify for several
  // rooms remain in the line chosen for them at the start of the experiment.
  const waiting = knownIndex === null
    ? state.people.filter((item) => item.status === "waiting" && item.queueDoorId === person.queueDoorId)
    : null;
  const index = knownIndex ?? waiting.findIndex((item) => item.id === person.id);
  return person.currentPosition ?? getArrivalLinePosition(index * getQueueLayout().spacing, person.queueDoorId);
}

function getQueueLayout() {
  return {
    spacing: QUEUE_SPACING,
  };
}

function initializeArrivalLine() {
  assignArrivalQueues();
  initializeServiceQueueGroups();
  const doors = getEntranceDoors();
  state.arrivalLinePaths = new Map(doors.map((door) => [door.id, createArrivalLinePath(door)]));
  state.arrivalLinePath = state.arrivalLinePaths.get(doors[0]?.id) ?? [];
  for (const door of doors) {
    const waiting = state.people.filter((person) => person.status === "waiting" && person.queueDoorId === door.id);
    waiting.forEach((person, index) => {
      person.lineDistance = index * getQueueLayout().spacing;
      person.currentPosition = { ...getArrivalLinePosition(person.lineDistance, door.id) };
      const ahead = getArrivalLinePosition(Math.max(0, person.lineDistance - 8), door.id);
      const behind = getArrivalLinePosition(person.lineDistance + 8, door.id);
      person.heading = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180 / Math.PI + 90;
    });
  }
}

function beginLineDeparture(person, position) {
  person.lineDeparturePosition = { x: position.x, y: position.y };
  person.lineGapReleased = false;
  person.lineDepartureDistance = person.lineDistance;
}

function advanceArrivalLine(frameMilliseconds) {
  if (!frameMilliseconds) return;
  const activeGaps = state.people.filter((person) => {
    if (!person.lineDeparturePosition || person.lineGapReleased || person.status === "waiting") return false;
    const position = person.currentPosition ?? person.lineDeparturePosition;
    // An entrant may walk a body-length sideways to yield, then need that
    // same space to return to the doorway. Keep their place open until their
    // body clears the entrance; otherwise the next arrival seals the return
    // path between the line and the shell. Wash-only departures retain the
    // ordinary distance rule because they may never enter the room.
    const entranceCleared = person.status !== "enteringRestroom"
      || (pointIsInsideRoom(position)
        && !state.doors.some(door => door.inTransitBy === person.id)
        && !(person.movementDoors ?? []).some(crossing => !crossing.complete));
    const clear = terminalStatuses.has(person.status) || (entranceCleared && Math.hypot(
      position.x - person.lineDeparturePosition.x,
      position.y - person.lineDeparturePosition.y,
    ) >= QUEUE_SPACING);
    if (clear) person.lineGapReleased = true;
    return !clear;
  });
  const crossingTraffic = state.people.filter(person => person.status !== "waiting"
    && !terminalStatuses.has(person.status) && person.status !== "usingStall"
    && person.currentPosition && !person.currentPosition.offstage).map(person => person.currentPosition);
  const queueIds = new Set(state.people.map((person) => person.queueDoorId).filter((id) => id !== null));
  for (const queueDoorId of queueIds) {
    const waiting = state.people.filter((person) => person.status === "waiting" && person.queueDoorId === queueDoorId);
    const lineItems = [
      ...waiting.map((person) => ({ person, order: person.id, isGap: false })),
      ...activeGaps.filter((person) => person.queueDoorId === queueDoorId)
        .map((person) => ({ person, order: person.id, isGap: true })),
    ].sort((a, b) => a.order - b.order);
    let distanceAhead = -getQueueLayout().spacing;
    lineItems.forEach((item, index) => {
      if (item.isGap) {
        distanceAhead = Math.max(distanceAhead + getQueueLayout().spacing, item.person.lineDepartureDistance);
        return;
      }
      const person = item.person;
      const targetDistance = Math.max(index * getQueueLayout().spacing, distanceAhead + getQueueLayout().spacing);
      const current = person.currentPosition;
      const maximumStep = PIXELS_PER_METRE * Math.min(0.9, person.walkingSpeed) * frameMilliseconds / 1000;
      const distance = Math.max(targetDistance, (person.lineDistance ?? targetDistance) - maximumStep);
      const next = getArrivalLinePosition(distance, queueDoorId);
      // Queue members follow their slots, not steering's squeeze penalty. They
      // do still stop for crossing traffic: immunity would hide a poor layout.
      const overlapsCrossing = !next.offstage && crossingTraffic.some(position =>
        current?.offstage ? Math.hypot(next.x - position.x, next.y - position.y) < PERSON_SPACING
          : movementWouldOverlap(current, next, [position], PERSON_SPACING));
      if (!overlapsCrossing) {
        person.lineDistance = distance;
        person.currentPosition = next;
      }
      person.velocity = current && !current.offstage && !person.currentPosition.offstage
        ? { x:(person.currentPosition.x-current.x)*1000/frameMilliseconds,
          y:(person.currentPosition.y-current.y)*1000/frameMilliseconds }
        : { x:0, y:0 };
      distanceAhead = person.lineDistance;
      if (current && !current.offstage && !person.currentPosition.offstage
        && Math.hypot(person.currentPosition.x - current.x, person.currentPosition.y - current.y) > 0.01) {
        person.heading = Math.atan2(person.currentPosition.y - current.y, person.currentPosition.x - current.x) * 180 / Math.PI + 90;
      }
    });
  }
}

function buildQueueSlots(zone, count, queueDoorId = null) {
  return Array.from({ length: count }, (_, index) => getArrivalLinePosition(index * getQueueLayout().spacing, queueDoorId));
}

function getArrivalLinePath(queueDoorId = null) {
  return state.arrivalLinePaths?.get(queueDoorId) ?? state.arrivalLinePath
    ?? [{ x: 144, y: 640 }, { x: 64, y: 640 }, { x: 64, y: 100 }];
}

function getArrivalLinePosition(distance, queueDoorId = null) {
  const path = getArrivalLinePath(queueDoorId);
  const length = pathLength(path);
  if (!path.length) return { x: -40 - distance, y: 640, offstage: true };
  if (distance > length) {
    const tail = path.at(-1);
    const queueDoor = state.doors.find((door) => door.id === queueDoorId);
    const side = queueDoor ? getExteriorDoorSide(queueDoor) : null;
    return side === "bottom"
      ? { x: tail.x, y: FLOOR.y + FLOOR.height + 40 + distance - length, offstage: true }
      : { x: FLOOR.x - 40 - (distance - length), y: tail.y, offstage: true };
  }
  return pointAlongPath(path, length ? distance / length : 0);
}

function createArrivalLinePath(door = null) {
  const solidFixtures = [...getNavigationFixtures(), { ...ROOM, type: "restroomBoundary", id: 0 }];
  const keepClear = state.sinks.map((sink) => {
      const point = getSinkUsePosition(sink.id);
      return { type: "sinkStandingSpace", id: sink.id, x: point.x - 32, y: point.y - 32, width: 64, height: 64 };
    });
  // Prefer a queue with room to use AND pass the sinks. If that cannot fit,
  // fall back to the real floor geometry; traffic there remains a real cost.
  for (const fixtures of [[...solidFixtures, ...keepClear], solidFixtures]) {
  // Give each entrance a physical line in its adjacent concourse. Candidate
  // points still avoid sink standing space when the layout leaves room.
  let anchor = { x: ROOM.x - QUEUE_SPACING, y: ROOM.y + ROOM.height + QUEUE_SPACING };
  let queueDirection = { x: -1, y: 0 };
  if (door) {
    // A queue parallel to the shell needs a walking lane between its bodies
    // and the wall. A 48px offset left only ~21px of center space there,
    // physically sealing late departures above the line. Keep a full body
    // plus wall clearance on that side whenever the concourse permits it.
    const outside = getDoorOutsidePoint(door, 64);
    const side = getExteriorDoorSide(door);
    if (side === "bottom") {
      const siblings = getEntranceDoors().filter((item) => getExteriorDoorSide(item) === "bottom")
        .sort((a, b) => getDoorCenter(a).x - getDoorCenter(b).x);
      const index = siblings.findIndex((item) => item.id === door.id);
      queueDirection = siblings.length > 2 && index > 0 && index < siblings.length - 1
        ? { x: 0, y: 1 }
        : { x: siblings.length === 1
          ? (getDoorCenter(door).x < ROOM.x + ROOM.width / 2 ? -1 : 1)
          : (index === siblings.length - 1 ? 1 : -1), y: 0 };
      anchor = queueDirection.y
        ? outside
        : { x: outside.x + queueDirection.x * 64, y: outside.y };
    } else {
      const siblings = getEntranceDoors().filter((item) => getExteriorDoorSide(item) === "left")
        .sort((a, b) => getDoorCenter(a).y - getDoorCenter(b).y);
      const index = siblings.findIndex((item) => item.id === door.id);
      queueDirection = siblings.length > 2 && index > 0 && index < siblings.length - 1
        ? { x: -1, y: 0 }
        : { x: 0, y: siblings.length === 1
          ? (getDoorCenter(door).y < ROOM.y + ROOM.height / 2 ? -1 : 1)
          : (index === siblings.length - 1 ? 1 : -1) };
      anchor = queueDirection.x
        ? outside
        : { x: outside.x, y: outside.y + queueDirection.y * 64 };
    }
  }
  const points = [];
  for (let y = FLOOR.y + 24; y < FLOOR.y + FLOOR.height - 16; y += 16) {
    for (let x = FLOOR.x + 24; x < FLOOR.x + FLOOR.width - 16; x += 16) {
      const point = { x, y };
      if (x >= ROOM.x && y < ROOM.y + ROOM.height) continue;
      if (!fixtures.some((fixture) => segmentIntersectsRectangle(point, point, fixture, PERSON_CLEARANCE))) points.push(point);
    }
  }
  // Keep the head away from the threshold so outgoing traffic has somewhere
  // to go. The rest of the line follows an actual route around all fixtures.
  const headCandidates = points.filter((point) => !state.doors.some((otherDoor) => {
    const minimum = otherDoor.id === door?.id ? 40 : 72;
    return Math.hypot(point.x - getDoorCenter(otherDoor).x, point.y - getDoorCenter(otherDoor).y) < minimum;
  }));
  headCandidates.sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y)
    - Math.hypot(b.x - anchor.x, b.y - anchor.y));
  const tailTarget = {
    x: queueDirection.x < 0 ? FLOOR.x + PERSON_CLEARANCE + 2
      : queueDirection.x > 0 ? FLOOR.x + FLOOR.width - PERSON_CLEARANCE - 2 : anchor.x,
    y: queueDirection.y < 0 ? FLOOR.y + PERSON_CLEARANCE + 2
      : queueDirection.y > 0 ? FLOOR.y + FLOOR.height - PERSON_CLEARANCE - 2 : anchor.y,
  };
  const queuesStraightOut = door && ((getExteriorDoorSide(door) === "bottom" && queueDirection.y > 0)
    || (getExteriorDoorSide(door) === "left" && queueDirection.x < 0));
  const minimumLineLength = queuesStraightOut ? 24 : QUEUE_SPACING * 2;
  const tails = points.filter((point) => Math.hypot(point.x - anchor.x, point.y - anchor.y) >= minimumLineLength)
    .sort((a, b) => Math.hypot(a.x - tailTarget.x, a.y - tailTarget.y)
    - Math.hypot(b.x - tailTarget.x, b.y - tailTarget.y));
  if (!tails.length) return [];
  for (const head of headCandidates.slice(0, 12)) {
    const route = findCorePath({ start: head, end: tails[0], fixtures, floor: FLOOR, gridSize: 8, clearance: PERSON_CLEARANCE });
    if (!route) continue;
    if (!arrivalLineBlocksPublicExit(route)) return route;
    // A line across a narrow end bay can join the basin bank to the site
    // boundary, sealing all egress. In that case queue outward from the same
    // head and keep overflow off-plan, instead of making walkers pass through
    // the line. This is physical floor capacity, not a smaller body size.
    const side = door && getExteriorDoorSide(door);
    const edge = side === "bottom"
      ? {x:head.x,y:FLOOR.y+FLOOR.height-PERSON_CLEARANCE-2}
      : {x:FLOOR.x+PERSON_CLEARANCE+2,y:head.y};
    const outward = findCorePath({start:head,end:edge,fixtures:solidFixtures,
      floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE});
    if (outward && !arrivalLineBlocksPublicExit(outward)) return outward;
  }
  }
  return [];
}

function arrivalLineBlocksPublicExit(path) {
  const length=pathLength(path);
  const pedestrians=[];
  for(let distance=0;distance<=length;distance+=QUEUE_SPACING) {
    const point=pointAlongPath(path,length ? distance/length : 0);
    pedestrians.push({id:`arrival-${distance}`,x:point.x,y:point.y,radius:PERSON_SPACING-0.001});
  }
  // Check actual service positions beside this line. A queue may slow their
  // departures; it must not remove every public exit from usable floor.
  const starts=state.sinks.map(sink=>getSinkUsePosition(sink.id))
    .filter(point=>!pointIsInsideRoom(point)
      && path.some((end,index)=>index && distanceToSegment(point,path[index-1],end)<PERSON_SPACING*6));
  return starts.some(start=>{
    const ordinary=findConcourseExitPath({gender:null},start);
    if (!ordinary) return false;
    const queued=findConcourseExitPath({gender:null},start,pedestrians);
    // A remote exit back along an entire single-file bank does not preserve
    // this bay's exit. Keep local egress available before growing the line.
    return !queued || pathLength(queued)>pathLength(ordinary)+PERSON_SPACING*4;
  });
}

function getStallCenter(stallId) {
  const stall = state.stalls.find((item) => item.id === stallId);
  if (!stall) return { x: ROOM.x + ROOM.width / 2, y: ROOM.y + ROOM.height / 2 };
  return fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT, STALL_WIDTH / 2, STALL_HEIGHT * 0.62);
}

function getStallDoorApproach(stallId) {
  const stall = state.stalls.find((item) => item.id === stallId);
  if (!stall) return null;
  return fixtureLocalPoint(
    stall,
    STALL_WIDTH,
    STALL_HEIGHT,
    STALL_WIDTH - STALL_DOOR_WIDTH / 2,
    STALL_HEIGHT + PERSON_CLEARANCE + 5,
  );
}

function createStallEntryRoute(person, start, stall) {
  const approach = getStallDoorApproach(stall.id);
  const center = getStallCenter(stall.id);
  if (!approach) return null;
  const toDoor = findWalkablePath(start, approach, [], person.gender, "inside");
  if (!toDoor) return null;
  const insideDoor = fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT,
    STALL_WIDTH - STALL_DOOR_WIDTH / 2, STALL_HEIGHT - PERSON_CLEARANCE - 4);
  const route = joinPathParts(toDoor, [insideDoor, center]);
  route.ignoredFixtureKeys = [fixtureKey("stall", stall.id)];
  return route;
}

function createRouteLeavingFixture(person, start, target, originIgnoredKeys, destinationIgnoredKeys = []) {
  const stallKey = originIgnoredKeys.find((key) => {
    if (!key.startsWith("stall:")) return false;
    const stall = state.stalls.find(item => fixtureKey("stall",item.id) === key);
    return stall && segmentIntersectsRectangle(start,start,{...stall,...getFixtureDimensions(stall,"stall")},PERSON_CLEARANCE);
  });
  // A sink waiter may be retargeted after physically clearing their stall.
  // Historical permissions must not send them back through its doorway,
  // especially once somebody else is using that stall.
  const currentOriginKeys = originIgnoredKeys.filter(key => !key.startsWith("stall:") || key === stallKey);
  let pathStart = start;
  let prefix = [start];
  if (stallKey) {
    const stallId = Number(stallKey.split(":")[1]);
    const approach = getStallDoorApproach(stallId);
    if (approach) {
      pathStart = approach;
      const stall = state.stalls.find((item) => item.id === stallId);
      const insideDoor = fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT,
        STALL_WIDTH - STALL_DOOR_WIDTH / 2, STALL_HEIGHT - PERSON_CLEARANCE - 4);
      const insideStall = segmentIntersectsRectangle(start,start,{...stall,...getFixtureDimensions(stall,"stall")});
      prefix = insideStall ? [start, insideDoor, approach] : [start, approach];
    }
  }
  let path;
  if (pointIsInsideRoom(pathStart) && !pointIsInsideRoom(target)) {
    // A concourse sink requires finding an exit first. Entry-only portals are
    // never used as shortcuts on the way out. Compare the WHOLE journey:
    // the closest exit may open into a concourse partition away from the sink.
    return createExitPath(person, start, currentOriginKeys, false, target);
  }
  path = findWalkablePath(pathStart, target, destinationIgnoredKeys, person.gender,
    pointIsInsideRoom(pathStart) ? "inside" : "concourse");
  if (!path) return null;
  const route = joinPathParts(prefix, path);
  route.ignoredFixtureKeys = [...currentOriginKeys, ...destinationIgnoredKeys];
  return route;
}

function getSinkCenter(sinkId) {
  const sink = state.sinks.find((item) => item.id === sinkId);
  if (!sink) return { x: RESTROOM_QUEUE_ZONE.x, y: RESTROOM_QUEUE_ZONE.y };
  return fixtureLocalPoint(sink, SINK_WIDTH, SINK_HEIGHT, SINK_WIDTH / 2, SINK_HEIGHT / 2);
}

function getSinkUsePosition(sinkId) {
  const sink = state.sinks.find((item) => item.id === sinkId);
  if (!sink) return null;
  // The basin is solid. A person's feet and collision body stand in front of
  // it, and rotation changes which side needs usable aisle space.
  return fixtureLocalPoint(sink, SINK_WIDTH, SINK_HEIGHT,
    SINK_WIDTH / 2, SINK_HEIGHT + PERSON_CLEARANCE + 5);
}

function stallHasPublicSightline(stallId) {
  const stall = state.stalls.find((item) => item.id === stallId);
  if (!stall) return false;
  const eye = fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT,
    STALL_WIDTH - STALL_DOOR_WIDTH / 2, STALL_HEIGHT - 6);
  const fixtures = getNavigationFixtures().filter((fixture) =>
    !(fixture.type === "stall" && fixture.id === stallId)).concat(getStallShell(stall));
  return getExteriorDoors().some((door) => {
    const outside = getDoorOutsidePoint(door, 32);
    return !fixtures.some((fixture) => segmentIntersectsRectangle(eye, outside, fixture));
  });
}

function fixtureLocalPoint(fixture, width, height, localX, localY) {
  const rotation = fixture.rotation ?? 0;
  if (rotation === 90) return { x: fixture.x + height - localY, y: fixture.y + localX };
  if (rotation === 180) return { x: fixture.x + width - localX, y: fixture.y + height - localY };
  if (rotation === 270) return { x: fixture.x + localY, y: fixture.y + width - localX };
  return { x: fixture.x + localX, y: fixture.y + localY };
}

// ---------------------------------------------------------------------------
// WALKING ROUTES
// ---------------------------------------------------------------------------

const movingStatuses = new Set([
  "enteringRestroom", "enteringStall", "movingToSink", "movingToSinkWait", "returningToQueue", "exploring", "exiting",
]);

function distanceToSegment(point, start, end) {
  const segmentX = end.x - start.x;
  const segmentY = end.y - start.y;
  const squaredLength = segmentX ** 2 + segmentY ** 2;
  if (!squaredLength) return Math.hypot(point.x - start.x, point.y - start.y);
  const progress = clamp(
    ((point.x - start.x) * segmentX + (point.y - start.y) * segmentY) / squaredLength,
    0,
    1,
  );
  return Math.hypot(point.x - (start.x + segmentX * progress), point.y - (start.y + segmentY * progress));
}

function findDoorsOnPath(path) {
  if (!path?.length) return [];
  return findPortalCrossings(path, state.doors).map((crossing) => {
    const side = getExteriorDoorSide(state.doors.find(door => door.id === crossing.doorId));
    // Classify EACH crossing, not the trip's endpoints. A trip to a sink can
    // include several portals; only its actual outward crossing gets priority.
    const insideSign = ["bottom", "right"].includes(side) ? -1 : 1;
    return { ...crossing, outbound: side ? crossing.fromSide === insideSign : false,
      complete: false, readyAt: null };
  });
}

function retainDoorInteractions(person, path) {
  const active = (person.movementDoors ?? []).filter(interaction =>
    state.doors.some(door => door.id === interaction.doorId && door.inTransitBy === person.id));
  const fresh = findDoorsOnPath(path);
  // A local detour must not make its owner open the same door a second time.
  return [...active, ...fresh.filter(crossing => !active.some(previous =>
    previous.doorId === crossing.doorId && previous.fromSide === crossing.fromSide))];
}

function movementRouteBarriers(path, person) {
  const allowed = new Set(findDoorsOnPath(path).map(crossing => crossing.doorId));
  return getExteriorDoors().filter(door => !allowed.has(door.id) && door.inTransitBy !== person.id
    && !segmentIntersectsRectangle(path[0],path[0],{...door,...getWallDimensions(door)},PERSON_CLEARANCE))
    .map(door => ({ ...door, ...getWallDimensions(door), type: "routeBoundary" }));
}

function isMovementPointWalkable(person, point, obstacles = person.movementObstacles ?? getNavigationFixtures(person.gender)) {
  if (point.x < FLOOR.x + PERSON_CLEARANCE || point.x > FLOOR.x + FLOOR.width - PERSON_CLEARANCE
    || point.y < FLOOR.y + PERSON_CLEARANCE || point.y > FLOOR.y + FLOOR.height - PERSON_CLEARANCE) return false;
  // Site access is a floor constraint, including callers that only test an
  // endpoint before checking their nearby obstacle subset.
  if (CLOSED_SITE_AREAS.some(area => segmentIntersectsRectangle(point, point, area, PERSON_CLEARANCE))) return false;
  if (person.status === "enteringStall") {
    const stall = state.stalls.find((item) => item.id === person.assignedStallId);
    if (stall && stall.occupiedBy !== null && stall.occupiedBy !== person.id
      && segmentIntersectsRectangle(point, point, { ...stall, ...getFixtureDimensions(stall, "stall") })) return false;
  }
  return !obstacles
    .some((fixture) => segmentIntersectsRectangle(point, point, fixture, PERSON_CLEARANCE));
}

function getStallShell(stall) {
  // These are the four real walls of the chosen stall, with a 2 ft opening
  // on its front edge. Ignoring an entire destination rectangle used to let
  // people enter through its back or side, especially after a steering turn.
  return [[0, 0, 64, 0], [0, 0, 0, 96], [64, 0, 64, 96], [0, 96, 32, 96]]
    .map(([x1, y1, x2, y2]) => {
      const a = fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT, x1, y1);
      const b = fixtureLocalPoint(stall, STALL_WIDTH, STALL_HEIGHT, x2, y2);
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
    });
}

function clearDoorTransit(person) {
  state.doors.forEach((door) => {
    if (door.inTransitBy === person.id) door.inTransitBy = null;
    if (door.occupiedBy === person.id) door.occupiedBy = null;
  });
  person.waitingDoorId = null;
}

function handleDoorForStep(person, current, desired, now, frameMilliseconds) {
  const previousYieldTarget = person.doorYieldTarget;
  person.doorYieldTarget = null;
  person.movementDoors.forEach((interaction) => {
    const door = state.doors.find((item) => item.id === interaction.doorId);
    if (!door || !interaction.complete || door.inTransitBy !== person.id) return;
    const doorway = getDoorCenter(door);
    const axis = door.orientation === "vertical" ? "x" : "y";
    // Clearance is a BODY RADIUS, not a whole queue spacing. Requiring 40 px
    // beyond a door deadlocked an otherwise usable 48 px sink-side aisle:
    // its users turned along the aisle before ever releasing the door.
    if ((current[axis] - doorway[axis]) * interaction.fromSide < -(PERSON_CLEARANCE + WALL_THICKNESS / 2)) {
      door.inTransitBy = null;
      door.lastClearedAt = now;
    }
  });

  const interaction = person.movementDoors.find((item) => !item.complete);
  if (!interaction) {
    person.waitingDoorId = null;
    return false;
  }
  const door = state.doors.find((item) => item.id === interaction.doorId);
  if (!door) {
    interaction.complete = true;
    return false;
  }
  const doorway = getDoorCenter(door);
  const doorDistance = Math.hypot(doorway.x-current.x, doorway.y-current.y);
  const approaching = person.waitingDoorId === door.id
    || doorDistance < PERSON_SPACING * 2;
  if (!approaching) return false;

  const outboundNearby = !interaction.outbound && state.people.some((other) =>
    other.id !== person.id && movingStatuses.has(other.status)
      && other.movementDoors?.some((item) => item.doorId === door.id && item.outbound && !item.complete)
      && Math.hypot(other.currentPosition.x - doorway.x, other.currentPosition.y - doorway.y) < PERSON_SPACING * 3);
  if ((door.inTransitBy && door.inTransitBy !== person.id)
    || (outboundNearby && door.inTransitBy !== person.id)) {
    person.waitingDoorId = door.id;
    // Stay in the chosen waiting spot until the crossing clears. Re-evaluating
    // the approach radius on every step used to produce an endless in/out jiggle.
    const sidewaysAxis = door.orientation === "vertical" ? "y" : "x";
    const usefulYield = previousYieldTarget
      && Math.abs(previousYieldTarget[sidewaysAxis]-doorway[sidewaysAxis]) >= PERSON_SPACING;
    // Even a same-direction follower must clear the approach if standing
    // beside its owner. Simply stopping there can block the owner's only
    // body-width path around the jamb.
    person.doorYieldTarget = usefulYield ? previousYieldTarget : getDoorYieldPosition(person, door, interaction);
    person.blockedMilliseconds += frameMilliseconds;
    return true;
  }
  // Opening a door from behind an aisle corner (or far back in its line)
  // must not lock everybody closer out while the owner is still approaching.
  if (door.inTransitBy !== person.id && (doorDistance > PERSON_SPACING * 1.5
    || !movementSegmentIsWalkable(person,current,doorway))) return false;
  // Door service is ordered by physical proximity, not array iteration order
  // or the percentage of an unrelated whole-room route. Otherwise somebody
  // farther back can own the door while a stopped visitor blocks their way.
  const nearer = !door.inTransitBy && state.people.some(other => other.id !== person.id
    && movingStatuses.has(other.status) && other.currentPosition
    && other.movementDoors?.some(item => item.doorId === door.id && !item.complete
      && (item.outbound || !interaction.outbound))
    && movementSegmentIsWalkable(other,other.currentPosition,doorway)
    && Math.hypot(other.currentPosition.x-doorway.x,other.currentPosition.y-doorway.y) < doorDistance - 1);
  if (nearer) {
    person.waitingDoorId = door.id;
    person.doorYieldTarget = null;
    person.blockedMilliseconds += frameMilliseconds;
    return true;
  }
  if (interaction.readyAt === null) {
    const serviceStartsAt = Math.max(now, door.availableAt ?? 0);
    const heldForNextPerson = (door.openUntil ?? 0) > serviceStartsAt;
    const delay = door.kind === "opening" ? 0
      : getDoorPassDelay(heldForNextPerson, DOOR_OPEN_DELAY, DOOR_HOLD_DELAY);
    interaction.readyAt = serviceStartsAt + delay;
    door.availableAt = interaction.readyAt;
    door.lastPassAt = interaction.readyAt;
    door.openUntil = Math.max(door.openUntil ?? 0, interaction.readyAt + DOOR_HOLD_WINDOW);
    door.occupiedBy = person.id;
    // Reserve the crossing while opening, not only after the timer expires.
    // Otherwise several people can all schedule themselves as its next owner.
    if (door.kind !== "opening") door.inTransitBy = person.id;
  }
  if (now < interaction.readyAt) {
    person.waitingDoorId = door.id;
    person.blockedMilliseconds += frameMilliseconds;
    return true;
  }

  interaction.complete = true;
  person.waitingDoorId = null;
  if (door.kind !== "opening") door.inTransitBy = person.id;
  if (door.occupiedBy === person.id) door.occupiedBy = null;
  return false;
}

function getDoorYieldPosition(person, door, interaction) {
  const center = getDoorCenter(door);
  const vertical = door.orientation === "vertical";
  const normal = vertical ? "x" : "y";
  if (Math.abs(person.currentPosition[normal]-center[normal]) < PERSON_SPACING+4) {
    // First back straight out of the jamb, THEN step sideways. Asking for one
    // diagonal step from inside a doorway to a side waiting spot cuts through
    // its wall and used to leave the yielding person parked in the opening.
    for (const depth of [PERSON_SPACING+8, PERSON_SPACING+4, PERSON_CLEARANCE+WALL_THICKNESS/2+2]) {
      if (depth <= Math.abs(person.currentPosition[normal]-center[normal])+0.75) continue;
      const retreat = { ...person.currentPosition,
        [normal]: center[normal]+interaction.fromSide*depth };
      if (movementSegmentIsWalkable(person,person.currentPosition,retreat)) return retreat;
    }
  }
  const owner = state.people.find(other => other.id === door.inTransitBy && other.id !== person.id);
  const availableDepth = Math.abs(person.currentPosition[normal]-center[normal]);
  // A basin bank can leave a usable landing aisle but no room to back away
  // 64px from the shell. Step sideways along that existing aisle instead of
  // waiting in the one place that prevents the door owner from clearing it.
  const depths = availableDepth >= PERSON_CLEARANCE+WALL_THICKNESS/2+1 ? [64,availableDepth] : [64];
  const choices = depths.flatMap(depth => [48, 88].flatMap(offset => [-1, 1].map((side) => ({
    x: center.x + (vertical ? interaction.fromSide * depth : side * offset),
    y: center.y + (vertical ? side * offset : interaction.fromSide * depth),
  })))).filter((point) => movementSegmentIsWalkable(person, person.currentPosition, point)
    && (!owner || !movementWouldOverlap(person.currentPosition,point,[owner.currentPosition],PERSON_SPACING))
    && !state.people.some(other => other.id !== person.id && !terminalStatuses.has(other.status)
      && [other.currentPosition, other.doorYieldTarget].filter(Boolean).some(position =>
        Math.hypot(point.x - position.x, point.y - position.y) < PERSON_SPACING + 4)));
  const exteriorSide = getExteriorDoorSide(door);
  const arrivalHead = state.arrivalLinePaths.get(door.id)?.[0];
  const sideways = vertical ? "y" : "x";
  const headOffset = arrivalHead ? arrivalHead[sideways] - center[sideways] : 0;
  const outsideArrival = !interaction.outbound && !pointIsInsideRoom(person.currentPosition)
    && ["left", "bottom"].includes(exteriorSide);
  // A nearby empty pixel behind the arrival line is a poor waiting place:
  // the line can seal the narrow strip between itself and the shell. Prefer
  // the free side of that entrance, while retaining all wall/body checks and
  // accepting the other side when it is the only physically valid choice.
  const queueSide = outsideArrival && Math.abs(headOffset) >= PERSON_SPACING
    ? Math.sign(headOffset) : 0;
  const yieldCost = point => Math.hypot(point.x-person.currentPosition.x, point.y-person.currentPosition.y)
    + (queueSide && Math.sign(point[sideways]-center[sideways]) === queueSide ? QUEUE_SPACING * 3 : 0);
  choices.sort((a, b) => yieldCost(a) - yieldCost(b));
  return choices[0] ?? person.currentPosition;
}

function advanceReachedWaypoints(person) {
  while (person.movementWaypointIndex < person.movementPath.length) {
    const index = person.movementWaypointIndex;
    const waypoint = person.movementPath[index];
    const isFinalDestination = index === person.movementPath.length - 1;
    // A* corners guide the route; they are not real-world marks everyone must
    // step on. Giving intermediate corners a one-grid-cell capture radius
    // lets pedestrians round them naturally instead of deadlocking around a
    // shared invisible pixel. Actual destinations remain precise.
    // Bodies do not need sub-pixel precision to have arrived. A tiny physical
    // tolerance prevents a neighboring sink user from holding someone 1–2 px
    // short of a valid basin or stall doorway forever.
    const captureDistance = isFinalDestination ? 3 : PATH_GRID_SIZE * 1.1;
    const distance = Math.hypot(
      waypoint.x - person.currentPosition.x,
      waypoint.y - person.currentPosition.y,
    );
    if (distance >= captureDistance) break;
    const nextWaypoint = person.movementPath[index + 1];
    if (!isFinalDestination && distance >= 0.75
      && !movementSegmentIsWalkable(person, person.currentPosition, nextWaypoint)) break;
    if (!isFinalDestination && person.movementTrafficCircles?.some(circle =>
      distanceToSegment(circle,person.currentPosition,nextWaypoint) < circle.radius)) break;
    if (isFinalDestination && state.people.some(other => other.id !== person.id
      && !terminalStatuses.has(other.status) && other.status !== "usingStall"
      && other.currentPosition && !other.currentPosition.offstage
      && movementWouldOverlap(person.currentPosition,waypoint,[other.currentPosition],PERSON_SPACING))) break;
    if (isFinalDestination) person.currentPosition = { ...waypoint };
    person.movementDistance = person.movementWaypointDistances[index];
    person.movementWaypointIndex += 1;
  }
}

function movementSegmentIsWalkable(person, start, end, obstacles = person.movementObstacles ?? getNavigationFixtures(person.gender)) {
  return isMovementPointWalkable(person, end, [])
    && segmentAllowsDirection(start, end, state.directedPortals ?? createDirectedPortals())
    && !obstacles
      .some((fixture) => segmentIntersectsRectangle(start, end, fixture, PERSON_CLEARANCE));
}

function advanceFreeMovement(now, frameMilliseconds) {
  if (!frameMilliseconds) return;
  const movementPriority = (person) => {
    // A person who has already been admitted through a door owns its narrow
    // crossing until they clear it. Processing that person first prevents a
    // ring of waiting people from repeatedly occupying the space they need.
    if (state.doors.some((door) => door.inTransitBy === person.id)) return 3;
    if (person.status === "exiting" || person.movementDoors?.some((item) => item.outbound && !item.complete)) return 2;
    if (person.waitingDoorId) return 0;
    return 1;
  };
  const movers = state.people
    .filter((person) => movingStatuses.has(person.status))
    .sort((a, b) => movementPriority(b) - movementPriority(a)
      || getMovementProgress(b) - getMovementProgress(a));
  const substepCount = Math.max(1, Math.ceil(frameMilliseconds / 80));
  const substepMilliseconds = frameMilliseconds / substepCount;

  for (let substep = 0; substep < substepCount; substep += 1) {
    const substepNow = now - frameMilliseconds + (substep + 1) * substepMilliseconds;
    const occupied = createSpatialIndex(state.people
      .filter((person) => !terminalStatuses.has(person.status)
        && person.status !== "usingStall"
        && person.currentPosition && !person.currentPosition.offstage)
      .map((person) => ({
        id: person.id,
        position: person.currentPosition,
        waitingDoorId: person.waitingDoorId,
        person,
      })));

    movers.forEach((person) => {
      if (!movingStatuses.has(person.status) || Number.isFinite(person.movementEndsAt)) return;
      const current = person.currentPosition;
      if (!current || !person.movementPath?.length) return;
      if (!person.trafficYield) repairMovementRoute(person, substepNow);
      occupied.remove(person.id);
      let maximumStep = (PIXELS_PER_METRE * person.walkingSpeed * substepMilliseconds) / 1000;
      if (["returningToQueue", "movingToSinkWait"].includes(person.status)) maximumStep *= 0.65;
      if (person.status === "exploring" && !person.purposefulSearch) maximumStep *= 0.72;
      if (!person.trafficYield) advanceReachedWaypoints(person);
      if (person.movementWaypointIndex >= person.movementPath.length) {
        person.movementEndsAt = substepNow;
        person.velocity = { x:0, y:0 };
        clearDoorTransit(person);
        occupied.update({ id: person.id, position: person.currentPosition, person });
        return;
      }
      let desired = person.movementPath[person.movementWaypointIndex];

      // Short-horizon steering can get caught between several people even
      // when a clear aisle goes around them. Occasionally plan that detour
      // explicitly, rather than repeatedly attempting the same local step.
      if (!person.trafficYield && tryTrafficDetour(person, substepNow)) desired = person.movementPath[person.movementWaypointIndex];

      const yielding = handleDoorForStep(person, current, desired, substepNow, substepMilliseconds);
      if (yielding && !person.doorYieldTarget) {
        person.velocity = { x:0, y:0 };
        if (person.status === "exiting") person.exitDelayMilliseconds += substepMilliseconds;
        occupied.update({ id: person.id, position: current, person });
        return;
      }
      if (yielding) { desired = person.doorYieldTarget; maximumStep *= 0.35; }
      const cooperation = getTrafficCooperation(person, substepNow);
      if (cooperation?.holding) {
        person.velocity = { x:0, y:0 };
        person.blockedMilliseconds += substepMilliseconds;
        occupied.update({ id:person.id,position:current,person });
        return;
      }
      if (cooperation) desired = cooperation.target;
      const nearbyDistance = PERSON_SPACING * 3 + PIXELS_PER_METRE * 2.2 * 1.35;
      const nearbyObstacles = person.movementObstacles.filter((fixture) =>
        current.x >= fixture.x - nearbyDistance && current.x <= fixture.x + fixture.width + nearbyDistance
          && current.y >= fixture.y - nearbyDistance && current.y <= fixture.y + fixture.height + nearbyDistance);
      // All nearby bodies remain solid. Physical partitions hide movement
      // from anticipation, while access-only barriers do not hide a person
      // legitimately crossing that doorway on their own journey.
      const nearbyBodies = occupied.nearby(current, nearbyDistance);
      const sightObstacles = nearbyObstacles.filter(fixture =>
        fixture.type !== "routeBoundary" && fixture.type !== "closedDoor");
      const neighbors = nearbyBodies
        .filter(other => hasLineOfSight(current, other.position, sightObstacles));
      const stalledFor = substepNow - (person.watchdog?.since ?? substepNow);
      const step = chooseSteeringStep({
        current,
        target: desired,
        maximumStep,
        occupiedPositions: nearbyBodies.map(other => other.position),
        neighbors: neighbors.map(other => ({ id:other.id, position:other.position,
          velocity: movingStatuses.has(other.person.status) || other.person.status === "waiting"
            ? other.person.velocity ?? { x:0, y:0 } : { x:0, y:0 } })),
        timeStep: substepMilliseconds / 1000,
        previousVelocity: person.velocity,
        spacing: PERSON_SPACING,
        sidePreference: person.preferredSide,
        previousDirection: Number.isFinite(person.heading) ? {
          x: Math.cos((person.heading - 90) * Math.PI / 180),
          y: Math.sin((person.heading - 90) * Math.PI / 180),
        } : null,
        allowRetreat: Boolean(yielding || cooperation?.retreating) || (stalledFor > 1500
          && neighbors.some(other => trafficNeedsToPass(person, other.person))),
        isWalkable: (point) => movementSegmentIsWalkable(person, current, point, nearbyObstacles),
      });
      if (step.blocked) {
        person.velocity = { x:0, y:0 };
        person.blockedMilliseconds += substepMilliseconds;
        if (neighbors.some(other => Math.hypot(other.position.x-current.x,other.position.y-current.y)
          < PERSON_SPACING+8)) person.squeezingMilliseconds += substepMilliseconds;
        if (person.status === "exiting") person.exitDelayMilliseconds += substepMilliseconds;
        occupied.update({ id: person.id, position: current, person });
        return;
      }

      const movementX = step.position.x - current.x;
      const movementY = step.position.y - current.y;
      const moved = Math.hypot(movementX, movementY);
      person.currentPosition = step.position;
      person.velocity = { x:movementX*1000/substepMilliseconds, y:movementY*1000/substepMilliseconds };
      if (step.speedFactor < 0.9 && neighbors.length) {
        person.blockedMilliseconds += substepMilliseconds * (1 - step.speedFactor);
        if (step.speedFactor < 0.65 && neighbors.some(other =>
          Math.hypot(other.position.x-current.x,other.position.y-current.y) < PERSON_SPACING+8)) {
          person.squeezingMilliseconds += substepMilliseconds;
        }
        if (person.status === "exiting") person.exitDelayMilliseconds += substepMilliseconds * (1 - step.speedFactor);
      }
      claimStallAfterEntry(person);
      if (moved > 0.25) person.heading = Math.atan2(movementY, movementX) * 180 / Math.PI + 90;
      if (["waitingForSink", "movingToSinkWait", "movingToSink", "exiting"].includes(person.status)) {
        releaseFixtureAfterPersonClears(person, "stall");
      }
      if (person.status === "exiting") releaseFixtureAfterPersonClears(person, "sink");

      if (!yielding && !cooperation) advanceReachedWaypoints(person);
      if (person.movementWaypointIndex >= person.movementPath.length) {
        person.movementEndsAt = substepNow;
        clearDoorTransit(person);
      } else {
        const nextWaypoint = person.movementPath[person.movementWaypointIndex];
        // The progress bar is approximate while a person rounds a corner; it
        // is independent from the collision-safe waypoint completion above.
        const desiredForProjection = nextWaypoint;
        const segmentStartIndex = Math.max(0, person.movementWaypointIndex - 1);
        const segmentStart = person.movementPath[segmentStartIndex];
        const segmentX = desiredForProjection.x - segmentStart.x;
        const segmentY = desiredForProjection.y - segmentStart.y;
        const segmentSquared = segmentX ** 2 + segmentY ** 2 || 1;
        const projection = clamp(
          ((person.currentPosition.x - segmentStart.x) * segmentX
            + (person.currentPosition.y - segmentStart.y) * segmentY) / segmentSquared,
          0,
          1,
        );
        const segmentLength = Math.sqrt(segmentSquared);
        person.movementDistance = person.movementWaypointDistances[segmentStartIndex] + segmentLength * projection;
      }
      occupied.update({ id: person.id, position: person.currentPosition, person });
    });
  }
}

function isNarrowPassage(person, current, target, obstacles) {
  const length = Math.hypot(target.x - current.x, target.y - current.y);
  if (length < 1) return false;
  const sideways = { x: -(target.y - current.y) / length, y: (target.x - current.x) / length };
  // Look a body-length into the approach as well as at our feet. A person at
  // the mouth of a narrow aisle must be able to yield/squeeze there, rather
  // than form an immovable wall just outside the aisle's narrowest pixel.
  return [0, Math.min(length, PERSON_SPACING * 1.5)].some(distance => {
    const point = { x: current.x + (target.x-current.x) / length * distance,
      y: current.y + (target.y-current.y) / length * distance };
    return movementSegmentIsWalkable(person, current, point, obstacles)
      && [-1, 1].every(sign => !movementSegmentIsWalkable(person, point, {
        x: point.x + sideways.x * sign * (PERSON_SPACING + 6),
        y: point.y + sideways.y * sign * (PERSON_SPACING + 6),
      }, obstacles));
  });
}

function trafficNeedsToPass(person, other) {
  if (!other || !movingStatuses.has(other.status)) return true;
  const a = person.movementPath?.[person.movementWaypointIndex];
  const b = other.movementPath?.[other.movementWaypointIndex];
  if (!a || !b) return false;
  // Same-direction traffic follows its leader instead of walking through it.
  const ax = a.x - person.currentPosition.x, ay = a.y - person.currentPosition.y;
  const bx = b.x - other.currentPosition.x, by = b.y - other.currentPosition.y;
  return ax * bx + ay * by <= 0;
}

// A one-person aisle needs cooperation as well as collision avoidance. Two
// people cannot solve a head-on encounter by each selecting a different angle
// when the walls leave no room for passing. The lower-priority stream backs
// into a real, reachable bay and waits there while the other stream passes.
// This changes only the temporary walking target, never service queue order.
function getTrafficCooperation(person, now) {
  const current = person.currentPosition;
  if (!current || !movingStatuses.has(person.status)) {
    person.trafficYield = null;
    return null;
  }
  let yielding = person.trafficYield;
  if (yielding && yielding.originalPath !== person.movementPath) {
    person.trafficYield = null;
    yielding = null;
  }
  if (yielding) {
    const owner = state.people.find(other => other.id === yielding.forPersonId);
    const ownerPosition = owner?.currentPosition;
    const ownerPassed = ownerPosition && ((ownerPosition.x-current.x)*yielding.direction.x
      + (ownerPosition.y-current.y)*yielding.direction.y) < -PERSON_SPACING * 1.5;
    const ownerTurnedOut = yielding.inline && ownerPosition
      && Math.abs((ownerPosition.x-current.x)*yielding.direction.y
        - (ownerPosition.y-current.y)*yielding.direction.x) > PERSON_SPACING*1.5
      && Math.hypot(ownerPosition.x-current.x,ownerPosition.y-current.y) > PERSON_SPACING*2;
    const ownerFinished = !owner || terminalStatuses.has(owner.status)
      || (!movingStatuses.has(owner.status) && ownerPosition
        && Math.hypot(ownerPosition.x-current.x, ownerPosition.y-current.y) > PERSON_SPACING * 2);
    if (ownerPassed || ownerTurnedOut || ownerFinished) {
      // The bay may be around a corner from the old waypoint. Rejoin through
      // the same physical navigation rules instead of aiming through its wall.
      const route = findCorePath({ start:current, end:person.moveTo,
        fixtures:person.movementObstacles, floor:FLOOR, gridSize:8,
        clearance:PERSON_CLEARANCE, directedPortals:state.directedPortals,
        maximumSearchNodes:4000 });
      if (route) {
        route.ignoredFixtureKeys = [...person.movementIgnoredFixtureKeys];
        person.trafficYield = null;
        startMovement(person, route, now);
        return { target:route[Math.min(1, route.length-1)], holding:false, retreating:false };
      }
    }
    while (yielding.index < yielding.path.length
      && Math.hypot(yielding.path[yielding.index].x-current.x,
        yielding.path[yielding.index].y-current.y) < 3) yielding.index += 1;
    return yielding.index < yielding.path.length
      ? { target:yielding.path[yielding.index], holding:false, retreating:true }
      : { target:current, holding:true, retreating:true };
  }
  if (now < (person.nextTrafficCooperationAt ?? 0)) return null;
  person.nextTrafficCooperationAt = now + 600;
  const direction = getTrafficWalkingDirection(person);
  if (!direction) return null;
  const obstacles = person.movementObstacles;
  // Access restrictions belong to this route, not to eyesight. Another
  // visitor may legitimately be crossing a doorway that this journey cannot
  // use; they still need to be seen when deciding who should make room.
  const sightObstacles=obstacles.filter(fixture=>fixture.type !== "routeBoundary" && fixture.type !== "closedDoor");
  const opponents = state.people.filter(other => other.id !== person.id
    && movingStatuses.has(other.status) && other.currentPosition && !other.currentPosition.offstage
    && Math.hypot(other.currentPosition.x-current.x, other.currentPosition.y-current.y) < PERSON_SPACING * 7
    && hasLineOfSight(current, other.currentPosition, sightObstacles))
    .filter(other => {
      const otherDirection = getTrafficWalkingDirection(other);
      if (!otherDirection || direction.x*otherDirection.x + direction.y*otherDirection.y > -0.25) return false;
      const dx = other.currentPosition.x-current.x, dy = other.currentPosition.y-current.y;
      // At a doorway the next waypoint can turn sharply into the room. A
      // neighboring body still needs passing room even when its projection
      // onto that diagonal is less than half a body width.
      return dx*direction.x+dy*direction.y > 0
        && Math.abs(dx*direction.y-dy*direction.x) < PERSON_SPACING * 1.5;
    });
  if (!opponents.length) return null;
  const desired = person.movementPath?.[person.movementWaypointIndex];
  if (!desired || (!isNarrowPassage(person,current,desired,obstacles)
    && !opponents.some(other => {
      const target=other.movementPath?.[other.movementWaypointIndex];
      return target && isNarrowPassage(other,other.currentPosition,target,
        other.movementObstacles ?? getNavigationFixtures(other.gender));
    }))) return null;
  opponents.sort((a,b) => compareTrafficPriority(a,b));
  const obstruction = opponents[0];
  // A retreating leader asks its followers to clear the same aisle. They
  // inherit its passing visitor rather than creating a cyclic yielding chain.
  let owner = obstruction;
  const yieldingChain = new Set([person.id]);
  while (owner.trafficYield) {
    if (yieldingChain.has(owner.id)) return null;
    yieldingChain.add(owner.id);
    const next = state.people.find(other => other.id === owner.trafficYield.forPersonId);
    if (!next || yieldingChain.has(next.id)) return null;
    owner = next;
  }
  if (owner.id === person.id || compareTrafficPriority(person,owner) <= 0) return null;
  const refuge = findTrafficYieldRefuge(person, owner, direction);
  if (!refuge) return null;
  person.trafficYield = { forPersonId:owner.id, direction, path:refuge, index:1,
    originalPath:person.movementPath, startedAt:now, inline:Boolean(refuge.trafficInlineYield) };
  return { target:refuge[1], holding:false, retreating:true };
}

function getTrafficWalkingDirection(person) {
  const target = person.trafficYield?.path[person.trafficYield.index]
    ?? person.movementPath?.[person.movementWaypointIndex];
  const position = person.currentPosition;
  if (!target || !position) return null;
  const length = Math.hypot(target.x-position.x,target.y-position.y);
  return length > 1 ? { x:(target.x-position.x)/length, y:(target.y-position.y)/length } : null;
}

function compareTrafficPriority(a,b) {
  const priority = person => state.doors.some(door => {
    if (door.inTransitBy !== person.id || !person.currentPosition) return false;
    const center=getDoorCenter(door);
    const normal=door.orientation === "vertical" ? "x" : "y";
    const along=normal === "x" ? "y" : "x";
    // Preserve an admitted crossing near its threshold. A stale lease far
    // along the aisle must not grant priority over every other visitor.
    return Math.abs(person.currentPosition[normal]-center[normal]) <= PERSON_SPACING+8
      && Math.abs(person.currentPosition[along]-center[along]) <= (door.length ?? DOOR_LENGTH)/2;
  }) ? 3
    : person.status === "exiting" || person.movementDoors?.some(door => door.outbound && !door.complete) ? 2 : 1;
  return priority(b)-priority(a) || (a.movementStartedAt ?? 0)-(b.movementStartedAt ?? 0) || a.id-b.id;
}

function findTrafficYieldRefuge(person, owner, direction) {
  const start = person.currentPosition;
  const sideways = { x:-direction.y, y:direction.x };
  const bodies = state.people.filter(other => other.id !== person.id
    && !terminalStatuses.has(other.status) && other.status !== "usingStall"
    && other.currentPosition && !other.currentPosition.offstage);
  const bodyClear = point => bodies.every(other =>
    Math.hypot(point.x-other.currentPosition.x,point.y-other.currentPosition.y)
      >= (other.id === owner.id ? PERSON_SPACING+3 : PERSON_SPACING*2+8)
    && (!other.trafficYield || Math.hypot(point.x-other.trafficYield.path.at(-1).x,
      point.y-other.trafficYield.path.at(-1).y) >= PERSON_SPACING*2+8));
  const candidates = [];
  const ownerDirection=getTrafficWalkingDirection(owner);
  const turningOut=ownerDirection && direction.x*ownerDirection.x+direction.y*ownerDirection.y > -0.8;
  // A bay is off the aisle's centerline. Stopping directly behind ourselves
  // merely moves the head-on blockage to the next pixel of the same aisle.
  for (const back of [0,32,64,96,144,192,256,352,448,576]) {
    for (const side of turningOut && back>0 && back<=96 ? [0,-96,-64,-40,40,64,96] : [-96,-64,-40,40,64,96]) {
      const point = { x:start.x-direction.x*back+sideways.x*side,
        y:start.y-direction.y*back+sideways.y*side };
      if (!isMovementPointWalkable(person,point) || !bodyClear(point)) continue;
      // The refuge must have actual passing room, not be a second narrow
      // corridor parallel to the first one on the other side of a partition.
      if (side !== 0 && ![-1,1].some(sign => movementSegmentIsWalkable(person,point,{
        x:point.x+sideways.x*PERSON_SPACING*sign,
        y:point.y+sideways.y*PERSON_SPACING*sign }))) continue;
      candidates.push({point,cost:back+Math.abs(side)*1.5,inline:side === 0});
    }
  }
  candidates.sort((a,b)=>a.cost-b.cost);
  // Followers moving in our original direction must be able to back out too.
  // They remain solid during each step; omitting them from this temporary
  // route search lets the yielding request propagate along the small convoy.
  const pedestrians = bodies.filter(other => {
    const heading = getTrafficWalkingDirection(other);
    return other.id === owner.id || !heading
      || heading.x*direction.x+heading.y*direction.y < 0.25;
  }).map(other => ({ id:other.id, x:other.currentPosition.x, y:other.currentPosition.y,
    radius:Math.min(PERSON_SPACING,Math.hypot(other.currentPosition.x-start.x,
      other.currentPosition.y-start.y))-0.001 }));
  for (const {point,inline} of candidates.slice(0,24)) {
    const route = findCorePath({ start,end:point,fixtures:person.movementObstacles,pedestrians,
      floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,directedPortals:state.directedPortals,
      maximumSearchNodes:3000 });
    if (route && pathLength(route) <= 700 && trafficRefugeLeavesPassingRoute(person,owner,point,bodies)) {
      route.trafficInlineYield=inline;
      return route;
    }
  }
  return null;
}

function trafficRefugeLeavesPassingRoute(person,owner,refuge,bodies) {
  if (!owner.moveTo) return false;
  const obstacles=owner.movementObstacles ?? getNavigationFixtures(owner.gender);
  const stationary=bodies.filter(other => other.id !== owner.id
    && (!movingStatuses.has(other.status) || Number.isFinite(other.movementEndsAt)))
    .map(other => ({id:other.id,x:other.currentPosition.x,y:other.currentPosition.y,radius:PERSON_SPACING-0.001}));
  const pedestrians=[...stationary,{id:person.id,x:refuge.x,y:refuge.y,radius:PERSON_SPACING+3}];
  const clearTarget=target => pedestrians.every(body => Math.hypot(target.x-body.x,target.y-body.y)>=body.radius);
  const targets=[owner.moveTo];
  // A queue may advance into the exact boundary pixel chosen earlier for an
  // exit. Passing feasibility concerns reaching the public edge, not that old
  // pixel. The ordinary route repair can select a nearby free edge afterward.
  if (owner.status === "exiting") {
    const bottom=FLOOR.y+FLOOR.height-PERSON_CLEARANCE-2;
    const left=FLOOR.x+PERSON_CLEARANCE+2;
    for (const offset of [-64,64,-128,128]) targets.push({
      x:clamp(owner.moveTo.x+offset,left,FLOOR.x+FLOOR.width-PERSON_CLEARANCE-2),y:bottom });
    targets.push({x:left,y:clamp(owner.currentPosition.y,FLOOR.y+PERSON_CLEARANCE+2,bottom)});
  }
  return targets.filter(clearTarget).some(end => findCorePath({start:owner.currentPosition,end,
    fixtures:obstacles,pedestrians,floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,
    directedPortals:state.directedPortals,maximumSearchNodes:4000}));
}

function singleFileTrafficWouldConflict(person, route) {
  return Boolean(getSingleFileTrafficBlocker(person,route));
}

function getSingleFileTrafficBlocker(person, route) {
  if (!route || route.length < 2) return null;
  // Admission concerns the proposed journey, which can use a different door
  // from the person's previous journey. Its temporary route barriers must not
  // make that new geometry appear artificially narrow.
  const obstacles = getNavigationFixtures(person.gender);
  const samples = trafficNarrowRouteSamples(person,route,obstacles);
  if (!samples.length) return null;
  return state.people.find(other => {
    if (other.id === person.id || terminalStatuses.has(other.status)
      || !other.currentPosition || other.currentPosition.offstage || other.status === "usingStall") return false;
    if (!movingStatuses.has(other.status)) {
      // An occupied service position is a real obstruction. A future sink
      // customer should stay in its waiting area while that aisle is in use.
      return other.status === "usingSink" && samples.some(sample =>
        Math.hypot(sample.x-other.currentPosition.x,sample.y-other.currentPosition.y) < PERSON_SPACING);
    }
    const epoch=Math.floor(state.simulationTime/250);
    let cached=other.trafficNarrowSamples;
    if (!cached || cached.path !== other.movementPath || cached.index !== other.movementWaypointIndex
      || cached.epoch !== epoch) {
      const remaining=[other.currentPosition,...(other.movementPath?.slice(other.movementWaypointIndex) ?? [])];
      cached={path:other.movementPath,index:other.movementWaypointIndex,epoch,
        samples:trafficNarrowRouteSamples(other,remaining,
          other.movementObstacles ?? getNavigationFixtures(other.gender))};
      other.trafficNarrowSamples=cached;
    }
    const otherSamples=cached.samples;
    // A narrow section admits one journey at a time. Even a same-direction
    // convoy can trap an outbound visitor when its followers consume every
    // retreat bay. Independent sections and ordinary wide aisles still work
    // concurrently; only overlapping single-file portions are serialized.
    return samples.some(sample => otherSamples.some(otherSample =>
      Math.hypot(sample.x-otherSample.x,sample.y-otherSample.y) < PERSON_SPACING*1.25));
  }) ?? null;
}

const trafficNarrowGeometryCache = new WeakMap();

function trafficNarrowRouteSamples(person,route,obstacles) {
  const samples = [];
  let geometryCache=trafficNarrowGeometryCache.get(obstacles);
  if (!geometryCache) {
    geometryCache=new Map();
    trafficNarrowGeometryCache.set(obstacles,geometryCache);
  }
  for (let index=1; index<route.length; index+=1) {
    const a=route[index-1],b=route[index];
    const length=Math.hypot(b.x-a.x,b.y-a.y);
    if (length<1) continue;
    const key=[a.x,a.y,b.x,b.y].join(",");
    const cached=geometryCache.get(key);
    if (cached) { samples.push(...cached); continue; }
    const segmentSamples=[];
    const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
    const count=Math.ceil(length/PATH_GRID_SIZE);
    for (let step=0;step<=count;step+=1) {
      const distance=length*step/count;
      const point={x:a.x+dx*distance,y:a.y+dy*distance};
      // Width is a property of the static aisle, independent of fixture
      // claims or the walker's current state. This makes segment reuse safe.
      if ([-1,1].every(sign => !movementSegmentIsWalkable({status:"walking"},point,{
        x:point.x-dy*PERSON_SPACING*sign,y:point.y+dx*PERSON_SPACING*sign },obstacles))) {
        segmentSamples.push({...point,dx,dy});
      }
    }
    setBoundedCache(geometryCache,key,segmentSamples,2048);
    samples.push(...segmentSamples);
  }
  return samples;
}

function tryTrafficDetour(person, now) {
  if (now - (person.watchdog?.since ?? now) < 2000 || now < (person.nextTrafficDetourAt ?? 0)) return false;
  // Waiting visitors use the doorway's yielding protocol. Its owner may
  // still detour around a follower; startMovement preserves the door lease.
  if (person.waitingDoorId) return false;
  person.nextTrafficDetourAt = now + 4000;
  const start = person.currentPosition;
  const pedestrians = state.people.filter(other => other.id !== person.id && !terminalStatuses.has(other.status)
    && other.status !== "usingStall" && other.currentPosition && !other.currentPosition.offstage
    && Math.hypot(other.currentPosition.x - start.x, other.currentPosition.y - start.y) < 200
    && hasLineOfSight(start,other.currentPosition,person.movementObstacles))
    .map(other => ({ id:other.id, x:other.currentPosition.x, y:other.currentPosition.y,
      radius:Math.min(PERSON_SPACING,Math.hypot(other.currentPosition.x-start.x,other.currentPosition.y-start.y))-0.001 }));
  if (!pedestrians.length) return false;
  const route = person.status === "exiting" && !pointIsInsideRoom(start)
    ? findConcourseExitPath(person,start,pedestrians)
    : findCorePath({ start, end:person.moveTo, fixtures:person.movementObstacles,pedestrians,
    floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,directedPortals:state.directedPortals,
    maximumSearchNodes:4000 });
  if (!route) return false;
  // Do not chase somebody across the site for a transient crowd arrangement.
  const remaining = person.movementLength - person.movementDistance;
  if (pathLength(route) > remaining + 240) return false;
  route.ignoredFixtureKeys = [...person.movementIgnoredFixtureKeys];
  route.trafficCircles = pedestrians;
  startMovement(person,route,now);
  return true;
}

function startMovement(person, path, now) {
  if (!path) {
    pauseForBlockedRoute(person, person.moveFrom);
    return false;
  }

  const doorInteractions = retainDoorInteractions(person, path);
  person.movementPath = path;
  person.movementTrafficCircles = path.trafficCircles ?? [];
  person.lastRouteRepairAt = now;
  person.movementStartedAt = now;
  person.currentPosition = path[0];
  person.movementLength = pathLength(path);
  person.movementDistance = 0;
  person.movementWaypointIndex = path.length > 1 ? 1 : path.length;
  person.movementWaypointDistances = [0];
  for (let index = 1; index < path.length; index += 1) {
    const previous = path[index - 1];
    const point = path[index];
    person.movementWaypointDistances.push(
      person.movementWaypointDistances[index - 1] + Math.hypot(point.x - previous.x, point.y - previous.y),
    );
  }
  person.movementIgnoredFixtureKeys = [...(path.ignoredFixtureKeys ?? [])];
  const allowedStalls = state.stalls.filter((stall) =>
    person.movementIgnoredFixtureKeys.includes(fixtureKey("stall", stall.id)));
  person.movementObstacles = getNavigationFixtures(person.gender)
    .filter((fixture) => !allowedStalls.some((stall) => fixture.type === "stall" && fixture.id === stall.id))
    .concat(allowedStalls.flatMap(getStallShell), movementRouteBarriers(path, person));
  const allFixtures = getAllFixtures();
  const startPoint = path[0];
  const endPoint = path.at(-1);
  person.movementOriginFixtureKeys = person.movementIgnoredFixtureKeys.filter((key) => {
    const fixture = allFixtures.find((item) => fixtureKey(item.type, item.id) === key);
    return fixture && startPoint.x >= fixture.x && startPoint.x <= fixture.x + fixture.width
      && startPoint.y >= fixture.y && startPoint.y <= fixture.y + fixture.height;
  });
  person.movementDestinationFixtureKeys = person.movementIgnoredFixtureKeys.filter((key) => {
    const fixture = allFixtures.find((item) => fixtureKey(item.type, item.id) === key);
    return fixture && endPoint.x >= fixture.x && endPoint.x <= fixture.x + fixture.width
      && endPoint.y >= fixture.y && endPoint.y <= fixture.y + fixture.height;
  });
  person.movementDoors = doorInteractions;
  person.waitingDoorId = null;
  person.movementEndsAt = person.movementLength ? Infinity : now;
  person.moveTo = path.at(-1);
  return true;
}

function repairMovementRoute(person, now) {
  if (now - (person.lastRouteRepairAt ?? now) < 2_000) return;
  person.lastRouteRepairAt = now;
  const target = person.movementPath[person.movementWaypointIndex];
  if (!target || movementSegmentIsWalkable(person, person.currentPosition, target)) return;
  // A sidestep may carry someone around the wrong side of a grid corner.
  // Reconnect to that corner with A*, rather than pushing against its wall.
  const detour = findCorePath({ start: person.currentPosition, end: target,
    fixtures: person.movementObstacles, floor: FLOOR, gridSize: 8, clearance: PERSON_CLEARANCE,
    directedPortals: state.directedPortals });
  if (!detour) return;
  person.movementPath = joinPathParts(detour, person.movementPath.slice(person.movementWaypointIndex + 1));
  person.movementWaypointIndex = 1;
  person.movementWaypointDistances = [0];
  for (let index = 1; index < person.movementPath.length; index += 1) {
    person.movementWaypointDistances.push(person.movementWaypointDistances[index - 1]
      + Math.hypot(person.movementPath[index].x - person.movementPath[index - 1].x,
        person.movementPath[index].y - person.movementPath[index - 1].y));
  }
  person.movementLength = person.movementWaypointDistances.at(-1);
  person.movementDistance = 0;
  person.movementDoors = retainDoorInteractions(person, person.movementPath);
}

function recordRecoveryDiagnostic(person, action, reason, now, stalledMs) {
  state.diagnostics.push({ personId: person.id, action, reason, atSeconds: now / 1000,
    stalledSeconds: stalledMs / 1000, status: person.status,
    position: { ...person.currentPosition }, target: person.moveTo ? { ...person.moveTo } : null });
}

function recoverStuckPerson(person, now, reason, stalledMs = STUCK_REMOVAL_MS) {
  if (terminalStatuses.has(person.status)) return;
  recordRecoveryDiagnostic(person, "removed", reason, now, stalledMs);
  // Keep the record for diagnostics, but remove the body and ALL its claims.
  // This is an engine safeguard, never a one-star customer review.
  clearDoorTransit(person);
  for (const resource of [...state.stalls, ...state.sinks]) {
    if (resource.occupiedBy === person.id) resource.occupiedBy = null;
  }
  person.assignedStallId = null;
  person.assignedSinkId = null;
  person.status = "recovered";
  person.finishedAt = now;
  person.review = null;
  person.lineGapReleased = true;
  person.currentPosition = { ...person.currentPosition, offstage: true };
  person.movementPath = null;
}

function waitingHasServiceExplanation(person, now = state.simulationTime) {
  if (person.status === "waiting" && person.admissionTraffic
    && now-person.admissionTraffic.at<=1000) {
    // Admission can be held by a shared aisle serving another room. The
    // actual route blocker explains that wait while it makes progress; an
    // unrelated busy fixture or a frozen walker cannot renew the exemption.
    const progressing=person.admissionTraffic.people.some(id=>{
      const other=state.people.find(candidate=>candidate.id===id);
      return other && (other.status==="usingSink" || (movingStatuses.has(other.status)
        && now-(other.watchdog?.since ?? other.movementStartedAt ?? -Infinity)<10000));
    });
    if (progressing) return true;
  }
  if (person.status === "waitingForSink") {
    const bank = getPersonSinkBank(person);
    if (!bank) return false;
    const line = getSinkQueueMembers(bank.key);
    if (line.length && line[0].id !== person.id) return true;
    return state.people.some(other => other.id !== person.id
      && bank.ids.includes(other.assignedSinkId)
      && ["usingSink", "movingToSink", "exiting"].includes(other.status));
  }

  if (person.status === "waiting" && person.lineDistance > QUEUE_SPACING) return true;
  if (person.status === "waiting" && !person.needsStall) {
    // Only a sink the visitor can actually reach explains this arrival wait.
    // Activity in an unrelated restroom must not hide a stalled queue head.
    const sinks = state.sinks.filter(sink => createSinkEntryRoute(person, person.currentPosition, sink));
    return sinks.some(sink => getSinkQueueMembers(getSinkBankIds(sink.id).sort((a,b)=>a-b).join(",")).length
      || state.people.some(other => other.id !== person.id && other.assignedSinkId === sink.id
        && ["usingSink", "movingToSink", "exiting"].includes(other.status)));
  }

  const key = person.indoorQueueKey ?? getIndoorQueueKey(
    person.status === "waiting" ? person.queueDoorId : person.entryDoorId ?? person.queueDoorId, person.gender);
  const line = getIndoorQueueMembers(key);
  // Followers are obeying FIFO. Diagnose their head, rather than timing out
  // an entire legitimate queue just because its members are standing still.
  if (line.length && (person.status === "waiting" || line[0].id !== person.id)) return true;
  const stallIds = key.startsWith("stalls:") ? key.slice(7).split(",").map(Number) : [];
  return state.people.some(other => other.id !== person.id && stallIds.includes(other.assignedStallId)
    && ["usingStall", "enteringStall", "waitingForSink", "movingToSinkWait", "movingToSink", "exiting"].includes(other.status));
}

function checkForStuckPeople(now) {
  for (const person of state.people) {
    if (terminalStatuses.has(person.status) || ["usingStall", "usingSink"].includes(person.status)) {
      person.watchdog = null;
      continue;
    }
    if (!person.currentPosition || person.currentPosition.offstage) continue;
    const waitingDoor = state.doors.find(door=>door.id===person.waitingDoorId);
    if (waitingDoor && now-(waitingDoor.lastClearedAt ?? -Infinity)<10_000) {
      // An orderly door queue can legitimately wait while outbound visitors
      // keep passing. Progress of that SERVICE, not just this body's motion,
      // explains the wait. A frozen owner cannot renew this exemption.
      person.watchdog = null;
      continue;
    }
    let remaining;
    let key;
    if (movingStatuses.has(person.status)) {
      if (person.trafficYield) {
        const yielding = person.trafficYield;
        const owner = state.people.find(other => other.id === yielding.forPersonId);
        if (yielding.index >= yielding.path.length && owner
          && (["usingStall","usingSink"].includes(owner.status)
            || (owner.watchdog && now-owner.watchdog.since < 10_000))) {
          person.watchdog = null;
          continue;
        }
        const rest = yielding.path.slice(yielding.index);
        remaining = pathLength([person.currentPosition,...rest]);
        key = `${person.status}:yield:${yielding.forPersonId}:${yielding.path.at(-1).x.toFixed(0)}:${yielding.path.at(-1).y.toFixed(0)}`;
      } else {
        const waypoint = person.movementPath?.[person.movementWaypointIndex];
        if (!waypoint || Number.isFinite(person.movementEndsAt)) continue;
        remaining = Math.hypot(person.currentPosition.x - waypoint.x, person.currentPosition.y - waypoint.y)
          + person.movementLength - person.movementWaypointDistances[person.movementWaypointIndex];
        key = `${person.status}:${person.moveTo.x.toFixed(0)}:${person.moveTo.y.toFixed(0)}`;
      }
    } else {
      // Service must belong to THIS queue. A long wash across the site cannot
      // explain why an unrelated stall queue head has no discoverable option.
      if (waitingHasServiceExplanation(person,now)) {
        person.watchdog = null;
        continue;
      }
      remaining = person.status === "waiting" ? person.lineDistance : 0;
      key = person.status;
    }
    const previous = person.watchdog;
    if (!previous || previous.key !== key || remaining < previous.bestRemaining - 8) {
      person.watchdog = { key, bestRemaining: remaining, since: now, repaired: false };
      continue;
    }
    const elapsed = now - previous.since;
    if (elapsed >= STUCK_REPAIR_MS && !previous.repaired) {
      previous.repaired = true;
      if (movingStatuses.has(person.status)) {
        recordRecoveryDiagnostic(person, "repath", "No meaningful route progress", now, elapsed);
        const route = findCorePath({ start: person.currentPosition, end: person.moveTo,
          fixtures: person.movementObstacles, floor: FLOOR, gridSize: 8, clearance: PERSON_CLEARANCE,
          directedPortals: state.directedPortals });
        if (route) {
          route.ignoredFixtureKeys = [...person.movementIgnoredFixtureKeys];
          startMovement(person, route, now);
        }
      } else if (!person.wayfindingRetryUsed) {
        person.wayfindingRetryUsed = true;
        recordRecoveryDiagnostic(person, "repath", "Wayfinding retry: no local service explains the wait", now, elapsed);
        // Try the visible openings again, retaining learned stall locations
        // and signage. This grants no knowledge of a hidden fixture's state.
        person.explorationCount = 0;
        person.searchOpeningsVisited = [];
        person.nextExploreAt = now;
        person.readyToChooseAt = now;
        person.nextSinkDecisionAt = now;
      }
    }
    if (elapsed >= STUCK_REMOVAL_MS) {
      if (movingStatuses.has(person.status)) recoverStuckPerson(person, now, "No route progress after retry", elapsed);
      else {
        // An unsuccessful search is a real failed visit, not a frozen body.
        // Leave through the exit so the remaining line can advance normally.
        failVisitAndExit(person, now);
        person.watchdog = null;
      }
    }
  }
}

function getDoorCenter(door) {
  const { width, height } = getWallDimensions(door);
  return { x: door.x + width / 2, y: door.y + height / 2 };
}

function getExteriorDoorSide(door) {
  const center = getDoorCenter(door);
  const tolerance = WALL_THICKNESS + 8;
  if (Math.abs(center.y - ROOM.y) <= tolerance) return "top";
  if (Math.abs(center.y - (ROOM.y + ROOM.height)) <= tolerance) return "bottom";
  if (Math.abs(center.x - ROOM.x) <= tolerance) return "left";
  if (Math.abs(center.x - (ROOM.x + ROOM.width)) <= tolerance) return "right";
  return null;
}

function getExteriorDoors() {
  return state.doors.filter((door) => getExteriorDoorSide(door));
}

function getEntranceDoors() {
  return getExteriorDoors().filter((door) => door.flow !== "exit"
    && ["left", "bottom"].includes(getExteriorDoorSide(door)));
}

function getExitDoors() {
  return getExteriorDoors().filter((door) => door.flow !== "entry"
    && ["left", "bottom"].includes(getExteriorDoorSide(door)));
}

function createDirectedPortals() {
  return state.doors.filter((door) => ["entry", "exit"].includes(door.flow)).map((door) => ({
    id: door.id, x: door.x, y: door.y, length: door.length ?? DOOR_LENGTH,
    orientation: door.orientation, thickness: WALL_THICKNESS,
    // On this corner site, outward is left on vertical walls and down on
    // horizontal walls. This also makes maze openings and internal portals
    // obey their labels, rather than applying directions only at the shell.
    allowedSign: (door.orientation === "vertical" ? -1 : 1) * (door.flow === "exit" ? 1 : -1),
  }));
}

function getDoorApproachLoad(doorId) {
  const door = state.doors.find((item) => item.id === doorId);
  if (!door) return 0;
  const center = getDoorCenter(door);
  return state.people.filter((person) => {
    if (!movingStatuses.has(person.status)) return false;
    const usesDoor = person.movementDoors?.some((interaction) => interaction.doorId === doorId);
    if (!usesDoor) return false;
    const interactionIsPending = person.movementDoors.some((interaction) =>
      interaction.doorId === doorId && !interaction.complete);
    const isStillClearing = person.currentPosition
      && Math.hypot(person.currentPosition.x - center.x, person.currentPosition.y - center.y)
        < PERSON_SPACING * 2.25;
    const isNear = person.currentPosition && Math.hypot(person.currentPosition.x - center.x, person.currentPosition.y - center.y) < 110;
    return (interactionIsPending && isNear) || isStillClearing;
  }).length;
}

function getIncomingDoorLoad(doorId) {
  return state.people.filter(person => movingStatuses.has(person.status)
    && person.movementDoors?.some(d => d.doorId === doorId && !d.outbound && !d.complete)).length;
}

function getEntranceCrowdCost(doorId) {
  const peopleAhead = state.people.filter((person) => person.entryDoorId === doorId
    && ["enteringRestroom", "waitingInside", "returningToQueue"].includes(person.status)).length;
  return peopleAhead * PERSON_SPACING * 2;
}

function getWashOnlyDoorLoad(doorId) {
  return state.people.filter((person) =>
    person.entryDoorId === doorId
      && !person.needsStall
      && person.status === "movingToSink"
      && person.movementDoors?.some((interaction) => interaction.doorId === doorId)).length;
}

function getDoorOutsidePoint(door, distance = 48) {
  const center = getDoorCenter(door);
  const side = getExteriorDoorSide(door);
  let point = center;
  if (side === "top") point = { x: center.x, y: ROOM.y - distance };
  if (side === "bottom") point = { x: center.x, y: ROOM.y + ROOM.height + distance };
  if (side === "left") point = { x: ROOM.x - distance, y: center.y };
  if (side === "right") point = { x: ROOM.x + ROOM.width + distance, y: center.y };
  return {
    x: clamp(point.x, FLOOR.x + PERSON_CLEARANCE + 2, FLOOR.x + FLOOR.width - PERSON_CLEARANCE - 2),
    y: clamp(point.y, FLOOR.y + PERSON_CLEARANCE + 2, FLOOR.y + FLOOR.height - PERSON_CLEARANCE - 2),
  };
}

function createGenderedEntryRoute(person, start, target, ignoredFixtureKeys) {
  // Only doors cut into the exterior shell are valid entrances. Internal
  // divider doors remain usable along a route but cannot teleport a person
  // from the concourse into a back room.
  const options = getEntranceDoors()
    // A sink becoming free lets a wash-only visitor peel out of their entrance
    // line, but it must not monopolize every entrance slot. One place remains
    // available for the ordinary stall queue at each exterior door.
    .filter((door) => (!person.queueDoorId || door.id === person.queueDoorId)
      && doorAllowsGender(door, person.gender)
      && getDoorApproachLoad(door.id) < 2
      && getIncomingDoorLoad(door.id) < 2
      && getWashOnlyDoorLoad(door.id) < 1)
    .map((door) => {
      const doorway = getDoorCenter(door);
      const toDoor = findWalkablePath(start, doorway, [], person.gender, `via:${door.id}`);
      const throughRoom = findWalkablePath(doorway, target, ignoredFixtureKeys, person.gender, `via:${door.id}`);
      if (!toDoor || !throughRoom) return null;
      const route = joinPathParts(toDoor, throughRoom);
      route.entryDoorId = door.id;
      route.ignoredFixtureKeys = [...ignoredFixtureKeys];
      return route;
    })
    .filter(Boolean);
  options.sort((a, b) => pathLength(a) - pathLength(b));
  return options[0] ?? null;
}

function createSinkEntryRoute(person, start, sink) {
  const target = getSinkUsePosition(sink.id);
  const ignored = [];
  const sinkIsInsideRoom = target.x > ROOM.x && target.x < ROOM.x + ROOM.width
    && target.y > ROOM.y && target.y < ROOM.y + ROOM.height;
  return sinkIsInsideRoom
    ? createGenderedEntryRoute(person, start, target, ignored)
    : findWalkablePath(start, target, ignored, person.gender, "concourse");
}

function createExitPath(person, start, ignoredFixtureKeys, stopAtConcourse = false, concourseTarget = null, followSigns = true) {
  const originStallKey = ignoredFixtureKeys.find((key) => key.startsWith("stall:"));
  const stallApproach = originStallKey
    ? getStallDoorApproach(Number(originStallKey.split(":")[1]))
    : null;
  const routeStart = stallApproach ?? start;
  const originStall = originStallKey && state.stalls.find((item) => item.id === Number(originStallKey.split(":")[1]));
  const insideDoor = originStall && fixtureLocalPoint(originStall, STALL_WIDTH, STALL_HEIGHT,
    STALL_WIDTH - STALL_DOOR_WIDTH / 2, STALL_HEIGHT - PERSON_CLEARANCE - 4);
  const prefix = stallApproach ? [start, insideDoor, stallApproach] : [start];
  const originIgnoredForPath = stallApproach ? [] : ignoredFixtureKeys;
  const startIsInside = pointIsInsideRoom(routeStart);
  if (followSigns && !stopAtConcourse && !concourseTarget) {
    for (const option of getVisibleWayfindingRoutes(person, "exit", routeStart)) {
      const continuation = createExitPath(person, option.route.at(-1), [], false, null, false);
      if (!continuation) continue;
      const route = joinPathParts(prefix, option.route, continuation);
      route.ignoredFixtureKeys = [...ignoredFixtureKeys];
      route.exitPoint = route.at(-1);
      return route;
    }
  }
  if (!startIsInside) {
    const continuation = concourseTarget
      ? findWalkablePath(routeStart, concourseTarget, [], person.gender, "concourse")
      : findConcourseExitPath(person, routeStart);
    const route = continuation ? joinPathParts(prefix, continuation) : null;
    if (route) {
      route.exitPoint = route.at(-1);
      route.ignoredFixtureKeys = [...ignoredFixtureKeys];
    }
    return route;
  }

  const options = getExitDoors()
    .filter((door) => doorAllowsGender(door, person.gender))
    .map((door) => {
      const doorway = getDoorCenter(door);
      const toDoor = findWalkablePath(routeStart, doorway, originIgnoredForPath, person.gender, `via:${door.id}`);
      if (!toDoor) return null;
      // A fixed point outside the door may land inside a concourse sink. Try
      // several clear landing distances and continue to a public site edge.
      for (const distance of [24, 40, 56, 72]) {
        const outside = getDoorOutsidePoint(door, distance);
        const throughDoor = findWalkablePath(doorway, outside, [], person.gender, `via:${door.id}`);
        const beyond = concourseTarget
          ? findWalkablePath(outside, concourseTarget, [], person.gender, "concourse")
          : stopAtConcourse ? [outside] : findConcourseExitPath(person, outside);
        if (!throughDoor || !beyond) continue;
        const route = joinPathParts(prefix, toDoor, throughDoor, beyond);
        route.exitPoint = route.at(-1);
        route.ignoredFixtureKeys = [...ignoredFixtureKeys];
        return route;
      }
      return null;
    })
    .filter(Boolean)
    .sort((a, b) => pathLength(a) - pathLength(b));
  return options[0] ?? null;
}

function findConcourseExitPath(person, start, pedestrians = []) {
  const bottom = FLOOR.y + FLOOR.height - PERSON_CLEARANCE - 2;
  const left = FLOOR.x + PERSON_CLEARANCE + 2;
  const targets = [
    { x: clamp(start.x, FLOOR.x + 18, FLOOR.x + FLOOR.width - 18), y: bottom },
    { x: ROOM.x - 32, y: bottom },
    { x: FLOOR.x + FLOOR.width - 24, y: bottom },
    { x: left, y: clamp(start.y, FLOOR.y + 18, FLOOR.y + FLOOR.height - 18) },
  ];
  const fixtures = getNavigationFixtures(person.gender);
  // Public egress is an edge, so a queue occupying the old destination must
  // not make a walker insist on that one pixel. Try safe points beside it.
  for (const body of pedestrians) {
    for (const offset of [-PERSON_SPACING-8,PERSON_SPACING+8]) {
      targets.push({x:body.x+offset,y:bottom},{x:left,y:body.y+offset});
    }
  }
  // A bank of sinks may obstruct the point directly below us. Look beside
  // its ends instead of choosing only four arbitrary exit pixels, which used
  // to send every washer back through the arrival line unnecessarily.
  for (const fixture of fixtures) {
    for (const x of [fixture.x-PERSON_CLEARANCE-2,fixture.x+fixture.width+PERSON_CLEARANCE+2]) {
      if (x >= left && x <= FLOOR.x+FLOOR.width-PERSON_CLEARANCE-2) targets.push({x,y:bottom});
    }
    for (const y of [fixture.y-PERSON_CLEARANCE-2,fixture.y+fixture.height+PERSON_CLEARANCE+2]) {
      if (y >= FLOOR.y+PERSON_CLEARANCE+2 && y <= bottom) targets.push({x:left,y});
    }
  }
  const unique = [...new Map(targets.map(point=>[`${point.x}:${point.y}`,point])).values()]
    .filter(point=>!fixtures.some(fixture=>segmentIntersectsRectangle(point,point,fixture,PERSON_CLEARANCE)))
    .sort((a,b)=>Math.hypot(a.x-start.x,a.y-start.y)-Math.hypot(b.x-start.x,b.y-start.y));
  let best = null;
  for (const target of unique) {
    if (best && Math.hypot(target.x-start.x,target.y-start.y) >= pathLength(best)) break;
    const route = pedestrians.length
      ? findCorePath({start,end:target,fixtures:[...fixtures,{...ROOM,type:"restroomBoundary",id:0}],
        pedestrians,floor:FLOOR,gridSize:8,clearance:PERSON_CLEARANCE,
        directedPortals:state.directedPortals,maximumSearchNodes:4000})
      : findWalkablePath(start,target,[],person.gender,"concourse");
    if (route && (!best || pathLength(route)<pathLength(best))) best=route;
  }
  return best;
}

function pointIsInsideRoom(point) {
  return point.x > ROOM.x && point.x < ROOM.x + ROOM.width
    && point.y > ROOM.y && point.y < ROOM.y + ROOM.height;
}

function hasReachedPublicEdge(point) {
  // The concourse has an OPEN edge, not one invisible exit pixel. A walker
  // who sidesteps onto that edge has left; do not send them sideways along
  // the boundary through incoming traffic to reach their original pixel.
  return point && !point.offstage && !pointIsInsideRoom(point)
    && (point.y >= FLOOR.y + FLOOR.height - PERSON_CLEARANCE - 3
      || point.x <= FLOOR.x + PERSON_CLEARANCE + 3);
}

function pauseForBlockedRoute(person, fallbackPoint) {
  person.status = "routeBlocked";
  person.routeFailed = true;
  // A route can fail during the decision phase, after the regular review
  // update. Refresh now so a final report cannot capture a stale five stars.
  refreshPersonReview(person);
  person.finishedAt = state.simulationTime;
  person.currentPosition = fallbackPoint ?? person.currentPosition ?? EXIT;
  person.movementPath = [fallbackPoint ?? EXIT];
  person.movementStartedAt = state.simulationTime;
  person.movementEndsAt = Infinity;
  clearDoorTransit(person);
  // Terminal visitors are no longer physical blockers. Their failed route
  // must not leave a sink/stall occupied forever for everyone behind them.
  for (const resource of [...state.stalls, ...state.sinks]) {
    if (resource.occupiedBy === person.id) resource.occupiedBy = null;
  }
  person.assignedStallId = null;
  person.assignedSinkId = null;
  if (!state.routeWarningShown) {
    state.routeWarningShown = true;
    showToast("A person has no physical route. The rest of the crowd will continue so you can inspect the blockage.");
  }
}

function failVisitAndExit(person, now) {
  person.routeFailed = true;
  refreshPersonReview(person);
  person.moveFrom = person.currentPosition;
  if (person.status === "waiting") beginLineDeparture(person, person.currentPosition);
  const ignored = person.assignedStallId !== null
    && state.stalls.some((stall) => stall.id === person.assignedStallId && stall.occupiedBy === person.id)
    ? [fixtureKey("stall", person.assignedStallId)] : [];
  const exit = createExitPath(person, person.moveFrom, ignored);
  person.status = "exiting";
  startMovement(person, exit, now);
}

function findWalkablePath(start, end, ignoredFixtureKeys = [], gender = null, scope = "site") {
  if (!start || !end) return null;
  // Many people take identical trips, so cache the polyline by its endpoints
  // and by the fixtures they are allowed to enter (their stall or sink).
  const ignored = [...ignoredFixtureKeys].sort();
  const cacheKey = [
    start.x.toFixed(1), start.y.toFixed(1), end.x.toFixed(1), end.y.toFixed(1), gender ?? "any", ignored.join("|"), scope,
  ].join(":");
  if (routeCache.has(cacheKey)) return routeCache.get(cacheKey);

  // Retry on a finer grid if necessary, but never shrink the person's body
  // envelope just to make a mathematically convenient path through a gap.
  const route = findCorePath({
    start,
    end,
    fixtures: [...getNavigationFixtures(gender), ...getExteriorDoors()
      .filter((door) => scope !== "site" && scope !== `via:${door.id}`)
      .map((door) => ({ ...door, type: "routeBoundary", ...getWallDimensions(door) }))],
    ignoredFixtureKeys: ignored,
    floor: FLOOR,
    gridSize: PATH_GRID_SIZE,
    clearance: PERSON_CLEARANCE,
    // Movement uses this same body envelope. A smaller planning fallback can
    // produce a mathematically valid route that a full-size person can never
    // follow, so route planning and execution intentionally agree here.
    fallbackClearance: PERSON_CLEARANCE,
    directedPortals: state.simulationRunning ? state.directedPortals : createDirectedPortals(),
  });
  if (route) {
    route.ignoredFixtureKeys = ignored;
    route.gender = gender;
  }
  setBoundedCache(routeCache, cacheKey, route, ROUTE_CACHE_LIMIT);
  return route;
}

function getMovementProgress(person) {
  if (!person.movementLength) return 1;
  return clamp(person.movementDistance / person.movementLength, 0, 1);
}

// ---------------------------------------------------------------------------
// 7. HTML INTERFACE RENDERING
// ---------------------------------------------------------------------------

function setMode(mode) {
  hidePersonTooltip();
  const previousMode = state.mode;
  if (mode !== "build") {
    cancelBuilderGesture();
    setBuilderTool("select");
  }
  state.mode = mode;
  if (mode === "test") state.runValidationMessage = null;
  state.selectedFixture = null;
  if (mode === "test" && (state.people.length === 0 || previousMode === "crowd")) generatePeople();
  if (mode === "report") {
    if (state.simulationRunning) {
      state.simulationPaused = true;
      state.report = captureRunReport("paused");
    }
  } else if (mode !== "test") {
    if (state.simulationRunning) state.report = captureRunReport("interrupted");
    stopSimulation();
    // A half-finished test should not leave orange "occupied" stalls behind
    // when the user returns to edit the floor plan.
    state.stalls.forEach((stall) => (stall.occupiedBy = null));
    state.sinks.forEach((sink) => (sink.occupiedBy = null));
  }

  document.body.classList.toggle("test-mode", mode === "test");
  document.body.classList.toggle("crowd-mode", mode === "crowd");
  document.body.classList.toggle("report-mode", mode === "report");
  document.querySelector("#crowd-workspace").hidden = mode !== "crowd";
  document.querySelector("#report-workspace").hidden = mode !== "report";
  document.querySelectorAll(".mode-button").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === mode);
  });

  const descriptions = {
    build: "Divide the starter shell with walls, add gender-filtered doors, and use the concourse for queues or sinks.",
    crowd: "Shape the population with draggable D3 distributions grounded in seconds, percentages, and m/s.",
    test: "Watch each person queue, visit a stall, optionally wash, and leave at your chosen speed.",
    report: "Read the rush: visitor experiences, bottlenecks, and the fixtures your layout leaves idle.",
  };
  document.querySelector("#mode-description").textContent = descriptions[mode];
  const nextLabels = {
    build: 'Build crowd <span aria-hidden="true">→</span>',
    crowd: 'Test simulation <span aria-hidden="true">→</span>',
    test: 'Report card <span aria-hidden="true">→</span>',
    report: 'Back to test <span aria-hidden="true">←</span>',
  };
  document.querySelector(".header-run-button").innerHTML = nextLabels[mode];

  renderFixtures();
  renderPeople();
  renderFollowedPerson();
  if (mode === "crowd") renderCrowdBuilder();
  if (mode === "report") renderReportCard();
  renderInterface();
}

function renderInterface() {
  document.querySelector("#stall-count").textContent = state.stalls.length;
  document.querySelector("#capacity-count").textContent = state.sinks.length;
  document.querySelector("#wall-count").textContent = state.walls.length;
  document.querySelector("#door-count").textContent = state.doors.length;
  document.querySelector("#drop-prompt").hidden = state.stalls.length + state.sinks.length > 0
    || state.mode !== "build" || state.builderTool !== "select";

  const fixtureCollections = {
    stall: state.stalls,
    sink: state.sinks,
    wall: state.walls,
    door: state.doors,
    sign: state.signs,
  };
  const selectedType = state.selectedFixture?.type;
  const selected = fixtureCollections[selectedType]?.find((fixture) => fixture.id === state.selectedFixture?.id);
  document.querySelector("#empty-selection").hidden = Boolean(selected);
  document.querySelector("#selected-piece").hidden = !selected;
  if (selected) {
    document.querySelector("#selected-name").textContent = selected.name;
    document.querySelector("#selected-position").textContent = `${Math.round(selected.x)}, ${Math.round(selected.y)}`;
    const isSink = selectedType === "sink";
    const isWallLike = ["wall", "door"].includes(selectedType);
    document.querySelector("#selected-size").textContent = isSink
      ? "3 × 2 ft"
      : selectedType === "sign"
        ? `Arrow ${["right", "down", "left", "up"][(selected.rotation ?? 0) / 90]}`
      : selectedType === "stall"
        ? "4 × 6 ft"
        : selectedType === "door"
        ? `${selected.orientation} · ${(selected.length / 16).toFixed(1)} ft opening`
          : `${selected.orientation} · ${(selected.length / 16).toFixed(1)} ft`;
    document.querySelector("#selected-icon").classList.toggle("mini-sink", isSink);
    document.querySelector("#selected-icon").classList.toggle("mini-wall", isWallLike);
    document.querySelector("#selected-icon").classList.toggle("mini-sign", selectedType === "sign");
  }
  const doorAccessField = document.querySelector("#door-access-field");
  doorAccessField.hidden = selectedType !== "door";
  document.querySelector("#door-flow-field").hidden = selectedType !== "door";
  document.querySelector("#door-kind-field").hidden = selectedType !== "door";
  if (selectedType === "door") document.querySelector("#selected-door-access").value = selected.access;
  if (selectedType === "door") {
    document.querySelector("#selected-door-flow").value = selected.flow ?? "both";
    document.querySelector("#selected-door-kind").value = selected.kind ?? "door";
  }

  const selectionActions = [
    "duplicate",
    "fill-row",
    "fill-column",
    "delete-toolbar",
    "duplicate-inspector",
    "fill-row-inspector",
    "fill-column-inspector",
    "rotate",
    "rotate-inspector",
  ];
  selectionActions.forEach((action) => {
    const unsupportedForDoor = selectedType === "door"
      && !["delete-toolbar", "rotate", "rotate-inspector"].includes(action);
    const automaticForStall = selectedType === "stall" && ["rotate", "rotate-inspector"].includes(action);
    const unsupportedForSign = selectedType === "sign" && action.startsWith("fill-");
    document.querySelector(`[data-action="${action}"]`).disabled = !selected
      || state.mode !== "build"
      || state.simulationRunning
      || unsupportedForDoor
      || unsupportedForSign
      || automaticForStall;
  });

  const complete = state.people.filter((person) => person.status === "done").length;
  const measuredWaits = state.people
    .filter((person) => person.waitTime !== null && person.status !== "recovered")
    .map((person) => person.waitTime);
  document.querySelector("#complete-count").textContent = complete;
  document.querySelector("#average-wait").textContent = measuredWaits.length
    ? `${d3.mean(measuredWaits).toFixed(1)}s`
    : "—";
  const reviews = state.people.filter((person) => ["done", "routeBlocked"].includes(person.status) && person.review);
  document.querySelector("#average-review").textContent = reviews.length
    ? `${d3.mean(reviews.map((person) => person.review.stars)).toFixed(1)} / 5` : "—";
  document.querySelector("#review-count").textContent = `${reviews.length} completed reviews`;

  const resolved = state.people.filter(person => terminalStatuses.has(person.status)).length;
  const recovered = state.people.filter(person => person.status === "recovered").length;
  const progress = state.people.length ? (resolved / state.people.length) * 100 : 0;
  document.querySelector("#simulation-progress").style.width = `${progress}%`;

  const statusTitle = document.querySelector("#status-title");
  const statusDetail = document.querySelector("#status-detail");
  if (state.mode === "build") {
    statusTitle.textContent = "Stadium site ready";
    statusDetail.textContent = `${state.doors.length} doors · ${state.stalls.length} stalls · ${state.sinks.length} sinks. The public concourse is shared by queues and sinks.`;
  } else if (state.mode === "test" && state.runValidationMessage) {
    statusTitle.textContent = "Test setup needs attention";
    statusDetail.textContent = state.runValidationMessage;
  } else if (state.simulationRunning) {
    const using = state.people.filter((person) => ["usingStall", "usingSink"].includes(person.status)).length;
    const entering = state.people.filter((person) =>
      ["enteringRestroom", "enteringStall", "exploring", "returningToQueue", "movingToSink", "movingToSinkWait"].includes(person.status)).length;
    const exiting = state.people.filter((person) => person.status === "exiting").length;
    const waiting = state.people.filter((person) => ["waiting", "waitingInside", "waitingForSink"].includes(person.status)).length;
    statusTitle.textContent = state.simulationPaused ? "Simulation paused" : `Simulation running · ${state.simulationSpeed}×`;
    statusDetail.textContent = `${using} using fixtures · ${entering} walking · ${exiting} leaving · ${waiting} queued`
      + (recovered ? ` · ${recovered} recovered (see report)` : "");
  } else if (state.people.some((person) => person.status === "routeBlocked")) {
    statusTitle.textContent = "Test ended with access problems";
    statusDetail.textContent = `${complete} served · ${state.people.filter((person) => person.status === "routeBlocked").length} access failures · ${recovered} recovered. Inspect the Report card.`;
  } else if (state.people.length && resolved === state.people.length) {
    statusTitle.textContent = recovered ? "Test complete with engine diagnostics" : "Test complete";
    statusDetail.textContent = recovered ? `${complete} served · ${recovered} removed by the safeguard. Open Report card for details.`
      : `${complete} people served. Run again or edit the crowd.`;
  } else {
    statusTitle.textContent = "Crowd ready";
    statusDetail.textContent = `${state.people.length} people are ready to test this ${state.stalls.length}-stall layout.`;
  }

  document.querySelector('[data-action="run"]').disabled = state.simulationRunning;
  const pauseButton = document.querySelector('[data-action="pause"]');
  pauseButton.disabled = !state.simulationRunning;
  pauseButton.innerHTML = state.simulationPaused
    ? '<span aria-hidden="true">▶</span> Resume'
    : '<span aria-hidden="true">Ⅱ</span> Pause';
}

function renderPeopleList() {
  state.lastPeopleListFrame = performance.now();
  const latestReviews = state.people.filter((person) => ["done", "routeBlocked"].includes(person.status))
    .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0)).slice(0, 4);
  d3.select("#review-list").selectAll(".visitor-review").data(latestReviews, (person) => person.id)
    .join("p").attr("class", "visitor-review")
    .text((person) => `Person ${person.id} · ${person.review?.stars ?? 5}/5 — ${person.review?.message ?? "Easy visit."}`);
  // D3 is just as useful for regular HTML as it is for SVG. This list is
  // another data join; each person object becomes one div. The inspector keeps
  // a 120-person window so a 1,000-person simulation does not create 1,000 rows.
  const visibleRows = state.people.slice(0, 120);
  document.querySelector(".crowd-heading span").textContent =
    state.people.length > 120 ? `First 120 of ${state.people.length}` : "Visit time";
  const rows = d3
    .select("#people-list")
    .selectAll(".person-row")
    .data(visibleRows, (person) => person.id)
    .join((enter) => {
      const row = enter.append("div").attr("class", "person-row");
      row.append("span").attr("class", "person-swatch");
      row.append("span").attr("class", "person-name");
      row.append("span").attr("class", "person-time");
      return row;
    });

  rows
    .classed("is-using", (person) => movingStatuses.has(person.status) || ["usingStall","usingSink"].includes(person.status))
    .classed("is-done", (person) => terminalStatuses.has(person.status));
  rows.select(".person-swatch").style("background", (person) => {
    const colors = personPalette(person);
    return `linear-gradient(135deg, ${colors.top} 0 50%, ${colors.bottom} 50%)`;
  });
  rows.select(".person-name").text((person) =>
    `Person ${String(person.id).padStart(2, "0")} · ${person.gender === "female" ? "F" : "M"}`,
  );
  rows
    .select(".person-time")
    .text((person) => {
      if (person.status === "done") return `${person.review?.stars ?? 5}/5 ★`;
      if (person.status === "routeBlocked") return "No route · 1★";
      if (person.status === "recovered") return "Recovered · unscored";
      if (person.status === "returningToQueue") return "Rejoining line";
      if (person.status === "exploring") return "Looking for stalls";
      if (person.status === "enteringRestroom") return "Entering room";
      if (person.status === "waitingInside") return "Watching stalls";
      if (person.status === "enteringStall") return "Entering";
      if (person.status === "exiting") return "Leaving";
      if (person.status === "usingStall") {
        const remaining = Math.max(0, person.duration - (state.simulationTime - person.startedAt) / 1000);
        return `${remaining.toFixed(1)}s`;
      }
      if (person.status === "usingSink") return "Washing";
      if (person.status === "waitingForSink") return "Watching sinks";
      if (["movingToSink", "movingToSinkWait"].includes(person.status)) return "To sink";
      return person.needsStall ? `${person.duration}s` : "Wash only";
    });
}

// ---------------------------------------------------------------------------
// 8. D3 DISTRIBUTION EDITORS
// ---------------------------------------------------------------------------

function renderCrowdBuilder(animateCurves = false) {
  renderDurationDistribution({
    selector: "#patience-distribution", meanKey: "patienceMean", deviationKey: "patienceDeviation",
    familyKey: "patienceDistribution", domain: [10, state.crowdConfig.patienceRangeMax],
    deviationLimits: [5, state.crowdConfig.patienceRangeMax / 3], animate: animateCurves,
  });
  renderDurationDistribution({
    selector: "#stall-distribution",
    meanKey: "stallMean",
    deviationKey: "stallDeviation",
    familyKey: "stallDistribution",
    domain: [10, state.crowdConfig.stallRangeMax],
    deviationLimits: [5, state.crowdConfig.stallRangeMax / 3],
    animate: animateCurves,
  });
  renderProbabilityDistribution({
    selector: "#gender-probability",
    chanceKey: "femaleChance",
    leftLabel: "Male",
    rightLabel: "Female",
  });
  renderProbabilityDistribution({
    selector: "#purpose-probability",
    chanceKey: "stallNeedChance",
    leftLabel: "Wash only",
    rightLabel: "Need stall",
  });
  renderProbabilityDistribution({
    selector: "#wash-probability",
    chanceKey: "washChance",
    leftLabel: "Skip",
    rightLabel: "Wash",
  });
  renderDurationDistribution({
    selector: "#wash-distribution",
    meanKey: "washMean",
    deviationKey: "washDeviation",
    familyKey: "washDistribution",
    domain: [3, state.crowdConfig.washRangeMax],
    deviationLimits: [2, state.crowdConfig.washRangeMax / 3],
    animate: animateCurves,
  });
  renderDurationDistribution({
    selector: "#walking-distribution",
    meanKey: "walkingMean",
    deviationKey: "walkingDeviation",
    familyKey: "walkingDistribution",
    domain: [0.4, state.crowdConfig.walkingRangeMax],
    deviationLimits: [0.05, Math.min(0.5, state.crowdConfig.walkingRangeMax / 3)],
    animate: animateCurves,
    roundStep: 0.05,
    tickFormat: (value) => value.toFixed(1),
  });
  renderCrowdSummary();
}

function renderDurationDistribution({
  selector,
  meanKey,
  deviationKey,
  familyKey,
  domain,
  deviationLimits,
  animate,
  roundStep = 0.5,
  tickFormat = (value) => `${value}s`,
}) {
  const chart = d3.select(selector);
  const previousPaths = chart.node().__durationPaths;
  chart.selectAll("*").remove();

  const width = 420;
  const height = 220;
  const margin = { top: 48, right: 18, bottom: 42, left: 34 };
  const x = d3.scaleLinear().domain(domain).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, 1.05]).range([height - margin.bottom, margin.top]);
  const mean = state.crowdConfig[meanKey];
  const deviation = state.crowdConfig[deviationKey];
  const family = state.crowdConfig[familyKey];

  // Tail direction is a continuous chart control. Negative values make a
  // longer tail toward smaller values; positive values make a longer tail
  // toward larger values. Naming the visible tail avoids the ambiguous
  // "skew left/right" wording that can sound like it describes the peak.
  const skew = Number.isFinite(family) ? family : family === "left" ? -5 : family === "right" ? 5 : 0;
  const skewX = d3.scaleLinear().domain([-8, 8]).range([margin.left, width - margin.right]);
  const skewY = 23;
  chart.append("line").attr("class", "skew-track")
    .attr("x1", skewX(-8)).attr("x2", skewX(8)).attr("y1", skewY).attr("y2", skewY);
  chart.append("text").attr("class", "skew-label").attr("x", skewX(-8)).attr("y", 11).text("LONGER LEFT TAIL");
  chart.append("text").attr("class", "skew-label is-centered").attr("x", skewX(0)).attr("y", 11).text("BALANCED");
  chart.append("text").attr("class", "skew-label is-right").attr("x", skewX(8)).attr("y", 11).text("LONGER RIGHT TAIL");
  const skewHandle = addCurveHandle(chart, skewX(skew), skewY, "tail")
    .attr("class", "skew-handle-group")
    .attr("role", "slider")
    .attr("tabindex", 0)
    .attr("aria-label", "Distribution tail direction")
    .attr("aria-valuemin", -8)
    .attr("aria-valuemax", 8)
    .attr("aria-valuenow", skew)
    .call(d3.drag().on("drag", (event) => {
      state.crowdConfig[familyKey] = roundToStep(clamp(skewX.invert(event.x), -8, 8), 0.5);
      renderCrowdBuilder();
    }));
  skewHandle.on("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const current = Number(state.crowdConfig[familyKey]) || 0;
    state.crowdConfig[familyKey] = event.key === "Home" ? -8 : event.key === "End" ? 8
      : clamp(current + (event.key === "ArrowLeft" ? -0.5 : 0.5), -8, 8);
    renderCrowdBuilder();
  });

  // Generate the same skew-normal shape that `sampleDuration` uses. Dividing
  // by the peak gives a friendly 0–1 relative-frequency axis.
  const sampleStep = (domain[1] - domain[0]) / 100;
  const values = d3.range(domain[0], domain[1] + sampleStep / 2, sampleStep).map((value) => ({
    value,
    density: durationDensity(value, mean, deviation, family),
  }));
  const peakDensity = d3.max(values, (item) => item.density);
  values.forEach((item) => (item.density /= peakDensity));
  const relativeDensity = (value) => durationDensity(value, mean, deviation, family) / peakDensity;

  chart.append("g")
    .attr("class", "curve-grid")
    .attr("transform", `translate(${margin.left} 0)`)
    .call(d3.axisLeft(y).tickValues([0.25, 0.5, 0.75, 1]).tickSize(-(width - margin.left - margin.right)).tickFormat(""));
  chart.append("g")
    .attr("class", "curve-axis")
    .attr("transform", `translate(0 ${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(tickFormat));

  const areaPath = d3.area().x((d) => x(d.value)).y0(y(0)).y1((d) => y(d.density)).curve(d3.curveBasis)(values);
  const linePath = d3.line().x((d) => x(d.value)).y((d) => y(d.density)).curve(d3.curveBasis)(values);
  const area = chart.append("path").attr("class", "curve-area")
    .attr("d", animate && previousPaths ? previousPaths.area : areaPath);
  const line = chart.append("path").attr("class", "curve-line")
    .attr("d", animate && previousPaths ? previousPaths.line : linePath);
  if (animate && previousPaths) {
    area.transition().duration(520).ease(d3.easeCubicInOut).attr("d", areaPath);
    line.transition().duration(520).ease(d3.easeCubicInOut).attr("d", linePath);
  }
  chart.node().__durationPaths = { area: areaPath, line: linePath };

  addCurveHandle(chart, x(mean), y(relativeDensity(mean)), "μ").call(
    d3.drag().on("drag", (event) => {
      state.crowdConfig[meanKey] = roundToStep(
        clamp(x.invert(event.x), domain[0] + deviation, domain[1] - deviation),
        roundStep,
      );
      renderCrowdBuilder();
    }),
  );
  addCurveHandle(chart, x(mean + deviation), y(relativeDensity(mean + deviation)), "σ").call(
    d3.drag().on("drag", (event) => {
      const spread = Math.abs(x.invert(event.x) - state.crowdConfig[meanKey]);
      const maximumSpread = Math.min(deviationLimits[1], domain[1] - state.crowdConfig[meanKey]);
      state.crowdConfig[deviationKey] = roundToStep(
        clamp(spread, deviationLimits[0], maximumSpread),
        roundStep,
      );
      renderCrowdBuilder();
    }),
  );
}

function addCurveHandle(chart, x, y, label) {
  const handle = chart.append("g").attr("transform", `translate(${x} ${y})`);
  handle.append("circle").attr("class", "curve-handle").attr("r", 11);
  handle.append("text").attr("class", "curve-handle-label").attr("dy", "0.34em").text(label);
  return handle;
}

function renderProbabilityDistribution({ selector, chanceKey, leftLabel, rightLabel }) {
  const chart = d3.select(selector);
  chart.selectAll("*").remove();
  const width = 420;
  const height = 220;
  const margin = { top: 22, right: 28, bottom: 42, left: 44 };
  const y = d3.scaleLinear().domain([0, 1]).range([height - margin.bottom, margin.top]);
  const chance = state.crowdConfig[chanceKey];
  const outcomes = [
    { label: leftLabel, x: 115, probability: 1 - chance, isRight: false },
    { label: rightLabel, x: 320, probability: chance, isRight: true },
  ];

  chart.append("g").attr("class", "curve-axis").attr("transform", `translate(${margin.left} 0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(".0%")));
  chart.append("path").datum(outcomes).attr("class", "curve-line")
    .attr("d", d3.line().x((d) => d.x).y((d) => y(d.probability)).curve(d3.curveBumpX));

  chart.selectAll(".probability-stem").data(outcomes).join("line")
    .attr("class", "probability-stem")
    .attr("x1", (d) => d.x).attr("x2", (d) => d.x)
    .attr("y1", y(0)).attr("y2", (d) => y(d.probability));
  chart.selectAll(".outcome-label").data(outcomes).join("text")
    .attr("class", "curve-handle-label outcome-label")
    .attr("x", (d) => d.x).attr("y", height - 18).text((d) => d.label);

  const handles = chart.selectAll(".probability-point").data(outcomes).join("g")
    .attr("class", "probability-point")
    .attr("transform", (d) => `translate(${d.x} ${y(d.probability)})`)
    .call(d3.drag().on("drag", (event, outcome) => {
      const probability = clamp(y.invert(event.y), 0.02, 0.98);
      state.crowdConfig[chanceKey] = outcome.isRight ? probability : 1 - probability;
      state.crowdConfig[chanceKey] = Math.round(state.crowdConfig[chanceKey] * 100) / 100;
      renderCrowdBuilder();
    }));
  handles.append("circle").attr("class", "curve-handle probability-handle").attr("r", 11);
  handles.append("text").attr("class", "curve-handle-label").attr("dy", "0.34em")
    .text((d) => `${Math.round(d.probability * 100)}`);
}

function renderCrowdSummary() {
  const config = state.crowdConfig;
  document.querySelector("#patience-distribution-output").textContent = `${config.patienceMean}s ± ${config.patienceDeviation}s`;
  const skewDetails = (value) => {
    const skew = Number.isFinite(value) ? value : value === "left" ? -5 : value === "right" ? 5 : 0;
    if (Math.abs(skew) < 0.75) return {
      label: "Balanced distribution", short: "Balanced",
      description: "Values are balanced on both sides of the average.",
    };
    const strength = Math.abs(skew) < 3 ? "Gentle" : Math.abs(skew) < 6 ? "Pronounced" : "Strong";
    return skew < 0 ? {
      label: `${strength} left tail`, short: `Left tail ${Math.abs(skew).toFixed(1)}`,
      description: "Most values cluster above the average, with a tail toward lower values.",
    } : {
      label: `${strength} right tail`, short: `Right tail ${Math.abs(skew).toFixed(1)}`,
      description: "Most values cluster below the average, with a tail toward higher values.",
    };
  };
  document.querySelector("#patience-family-label").textContent = skewDetails(config.patienceDistribution).label;
  document.querySelector("#patience-range-max").value = config.patienceRangeMax;
  document.querySelector("#crowd-count-value").textContent = config.count;
  document.querySelector("#people-count").value = config.count;
  document.querySelector("#people-count-number").value = config.count;
  const expectedStallVisitors = Math.round(config.count * config.stallNeedChance);
  const expectedWashOnly = config.count - expectedStallVisitors;
  const expectedPostStallWashers = expectedStallVisitors * config.washChance;
  document.querySelector("#summary-gender").textContent =
    `${Math.round(config.femaleChance * 100)}% F · ${Math.round((1 - config.femaleChance) * 100)}% M`;
  document.querySelector("#expected-stall-visitors").textContent = expectedStallVisitors;
  document.querySelector("#expected-wash-only").textContent = expectedWashOnly;
  document.querySelector("#expected-washers").textContent = Math.round(expectedWashOnly + expectedPostStallWashers);
  document.querySelector("#summary-stall-time").textContent = `${config.stallMean}s · ${skewDetails(config.stallDistribution).short}`;
  document.querySelector("#summary-wash-time").textContent = `${config.washMean}s · ${skewDetails(config.washDistribution).short}`;
  document.querySelector("#summary-walk-speed").textContent = `${config.walkingMean.toFixed(2)} m/s`;
  document.querySelector("#stall-distribution-output").textContent = `${config.stallMean}s ± ${config.stallDeviation}s`;
  document.querySelector("#wash-chance-output").textContent = `${Math.round(config.washChance * 100)}% wash`;
  document.querySelector("#gender-chance-output").textContent = `${Math.round(config.femaleChance * 100)}% female`;
  document.querySelector("#purpose-chance-output").textContent = `${Math.round(config.stallNeedChance * 100)}% need stall`;
  document.querySelector("#wash-distribution-output").textContent = `${config.washMean}s ± ${config.washDeviation}s`;
  document.querySelector("#walking-distribution-output").textContent =
    `${config.walkingMean.toFixed(2)} ± ${config.walkingDeviation.toFixed(2)} m/s`;
  document.querySelector("#stall-range-max").value = config.stallRangeMax;
  document.querySelector("#wash-range-max").value = config.washRangeMax;
  document.querySelector("#walking-range-max").value = config.walkingRangeMax;
  document.querySelector("#stall-family-label").textContent = skewDetails(config.stallDistribution).label;
  document.querySelector("#wash-family-label").textContent = skewDetails(config.washDistribution).label;
  document.querySelector("#walking-family-label").textContent = skewDetails(config.walkingDistribution).label;
  document.querySelector("#stall-family-description").innerHTML =
    `${skewDetails(config.stallDistribution).description} Drag <strong>tail</strong>, <strong>μ</strong>, or <strong>σ</strong> on the chart.`;
  document.querySelector("#wash-family-description").textContent =
    `${skewDetails(config.washDistribution).description} Everyone who washes is sampled from this curve.`;
  document.querySelector("#walking-family-description").textContent =
    `${skewDetails(config.walkingDistribution).description} Route time is distance divided by each person's speed.`;
  document.querySelector("#patience-family-description").textContent =
    `${skewDetails(config.patienceDistribution).description} This controls when people first lose patience.`;
}

function roundToStep(value, step) {
  // `toFixed` removes tiny floating-point tails such as 1.3000000000000003.
  return Number((Math.round(value / step) * step).toFixed(4));
}

function showPersonTooltip(event, person) {
  const tooltip = document.querySelector("#person-tooltip");
  const statusLabels = {
    waiting: "Waiting in restroom queue",
    enteringRestroom: "Entering restroom",
    exploring: "Exploring nearby aisles",
    returningToQueue: "Returning to the front of the indoor line",
    waitingInside: "Watching for an open stall",
    enteringStall: "Walking to stall",
    usingStall: "Using stall",
    movingToSink: "Walking to sink",
    movingToSinkWait: "Finding a clear sink waiting spot",
    waitingForSink: "Watching for an open sink",
    usingSink: "Washing hands",
    exiting: "Leaving restroom",
    routeBlocked: "No walkable route",
    recovered: "Removed by safeguard — not rated",
    done: "Finished",
  };
  tooltip.innerHTML = `
    <strong>Person ${String(person.id).padStart(2, "0")}</strong>
    <dl>
      <div><dt>Status</dt><dd>${statusLabels[person.status]}</dd></div>
      <div><dt>Gender</dt><dd>${person.gender === "female" ? "Female" : "Male"}</dd></div>
      <div><dt>Visit purpose</dt><dd>${person.needsStall ? "Stall" : "Wash only"}</dd></div>
      <div><dt>Stall visit</dt><dd>${person.needsStall ? `${person.duration.toFixed(1)}s` : "—"}</dd></div>
      <div><dt>Will wash</dt><dd>${person.willWash ? "Yes" : "No"}</dd></div>
      ${person.willWash ? `<div><dt>Wash time</dt><dd>${person.washDuration.toFixed(1)}s</dd></div>` : ""}
      <div><dt>Walk speed</dt><dd>${person.walkingSpeed.toFixed(2)} m/s</dd></div>
      <div><dt>Traffic delay</dt><dd>${(person.blockedMilliseconds / 1000).toFixed(1)}s</dd></div>
      <div><dt>Patience</dt><dd>${person.patienceSeconds?.toFixed(1) ?? "—"}s</dd></div>
      <div><dt>Queue wait</dt><dd>${person.waitTime === null ? "—" : `${person.waitTime.toFixed(1)}s`}</dd></div>
    </dl><p class="tooltip-review"><strong>${person.review?.stars ?? 5} / 5 ★</strong><br>${person.review?.message ?? "Easy visit. Everything flowed well."}</p>`;
  tooltip.hidden = false;
  const left = Math.min(event.clientX + 14, window.innerWidth - 226);
  const top = Math.min(event.clientY + 14, window.innerHeight - tooltip.offsetHeight - 12);
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function hidePersonTooltip() {
  document.querySelector("#person-tooltip").hidden = true;
}

// ---------------------------------------------------------------------------
// 9. USER INPUT: PAINT TOOLS, BUTTONS, KEYBOARD, AND ZOOM
// ---------------------------------------------------------------------------

function screenToFloorPoint(clientX, clientY) {
  const point = svg.node().createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const svgPoint = point.matrixTransform(svg.node().getScreenCTM().inverse());
  const [x, y] = d3.zoomTransform(svg.node()).invert([svgPoint.x, svgPoint.y]);
  return { x, y };
}

function setBuilderTool(tool) {
  cancelBuilderGesture();
  state.builderTool = tool;
  document.querySelectorAll(".piece-card").forEach((button) => {
    button.classList.toggle("is-tool-active", button.dataset.piece === tool);
    button.setAttribute("aria-pressed", String(button.dataset.piece === tool));
  });
  document.querySelector("#canvas-wrap").dataset.tool = tool;
  const hints = {
    select: "Select · drag a piece to move it. Esc cancels a move.",
    stall: "Stall · press near a wall, adjust the blue preview, release to place. Repeat to build a bank.",
    sink: "Sink · press, drag to adjust, release to place. Edges snap flush to nearby pieces.",
    wall: "Wall · press at the start, drag horizontally or vertically, release to finish.",
    door: "Door · press on a wall, slide the opening into position, release to place.",
    opening: "Passage · press on a wall, adjust the opening, release to place.",
    "stalls-sign": "To stalls arrow · place in a visible aisle. Rotate its arrow toward the next aisle or stall bank.",
    "exit-sign": "Exit arrow · place along the way out. Rotate to point toward a usable exit.",
  };
  document.querySelector("#builder-tool-hint").textContent = hints[tool];
  renderInterface();
}

function cancelBuilderGesture() {
  const gesture = state.builderGesture;
  state.builderGesture = null;
  builderPreview.style("display", "none");
  viewport.selectAll(".is-drag-origin").classed("is-drag-origin", false);
  if (gesture && svg.node().hasPointerCapture?.(gesture.pointerId)) {
    svg.node().releasePointerCapture(gesture.pointerId);
  }
}

function snapBuilderCoordinate(value) {
  return Math.round(value / WALL_SNAP) * WALL_SNAP;
}

function isBuilderPlacementOpen(type, placement, ignoredFixture = null) {
  const dimensions = type === "wall" ? getWallDimensions(placement)
    : getFixtureDimensions(placement, type);
  const bounds = type === "stall" ? ROOM : FLOOR;
  if (placement.x < bounds.x || placement.y < bounds.y
      || placement.x + dimensions.width > bounds.x + bounds.width
      || placement.y + dimensions.height > bounds.y + bounds.height) return false;
  if (type === "sign" && state.signs.some(sign => sign.id !== ignoredFixture?.id
    && rectanglesOverlap({ ...placement, ...dimensions }, { ...sign, width: SIGN_WIDTH, height: SIGN_HEIGHT }))) return false;
  return !getAllFixtures().some((fixture) =>
    !(fixture.type === ignoredFixture?.type && fixture.id === ignoredFixture?.id)
    // Walls can meet, cross, and overlap to make sealed junctions. They still
    // cannot be dragged through a sink, stall, or a deliberately cut opening.
    && !(type === "wall" && fixture.type === "wall")
    && rectanglesOverlap({ ...placement, ...dimensions }, fixture));
}

function findBuilderPlacement(type, x, y, fixture = null) {
  const ignored = fixture ? { type, id: fixture.id } : null;
  if (type === "stall") return findStallPlacement(x, y, fixture?.rotation ?? null, ignored);
  const dimensions = type === "wall" ? getWallDimensions(fixture)
    : getFixtureDimensions(fixture ?? { rotation: 0 }, type);
  const base = { ...fixture, x: snapBuilderCoordinate(x), y: snapBuilderCoordinate(y) };
  // An eight-pixel grid matches wall thickness. Nearby exact edges are also
  // candidates, so older off-grid pieces can still fit without a white gap.
  const xs = new Set([base.x - WALL_SNAP, base.x, base.x + WALL_SNAP]);
  const ys = new Set([base.y - WALL_SNAP, base.y, base.y + WALL_SNAP]);
  getAllFixtures().forEach((other) => {
    if (other.type === ignored?.type && other.id === ignored?.id) return;
    [other.x - dimensions.width, other.x, other.x + other.width].forEach((edge) => {
      if (Math.abs(edge - x) <= 12) xs.add(edge);
    });
    [other.y - dimensions.height, other.y, other.y + other.height].forEach((edge) => {
      if (Math.abs(edge - y) <= 12) ys.add(edge);
    });
  });
  const candidates = [...xs].flatMap((candidateX) => [...ys].map((candidateY) =>
    ({ ...base, x: candidateX, y: candidateY })));
  candidates.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  const placement = candidates.find((candidate) => isBuilderPlacementOpen(type, candidate, ignored));
  if (!placement) return null;
  return type === "wall" ? { x: placement.x, y: placement.y,
    orientation: placement.orientation, length: placement.length } : {
    x: placement.x, y: placement.y, rotation: fixture?.rotation ?? 0,
  };
}

function getDrawnWall(start, point) {
  const end = {
    x: clamp(snapBuilderCoordinate(point.x), FLOOR.x, FLOOR.x + FLOOR.width),
    y: clamp(snapBuilderCoordinate(point.y), FLOOR.y, FLOOR.y + FLOOR.height),
  };
  const horizontal = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
  return {
    x: horizontal ? Math.min(start.x, end.x) : start.x,
    y: horizontal ? start.y : Math.min(start.y, end.y),
    length: Math.max(WALL_SNAP, horizontal ? Math.abs(end.x - start.x) : Math.abs(end.y - start.y)),
    orientation: horizontal ? "horizontal" : "vertical",
  };
}

function updateBuilderPreview(gesture, point) {
  const { type, fixture } = gesture;
  let placement;
  let raw;
  if (type === "wall" && !fixture) {
    raw = getDrawnWall(gesture.start, point);
    placement = isBuilderPlacementOpen(type, raw) ? raw : null;
  } else if (type === "door" || type === "opening") {
    const kind = fixture?.kind ?? (type === "opening" ? "opening" : "door");
    const portalPoint = fixture ? {
      x: point.x - gesture.offset.x + (fixture.orientation === "horizontal" ? fixture.length / 2 : WALL_THICKNESS / 2),
      y: point.y - gesture.offset.y + (fixture.orientation === "vertical" ? fixture.length / 2 : WALL_THICKNESS / 2),
    } : point;
    placement = findDoorPlacement(portalPoint.x, portalPoint.y, kind, fixture);
    raw = placement ?? { x: snapBuilderCoordinate(point.x) - DOOR_LENGTH / 2,
      y: snapBuilderCoordinate(point.y), orientation: "horizontal", length: kind === "opening" ? 96 : DOOR_LENGTH };
  } else {
    const dimensions = getFixtureDimensions(fixture ?? { rotation: 0 }, type);
    const offset = fixture ? gesture.offset : { x: dimensions.width / 2, y: dimensions.height / 2 };
    raw = { ...fixture, x: point.x - offset.x, y: point.y - offset.y, rotation: fixture?.rotation ?? 0 };
    placement = findBuilderPlacement(type, raw.x, raw.y, fixture);
  }
  gesture.placement = placement;
  const shape = placement ?? raw;
  const dimensions = ["wall", "door", "opening"].includes(type)
    ? getWallDimensions(shape) : getFixtureDimensions(shape, type);
  const label = !placement ? "Cannot place here" : type === "wall"
    ? `${(shape.length / 16).toFixed(1)} ft wall` : fixture ? "Release to move" : "Release to place";
  builderPreview.style("display", null).classed("is-invalid", !placement).raise();
  builderPreview.select("rect").attr("x", shape.x).attr("y", shape.y)
    .attr("width", dimensions.width).attr("height", dimensions.height);
  builderPreview.select("text").attr("x", shape.x).attr("y", shape.y - 10).text(label);
}

function commitBuilderGesture(gesture) {
  const { type, fixture, placement } = gesture;
  if (fixture && !gesture.moved) return;
  if (!placement) {
    showToast(type === "stall" ? "A stall needs a clear space with its full back against a wall."
      : "There is no clear space here. Adjust the position and try again.");
    return;
  }
  if (type === "door" || type === "opening") {
    commitDoorPlacement(placement, fixture?.kind ?? (type === "opening" ? "opening" : "door"), fixture);
  } else if (fixture) {
    Object.assign(fixture, placement);
  } else if (type === "wall") {
    appendWallSegment(placement);
    state.selectedFixture = { type, id: state.walls.at(-1).id };
  } else if (type === "sign") {
    const sign = createWayfindingSign(placement.x, placement.y, gesture.signKind, placement.rotation);
    if (sign) state.selectedFixture = { type, id: sign.id };
  } else {
    const created = createFixtureAt(type, placement.x, placement.y, "horizontal", placement.rotation);
    if (created) state.selectedFixture = { type, id: created.id };
  }
  routeCache.clear();
  navigationCache.clear();
}

document.querySelectorAll(".piece-card").forEach((pieceCard) => {
  pieceCard.addEventListener("click", () => {
    if (state.mode === "build") setBuilderTool(pieceCard.dataset.piece);
  });
});

let suppressCanvasClick = false;
svg.on("pointerdown.builder", (event) => {
  if (state.mode !== "build" || event.button !== 0 || !event.isPrimary) return;
  const point = screenToFloorPoint(event.clientX, event.clientY);
  const node = event.target.closest?.(".stall-piece, .sink-piece, .wall-piece, .room-door, .wayfinding-sign");
  let type = state.builderTool;
  const signKind = type === "exit-sign" ? "exit" : "stalls";
  if (["stalls-sign", "exit-sign"].includes(type)) type = "sign";
  let fixture = null;
  if (type === "select") {
    if (!node) return;
    fixture = node.__data__;
    type = node.classList.contains("stall-piece") ? "stall"
      : node.classList.contains("sink-piece") ? "sink"
        : node.classList.contains("wall-piece") ? "wall"
          : node.classList.contains("wayfinding-sign") ? "sign" : "door";
    state.selectedFixture = { type, id: fixture.id };
    renderFixtures();
    renderInterface();
    d3.select(node).classed("is-drag-origin", true);
  }
  event.preventDefault();
  state.builderGesture = {
    type, fixture, signKind, pointerId: event.pointerId, moved: false,
    origin: point,
    start: { x: clamp(snapBuilderCoordinate(point.x), FLOOR.x, FLOOR.x + FLOOR.width - WALL_THICKNESS),
      y: clamp(snapBuilderCoordinate(point.y), FLOOR.y, FLOOR.y + FLOOR.height - WALL_THICKNESS) },
    offset: fixture ? { x: point.x - fixture.x, y: point.y - fixture.y } : null,
  };
  updateBuilderPreview(state.builderGesture, point);
  svg.node().setPointerCapture?.(event.pointerId);
});

svg.on("pointermove.builder", (event) => {
  if (state.mode !== "build") return;
  const gesture = state.builderGesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  const point = screenToFloorPoint(event.clientX, event.clientY);
  gesture.moved ||= Math.hypot(point.x - gesture.origin.x, point.y - gesture.origin.y) >= 3;
  updateBuilderPreview(gesture, point);
});

svg.on("pointerup.builder", (event) => {
  const gesture = state.builderGesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  updateBuilderPreview(gesture, screenToFloorPoint(event.clientX, event.clientY));
  commitBuilderGesture(gesture);
  cancelBuilderGesture();
  suppressCanvasClick = true;
  renderFixtures();
  renderInterface();
});
svg.on("pointercancel.builder lostpointercapture.builder", cancelBuilderGesture);

// Clicking blank floor space clears the selected stall.
svg.on("click", (event) => {
  if (suppressCanvasClick) {
    suppressCanvasClick = false;
    return;
  }
  if (event.target.closest?.(".stall-piece, .sink-piece, .wall-piece, .room-door, .wayfinding-sign")) return;
  if (event.target.closest?.(".person")) return;
  clearFollowedPerson();
  renderFollowedPerson();
  state.selectedFixture = null;
  renderFixtures();
  renderInterface();
});

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

document.querySelector('[data-action="next-step"]').addEventListener("click", () => {
  setMode({ build: "crowd", crowd: "test", test: "report", report: "test" }[state.mode]);
});
document.querySelector('[data-action="run"]').addEventListener("click", runSimulation);
document.querySelector('[data-action="pause"]').addEventListener("click", () => {
  if (!state.simulationRunning) return;
  state.simulationPaused = !state.simulationPaused;
  state.lastFrameTime = performance.now();
  renderInterface();
});
document.querySelector('[data-action="edit-crowd"]').addEventListener("click", () => setMode("crowd"));
document.querySelector('[data-action="crowd-to-test"]').addEventListener("click", () => {
  setMode("test");
});
document.querySelector('[data-action="sample-crowd"]').addEventListener("click", () => {
  generatePeople();
  const femaleCount = state.people.filter((person) => person.gender === "female").length;
  const washOnlyCount = state.people.filter((person) => !person.needsStall).length;
  document.querySelector("#crowd-sample-status").textContent =
    `${state.people.length} sampled · ${femaleCount} female · ${washOnlyCount} wash only`;
  showToast("A new crowd was sampled from your curves.");
});
document.querySelector('[data-action="delete"]').addEventListener("click", deleteSelectedFixture);
document.querySelector('[data-action="delete-toolbar"]').addEventListener("click", deleteSelectedFixture);
document.querySelector('[data-action="duplicate"]').addEventListener("click", duplicateSelectedFixture);
document.querySelector('[data-action="duplicate-inspector"]').addEventListener("click", duplicateSelectedFixture);
document.querySelector('[data-action="fill-row"]').addEventListener("click", () => fillSelectedLine("row"));
document.querySelector('[data-action="fill-row-inspector"]').addEventListener("click", () => fillSelectedLine("row"));
document.querySelector('[data-action="fill-column"]').addEventListener("click", () => fillSelectedLine("column"));
document.querySelector('[data-action="fill-column-inspector"]').addEventListener("click", () => fillSelectedLine("column"));
document.querySelector('[data-action="rotate"]').addEventListener("click", rotateSelectedFixture);
document.querySelector('[data-action="rotate-inspector"]').addEventListener("click", rotateSelectedFixture);
document.querySelector("#selected-door-access").addEventListener("change", (event) => {
  if (state.selectedFixture?.type !== "door") return;
  const door = state.doors.find((item) => item.id === state.selectedFixture.id);
  if (!door) return;
  door.access = event.target.value;
  routeCache.clear();
  renderFixtures();
  renderInterface();
});
for (const field of ["flow", "kind"]) {
  document.querySelector(`#selected-door-${field}`).addEventListener("change", (event) => {
    if (state.mode !== "build" || state.selectedFixture?.type !== "door") return;
    const door = state.doors.find((item) => item.id === state.selectedFixture.id);
    if (!door) return;
    door[field] = event.target.value;
    routeCache.clear();
    renderFixtures();
    renderInterface();
  });
}
document.querySelector('[data-action="clear"]').addEventListener("click", () => {
  if (state.simulationRunning) return;
  const shell = createStarterShell();
  state.stalls = [];
  state.sinks = [];
  state.nextStallId = 1;
  state.nextSinkId = 1;
  state.walls = shell.walls;
  state.doors = shell.doors;
  state.nextWallId = shell.nextWallId;
  state.nextDoorId = shell.nextDoorId;
  state.selectedFixture = null;
  renderFixtures();
  renderInterface();
  showToast("Starter shell restored and fixtures cleared.");
});

const peopleSlider = document.querySelector("#people-count");
peopleSlider.addEventListener("input", () => {
  state.crowdConfig.count = Number(peopleSlider.value);
  renderCrowdSummary();
});

document.querySelector("#people-count-number").addEventListener("change", (event) => {
  state.crowdConfig.count = Math.round(clamp(Number(event.target.value) || 1, 1, 1000));
  renderCrowdSummary();
});

document.querySelector("#stall-range-max").addEventListener("change", (event) => {
  const config = state.crowdConfig;
  config.stallRangeMax = clamp(Number(event.target.value) || 300, 60, 900);
  config.stallDeviation = clamp(config.stallDeviation, 5, config.stallRangeMax / 3);
  config.stallMean = clamp(config.stallMean, 10 + config.stallDeviation, config.stallRangeMax - config.stallDeviation);
  event.target.value = config.stallRangeMax;
  renderCrowdBuilder();
});

document.querySelector("#wash-range-max").addEventListener("change", (event) => {
  const config = state.crowdConfig;
  config.washRangeMax = clamp(Number(event.target.value) || 90, 30, 300);
  config.washDeviation = clamp(config.washDeviation, 2, config.washRangeMax / 3);
  config.washMean = clamp(config.washMean, 3 + config.washDeviation, config.washRangeMax - config.washDeviation);
  event.target.value = config.washRangeMax;
  renderCrowdBuilder();
});

document.querySelector("#walking-range-max").addEventListener("change", (event) => {
  const config = state.crowdConfig;
  config.walkingRangeMax = roundToStep(clamp(Number(event.target.value) || 2.2, 1.2, 4), 0.1);
  config.walkingDeviation = clamp(config.walkingDeviation, 0.05, Math.min(0.5, config.walkingRangeMax / 3));
  config.walkingMean = clamp(
    config.walkingMean,
    0.4 + config.walkingDeviation,
    config.walkingRangeMax - config.walkingDeviation,
  );
  event.target.value = config.walkingRangeMax;
  renderCrowdBuilder();
});
document.querySelector("#patience-range-max").addEventListener("change", (event) => {
  const config = state.crowdConfig;
  config.patienceRangeMax = clamp(Number(event.target.value) || 600, 60, 1800);
  config.patienceDeviation = clamp(config.patienceDeviation, 5, config.patienceRangeMax / 3);
  config.patienceMean = clamp(config.patienceMean, 10 + config.patienceDeviation, config.patienceRangeMax - config.patienceDeviation);
  renderCrowdBuilder();
});

document.querySelectorAll(".speed-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.simulationSpeed = Number(button.dataset.speed);
    document.querySelectorAll(".speed-button").forEach((item) =>
      item.classList.toggle("is-active", item === button),
    );
    renderInterface();
  });
});

document.addEventListener("keydown", (event) => {
  const target = event.target;
  const isTyping = target.matches?.("input, textarea, select") || target.isContentEditable;
  if (event.key === "Escape" && state.mode === "build") {
    setBuilderTool("select");
    return;
  }
  if (isTyping || state.mode !== "build" || !state.selectedFixture) return;

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    deleteSelectedFixture();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
    event.preventDefault();
    duplicateSelectedFixture();
  }
});

// Zoom is deliberately modest. The floor still feels like a level editor, but
// a beginner can read all coordinate logic without complex camera math.
const zoom = d3
  .zoom()
  .scaleExtent([0.8, 2.4])
  .filter((event) => event.type === "wheel" || event.type === "dblclick")
  .on("zoom", (event) => viewport.attr("transform", event.transform));
svg.call(zoom);
document.querySelector('[data-action="reset-view"]').addEventListener("click", () => {
  svg.transition().duration(350).call(zoom.transform, d3.zoomIdentity);
});

// ---------------------------------------------------------------------------
// 10. SMALL HELPERS
// ---------------------------------------------------------------------------

let toastTimer;
function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2300);
}

// Draw the initial empty state.
renderFixtures();
renderPeople();
renderCrowdBuilder();
renderInterface();
