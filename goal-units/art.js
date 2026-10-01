/** Original SVG illustrations for Goal Units. No images, fonts, or network needed. */
export const palette = {
  ink: "#193c46",
  paper: "#fff9e9",
  white: "#fffefa",
  sky: "#e2f1ef",
  turf: "#78ad73",
  turfDark: "#4d865d",
  mint: "#c8e5b8",
  brown: "#a65e37",
  pups: { fill: "#247cba", dark: "#175076", light: "#d4edf3", fur: "#efc58c" },
  cats: { fill: "#e99e35", dark: "#a9563b", light: "#ffebbf", fur: "#edb776" },
};

function colors(team) {
  return palette[team === "gold" || team === "cats" ? "cats" : "pups"];
}
function isCat(team) {
  return team === "cats" || team === "gold";
}
function group(parent, name, x = 0, y = 0, scale = 1, facing = 1) {
  return parent
    .append("g")
    .attr("data-art", name)
    .attr(
      "transform",
      `translate(${x},${y}) scale(${scale * facing},${scale})`,
    );
}
function shape(
  parent,
  tag,
  attrs,
  fill = "none",
  stroke = palette.ink,
  width = 3,
) {
  const node = parent
    .append(tag)
    .attr("fill", fill)
    .attr("stroke", stroke)
    .attr("stroke-width", width)
    .attr("stroke-linecap", "round")
    .attr("stroke-linejoin", "round");
  Object.entries(attrs).forEach(([key, value]) => node.attr(key, value));
  return node;
}
function path(parent, d, fill, stroke, width) {
  return shape(parent, "path", { d }, fill, stroke, width);
}
function circle(parent, cx, cy, r, fill, stroke = "none", width = 3) {
  return shape(parent, "circle", { cx, cy, r }, fill, stroke, width);
}
function ellipse(parent, cx, cy, rx, ry, fill, stroke = "none", width = 3) {
  return shape(parent, "ellipse", { cx, cy, rx, ry }, fill, stroke, width);
}
function line(parent, x1, y1, x2, y2, stroke = palette.ink, width = 3) {
  return shape(parent, "line", { x1, y1, x2, y2 }, "none", stroke, width);
}
function paw(parent, x, y, scale = 1, fill = palette.white) {
  const g = group(parent, "paw", x, y, scale);
  ellipse(g, 0, 4, 8, 6, fill);
  ellipse(g, -9, -4, 3.5, 4.5, fill);
  ellipse(g, -3, -9, 3.5, 4.5, fill);
  ellipse(g, 5, -9, 3.5, 4.5, fill);
  ellipse(g, 11, -3, 3.5, 4.5, fill);
  return g;
}
function catMark(parent, x, y, scale = 1, fill = palette.white) {
  const g = group(parent, "cat-mark", x, y, scale);
  path(
    g,
    "M-12,5 L-13,-12 L-4,-7 Q0,-10 5,-7 L13,-13 L12,5 Q0,17 -12,5Z",
    fill,
    "none",
  );
  line(g, -17, 0, -9, 2, fill, 2.4);
  line(g, -17, 7, -9, 5, fill, 2.4);
  line(g, 9, 2, 17, 0, fill, 2.4);
  line(g, 9, 5, 17, 7, fill, 2.4);
  return g;
}
function mark(parent, team, x, y, scale = 1, fill = palette.white) {
  return isCat(team)
    ? catMark(parent, x, y, scale, fill)
    : paw(parent, x, y, scale, fill);
}

export function football(
  parent,
  { x = 0, y = 0, scale = 1, rotation = 0 } = {},
) {
  const g = group(parent, "football", x, y, scale);
  const ball = g
    .append("g")
    .attr("data-part", "ball")
    .attr("transform", `rotate(${rotation})`);
  path(
    ball,
    "M-26,0 Q0,-27 26,0 Q0,27 -26,0Z",
    palette.brown,
    palette.ink,
    2.6,
  );
  path(ball, "M-20,0 Q0,-18 20,0 Q-1,-10 -20,0Z", "#c7824f", "none");
  path(ball, "M-19,-6 Q-13,0 -19,6 M19,-6 Q13,0 19,6", "none", "#f8e4bc", 3);
  line(ball, -8, -2, 8, -2, palette.white, 2);
  [-6, -2, 2, 6].forEach((v) => line(ball, v, -5, v, 1, palette.white, 1.8));
  return g;
}

export function helmet(
  parent,
  team = "pups",
  { x = 0, y = 0, scale = 1, facing = 1 } = {},
) {
  const c = colors(team);
  const g = group(parent, "helmet", x, y, scale, facing).attr(
    "data-team",
    team,
  );
  path(
    g,
    "M-43,12 C-48,-17 -32,-39 -8,-40 C18,-42 38,-28 41,-8 L24,-6 L19,23 L-18,27 Q-35,26 -43,12Z",
    c.fill,
    palette.ink,
    4,
  );
  path(g, "M-34,-17 Q-27,-31 -12,-32", "none", c.light, 4);
  if (isCat(team)) {
    path(g, "M0,-39 Q14,-25 15,-7 M10,-38 Q24,-24 25,-8", "none", c.dark, 4);
  } else {
    path(
      g,
      "M1,-39 L17,-24 L9,-24 L21,-9 L11,-12 L7,-21 L-1,-22 L8,-26Z",
      palette.white,
      "none",
    );
  }
  path(g, "M25,-5 L39,-7 L35,15 L20,20Z", "#f8dcb1", palette.ink, 2.5);
  circle(g, 30, 0, 2, palette.ink);
  circle(g, 0, 10, 6, c.dark, palette.ink, 2);
  circle(g, 0, 10, 2, c.light);
  mark(g, team, -20, -3, 0.83);
  path(g, "M20,1 L52,3 L50,25 L20,23 L18,9", "none", palette.ink, 4);
  path(
    g,
    "M20,3 L49,5 M22,13 L50,14 M23,22 L49,23 M36,5 L35,22",
    "none",
    "#dbe4df",
    2,
  );
  line(g, 7, 16, 25, 24, palette.paper, 3);
  circle(g, 23, 25, 3, palette.paper, palette.ink, 1.4);
  return g;
}

function animalFace(parent, team, { sleepy = false } = {}) {
  const c = colors(team);
  const cat = isCat(team);
  const g = parent.append("g").attr("data-part", "head");
  const ears = g.append("g").attr("data-part", "ears");
  if (cat) {
    path(
      ears,
      "M-31,-19 L-35,-56 L-9,-38 M13,-38 L36,-56 L32,-16",
      c.fur,
      palette.ink,
      3.5,
    );
    path(
      ears,
      "M-28,-35 L-29,-46 L-18,-37 M22,-37 L30,-46 L28,-33",
      "#d78372",
      "none",
    );
  } else {
    path(
      ears,
      "M-22,-36 Q-49,-45 -45,-7 Q-41,15 -28,-5 L-16,-27Z",
      "#be895e",
      palette.ink,
      3.5,
    );
    path(
      ears,
      "M24,-36 Q48,-43 44,-7 Q39,12 29,-4 L16,-26Z",
      "#be895e",
      palette.ink,
      3.5,
    );
  }
  path(
    g,
    "M-33,-17 Q-34,-41 0,-43 Q34,-41 34,-15 L31,7 Q23,29 0,29 Q-25,27 -32,8Z",
    c.fur,
    palette.ink,
    3.5,
  );
  if (!cat) ellipse(g, -17, -12, 13, 17, "#b98055");
  if (cat) {
    path(g, "M-9,-39 L-5,-29 M0,-42 L0,-29 M9,-39 L5,-29", "none", c.dark, 3.5);
    path(
      g,
      "M-32,-2 L-23,1 M-31,7 L-24,8 M32,-2 L23,1 M31,7 L24,8",
      "none",
      c.dark,
      3,
    );
  }
  [-14, 14].forEach((eyeX) => {
    if (sleepy)
      path(
        g,
        `M${eyeX - 4},-9 Q${eyeX},-5 ${eyeX + 4},-9`,
        "none",
        palette.ink,
        3,
      );
    else {
      ellipse(g, eyeX, -10, 4, 5.5, palette.ink);
      circle(g, eyeX + 1, -12, 1.4, palette.white);
    }
  });
  path(
    g,
    "M-20,-22 Q-15,-25 -10,-22 M10,-22 Q15,-25 20,-22",
    "none",
    palette.ink,
    2,
  );
  ellipse(g, -8, 8, 12, 10, "#fff1d6");
  ellipse(g, 8, 8, 12, 10, "#fff1d6");
  path(g, "M-6,2 Q0,-1 6,2 L0,8Z", palette.ink, palette.ink, 2);
  path(g, "M0,8 L0,12 M-8,13 Q0,22 8,13", "none", palette.ink, 2.5);
  if (!sleepy) path(g, "M-4,18 Q0,27 4,18", "#dd827a", palette.ink, 1.5);
  if (cat) {
    path(
      g,
      "M-21,5 L-41,1 M-22,10 L-43,12 M21,5 L41,1 M22,10 L43,12",
      "none",
      palette.ink,
      1.8,
    );
  }
  ellipse(g, -25, 3, 5, 3, "#de9680");
  ellipse(g, 25, 3, 5, 3, "#de9680");
  return g;
}

export function mascot(
  parent,
  team = "pups",
  { x = 0, y = 0, scale = 1, pose = "happy" } = {},
) {
  const c = colors(team);
  const cat = isCat(team);
  const g = group(parent, "mascot", x, y, scale).attr("data-team", team);
  ellipse(g, 0, 64, 39, 5, "#244c3d", "none").attr("opacity", 0.12);
  const tail = g.append("g").attr("data-part", "tail");
  path(
    tail,
    cat ? "M25,30 Q62,40 51,9 Q47,-3 41,3" : "M26,31 Q54,27 46,12 Q41,8 36,17",
    "none",
    palette.ink,
    cat ? 14 : 19,
  );
  path(
    tail,
    cat ? "M25,30 Q62,40 51,9 Q47,-3 41,3" : "M26,31 Q54,27 46,12 Q41,8 36,17",
    "none",
    c.fur,
    cat ? 8 : 13,
  );
  path(
    g,
    "M-24,29 L-23,53 L-5,55 L-3,33 M5,33 L7,55 L24,54 L23,29",
    c.fur,
    palette.ink,
    3.5,
  );
  path(
    g,
    "M-25,48 Q-39,48 -34,61 L-5,61 L-5,51Z M6,51 L25,48 Q40,50 35,61 L6,61Z",
    c.dark,
    palette.ink,
    3,
  );
  line(g, -29, 57, -12, 57, palette.white, 2.3);
  line(g, 12, 57, 30, 57, palette.white, 2.3);
  const arms = g.append("g").attr("data-part", "arms");
  const raised = pose === "happy" || pose === "cheer";
  path(
    arms,
    raised ? "M-22,-6 Q-39,-2 -45,-28" : "M-23,-5 Q-44,5 -39,23",
    "none",
    palette.ink,
    17,
  );
  path(
    arms,
    raised ? "M-22,-6 Q-39,-2 -45,-28" : "M-23,-5 Q-44,5 -39,23",
    "none",
    c.fur,
    11,
  );
  circle(
    arms,
    raised ? -45 : -39,
    raised ? -29 : 24,
    9,
    c.fur,
    palette.ink,
    2.5,
  );
  path(arms, "M22,-4 Q41,4 42,23", "none", palette.ink, 17);
  path(arms, "M22,-4 Q41,4 42,23", "none", c.fur, 11);
  circle(arms, 42, 24, 9, c.fur, palette.ink, 2.5);
  path(
    g,
    "M-20,-16 L-34,-5 L-29,9 L-23,7 L-27,35 Q0,42 28,35 L23,7 L30,10 L35,-5 L20,-16Z",
    c.fill,
    palette.ink,
    3.5,
  );
  path(g, "M-11,-14 Q0,-2 11,-14", "none", palette.white, 4);
  path(g, "M-26,27 Q0,33 26,27", "none", c.light, 5);
  mark(g, team, 0, 12, 0.95);
  animalFace(g.append("g").attr("transform", "translate(0,-37)"), team, {
    sleepy: pose === "sleepy",
  });
  return g;
}

export function player(
  parent,
  team = "pups",
  { x = 0, y = 0, scale = 1, facing = 1, pose = "ready" } = {},
) {
  const c = colors(team);
  const g = group(parent, "player", x, y, scale, facing).attr(
    "data-team",
    team,
  );
  ellipse(g, 0, 67, 39, 5, "#244c3d", "none").attr("opacity", 0.15);
  const run = pose === "run" || pose === "running" || pose === "kick";
  const arms = g.append("g").attr("data-part", "arms");
  path(
    arms,
    pose === "catch"
      ? "M15,12 L31,-6 L44,-19"
      : pose === "throw"
        ? "M15,10 L-4,-6 L13,-18"
        : "M15,12 L38,27",
    "none",
    palette.ink,
    17,
  );
  path(
    arms,
    pose === "catch"
      ? "M15,12 L31,-6 L44,-19"
      : pose === "throw"
        ? "M15,10 L-4,-6 L13,-18"
        : "M15,12 L38,27",
    "none",
    c.fur,
    11,
  );
  path(
    g,
    run
      ? "M-13,37 L-22,56 L-38,53 M13,37 L27,45 L39,34"
      : "M-13,38 L-17,60 M13,38 L21,60",
    "none",
    palette.ink,
    18,
  );
  path(
    g,
    run
      ? "M-13,37 L-22,56 L-38,53 M13,37 L27,45 L39,34"
      : "M-13,38 L-17,60 M13,38 L21,60",
    "none",
    palette.paper,
    12,
  );
  path(
    g,
    run ? "M-44,52 L-30,54 M37,34 L44,26" : "M-26,63 L-10,63 M16,63 L32,63",
    "none",
    c.dark,
    10,
  );
  path(
    g,
    "M-19,-2 Q0,-10 22,-1 L27,25 L21,43 L-24,43 L-28,24Z",
    c.fill,
    palette.ink,
    3.5,
  );
  path(g, "M-24,31 L22,31", "none", c.light, 5);
  mark(g, team, 0, 17, 0.8);
  const frontArm = g.append("g").attr("data-part", "front-arm");
  path(
    frontArm,
    pose === "catch"
      ? "M-20,10 L12,0 L38,-16"
      : pose === "throw"
        ? "M-20,10 L-33,-10 L-22,-21"
        : "M-21,11 L-13,27 L8,20",
    "none",
    palette.ink,
    15,
  );
  path(
    frontArm,
    pose === "catch"
      ? "M-20,10 L12,0 L38,-16"
      : pose === "throw"
        ? "M-20,10 L-33,-10 L-22,-21"
        : "M-21,11 L-13,27 L8,20",
    "none",
    c.fur,
    9,
  );
  helmet(g, team, { x: 0, y: -29, scale: 0.88 });
  return g;
}

export function goalpost(parent, { x = 0, y = 0, scale = 1 } = {}) {
  const g = group(parent, "goalpost", x, y, scale);
  path(
    g,
    "M0,74 L0,0 M-48,-102 L-48,0 L48,0 L48,-102",
    "none",
    palette.ink,
    13,
  );
  path(g, "M0,74 L0,0 M-48,-102 L-48,0 L48,0 L48,-102", "none", "#ffd66f", 8);
  line(g, -48, -97, -48, -12, "#fff0b8", 2);
  line(g, 48, -97, 48, -12, "#fff0b8", 2);
  shape(
    g,
    "rect",
    { x: -10, y: 42, width: 20, height: 34, rx: 5 },
    "#e9b948",
    palette.ink,
    2.5,
  );
  return g;
}

export function scoreIcon(parent, type, { x = 0, y = 0, size = 70 } = {}) {
  const g = group(parent, "score-icon", x, y, size / 70).attr(
    "data-score",
    type,
  );
  circle(g, 0, 2, 32, "#1e4245", "none").attr("opacity", 0.09);
  circle(g, 0, 0, 31, palette.white, palette.ink, 2.4);
  if (type === "touchdown") {
    circle(g, 0, 0, 26, "#f3dcbd");
    football(g, { scale: 0.9, rotation: -28 });
  } else if (type === "fieldGoal" || type === "field-goal") {
    circle(g, 0, 0, 26, "#ffecb8");
    path(g, "M0,22 L0,2 M-17,-20 L-17,2 L17,2 L17,-20", "none", palette.ink, 8);
    path(g, "M0,22 L0,2 M-17,-20 L-17,2 L17,2 L17,-20", "none", "#efb940", 5);
    football(g, { x: 0, y: -13, scale: 0.29, rotation: -65 });
  } else if (type === "safety") {
    circle(g, 0, 0, 26, "#d4eeec");
    path(
      g,
      "M-20,-18 Q0,-14 20,-18 L18,7 Q13,20 0,25 Q-13,20 -18,7Z",
      "#599fab",
      palette.ink,
      2.5,
    );
    paw(g, 0, 1, 1.05, palette.white);
  } else if (type === "extraKick" || type === "extra-kick") {
    circle(g, 0, 0, 26, "#eee0ef");
    path(
      g,
      "M0,-24 L6,-13 L19,-12 L10,-3 L12,10 L0,4 L-11,10 L-9,-3 L-18,-12 L-5,-13Z",
      "#a77daf",
      palette.ink,
      2,
    );
    path(
      g,
      "M-12,2 L-1,4 L-3,13 Q9,16 17,13 Q24,13 24,23 L-15,23Z",
      "#bd6854",
      palette.ink,
      2.5,
    );
    path(g, "M-1,10 L6,12 M-1,14 L6,16", "none", palette.white, 2);
  }
  return g;
}

export function fan(
  parent,
  team = "pups",
  { x = 0, y = 0, scale = 1, costume = "foam" } = {},
) {
  const c = colors(team);
  const g = group(parent, "fan", x, y, scale)
    .attr("data-team", team)
    .attr("data-costume", costume);
  mascot(g, team, {
    scale: 0.83,
    y: 12,
    pose: costume === "popcorn" ? "ready" : "happy",
  });
  const prop = g.append("g").attr("data-part", "costume");
  if (costume === "foam" || costume === "paw") {
    path(
      prop,
      "M-48,-15 L-58,-30 Q-64,-40 -56,-43 L-51,-38 L-55,-66 Q-55,-73 -49,-73 Q-44,-73 -44,-65 L-41,-43 L-40,-61 Q-39,-67 -34,-66 L-30,-63 L-27,-45 L-25,-54 Q-22,-60 -17,-57 L-13,-38 L-15,-18 L-20,-11Z",
      c.fill,
      palette.ink,
      3,
    );
    paw(prop, -34, -33, 0.88, palette.white);
    path(prop, "M-44,-9 L-44,1 L-21,0 L-20,-9", c.dark, palette.ink, 2.5);
  } else if (costume === "fish" || costume === "fish-hat") {
    path(
      prop,
      "M-35,-55 Q-3,-82 29,-58 L47,-72 L45,-46 L29,-51 Q-3,-29 -35,-55Z",
      "#84bab9",
      palette.ink,
      3,
    );
    path(
      prop,
      "M-1,-70 L6,-83 L14,-69 M0,-47 L11,-38 L15,-50",
      "#4d9292",
      palette.ink,
      2.5,
    );
    circle(prop, -21, -57, 4, palette.white, palette.ink, 2);
    circle(prop, -22, -57, 1.5, palette.ink);
    path(
      prop,
      "M-9,-62 Q-3,-55 -9,-48 M8,-60 Q14,-54 8,-48",
      "none",
      "#477c7c",
      2,
    );
  } else if (costume === "scarf") {
    path(prop, "M-26,-9 Q0,4 26,-9 L28,4 Q0,17 -28,4Z", c.dark, palette.ink, 3);
    path(prop, "M14,6 L31,6 L35,49 L18,54Z", c.fill, palette.ink, 3);
    [-16, -4, 8, 20].forEach((v) =>
      line(prop, v, -2, v + 1, 6, palette.white, 5),
    );
    [17, 29, 41].forEach((v) => line(prop, 19, v, 31, v - 2, palette.white, 5));
    [19, 25, 31].forEach((v) => line(prop, v, 52, v + 1, 59, c.dark, 2));
  } else if (costume === "popcorn") {
    path(prop, "M-22,12 L22,12 L17,50 L-17,50Z", "#fff2d3", palette.ink, 3);
    [-11, 0, 11].forEach((v) => line(prop, v, 18, v * 0.78, 46, "#cf6d53", 6));
    [
      [-17, 9],
      [-9, 2],
      [2, 4],
      [12, 3],
      [18, 11],
      [-3, 13],
      [8, 14],
    ].forEach(([cx, cy]) =>
      circle(prop, cx, cy, 7, "#ffdf84", palette.ink, 1.6),
    );
    circle(prop, -9, 4, 2, "#fff7cf");
    circle(prop, 12, 2, 2, "#fff7cf");
  } else if (costume === "cape") {
    path(
      prop,
      "M-26,-4 L-50,51 Q-29,42 -19,51 L-15,10Z M26,-4 L50,51 Q29,42 19,51 L15,10Z",
      c.dark,
      palette.ink,
      3,
    );
    path(
      prop,
      "M-25,-55 L-18,-80 L-3,-65 L10,-84 L20,-66 L35,-78 L31,-52Z",
      "#f5d06c",
      palette.ink,
      3,
    );
    circle(prop, 5, -62, 4, c.fill, palette.ink, 1.5);
  }
  return g;
}

export function field(parent, { endTeam = "cats" } = {}) {
  const c = colors(endTeam);
  const g = group(parent, "field");
  shape(
    g,
    "rect",
    { x: 0, y: 0, width: 960, height: 520, rx: 22 },
    palette.sky,
    "none",
  );
  circle(g, 849, 65, 33, "#f9daa0");
  circle(g, 849, 65, 44, "#f9daa0").attr("opacity", 0.2);
  const clouds = g.append("g").attr("data-part", "clouds");
  [
    [135, 65, 1],
    [431, 97, 0.7],
    [684, 48, 0.65],
  ].forEach(([x, y, scale]) => {
    const cloud = group(clouds, "cloud", x, y, scale);
    path(
      cloud,
      "M-55,13 Q-64,-8 -38,-13 Q-35,-39 -11,-30 Q8,-47 25,-24 Q56,-30 58,-3 Q79,16 51,20 L-42,20Z",
      "#fffdf3",
      "none",
    );
  });
  path(
    g,
    "M0,157 Q160,107 300,161 Q467,117 600,161 Q792,118 960,164 L960,252 L0,252Z",
    "#c1d7b3",
    "none",
  );
  shape(
    g,
    "rect",
    { x: 24, y: 174, width: 912, height: 65, rx: 6 },
    "#abcbb5",
    "none",
  );
  [188, 213].forEach((row, rowIndex) => {
    for (let i = 0; i < 37; i += 1) {
      const cx = 35 + i * 24 + (rowIndex ? 9 : 0);
      const fill = ["#79a29a", "#cdab75", "#72999e", "#bba780"][i % 4];
      circle(g, cx, row, 6, fill);
      path(
        g,
        `M${cx - 7},${row + 15} Q${cx - 8},${row + 5} ${cx},${row + 5} Q${cx + 8},${row + 5} ${cx + 7},${row + 15}Z`,
        fill,
        "none",
      );
    }
  });
  path(g, "M19,236 L941,236", "none", "#f2e9cf", 7);
  shape(
    g,
    "rect",
    { x: 16, y: 247, width: 928, height: 257, rx: 15 },
    palette.turf,
    "none",
  );
  [16, 248, 480, 712].forEach((x) =>
    shape(
      g,
      "rect",
      { x, y: 248, width: 116, height: 255 },
      "#6da16a",
      "none",
    ).attr("opacity", 0.42),
  );
  shape(
    g,
    "rect",
    { x: 790, y: 248, width: 153, height: 255, rx: 12 },
    c.fill,
    "none",
  ).attr("opacity", 0.28);
  [132, 248, 364, 480, 596, 712].forEach((x) => {
    line(g, x, 264, x, 484, "#d9ecc8", 2);
    [314, 405].forEach((y) => line(g, x - 5, y, x + 5, y, "#e7f0d7", 2));
  });
  line(g, 790, 251, 790, 499, palette.white, 5);
  shape(
    g,
    "rect",
    { x: 29, y: 263, width: 899, height: 224, rx: 3 },
    "none",
    "#e4ecd0",
    2.5,
  );
  const emblem = mark(g, endTeam, 869, 375, 2.5, "#fff9df");
  emblem.attr("opacity", 0.6);
  [
    [63, 467],
    [305, 291],
    [545, 456],
    [740, 290],
  ].forEach(([x, y]) =>
    path(g, `M${x},${y} l-3,-7 M${x},${y} l4,-6`, "none", "#548559", 1.7),
  );
  return g;
}
