import { PAGES, SCORES } from "./content.js";
import * as Art from "./art.js";
import { sixths, words } from "./model.js";
import { PUZZLES, mountPuzzle } from "./puzzles.js";

const d3 = window.d3;
const $ = (selector) => document.querySelector(selector);
const svg = d3.select("#scene");
const ink = "#20364b",
  cream = "#fff9e9",
  mint = "#dfeee4";
const colors = {
  touchdown: "#df9850",
  fieldGoal: "#e4b83f",
  safety: "#599fab",
  extraKick: "#a77daf",
};
const scoreKeys = Object.keys(SCORES);
const BAR_WIDTH = 612,
  BAR_HEIGHT = 72;
const prefersReduced = matchMedia("(prefers-reduced-motion: reduce)");
let motion = !prefersReduced.matches,
  motionChosen = false;
let index = 0,
  epoch = 0,
  busy = false,
  opened = false;
const running = new Set(),
  discoveries = new Set(),
  knownPages = new Set();
const message = (value) => {
  $("#page-result").textContent = value;
};
let unmountPuzzle = null;
let storyExpanded = false;

function tween(ms, frame) {
  if (!motion) {
    frame(1);
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const job = {
      timer: null,
      stop() {
        this.timer.stop();
        running.delete(this);
        resolve(false);
      },
    };
    job.timer = d3.timer((elapsed) => {
      const t = motion ? Math.min(1, elapsed / ms) : 1;
      frame(d3.easeCubicInOut(t));
      if (t === 1) {
        job.timer.stop();
        running.delete(job);
        resolve(true);
      }
    });
    running.add(job);
  });
}
async function sequence(work) {
  if (busy) return;
  busy = true;
  const version = epoch;
  try {
    await work();
  } finally {
    if (version === epoch) busy = false;
  }
}
function text(parent, value, x, y, size = 30, fill = ink, className = "") {
  return parent
    .append("text")
    .attr("x", x)
    .attr("y", y)
    .attr("text-anchor", "middle")
    .attr("font-size", size)
    .attr("fill", fill)
    .attr("class", `art-label ${className}`)
    .text(value);
}
function rect(parent, x, y, width, height, fill = cream, radius = 22) {
  return parent
    .append("rect")
    .attr("x", x)
    .attr("y", y)
    .attr("width", width)
    .attr("height", height)
    .attr("rx", radius)
    .attr("fill", fill);
}
function panel(parent = svg, x = 64, y = 340, width = 832, height = 242) {
  const g = parent.append("g").attr("class", "math-panel");
  rect(g, x, y + 7, width, height, "#163e3920");
  rect(g, x, y, width, height, cream)
    .attr("stroke", "#d4dec9")
    .attr("stroke-width", 2);
  return g;
}
function hotspot(
  group,
  { label, activate, box = [-80, -85, 160, 170], secret = false, id = "" },
) {
  group
    .attr("role", "button")
    .attr("tabindex", 0)
    .attr("aria-label", label)
    .attr(
      "class",
      `${group.attr("class") || ""} hotspot ${secret ? "secret" : "primary-target"}`,
    )
    .attr("data-action", id || label);
  rect(group, ...box, "transparent", 22).attr("class", "hit-area");
  rect(group, ...box, "none", 22)
    .attr("class", "focus-outline")
    .attr("pointer-events", "none");
  const act = (event) => {
    event.stopPropagation();
    activate(group);
  };
  group.on("click", act).on("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      act(event);
    }
  });
  return group;
}
function discover(id, line, target) {
  discoveries.add(id);
  $("#discoveries").textContent = `${discoveries.size} / 6 surprises found`;
  target?.classed("discovered", true);
  message(line);
}
function symbol(type, x, y, { size = 68, label = true, parent = svg } = {}) {
  const g = parent
    .append("g")
    .attr("transform", `translate(${x},${y})`)
    .attr("data-score", type);
  Art.scoreIcon(g, type, { size });
  if (label) text(g, SCORES[type].label, 0, size / 2 + 30, 26);
  return g;
}
function die(parent, { x = 0, y = 0, size = 62 } = {}) {
  const g = parent
    .append("g")
    .attr("transform", `translate(${x},${y})`)
    .attr("data-art", "die");
  rect(g, -size / 2, -size / 2, size, size, cream, size * 0.2)
    .attr("stroke", ink)
    .attr("stroke-width", 4);
  for (const [dx, dy] of [
    [-0.23, -0.23],
    [0.23, -0.23],
    [0, 0],
    [-0.23, 0.23],
    [0.23, 0.23],
  ])
    g.append("circle")
      .attr("cx", dx * size)
      .attr("cy", dy * size)
      .attr("r", size * 0.075)
      .attr("fill", ink);
  return g;
}
function sticker(type, x, y, callback, opts = {}) {
  const g = svg.append("g").attr("transform", `translate(${x},${y})`);
  rect(g, -80, -72, 160, 150, cream)
    .attr("stroke", "#d8d4c6")
    .attr("stroke-width", 2);
  Art.scoreIcon(g, type, { y: -12, size: 68 });
  text(g, opts.caption || SCORES[type].label, 0, 56, 25);
  return hotspot(g, {
    label:
      opts.label ||
      `Use ${SCORES[type].label.toLowerCase()} score piece: ${SCORES[type].words}`,
    activate: callback,
    box: [-80, -72, 160, 150],
    id: opts.id || `sticker-${type}`,
  });
}
function bar({
  x = 174,
  y = 395,
  fill = 0,
  divisions = 6,
  type = "touchdown",
  parent = svg,
} = {}) {
  // Quantities use sixths internally; the drawing reveals only this lesson's parts.
  const width = BAR_WIDTH,
    height = BAR_HEIGHT;
  const g = parent
    .append("g")
    .attr("class", "goal-bar")
    .attr("data-filled", fill)
    .attr("data-capacity", 6)
    .attr("data-divisions", divisions)
    .attr("transform", `translate(${x},${y})`);
  const cell = width / 6;
  rect(g, -5, -5, width + 10, height + 10, ink, 14).attr(
    "class",
    "unit-outline",
  );
  const pieces = g.append("g").attr("class", "unit-pieces");
  const groups = g
    .append("g")
    .attr("class", "unit-groups")
    .attr("aria-hidden", "true");
  let shades = d3.range(6).map((d) => (d < fill ? colors[type] : mint));
  function draw() {
    pieces
      .selectAll(".unit-cell")
      .data(d3.range(0, 6, 6 / divisions))
      .join("rect")
      .attr("class", "unit-cell")
      .attr("data-start", (d) => d)
      .attr("x", (d) => d * cell + 3)
      .attr("y", 3)
      .attr("width", width / divisions - 6)
      .attr("height", height - 6)
      .attr("rx", 8)
      .attr("fill", (d) => shades[d]);
    g.attr("data-divisions", divisions);
    groups.raise();
  }
  function set(amount, score = type) {
    g.attr("data-filled", amount);
    shades = d3.range(6).map((d) => (d < amount ? colors[score] : mint));
    draw();
  }
  function paint(start, end, score) {
    for (let i = start; i < end; i++) shades[i] = colors[score];
    g.attr("data-filled", end);
    draw();
  }
  async function divide(count, animate = false) {
    if (count === divisions) return true;
    groups.selectAll("*").remove();
    g.attr("data-group-size", null);
    if (animate) {
      const cuts = g
        .append("g")
        .attr("class", "division-reveal")
        .attr("aria-hidden", "true");
      const lines = cuts
        .selectAll("line")
        .data(d3.range(1, count))
        .join("line")
        .attr("x1", (d) => (d * width) / count)
        .attr("x2", (d) => (d * width) / count)
        .attr("y1", 3)
        .attr("y2", 3)
        .attr("stroke", ink)
        .attr("stroke-width", 6);
      const complete = await tween(550, (t) =>
        lines.attr("y2", 3 + (height - 6) * t),
      );
      cuts.remove();
      if (!complete) return false;
    }
    divisions = count;
    draw();
    return true;
  }
  function outlineGroups(size = 0) {
    groups.selectAll("*").remove();
    if (!size || divisions !== 6 || 6 % size) {
      g.attr("data-group-size", null);
      return;
    }
    g.attr("data-group-size", size);
    groups
      .selectAll("rect")
      .data(d3.range(0, 6, size))
      .join("rect")
      .attr("x", (start) => start * cell - 1)
      .attr("y", -10)
      .attr("width", size * cell + 2)
      .attr("height", height + 20)
      .attr("rx", 15)
      .attr("fill", "none")
      .attr("stroke", "#fff9e9")
      .attr("stroke-width", 5)
      .attr("vector-effect", "non-scaling-stroke");
  }
  draw();
  return {
    g,
    set,
    paint,
    divide,
    outlineGroups,
    get divisions() {
      return divisions;
    },
    x,
    y,
    cell,
    height,
  };
}
function pictureEquation(types, x, y, parent = svg) {
  const count = types.length,
    spacing = Math.min(105, 660 / (count + 1)),
    start = x - ((count + 1) * spacing) / 2;
  types.forEach((type, i) => {
    Art.scoreIcon(parent, type, { x: start + i * spacing, y, size: 49 });
    if (i < count - 1)
      text(parent, "+", start + (i + 0.5) * spacing, y + 9, 28);
  });
  text(parent, "=", start + (count - 0.3) * spacing, y + 9, 31);
  Art.scoreIcon(parent, "touchdown", {
    x: start + (count + 0.45) * spacing,
    y,
    size: 60,
  });
}
function background({ field = false, endTeam = "cats" } = {}) {
  if (field) {
    Art.field(svg, { endTeam });
    rect(svg, 0, 515, 960, 85, "#c9dac2", 0);
  } else {
    rect(svg, 0, 0, 960, 600, "#dfeee4", 0);
    svg
      .append("path")
      .attr("d", "M0 360 Q220 290 480 365 T960 345 V600 H0Z")
      .attr("fill", "#c3d9bf");
    [
      [90, 80],
      [775, 58],
    ].forEach(([x, y]) => {
      const cloud = svg.append("g").attr("class", "ambient-drift");
      [0, 35, 70].forEach((dx) =>
        cloud
          .append("ellipse")
          .attr("cx", x + dx)
          .attr("cy", y)
          .attr("rx", 40)
          .attr("ry", 22)
          .attr("fill", "#f8fcf2"),
      );
    });
  }
}
function sign(value, x = 480, y = 65, width = 540) {
  rect(svg, x - width / 2, y - 34, width, 64, ink, 16);
  text(svg, value, x, y + 8, 28, cream);
}
function curveBall(ball, p, ms = 1100) {
  svg
    .append("path")
    .attr("class", "flight-path")
    .attr("d", `M${p[0]} ${p[1]} Q${p[2]} ${p[3]} ${p[4]} ${p[5]}`)
    .attr("fill", "none")
    .attr("stroke", "#fff7d9")
    .attr("stroke-width", 4)
    .attr("stroke-dasharray", "9 12");
  ball.raise();
  return tween(ms, (t) => {
    const u = 1 - t,
      x = u * u * p[0] + 2 * u * t * p[2] + t * t * p[4],
      y = u * u * p[1] + 2 * u * t * p[3] + t * t * p[5];
    ball.attr("transform", `translate(${x},${y}) rotate(${t * 540})`);
  });
}
async function fillBar(target, start, end, type, origin = { x: 480, y: 270 }) {
  // Move each named fraction as one connected piece. Existing pieces keep their colors.
  const width = (end - start) * target.cell;
  const piece = svg
    .append("g")
    .attr("class", "moving-piece")
    .attr("aria-hidden", "true");
  const step = 6 / target.divisions;
  for (let i = 0; i < end - start; i += step)
    rect(
      piece,
      i * target.cell + 3,
      3,
      step * target.cell - 6,
      target.height - 6,
      colors[type],
      8,
    )
      .attr("stroke", ink)
      .attr("stroke-width", 2);
  rect(piece, -3, -3, width + 6, target.height + 6, "none", 12)
    .attr("stroke", colors[type])
    .attr("stroke-width", 5);
  const sx = origin.x - width / 2,
    sy = origin.y - target.height / 2,
    ex = target.x + start * target.cell,
    ey = target.y;
  const complete = await tween(850, (t) =>
    piece.attr(
      "transform",
      `translate(${sx + (ex - sx) * t},${sy + (ey - sy) * t})`,
    ),
  );
  piece.remove();
  if (complete) {
    target.paint(start, end, type);
  }
  return complete;
}

function renderCover() {
  background({ field: true });
  sign("WELCOME TO PATCHWORK PARK", 480, 63, 620);
  const pup = Art.mascot(svg, "pups", { x: 255, y: 310, scale: 1.65 }),
    cat = Art.mascot(svg, "cats", { x: 705, y: 310, scale: 1.65 });
  hotspot(pup, {
    label: "Meet the Barkside Pups",
    activate: () => message("Barkside Pups: big paws, bigger cheers!"),
  });
  hotspot(cat, {
    label: "Meet the Rooftop Cats",
    activate: () => message("Rooftop Cats: quick feet, excellent whiskers!"),
  });
  panel(svg, 126, 427, 708, 142);
  const story = svg.append("g").attr("transform", "translate(318,498)");
  rect(story, -145, -49, 290, 98, "#fffdf4", 24)
    .attr("stroke", "#bdcdb9")
    .attr("stroke-width", 3);
  Art.football(story, { x: -91, y: -5, scale: 0.82 });
  text(story, "READ THE STORY", 35, 5, 25);
  hotspot(story, {
    label: "Read the Goal Units story",
    box: [-145, -75, 290, 150],
    activate: () => go(1),
    id: "start-story",
  });
  const challenge = svg.append("g").attr("transform", "translate(642,498)");
  rect(challenge, -145, -49, 290, 98, "#fff2d5", 24)
    .attr("stroke", "#d5b46b")
    .attr("stroke-width", 3);
  die(challenge, { x: -94, y: 0, size: 54 });
  text(challenge, "ROLL A GOAL", 34, 5, 25);
  hotspot(challenge, {
    label: "Open a new random Goal Unit challenge",
    box: [-145, -75, 290, 150],
    activate: () => go(PAGES.findIndex((page) => page.id === "challenge")),
    id: "start-challenge",
  });
}
function renderTeams() {
  background();
  sign("BARKSIDE PUPS", 257, 65, 364);
  sign("ROOFTOP CATS", 703, 65, 364);
  const pup = Art.mascot(svg, "pups", { x: 257, y: 290, scale: 1.7 }),
    cat = Art.mascot(svg, "cats", { x: 703, y: 290, scale: 1.7 });
  hotspot(pup, {
    label: "Cheer with the Pups mascot",
    activate: () => message("Paws up! WOOF, WOOF!"),
  });
  hotspot(cat, {
    label: "Cheer with the Cats mascot",
    activate: () => message("Whiskers out! ME-OW!"),
  });
  const f1 = Art.fan(svg, "pups", {
    x: 150,
    y: 514,
    scale: 0.85,
    costume: "foam",
  });
  const f2 = Art.fan(svg, "cats", {
    x: 470,
    y: 514,
    scale: 0.85,
    costume: "fish",
  });
  const f3 = Art.fan(svg, "pups", {
    x: 795,
    y: 514,
    scale: 0.85,
    costume: "scarf",
  });
  hotspot(f1, {
    label: "Explore the giant foam paw",
    box: [-90, -95, 180, 190],
    secret: true,
    id: "foam-paw",
    activate: (g) => {
      if (!g.select(".little-paw").size()) {
        const paw = g
          .append("g")
          .attr("class", "little-paw")
          .attr("transform", "translate(-40,-85)");
        paw.append("ellipse").attr("rx", 6).attr("ry", 5).attr("fill", cream);
        [-8, 0, 8].forEach((cx) =>
          paw
            .append("circle")
            .attr("cx", cx)
            .attr("cy", -8)
            .attr("r", 3)
            .attr("fill", cream),
        );
      }
      discover("foam", "Surprise! A little paw is hiding on the giant paw.", g);
    },
  });
  hotspot(f2, {
    label: "Explore the fish hat",
    box: [-90, -95, 180, 190],
    secret: true,
    id: "fish-hat",
    activate: (g) => {
      if (!g.select(".fish-speech").size())
        text(g, "BLOOP!", 0, -108, 29, ink, "fish-speech");
      discover(
        "fish",
        "Bloop! A fish hat has joined the Cats cheering squad.",
        g,
      );
    },
  });
  hotspot(f3, {
    label: "Explore the long scarf",
    box: [-90, -95, 180, 190],
    secret: true,
    id: "long-scarf",
    activate: (g) => {
      if (!g.select(".scarf-ribbon").size())
        g.append("path")
          .attr("class", "scarf-ribbon")
          .attr("d", "M20 20 Q150 80 110 -10 Q80 -80 0 -70")
          .attr("fill", "none")
          .attr("stroke", "#3075a5")
          .attr("stroke-width", 16);
      discover(
        "scarf",
        "That scarf goes all the way around the cheering section!",
        g,
      );
    },
  });
}
function renderTouchdown() {
  background({ field: true });
  Art.player(svg, "pups", { x: 840, y: 265, pose: "catch" });
  const defender = Art.player(svg, "cats", { x: 635, y: 280, facing: -1 });
  Art.player(svg, "pups", { x: 215, y: 285, pose: "throw" });
  const ball = Art.football(svg, { x: 260, y: 260 });
  panel();
  const goal = bar({ fill: 0, divisions: 1 });
  const caption = text(svg, "A touchdown fills the whole.", 480, 525, 31);
  async function play(intercept = false) {
    goal.set(0);
    caption.text("Here comes the pass!");
    svg.selectAll(".flight-path").remove();
    if (
      !(await curveBall(
        ball,
        intercept
          ? [260, 260, 465, 95, 635, 235]
          : [260, 260, 550, 10, 840, 218],
      ))
    )
      return;
    if (intercept) {
      caption.text("The Cats caught it! No touchdown.");
      discover(
        "interception",
        "Interception! The Cats caught the pass. No Goal Unit this time.",
        defender,
      );
    } else {
      if (!(await fillBar(goal, 0, 6, "touchdown"))) return;
      caption.text("One touchdown. One whole Goal Unit.");
      message(
        "Touchdown! The Pups have one whole Goal Unit. Tap the football to play again.",
      );
    }
  }
  hotspot(ball, {
    label: "Throw a touchdown pass",
    box: [-82, -78, 164, 156],
    id: "throw-pass",
    activate: () => sequence(() => play()),
  });
  hotspot(defender, {
    label: "Let the Cats try to catch the pass",
    id: "interception",
    secret: true,
    activate: () => sequence(() => play(true)),
  });
}
function renderWhole() {
  background();
  const stamp = symbol("touchdown", 480, 152, { size: 116 });
  panel(svg, 65, 265, 830, 304);
  const whole = bar({ y: 330, fill: 6, divisions: 1 });
  const caption = text(svg, "This is our ONE.", 480, 490, 35);
  function show() {
    return sequence(async () => {
      whole.set(0);
      if (!(await fillBar(whole, 0, 6, "touchdown", { x: 480, y: 152 })))
        return;
      caption.text("One touchdown. One whole.");
      message(
        "The touchdown piece fills the entire strip: one whole Goal Unit. Keep this whole in mind.",
      );
    });
  }
  hotspot(stamp, {
    label: "Match the touchdown piece to one whole Goal Unit",
    activate: show,
    box: [-90, -88, 180, 185],
    id: "match-whole",
  });
  hotspot(whole.g, {
    label: "Fill the whole strip with one touchdown",
    activate: show,
    box: [-12, -27, 636, 150],
  });
}
function renderKick(extra = false) {
  background({ field: true, endTeam: extra ? "cats" : "pups" });
  Art.goalpost(svg, { x: 810, y: 180, scale: 0.98 });
  Art.player(svg, extra ? "pups" : "cats", { x: 376, y: 274, pose: "kick" });
  Art.player(svg, extra ? "pups" : "cats", { x: 405, y: 302, scale: 0.52 });
  const ball = Art.football(svg, { x: 420, y: 300, rotation: -70 });
  if (extra) panel(svg, 64, 318, 832, 268);
  else panel();
  const type = extra ? "extraKick" : "fieldGoal",
    amount = SCORES[type].pieces;
  let unit;
  if (extra) {
    bar({ y: 354, fill: 6, divisions: 1 });
    unit = bar({ y: 465, fill: 0, type, divisions: 1 });
    text(svg, "one whole touchdown", 480, 340, 24);
    text(svg, "a little extra", 480, 453, 24);
  } else unit = bar({ fill: 0, type, divisions: 1 });
  const caption = text(
    svg,
    extra ? "A little kick after a touchdown." : "Watch the Cats’ field goal.",
    480,
    extra ? 575 : 534,
    extra ? 27 : 31,
  );
  hotspot(ball, {
    label: extra
      ? "Kick the extra kick after a touchdown"
      : "Kick a field goal",
    box: [-90, -90, 180, 180],
    id: "kick",
    activate: () =>
      sequence(async () => {
        unit.set(0);
        unit.divide(1);
        svg.selectAll(".flight-path").remove();
        if (!(await curveBall(ball, [420, 300, 620, -35, 810, 110], 1150)))
          return;
        caption.text(
          extra
            ? "Same whole. Six equal pieces."
            : "Same whole. Two equal pieces.",
        );
        if (!(await unit.divide(extra ? 6 : 2, true))) return;
        if (!(await fillBar(unit, 0, amount, type))) return;
        if (!extra) {
          await tween(360, () => {});
          if (!(await unit.divide(6, true))) return;
          unit.outlineGroups(3);
        }
        caption.text(
          extra
            ? "One whole… and one sixth more."
            : "One half = three sixths of a Goal Unit.",
        );
        svg.selectAll(".earned-icon").remove();
        symbol(type, 125, extra ? 498 : 400, {
          size: 58,
          label: false,
        }).classed("earned-icon", true);
        message(
          extra
            ? "The touchdown stays whole. The extra kick adds one of six equal pieces: one sixth."
            : "A field goal fills one of two equal halves. On our six-box ruler, that same half covers three sixths.",
        );
      }),
  });
}
function renderCollection(type) {
  background();
  const amount = SCORES[type].pieces,
    needed = 6 / amount;
  sign(
    type === "fieldGoal"
      ? "TWO EQUAL HALVES"
      : type === "safety"
        ? "THREE EQUAL THIRDS"
        : "SIX EQUAL SIXTHS",
    480,
    53,
    600,
  );
  const selected = new Set();
  panel(svg, 65, 354, 830, 230);
  const unit = bar({ y: 395, fill: 0, type, divisions: 6 });
  unit.outlineGroups(amount);
  const caption = text(
    svg,
    `Collect ${needed === 2 ? "both" : needed} matching pieces.`,
    480,
    518,
    31,
  );
  const spots =
    needed === 6
      ? [
          [240, 162],
          [480, 162],
          [720, 162],
          [240, 313],
          [480, 313],
          [720, 313],
        ]
      : needed === 3
        ? [
            [240, 228],
            [480, 228],
            [720, 228],
          ]
        : [
            [330, 228],
            [630, 228],
          ];
  spots.forEach(([x, y], i) => {
    const item = symbol(type, x, y, {
      size: 124,
      label: false,
    });
    hotspot(item, {
      label: `Place ${SCORES[type].words} piece ${i + 1} of ${needed}`,
      box: [-84, -75, 168, 150],
      id: `collect-${i}`,
      activate: () =>
        sequence(async () => {
          if (selected.has(i)) {
            message("That piece is already in the whole. Try another!");
            return;
          }
          selected.add(i);
          item.attr("aria-pressed", "true");
          item.select('[data-art="score-icon"]').attr("opacity", 0.55);
          const check = item.append("g").attr("aria-hidden", "true");
          check
            .append("circle")
            .attr("cx", 51)
            .attr("cy", -32)
            .attr("r", 18)
            .attr("fill", "#2a745c");
          text(check, "✓", 51, -24, 25, "#fff");
          const total = selected.size * amount;
          if (!(await fillBar(unit, total - amount, total, type, { x, y })))
            return;
          if (total === 6) {
            caption
              .attr("y", 497)
              .text(
                `${needed === 2 ? "Two halves" : needed === 3 ? "Three thirds" : "Six sixths"} make one whole!`,
              );
            const equation = svg
              .append("g")
              .attr("class", "collection-equation");
            pictureEquation(Array(needed).fill(type), 480, 540, equation);
            text(
              svg,
              `${Array(needed).fill(sixths(amount)).join(" + ")} = 6⁄6 = 1 whole`,
              480,
              581,
              24,
              "#476260",
              "fraction-notation",
            );
            message(
              `All the pieces fit! ${needed} equal pieces make one whole Goal Unit.`,
            );
          } else {
            caption.text(`${words(total)} of the whole`);
            message(
              `${selected.size} piece${selected.size > 1 ? "s" : ""} collected. Find another matching piece.`,
            );
          }
        }),
    });
  });
}
function renderFans() {
  background();
  sign("THE CHEERING SECTION", 480, 59, 630);
  const specs = [
    [
      "pups",
      220,
      "foam",
      "paw-hat",
      "That foam paw is bigger than its fan. WOOF!",
    ],
    [
      "cats",
      480,
      "popcorn",
      "popcorn",
      "Pop! A popcorn mouse is hiding in the bucket.",
    ],
    [
      "pups",
      745,
      "scarf",
      "jersey",
      "Surprise! A little fan is hiding inside that scarf.",
    ],
  ];
  specs.forEach(([team, x, costume, id, line]) => {
    const fan = Art.fan(svg, team, { x, y: 365, scale: 1.7, costume });
    hotspot(fan, {
      label: `Explore the ${costume} costume`,
      box: [-80, -112, 160, 192],
      id,
      secret: true,
      activate: (g) => {
        if (id === "popcorn") {
          if (!g.select(".mouse").size()) {
            const mouse = g.append("g").attr("class", "mouse");
            mouse
              .append("circle")
              .attr("cx", 0)
              .attr("cy", 8)
              .attr("r", 15)
              .attr("fill", "#c4b5bf");
            [-12, 12].forEach((cx) =>
              mouse
                .append("circle")
                .attr("cx", cx)
                .attr("cy", -6)
                .attr("r", 9)
                .attr("fill", "#e4c8d6"),
            );
            [-5, 5].forEach((cx) =>
              mouse
                .append("circle")
                .attr("cx", cx)
                .attr("cy", 8)
                .attr("r", 2)
                .attr("fill", ink),
            );
          }
          discover("popcorn", line, g);
        } else if (id === "jersey") {
          if (!g.select(".small-fan").size())
            Art.mascot(g, "pups", { x: 20, y: 13, scale: 0.43 }).classed(
              "small-fan",
              true,
            );
          discover("jersey", line, g);
        } else {
          if (!g.select(".paw-cheer").size())
            text(g, "WOOF!", 0, -115, 29, ink, "paw-cheer");
          message(line);
        }
      },
    });
  });
  panel(svg, 154, 508, 652, 67);
  text(svg, "Every fan has a little secret.", 480, 550, 30);
}
function renderSafety() {
  background({ field: true, endTeam: "cats" });
  const runner = Art.player(svg, "cats", { x: 850, y: 260, facing: -1 });
  Art.football(runner, { x: -25, y: 0, scale: 0.8 });
  const defender = Art.player(svg, "pups", { x: 580, y: 273 });
  sign("CATS’ OWN END ZONE", 791, 72, 305);
  panel();
  const unit = bar({ fill: 0, type: "safety", divisions: 1 });
  const caption = text(
    svg,
    "The Cats are in their own end zone.",
    480,
    525,
    30,
  );
  const play = () =>
    sequence(async () => {
      unit.set(0);
      unit.divide(1);
      if (
        !(await tween(1000, (t) =>
          defender.attr("transform", `translate(${580 + 196 * t},273)`),
        ))
      )
        return;
      caption.text("Same whole. Three equal pieces.");
      if (!(await unit.divide(3, true))) return;
      if (!(await fillBar(unit, 0, 2, "safety"))) return;
      await tween(360, () => {});
      if (!(await unit.divide(6, true))) return;
      unit.outlineGroups(2);
      caption.text("One third = two sixths of a Goal Unit.");
      svg.selectAll(".earned-icon").remove();
      symbol("safety", 125, 400, { size: 58, label: false }).classed(
        "earned-icon",
        true,
      );
      message(
        "The Cats’ ball carrier is stopped in the Cats’ own end zone. A safety is one third of a Goal Unit, the same amount as two sixths.",
      );
    });
  hotspot(runner, {
    label: "See the Cat ball carrier stopped for a safety",
    id: "safety-stop",
    activate: play,
  });
  hotspot(defender, { label: "Let the Pup make the stop", activate: play });
}
function renderCompare() {
  background();
  text(svg, "SAME WHOLE. DIFFERENT PIECES.", 480, 60, 31);
  [
    ["fieldGoal", 3, "Two equal pieces: halves."],
    ["safety", 2, "Three equal pieces: thirds."],
    ["extraKick", 1, "Six equal pieces: sixths."],
  ].forEach(([type, amount, label], i) => {
    const y = 116 + i * 150,
      target = symbol(type, 104, y + 29, { size: 64, label: false });
    const unit = bar({ x: 238, y, fill: amount, type, divisions: 6 });
    unit.outlineGroups(amount);
    const equivalence =
      amount === 3
        ? "A half = three sixths."
        : amount === 2
          ? "A third = two sixths."
          : "A sixth = one sixth.";
    const caption = text(svg, `${label} ${equivalence}`, 544, y + 105, 24);
    hotspot(target, {
      label: `Compare ${SCORES[type].words}: ${label}`,
      id: `compare-${type}`,
      box: [-82, -75, 164, 150],
      activate: () =>
        sequence(async () => {
          svg.selectAll(".comparison-outline").remove();
          rect(unit.g, -12, -8, BAR_WIDTH + 24, BAR_HEIGHT + 16, "none")
            .attr("class", "comparison-outline")
            .attr("stroke", colors[type])
            .attr("stroke-width", 6);
          unit.outlineGroups(amount);
          caption.text(equivalence);
          message(
            `${equivalence} The shaded piece has not grown or shrunk. We added lines, not more score.`,
          );
        }),
    });
  });
  text(
    svg,
    "A half is bigger than a third. A third is bigger than a sixth.",
    480,
    575,
    24,
  );
}
function renderBeyond() {
  background();
  const td = symbol("touchdown", 335, 167, { size: 100 });
  text(svg, "+", 480, 180, 48);
  const star = symbol("extraKick", 635, 167, { size: 88 });
  panel(svg, 54, 294, 852, 288);
  bar({ y: 330, fill: 6, divisions: 1 });
  const extra = bar({
    y: 448,
    fill: 0,
    type: "extraKick",
  });
  text(svg, "one whole", 480, 316, 26);
  const label = text(svg, "and a little more?", 480, 435, 26);
  hotspot(td, {
    label: "Remember the whole touchdown",
    box: [-86, -75, 172, 170],
    activate: () =>
      message(
        "The touchdown already fills its whole strip. The extra piece belongs in the next strip.",
      ),
  });
  hotspot(star, {
    label: "Add one extra kick to one touchdown",
    id: "beyond-whole",
    box: [-86, -75, 172, 170],
    activate: () =>
      sequence(async () => {
        extra.set(0);
        if (!(await fillBar(extra, 0, 1, "extraKick"))) return;
        label.text("and one sixth");
        svg.selectAll(".beyond-label").remove();
        text(
          svg,
          "6⁄6 + 1⁄6 = 7⁄6 = 1⅙ Goal Units",
          480,
          563,
          29,
          "#476260",
          "beyond-label fraction-notation",
        );
        message(
          "One whole and one sixth. A fraction can tell us about more than one whole, too.",
        );
      }),
  });
}
function renderPoints() {
  background();
  text(svg, "TWO NAMES FOR THE SAME AMOUNT", 480, 61, 30);
  panel(svg, 65, 316, 830, 268);
  const unit = bar({ fill: 6, y: 380 }),
    label = text(svg, "One Goal Unit = 6 regular points", 480, 511, 32);
  const cellLabels = unit.g.append("g");
  d3.range(6).forEach((i) =>
    text(cellLabels, "1", i * unit.cell + unit.cell / 2, 47, 28),
  );
  scoreKeys.forEach((type, i) =>
    sticker(
      type,
      156 + i * 216,
      197,
      () => {
        const amount = SCORES[type].pieces;
        unit.set(amount, type);
        cellLabels
          .selectAll("text")
          .attr("opacity", (_, n) => (n < amount ? 1 : 0.28));
        label.text(
          `${SCORES[type].fraction} Goal Unit = ${sixths(amount)} = ${amount} ${amount === 1 ? "point" : "points"}`,
        );
        message(
          `${SCORES[type].label}: ${SCORES[type].words} of a Goal Unit. On a regular scoreboard, ${amount} ${amount === 1 ? "point" : "points"}.`,
        );
      },
      { label: `Translate ${SCORES[type].label} into regular points` },
    ),
  );
}
function renderEnding() {
  background();
  const pup = Art.mascot(svg, "pups", { x: 166, y: 196, scale: 1.25 }),
    cat = Art.mascot(svg, "cats", { x: 796, y: 196, scale: 1.25 });
  text(svg, "YOUR GOAL UNIT COLLECTION", 480, 49, 31);
  panel(svg, 57, 292, 846, 292);
  const unit = bar({ y: 431, fill: 6, divisions: 6 }),
    label = text(svg, "One whole. So many ways to make it.", 480, 552, 29);
  scoreKeys.forEach((type, i) => {
    const item = symbol(type, 186 + i * 196, 354, { size: 65, label: false });
    hotspot(item, {
      label: `Remember ${SCORES[type].words}: ${SCORES[type].label}`,
      box: [-79, -75, 158, 150],
      id: `ending-${type}`,
      activate: () => {
        const amount = SCORES[type].pieces;
        unit.divide(6);
        unit.set(amount, type);
        unit.outlineGroups(amount);
        label.text(
          `${SCORES[type].words} · ${SCORES[type].fraction} = ${sixths(amount)} Goal Unit`,
        );
        message(
          `${SCORES[type].label}. ${amount === 6 ? "One makes a whole." : `${6 / amount} equal pieces make one whole.`}`,
        );
      },
    });
  });
  const repeat = svg.append("g").attr("transform", "translate(340,171)");
  rect(repeat, -110, -60, 220, 115, cream, 32)
    .attr("stroke", "#cfcfb9")
    .attr("stroke-width", 3);
  text(repeat, "↶ Read again", 0, 9, 27);
  hotspot(repeat, {
    label: "Read the story again",
    box: [-110, -75, 220, 150],
    id: "read-again",
    activate: () => go(0),
  });
  const challenge = svg.append("g").attr("transform", "translate(620,171)");
  rect(challenge, -110, -60, 220, 115, "#fff2d5", 32)
    .attr("stroke", "#d5b46b")
    .attr("stroke-width", 3);
  die(challenge, { x: -69, y: 0, size: 45 });
  text(challenge, "Roll a goal", 35, 9, 26);
  hotspot(challenge, {
    label: "Open a new random Goal Unit challenge",
    box: [-110, -75, 220, 150],
    id: "ending-challenge",
    activate: () => go(PAGES.findIndex((page) => page.id === "challenge")),
  });
  hotspot(pup, { label: "Visit the Pups fans again", activate: () => go(6) });
  hotspot(cat, { label: "Visit the Cats fans again", activate: () => go(1) });
}
const renderers = {
  cover: renderCover,
  teams: renderTeams,
  touchdown: renderTouchdown,
  whole: renderWhole,
  fieldGoal: () => renderKick(false),
  halves: () => renderCollection("fieldGoal"),
  fans: renderFans,
  safety: renderSafety,
  thirds: () => renderCollection("safety"),
  extraKick: () => renderKick(true),
  sixths: () => renderCollection("extraKick"),
  compare: renderCompare,
  beyond: renderBeyond,
  points: renderPoints,
  ending: renderEnding,
};
function currentHash() {
  try {
    return decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  } catch {
    return "";
  }
}
function go(n) {
  const target = PAGES[Math.max(0, Math.min(PAGES.length - 1, n))];
  if (currentHash() === target.id) render();
  else location.hash = `/${target.id}`;
}
function render() {
  unmountPuzzle?.();
  unmountPuzzle = null;
  epoch++;
  for (const job of running) job.stop();
  busy = false;
  svg.selectAll("*").remove();
  const found = PAGES.findIndex((page) => page.id === currentHash());
  index = Math.max(0, found);
  if (found < 0) history.replaceState(null, "", `#/${PAGES[0].id}`);
  const page = PAGES[index];
  knownPages.add(index);
  $("#page-title").textContent = page.title;
  $("#page-kicker").textContent = page.chapter;
  storyExpanded = false;
  $("#story-toggle").setAttribute("aria-expanded", "false");
  $("#story-toggle").setAttribute("aria-label", "Show more story");
  $("#story-toggle").firstElementChild.textContent = "More story";
  $("#page-prose").replaceChildren(
    ...page.paragraphs.map((value, paragraphIndex) => {
      const p = document.createElement("p");
      p.textContent = value;
      p.className = paragraphIndex ? "story-more" : "story-lead";
      p.hidden = paragraphIndex > 0;
      return p;
    }),
  );
  $("#story-toggle").hidden = page.paragraphs.length < 2;
  $("#page-hint").textContent = page.hint;
  $("#page-count").textContent = `${index + 1} / ${PAGES.length}`;
  $("#previous-page").disabled = index === 0;
  $("#next-page").disabled = index === PAGES.length - 1;
  message("");
  svg.append("title").attr("id", "scene-title").text(page.title);
  svg.append("desc").attr("id", "scene-description").text(page.description);
  const isPuzzle = Boolean(PUZZLES[page.id]);
  $("#scene-wrap").hidden = isPuzzle;
  $("#puzzle-activity").hidden = !isPuzzle;
  if (isPuzzle) {
    unmountPuzzle = mountPuzzle($("#puzzle-activity"), page.id, {
      motion: () => motion,
    });
  } else {
    $("#puzzle-activity").replaceChildren();
    renderers[page.id]();
  }
  svg.selectAll("text").attr("aria-hidden", "true");
  $("#page-dots").replaceChildren(
    ...PAGES.map((p, i) => {
      const dot = document.createElement("span");
      dot.className = `page-dot${i === index ? " is-current" : knownPages.has(i) ? " is-read" : ""}`;
      return dot;
    }),
  );
  $("#page-announcement").textContent =
    `Page ${index + 1} of ${PAGES.length}. ${page.title}`;
  document.title = `${page.title} — Goal Units!`;
  $("#page").classList.remove("is-entering");
  void $("#page").offsetWidth;
  $("#page").classList.add("is-entering");
  if (opened) {
    $("#page-title").focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  opened = true;
}
function setMotion(value) {
  motion = value;
  document.documentElement.classList.toggle("still", !motion);
  document.documentElement.classList.toggle(
    "motion-opt-in",
    motion && motionChosen,
  );
  $("#motion-toggle").textContent = motion ? "Pause motion" : "Play motion";
  $("#motion-toggle").setAttribute("aria-pressed", String(!motion));
}
$("#motion-toggle").addEventListener("click", () => {
  motionChosen = true;
  setMotion(!motion);
});
prefersReduced.addEventListener("change", (event) => {
  if (!motionChosen) setMotion(!event.matches);
});
$("#clue-toggle").addEventListener("click", () => {
  const visible = document.documentElement.classList.toggle("show-clues");
  $("#clue-toggle").setAttribute("aria-pressed", String(visible));
  $("#clue-toggle").textContent = visible ? "Hide clues" : "Show clues";
});
$("#story-toggle").addEventListener("click", () => {
  storyExpanded = !storyExpanded;
  $("#story-toggle").setAttribute("aria-expanded", String(storyExpanded));
  $("#story-toggle").setAttribute(
    "aria-label",
    storyExpanded ? "Show less story" : "Show more story",
  );
  $("#story-toggle").firstElementChild.textContent = storyExpanded
    ? "Less story"
    : "More story";
  document.querySelectorAll("#page-prose .story-more").forEach((paragraph) => {
    paragraph.hidden = !storyExpanded;
  });
});
$("#previous-page").addEventListener("click", () => go(index - 1));
$("#next-page").addEventListener("click", () => go(index + 1));
window.addEventListener("hashchange", render);
window.addEventListener("keydown", (event) => {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.defaultPrevented ||
    event.target.closest('[role="button"],button,input,select,textarea')
  )
    return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    go(index + 1);
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    go(index - 1);
  }
});
let start = null;
svg
  .on("pointerdown", (event) => {
    start = null;
    if (event.target.closest(".hotspot")) return;
    start = { x: event.clientX, y: event.clientY };
  })
  .on("pointerup", (event) => {
    if (!start) return;
    const dx = event.clientX - start.x,
      dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 1.4)
      go(index + (dx < 0 ? 1 : -1));
  })
  .on("pointercancel", () => {
    start = null;
  });
let navigationIdleTimer = null;
function wakeNavigation() {
  document.documentElement.classList.remove("navigation-idle");
  clearTimeout(navigationIdleTimer);
  navigationIdleTimer = setTimeout(
    () => document.documentElement.classList.add("navigation-idle"),
    1800,
  );
}
for (const eventName of ["pointerdown", "pointermove", "keydown", "scroll"]) {
  window.addEventListener(eventName, wakeNavigation, { passive: true });
}
setMotion(motion);
render();
wakeNavigation();
