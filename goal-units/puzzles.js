import { SCORES } from "./content.js";
import { fraction, sixths, words } from "./model.js";
import { scoreIcon } from "./art.js";
import {
  addPiece,
  removePiece,
  totalPieces,
  solutionKey,
  enumerateSolutions,
  validateSelection,
  chooseChallengeTarget,
} from "./puzzle-model.js";

const d3 = window.d3;
const allTypes = Object.keys(SCORES);
export const PUZZLES = Object.freeze({
  compose: { target: 6, types: ["fieldGoal", "safety", "extraKick"] },
  "puzzle-thirds": { target: 8, types: allTypes },
  "puzzle-mix": { target: 10, types: allTypes },
  "extra-rule": { target: 7, types: ["touchdown", "extraKick"], paired: true },
  "score-hunt": { target: 12, types: allTypes, paired: true, hunt: true },
  challenge: { types: allTypes, paired: true, hunt: true, random: true },
});
// In-memory only: revisiting a page keeps a child's work; refresh starts anew.
const sessions = new Map();
const colors = {
  touchdown: "#df9850",
  fieldGoal: "#e4b83f",
  safety: "#599fab",
  extraKick: "#a77daf",
};
const ink = "#20364b";

function element(tag, className = "", value = "") {
  const result = document.createElement(tag);
  result.className = className;
  if (value) result.textContent = value;
  return result;
}
function icon(parent, type, size = 56) {
  const drawing = d3
    .select(parent)
    .append("svg")
    .attr("viewBox", "-36 -36 72 72")
    .attr("width", size)
    .attr("height", size)
    .attr("aria-hidden", "true")
    .attr("focusable", "false");
  scoreIcon(drawing, type, { size: 68 });
}
function toolIcon(parent, kind) {
  const drawing = d3
    .select(parent)
    .append("svg")
    .attr("viewBox", "0 0 32 32")
    .attr("width", 28)
    .attr("height", 28)
    .attr("aria-hidden", "true");
  if (kind === "roll") {
    drawing
      .append("rect")
      .attr("x", 4)
      .attr("y", 4)
      .attr("width", 24)
      .attr("height", 24)
      .attr("rx", 6)
      .attr("fill", "#fff8e6")
      .attr("stroke", ink)
      .attr("stroke-width", 2.5);
    for (const [x, y] of [
      [10, 10],
      [22, 10],
      [16, 16],
      [10, 22],
      [22, 22],
    ])
      drawing
        .append("circle")
        .attr("cx", x)
        .attr("cy", y)
        .attr("r", 2.2)
        .attr("fill", ink);
  } else if (kind === "clear") {
    drawing
      .append("path")
      .attr("d", "M5 19 L18 5 Q20 3 22 5 L29 12 L15 27 H11Z")
      .attr("fill", "#e6a399")
      .attr("stroke", ink)
      .attr("stroke-width", 2);
    drawing
      .append("path")
      .attr("d", "M5 19 L11 13 L21 21 L15 27 H11Z")
      .attr("fill", "#fff9e9")
      .attr("stroke", ink)
      .attr("stroke-width", 2);
    drawing
      .append("path")
      .attr("d", "M17 28H29")
      .attr("stroke", ink)
      .attr("stroke-width", 2);
  } else {
    drawing
      .append("path")
      .attr(
        "d",
        kind === "check"
          ? "M5 16 L12 24 L28 7"
          : "M12 5 L5 12 L12 19 M6 12 H20 C31 12 31 27 20 27",
      )
      .attr("fill", "none")
      .attr("stroke", "currentColor")
      .attr("stroke-width", 3)
      .attr("stroke-linecap", "round")
      .attr("stroke-linejoin", "round");
  }
}
function scoreFormula(items, target) {
  return `${items.map((item) => sixths(SCORES[item.type].pieces)).join(" + ")} = ${sixths(target)} = ${fraction(target)} GU`;
}

export function mountPuzzle(root, id, { motion = () => true } = {}) {
  const definition = PUZZLES[id];
  if (!definition) throw new RangeError(`Unknown puzzle: ${id}`);
  const fresh = !sessions.has(id);
  if (fresh) {
    const target = definition.random
      ? chooseChallengeTarget()
      : definition.target;
    sessions.set(id, {
      target,
      items: [],
      history: [],
      found: [],
      nextId: 0,
      notice: "",
      checked: false,
    });
  }
  const state = sessions.get(id);
  let config = {
    ...definition,
    target: definition.random ? state.target : definition.target,
  };
  let solutions = config.hunt
    ? enumerateSolutions(config.target, { paired: true })
    : [];
  if (fresh && definition.random) {
    state.notice = `The dice rolled ${sixths(config.target)} of a Goal Unit. There are ${solutions.length} different ways to fill it.`;
  }
  let preview = null,
    duplicate = null,
    feedbackTimer = null,
    alive = true;
  let saving = false,
    animateFrom = null;
  root.replaceChildren();
  root.className = "puzzle-activity";
  root.dataset.puzzle = id;

  const goal = element("div", "puzzle-goal");
  const goalTitle = element("h2");
  goal.append(goalTitle);
  const targetBadge = element("span", "puzzle-target", "");
  const goalControls = element("div", "puzzle-goal-controls");
  goalControls.append(targetBadge);
  let waysBadge = null,
    rollButton = null;
  if (definition.random) {
    waysBadge = element("span", "puzzle-ways");
    goalControls.append(waysBadge);
    rollButton = element("button", "puzzle-roll");
    rollButton.type = "button";
    rollButton.dataset.action = "roll-target";
    rollButton.setAttribute("aria-label", "Roll a different Goal Unit target");
    toolIcon(rollButton, "roll");
    rollButton.append(element("span", "", "Roll again"));
    goalControls.append(rollButton);
  }
  goal.append(goalControls);
  root.append(goal);

  const board = d3
    .select(root)
    .append("svg")
    .attr("class", "puzzle-board")
    .attr("role", "img")
    .attr("aria-label", "The target, measured in equal sixth-sized boxes.")
    .node();

  const choices = element("div", "puzzle-choices");
  choices.setAttribute("aria-label", "Add a score piece");
  const choiceButtons = new Map();
  for (const type of config.types) {
    const button = element("button", "piece-choice");
    button.type = "button";
    button.dataset.action = `sticker-${type}`;
    button.setAttribute(
      "aria-label",
      `Add ${SCORES[type].label.toLowerCase()}: ${SCORES[type].words}`,
    );
    icon(button, type, 64);
    button.append(
      element("span", "piece-badge", "+"),
      element("span", "choice-label", SCORES[type].label),
      element(
        "span",
        "choice-fraction",
        `${SCORES[type].fraction} = ${sixths(SCORES[type].pieces)} GU`,
      ),
    );
    button.addEventListener("click", () => add(type));
    choiceButtons.set(type, button);
    choices.append(button);
  }
  root.append(choices);
  if (config.paired) {
    const rule = element("div", "pair-rule");
    icon(rule, "touchdown", 35);
    rule.append(element("span", "", "→"));
    icon(rule, "extraKick", 35);
    rule.append(element("span", "", "A star follows its touchdown."));
    root.append(rule);
  }
  const heading = element("div", "chosen-heading");
  const tools = element("div", "puzzle-tools");
  function tool(kind, label, action, callback) {
    const button = element(
      "button",
      `puzzle-tool ${kind === "check" ? "puzzle-check" : ""}`,
    );
    button.type = "button";
    button.dataset.action = action;
    toolIcon(button, kind);
    button.append(element("span", "", label));
    button.addEventListener("click", callback);
    tools.append(button);
    return button;
  }
  const undo = tool("undo", "Undo", "undo-piece", undoLast);
  const clear = tool("clear", "Clear", "reset-pieces", clearBoard);
  heading.append(element("h3", "", "Your pieces"), tools);
  root.append(heading);
  const tray = element("div", "chosen-pieces");
  tray.setAttribute(
    "aria-label",
    "Your chosen pieces. Touch a piece to remove it.",
  );
  root.append(tray);
  const equation = element("div", "puzzle-equation");
  root.append(equation);
  const notice = element("p", "puzzle-notice");
  notice.id = "puzzle-notice";
  notice.setAttribute("role", "status");
  notice.setAttribute("aria-live", "polite");
  notice.setAttribute("aria-atomic", "true");
  root.append(notice);
  let gallery = null,
    progress = null;
  if (config.hunt) {
    const header = element("div", "gallery-heading");
    header.append(element("h3", "", "Your different ways"));
    progress = element("span", "gallery-progress");
    header.append(progress);
    root.append(header);
    gallery = element("div", "solution-gallery");
    gallery.setAttribute(
      "aria-label",
      `${solutions.length} spaces for different ways. Reordering the same pieces does not make a new way.`,
    );
    root.append(gallery);
  }

  function syncGoal() {
    goalTitle.textContent = definition.random
      ? `Fill ${words(config.target)}.`
      : `Fill ${words(config.target)}.`;
    targetBadge.textContent = `${sixths(config.target)} = ${fraction(config.target)} Goal Units`;
    if (waysBadge)
      waysBadge.textContent = `${solutions.length} different ${solutions.length === 1 ? "way" : "ways"}`;
    if (gallery)
      gallery.setAttribute(
        "aria-label",
        `${solutions.length} spaces for different ways. Reordering the same pieces does not make a new way.`,
      );
  }
  function reroll() {
    stopTimer();
    saving = false;
    duplicate = null;
    preview = null;
    const nextTarget = chooseChallengeTarget(Math.random, state.target);
    state.target = nextTarget;
    state.items = [];
    state.history = [];
    state.found = [];
    state.checked = false;
    config = { ...definition, target: nextTarget };
    solutions = enumerateSolutions(nextTarget, { paired: true });
    tell(
      `The dice rolled ${sixths(nextTarget)} of a Goal Unit. There are ${solutions.length} different ways to fill it.`,
    );
    syncGoal();
    render();
    rollButton?.focus({ preventScroll: true });
  }
  rollButton?.addEventListener("click", reroll);
  syncGoal();

  function remember() {
    state.history.push(state.items.map((item) => ({ ...item })));
    state.checked = false;
  }
  function stopTimer() {
    clearTimeout(feedbackTimer);
    feedbackTimer = null;
  }
  function settle() {
    if (saving) return false;
    stopTimer();
    if (duplicate !== null) {
      state.items = [];
      state.history = [];
    }
    duplicate = null;
    preview = null;
    root.classList.remove("rule-cue");
    return true;
  }
  function tell(value) {
    state.notice = value;
  }
  function add(type) {
    if (!settle()) return;
    const result = addPiece(state.items, type, {
      paired: config.paired,
      id: `puzzle-piece-${++state.nextId}`,
    });
    if (!result.ok) {
      tell(
        "The star needs its own touchdown. Touch a touchdown, then its star. Only one star per touchdown.",
      );
      root.classList.add("rule-cue");
      render();
      return;
    }
    const prior = totalPieces(state.items),
      amount = totalPieces(result.items);
    if (amount > config.target) {
      preview = result.items;
      tell(
        `That would make ${words(amount)}: ${words(amount - config.target)} too much. The striped boxes go past the goal. Your earlier pieces stay put.`,
      );
      render();
      // Reduced motion keeps a still preview until the next deliberate input.
      if (motion())
        feedbackTimer = setTimeout(() => {
          if (!alive) return;
          preview = null;
          render();
        }, 1700);
      return;
    }
    remember();
    state.items = result.items;
    animateFrom = prior;
    tell(
      amount === config.target
        ? "An exact fit!"
        : `${SCORES[type].words} added. ${words(config.target - amount)} left to fill.`,
    );
    render();
    if (amount === config.target) finishExact();
  }
  function takeBack(item) {
    if (!settle()) return;
    remember();
    const before = state.items.length;
    state.items = removePiece(state.items, item.id);
    tell(
      before - state.items.length > 1
        ? "The touchdown and its attached star came back together. Undo can bring them both back."
        : `${SCORES[item.type].label} taken back. Try another piece.`,
    );
    render();
    choiceButtons.get(item.type)?.focus({ preventScroll: true });
  }
  function undoLast() {
    if (!settle()) return;
    if (!state.history.length) {
      render();
      return;
    }
    state.items = state.history.pop();
    state.checked = false;
    tell("Your last change is undone.");
    render();
  }
  function clearBoard() {
    if (!settle()) return;
    if (state.items.length) remember();
    state.items = [];
    tell(
      config.hunt
        ? "A fresh try. Your saved ways are still safe below."
        : "An empty target, ready for another try.",
    );
    render();
  }
  function celebrate() {
    if (!motion()) return;
    const drawing = d3.select(board),
      height = Number(drawing.attr("viewBox").split(" ")[3]);
    const burst = drawing
      .append("g")
      .attr("class", "puzzle-burst")
      .attr("aria-hidden", "true");
    burst
      .selectAll("circle")
      .data(d3.range(20))
      .join("circle")
      .attr("cx", 786)
      .attr("cy", height - 58)
      .attr("r", (_, i) => 4 + (i % 4))
      .attr(
        "fill",
        (_, i) => ["#e4b83f", "#599fab", "#a77daf", "#df9850"][i % 4],
      )
      .transition()
      .duration(760)
      .ease(d3.easeCubicOut)
      .attr("cx", (_, i) => 786 + Math.cos(i * 1.9) * (55 + (i % 5) * 10))
      .attr(
        "cy",
        (_, i) => height - 58 - Math.sin(i * 1.9) * (45 + (i % 4) * 15),
      )
      .attr("opacity", 0)
      .remove();
    setTimeout(() => burst.remove(), 900);
  }
  function finishExact() {
    if (!validateSelection(state.items, { paired: config.paired }).ok) return;
    if (!config.hunt) {
      state.checked = true;
      tell(
        `Exactly ${words(config.target)}! Your pieces fit. Try another way, or turn the page.`,
      );
      render();
      celebrate();
      return;
    }
    const key = solutionKey(state.items);
    const match = state.found.findIndex((entry) => entry.key === key);
    if (match >= 0) {
      duplicate = match;
      tell(
        `You already found this way in box ${match + 1}. The same pieces in a different order still count as the same way. Only this try will clear; your saved ways stay.`,
      );
      render();
      gallery.querySelector(`[data-slot="${match}"]`)?.scrollIntoView({
        block: "nearest",
        behavior: motion() ? "smooth" : "instant",
      });
      if (motion())
        feedbackTimer = setTimeout(() => {
          if (!alive) return;
          state.items = [];
          state.history = [];
          tell(
            `That way is already saved in box ${match + 1}. This try is clear. Your saved ways stay; try a different mix.`,
          );
          render();
        }, 1700);
      return;
    }
    const savedItems = state.items.map((item) => ({ ...item }));
    state.found.push({ key, items: savedItems });
    saving = true;
    tell(
      state.found.length === solutions.length
        ? `You found all ${solutions.length} different ways! Every box is full. What a collection!`
        : `A new way! It is moving into box ${state.found.length}.`,
    );
    render();
    celebrate();
    const savedCard = gallery.querySelector(
      `[data-slot="${state.found.length - 1}"]`,
    );
    if (motion() && savedCard)
      d3.select(savedCard)
        .style("transform", "scale(.92)")
        .transition()
        .duration(550)
        .ease(d3.easeBackOut)
        .style("transform", "scale(1)");
    const clearSaved = () => {
      if (!alive) return;
      state.items = [];
      state.history = [];
      saving = false;
      tell(
        state.found.length === solutions.length
          ? `You found all ${solutions.length} ways!`
          : `${state.found.length} of ${solutions.length} found. The board is ready for a different mix.`,
      );
      render();
    };
    if (motion()) feedbackTimer = setTimeout(clearSaved, 850);
    else clearSaved();
  }

  function drawBoard() {
    const shown = preview || state.items;
    const total = totalPieces(shown);
    const rows = Math.max(1, Math.ceil(Math.max(config.target, total) / 6));
    const drawing = d3
      .select(board)
      .attr("viewBox", `0 0 960 ${rows * 128 + 32}`)
      .attr(
        "aria-label",
        `${preview ? "Preview, not added. " : ""}${words(total)} filled. Target: ${words(config.target)}. Every outlined whole has six equal boxes.${preview ? ` ${total - config.target} striped boxes would go past the goal.` : ""}`,
      );
    drawing.selectAll("*").remove();
    const defs = drawing.append("defs");
    for (const [name, color] of [
      ["unused", "#bac8bf"],
      ["excess", "#b9564e"],
    ]) {
      const pattern = defs
        .append("pattern")
        .attr("id", `${id}-${name}`)
        .attr("patternUnits", "userSpaceOnUse")
        .attr("width", 12)
        .attr("height", 12);
      pattern
        .append("path")
        .attr("d", "M-3 3L3 -3M0 12L12 0M9 15L15 9")
        .attr("stroke", color)
        .attr("stroke-width", 3);
    }
    const cells = shown.flatMap((item) =>
      Array(SCORES[item.type].pieces).fill(item.type),
    );
    for (let row = 0; row < rows; row++) {
      const y = 45 + row * 128;
      const bar = drawing
        .append("g")
        .attr("class", "goal-bar")
        .attr("transform", `translate(174,${y})`)
        .attr("data-divisions", 6)
        .attr("data-capacity", 6)
        .attr("data-filled", Math.max(0, Math.min(6, total - row * 6)));
      bar
        .append("rect")
        .attr("class", "unit-outline")
        .attr("x", -5)
        .attr("y", -5)
        .attr("width", 622)
        .attr("height", 82)
        .attr("rx", 14)
        .attr("fill", ink);
      for (let column = 0; column < 6; column++) {
        const n = row * 6 + column,
          excess = preview && n >= config.target && n < total;
        bar
          .append("rect")
          .attr("class", "unit-cell")
          .attr("x", column * 102 + 3)
          .attr("y", 3)
          .attr("width", 96)
          .attr("height", 66)
          .attr("rx", 8)
          .attr("data-index", n)
          .attr(
            "fill",
            excess
              ? "#f2c8c2"
              : n < total
                ? colors[cells[n]]
                : n < config.target
                  ? "#fff9e9"
                  : "#e0e7df",
          );
        if (excess || n >= config.target)
          bar
            .append("rect")
            .attr("class", excess ? "excess-cell" : "unused-cell")
            .attr("x", column * 102 + 3)
            .attr("y", 3)
            .attr("width", 96)
            .attr("height", 66)
            .attr("rx", 8)
            .attr("fill", `url(#${id}-${excess ? "excess" : "unused"})`);
      }
    }
    const targetRow = Math.floor((config.target - 1) / 6),
      targetColumn = ((config.target - 1) % 6) + 1;
    const x = 174 + targetColumn * 102,
      y = 45 + targetRow * 128;
    drawing
      .append("path")
      .attr("class", "target-marker")
      .attr("d", `M${x} ${y - 17}V${y + 88}`)
      .attr("stroke", ink)
      .attr("stroke-width", 5);
    drawing
      .append("text")
      .attr("x", x)
      .attr("y", y - 22)
      .attr("text-anchor", "middle")
      .attr("fill", ink)
      .attr("font-size", 23)
      .attr("class", "art-label")
      .text("GOAL");
    if (preview)
      drawing
        .append("text")
        .attr("x", 840)
        .attr("y", y + 47)
        .attr("text-anchor", "middle")
        .attr("fill", "#913c36")
        .attr("font-size", 30)
        .attr("class", "art-label")
        .text(`+${sixths(total - config.target)}`);
    if (motion() && animateFrom !== null && total > animateFrom && !preview) {
      drawing
        .selectAll(".unit-cell")
        .filter(function () {
          return (
            Number(this.dataset.index) >= animateFrom &&
            Number(this.dataset.index) < total
          );
        })
        .attr("opacity", 0.15)
        .attr("transform", "translate(0,-18)")
        .transition()
        .duration(420)
        .ease(d3.easeBackOut)
        .attr("opacity", 1)
        .attr("transform", "translate(0,0)");
    }
    animateFrom = null;
  }
  function drawTray() {
    tray.replaceChildren();
    if (!state.items.length) {
      const empty = element("div", "empty-pieces");
      empty.append(
        element("span", "empty-plus", "+"),
        element("span", "", "Choose a score above."),
      );
      tray.append(empty);
    }
    let pair = null;
    for (const item of state.items) {
      const attached = state.items.some((other) => other.parentId === item.id);
      if (attached) {
        pair = element("div", "piece-pair");
        pair.setAttribute("aria-label", "A touchdown and its extra kick");
        tray.append(pair);
      }
      const button = element("button", "chosen-piece");
      button.type = "button";
      button.dataset.action = `remove-${item.id}`;
      button.dataset.pieceId = item.id;
      button.dataset.score = item.type;
      button.setAttribute(
        "aria-label",
        `Remove ${SCORES[item.type].label.toLowerCase()}${attached ? " and its attached extra kick" : ""}`,
      );
      icon(button, item.type, 48);
      button.append(
        element("span", "piece-badge", "−"),
        element("span", "choice-fraction", sixths(SCORES[item.type].pieces)),
      );
      button.addEventListener("click", () => takeBack(item));
      button.disabled = saving;
      (attached || item.parentId ? pair : tray).append(button);
    }
    equation.replaceChildren();
    if (state.items.length) {
      const icons = element("div", "equation-icons");
      icons.setAttribute("aria-hidden", "true");
      state.items.forEach((item, i) => {
        if (i) icons.append(element("span", "", "+"));
        icon(icons, item.type, 30);
      });
      icons.append(
        element("span", "", `= ${sixths(totalPieces(state.items))} GU`),
      );
      equation.append(
        icons,
        element(
          "div",
          "equation-notation",
          scoreFormula(state.items, totalPieces(state.items)),
        ),
      );
    }
  }
  function drawGallery() {
    if (!gallery) return;
    progress.textContent = `${state.found.length} / ${solutions.length} found`;
    gallery.replaceChildren();
    for (let n = 0; n < solutions.length; n++) {
      const found = state.found[n];
      const card = element(
        "article",
        `solution-card${found ? " is-found" : ""}${n === state.found.length ? " is-next" : ""}${n === duplicate ? " is-duplicate" : ""}`,
      );
      card.dataset.slot = n;
      if (found) card.dataset.solution = found.key;
      card.append(element("span", "solution-number", String(n + 1)));
      if (found) {
        const icons = element("div", "solution-icons");
        icons.setAttribute("aria-hidden", "true");
        found.items.forEach((item) => icon(icons, item.type, 28));
        card.append(
          icons,
          element(
            "div",
            "solution-formula",
            scoreFormula(found.items, config.target),
          ),
        );
        card.append(
          element(
            "span",
            "solution-label",
            n === duplicate ? "↻ Already found" : "✓ Saved",
          ),
        );
        card.setAttribute(
          "aria-label",
          `Way ${n + 1}: ${found.items.map((item) => SCORES[item.type].label).join(", ")}. ${words(config.target)}. ${n === duplicate ? "This matches your current try." : "Saved."}`,
        );
      } else {
        card.append(
          element(
            "span",
            "solution-label",
            n === state.found.length ? "Your next way" : "A way to find",
          ),
        );
        card.setAttribute(
          "aria-label",
          `Empty box ${n + 1} of ${solutions.length}`,
        );
      }
      gallery.append(card);
    }
  }
  function render() {
    if (!alive) return;
    root.dataset.total = totalPieces(state.items);
    root.dataset.target = config.target;
    root.dataset.solutions = solutions.length;
    root.dataset.found = state.found.length;
    root.dataset.overflow = preview ? totalPieces(preview) - config.target : 0;
    root.classList.toggle("is-overflow", Boolean(preview));
    root.classList.toggle("is-duplicate", duplicate !== null);
    root.classList.toggle(
      "is-success",
      state.checked || (config.hunt && state.found.length === solutions.length),
    );
    for (const [type, button] of choiceButtons) {
      const needsParent =
        config.paired &&
        type === "extraKick" &&
        state.items.at(-1)?.type !== "touchdown";
      button.setAttribute("aria-disabled", String(Boolean(needsParent)));
      button.disabled = saving;
      button.querySelector(".piece-badge").textContent = needsParent
        ? "→"
        : "+";
    }
    undo.disabled = saving || !state.history.length;
    clear.disabled = saving || (!state.items.length && !preview);
    notice.textContent = state.notice;
    drawBoard();
    drawTray();
    drawGallery();
  }
  render();
  return () => {
    // A duplicate is only a disposable attempt; keep every saved solution.
    if (duplicate !== null) {
      state.items = [];
      state.history = [];
    }
    if (saving) {
      state.items = [];
      state.history = [];
    }
    alive = false;
    stopTimer();
  };
}
