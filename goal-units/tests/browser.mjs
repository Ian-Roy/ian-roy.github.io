// Start a static server and Chromium with --remote-debugging-port=9222 first.
// Optional overrides: BOOK_URL and CDP_URL. No test dependencies are needed.
import assert from "node:assert/strict";
import { PAGES } from "../content.js";
import { enumerateSolutions } from "../puzzle-model.js";

const base = process.env.CDP_URL || "http://127.0.0.1:9222";
const url = process.env.BOOK_URL || "http://127.0.0.1:8765/goal-units/";
const target = await (
  await fetch(`${base}/json/new?about:blank`, { method: "PUT" })
).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
let id = 0;
const pending = new Map(),
  exceptions = [];
ws.onmessage = ({ data }) => {
  const packet = JSON.parse(data);
  if (packet.method === "Runtime.exceptionThrown")
    exceptions.push(packet.params.exceptionDetails);
  if (packet.id) {
    const entry = pending.get(packet.id);
    pending.delete(packet.id);
    if (packet.error) entry.reject(new Error(JSON.stringify(packet.error)));
    else entry.resolve(packet.result);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const key = ++id;
    pending.set(key, { resolve, reject });
    ws.send(JSON.stringify({ id: key, method, params }));
  });
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails)
    throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function until(expression, label = expression) {
  await send("Page.bringToFront");
  const deadline = Date.now() + 6000;
  do {
    if (await evaluate(expression)) return;
    await new Promise((resolve) => setTimeout(resolve, 35));
  } while (Date.now() < deadline);
  throw new Error(`Timed out: ${label}`);
}
async function page(name) {
  await evaluate(`location.hash = ${JSON.stringify(`/${name}`)}`);
  await until(
    `location.hash === '#/${name}' && document.querySelector('#scene-title')?.textContent === document.querySelector('#page-title')?.textContent && document.querySelector('#page [data-action]')`,
  );
  // Hash listeners and the short entrance transition must finish before hit testing.
  await new Promise((resolve) => setTimeout(resolve, 240));
}
async function click(selector) {
  const box = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error('Missing control');
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    const hit = element.querySelector('.hit-area') || element;
    const b = hit.getBoundingClientRect();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    return { x, y, reachable: element.contains(document.elementFromPoint(x, y)) };
  })()`);
  assert.ok(box.reachable, `Control ${selector} must be reachable by pointer`);
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: box.x,
    y: box.y,
    button: "left",
    clickCount: 1,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: box.x,
    y: box.y,
    button: "left",
    clickCount: 1,
  });
}
const tap = (action) => click(`[data-action="${action}"]`);
const amounts = () =>
  evaluate(
    `[...document.querySelectorAll('.goal-bar')].map(e => Number(e.dataset.filled))`,
  );
const divisions = async () => {
  const bars =
    await evaluate(`Array.from(document.querySelectorAll('.goal-bar')).map(e => {
    const outline = e.querySelector('.unit-outline');
    const b = outline.getBBox(), transform = outline.getScreenCTM(), scene = outline.ownerSVGElement.getScreenCTM();
    return { divisions: Number(e.dataset.divisions), width: b.width, height: b.height,
      cells: Array.from(e.querySelectorAll('.unit-cell')).map(cell => Number(cell.getAttribute('width'))),
      scaleX: transform.a / scene.a, scaleY: transform.d / scene.d };
  })`);
  for (const bar of bars) {
    // The 612×72 whole has a five-unit border on each side.
    assert.deepEqual(
      [bar.width, bar.height],
      [622, 82],
      "Every whole must keep its physical size as divisions change",
    );
    assert.deepEqual(
      [bar.scaleX, bar.scaleY],
      [1, 1],
      "Whole strips must not be resized with transforms",
    );
    assert.deepEqual(
      bar.cells,
      Array(bar.divisions).fill(612 / bar.divisions - 6),
      "Only the introduced equal pieces should be drawn",
    );
  }
  return bars.map((bar) => bar.divisions);
};
const resultText = () =>
  evaluate(
    `document.querySelector('#puzzle-activity:not([hidden]) #puzzle-notice')?.textContent ?? document.querySelector('#page-result').textContent`,
  );
const puzzleTotal = () =>
  evaluate(`Number(document.querySelector('#puzzle-activity').dataset.total)`);
const foundWays = () =>
  evaluate(`Number(document.querySelector('#puzzle-activity').dataset.found)`);
const chosenTypes = () =>
  evaluate(
    `Array.from(document.querySelectorAll('#puzzle-activity .chosen-piece')).map(e => e.dataset.score)`,
  );
async function addScores(types) {
  for (const type of types) await tap(`sticker-${type}`);
}
async function solidMovingPiece(width) {
  await until(`document.querySelector('.moving-piece')`);
  assert.deepEqual(
    await evaluate(
      `Array.from(document.querySelectorAll('.moving-piece rect')).filter(e => e.getAttribute('fill') !== 'none').map(e => Number(e.getAttribute('width')))`,
    ),
    [width],
    "A moving early fraction should remain a single solid piece",
  );
}

try {
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 920,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await send("Page.navigate", { url });
  await until(`document.querySelector('[data-action="start-story"]')`);
  await tap("start-story");
  await until(`location.hash === '#/teams'`);
  await click("#clue-toggle");
  assert.equal(
    await evaluate(`document.documentElement.classList.contains('show-clues')`),
    true,
  );
  for (const action of ["foam-paw", "fish-hat", "long-scarf"])
    await tap(action);
  assert.match(
    await evaluate(`document.querySelector('#discoveries').textContent`),
    /^3 \/ 6/,
  );
  await tap("foam-paw");
  assert.match(
    await evaluate(`document.querySelector('#discoveries').textContent`),
    /^3 \/ 6/,
    "A rediscovered surprise counts once",
  );
  await page("fans");
  for (const action of ["paw-hat", "popcorn", "jersey"]) await tap(action);
  assert.match(
    await evaluate(`document.querySelector('#discoveries').textContent`),
    /^5 \/ 6/,
  );
  await evaluate("history.back()");
  await until(`location.hash === '#/teams'`);
  await evaluate("history.forward()");
  await until(`location.hash === '#/fans'`);

  for (const [name, count, size] of [
    ["halves", 2, 3],
    ["thirds", 3, 2],
    ["sixths", 6, 1],
  ]) {
    await page(name);
    assert.deepEqual(
      await divisions(),
      [6],
      `${name}: keep the common six-box measuring ruler`,
    );
    for (let n = 0; n < count; n++) {
      await tap(`collect-${n}`);
      assert.deepEqual(
        await amounts(),
        [(n + 1) * size],
        `${name}: every distinct sticker contributes its part`,
      );
      if (n === count - 1) assert.match(await resultText(), /whole Goal Unit/);
      await tap(`collect-${n}`);
      assert.deepEqual(
        await amounts(),
        [(n + 1) * size],
        `${name}: duplicate sticker is ignored`,
      );
      assert.deepEqual(
        await divisions(),
        [6],
        `${name}: adding a piece keeps the common sixths ruler`,
      );
    }
  }

  await page("compose");
  assert.deepEqual(await divisions(), [6]);
  assert.equal(
    await evaluate(
      `document.querySelector('.puzzle-tools').parentElement.classList.contains('chosen-heading')`,
    ),
    true,
    "Undo and Clear belong beside the chosen-piece workspace",
  );
  await tap("sticker-fieldGoal");
  await tap("sticker-safety");
  assert.deepEqual(await amounts(), [5]);
  await tap("sticker-fieldGoal");
  assert.equal(
    await puzzleTotal(),
    5,
    "Oversized piece must preserve the existing arrangement",
  );
  assert.equal(
    await evaluate(`document.querySelectorAll('.excess-cell').length`),
    2,
    "Overshoot visibly previews the two excess sixths",
  );
  await tap("sticker-extraKick");
  assert.deepEqual(await amounts(), [6]);
  assert.match(await resultText(), /exactly one whole/i);
  await tap("reset-pieces");
  assert.deepEqual(await amounts(), [0]);

  await page("touchdown");
  assert.deepEqual(
    await divisions(),
    [1],
    "The first whole has no internal subdivisions",
  );
  await tap("throw-pass");
  assert.deepEqual(await amounts(), [6]);
  assert.deepEqual(
    await divisions(),
    [1],
    "A touchdown fills a single unbroken whole",
  );
  const sceneNodes = await evaluate(
    `document.querySelectorAll('#scene *').length`,
  );
  await tap("throw-pass");
  assert.equal(
    await evaluate(`document.querySelectorAll('#scene *').length`),
    sceneNodes,
    "Replay must not accumulate drawing nodes",
  );
  await tap("interception");
  assert.deepEqual(
    await amounts(),
    [0],
    "Interception cannot award a touchdown",
  );
  assert.match(await resultText(), /Interception/);
  assert.match(
    await evaluate(`document.querySelector('#discoveries').textContent`),
    /^6 \/ 6/,
    "All six optional surprises are discoverable",
  );

  await page("extraKick");
  assert.deepEqual(
    await divisions(),
    [1, 1],
    "An extra kick begins with two same-sized unbroken wholes",
  );
  await tap("kick");
  assert.deepEqual(
    await amounts(),
    [6, 1],
    "Extra kick must leave touchdown whole intact",
  );
  assert.deepEqual(
    await divisions(),
    [1, 6],
    "Only the extra strip divides into sixths",
  );
  await page("safety");
  assert.deepEqual(await divisions(), [1]);
  await tap("safety-stop");
  assert.deepEqual(await amounts(), [2]);
  assert.deepEqual(
    await divisions(),
    [6],
    "A safety finishes on the six-box ruler with thirds grouped two boxes at a time",
  );
  assert.equal(
    await evaluate(`document.querySelector('.goal-bar').dataset.groupSize`),
    "2",
    "The six boxes retain a visible two-box grouping for one third",
  );
  await page("compare");
  assert.deepEqual(
    await divisions(),
    [6, 6, 6],
    "Comparison uses one common sixths ruler for every named fraction",
  );
  for (const [type, expected] of [
    ["fieldGoal", [6, 6, 6]],
    ["safety", [6, 6, 6]],
    ["extraKick", [6, 6, 6]],
  ]) {
    await tap(`compare-${type}`);
    assert.deepEqual(
      await divisions(),
      expected,
      "Comparing a piece keeps every amount on the same sixths ruler",
    );
  }
  assert.deepEqual(await amounts(), [3, 2, 1]);
  await page("beyond");
  assert.deepEqual(await divisions(), [1, 6]);
  await tap("beyond-whole");
  assert.deepEqual(await amounts(), [6, 1]);

  await page("puzzle-thirds");
  assert.equal(await puzzleTotal(), 0);
  assert.deepEqual(await divisions(), [6, 6]);
  await addScores(["touchdown", "safety"]);
  assert.equal(await puzzleTotal(), 8);
  assert.deepEqual(await amounts(), [6, 2]);
  assert.match(await resultText(), /exactly one whole and one third/i);
  await click('.chosen-piece[data-score="touchdown"]');
  assert.equal(
    await puzzleTotal(),
    2,
    "A chosen touchdown can be removed individually",
  );
  await tap("undo-piece");
  assert.equal(await puzzleTotal(), 8);
  await tap("reset-pieces");
  await addScores(["safety", "safety", "safety", "safety"]);
  assert.equal(
    await puzzleTotal(),
    8,
    "Four thirds make one whole and a third",
  );

  await page("puzzle-mix");
  await addScores(["touchdown", "fieldGoal", "extraKick"]);
  assert.equal(
    await puzzleTotal(),
    10,
    "Free sticker play allows a star without an immediately preceding touchdown",
  );
  await tap("sticker-safety");
  assert.equal(await puzzleTotal(), 10);
  assert.equal(
    await evaluate(
      `Number(document.querySelector('#puzzle-activity').dataset.overflow)`,
    ),
    2,
  );
  assert.equal(
    await evaluate(`document.querySelectorAll('.excess-cell').length`),
    2,
  );
  await click('.chosen-piece[data-score="extraKick"]');
  assert.equal(
    await puzzleTotal(),
    9,
    "Removing a piece clears the rejected preview and edits the accepted arrangement",
  );
  await tap("undo-piece");
  assert.equal(await puzzleTotal(), 10);

  await page("extra-rule");
  assert.equal(
    await evaluate(
      `document.querySelector('[data-action="sticker-extraKick"]').getAttribute('aria-disabled')`,
    ),
    "true",
  );
  await tap("sticker-extraKick");
  assert.equal(
    await puzzleTotal(),
    0,
    "An extra kick cannot appear without its touchdown",
  );
  assert.match(await resultText(), /needs its own touchdown/);
  await tap("sticker-touchdown");
  assert.equal(
    await evaluate(
      `document.querySelector('[data-action="sticker-extraKick"]').getAttribute('aria-disabled')`,
    ),
    "false",
  );
  await tap("sticker-extraKick");
  assert.equal(await puzzleTotal(), 7);
  assert.equal(
    await evaluate(
      `document.querySelectorAll('.piece-pair .chosen-piece').length`,
    ),
    2,
    "The touchdown and extra kick have a visible link",
  );
  await tap("sticker-extraKick");
  assert.equal(
    await puzzleTotal(),
    7,
    "A touchdown cannot earn a second extra kick",
  );
  await click('.chosen-piece[data-score="extraKick"]');
  assert.equal(
    await puzzleTotal(),
    6,
    "Removing the extra leaves its touchdown",
  );
  await tap("undo-piece");
  assert.equal(await puzzleTotal(), 7);
  await click('.chosen-piece[data-score="touchdown"]');
  assert.equal(
    await puzzleTotal(),
    0,
    "Removing a touchdown also removes its own extra kick",
  );
  await tap("undo-piece");
  assert.deepEqual(
    await chosenTypes(),
    ["touchdown", "extraKick"],
    "Undo restores both members of the pair",
  );

  await page("score-hunt");
  assert.equal(
    await evaluate(`document.querySelectorAll('.solution-card').length`),
    7,
  );
  await addScores(["touchdown", "safety"]);
  await tap("sticker-extraKick");
  assert.equal(
    await puzzleTotal(),
    8,
    "The extra must come immediately after its own touchdown",
  );
  await tap("undo-piece");
  await tap("sticker-extraKick");
  assert.equal(await puzzleTotal(), 7);
  await tap("reset-pieces");

  const recipes = [
    ["touchdown", "fieldGoal", "fieldGoal"],
    ["safety", "safety", "safety", "safety", "safety", "safety"],
    ["fieldGoal", "fieldGoal", "safety", "safety", "safety"],
    ["fieldGoal", "fieldGoal", "fieldGoal", "fieldGoal"],
    ["touchdown", "safety", "safety", "safety"],
    ["touchdown", "extraKick", "fieldGoal", "safety"],
    ["touchdown", "touchdown"],
  ];
  for (let n = 0; n < recipes.length; n++) {
    await addScores(recipes[n]);
    assert.equal(
      await foundWays(),
      n + 1,
      "A new exact combination fills one new collection space",
    );
    assert.equal(
      await puzzleTotal(),
      0,
      "An exact new way is celebrated, saved, and clears for the next attempt",
    );
    assert.equal(
      await evaluate(
        `document.querySelectorAll('.solution-card.is-found').length`,
      ),
      n + 1,
    );
    if (n === 0) {
      await addScores(["fieldGoal", "touchdown", "fieldGoal"]);
      assert.equal(
        await foundWays(),
        1,
        "Reordering the same scores must not count as a new way",
      );
      assert.equal(
        await evaluate(
          `document.querySelector('.solution-card.is-duplicate')?.dataset.slot`,
        ),
        "0",
      );
      await tap("sticker-safety");
      assert.deepEqual(
        await chosenTypes(),
        ["safety"],
        "Next input clears only the duplicate attempt before adding a new piece",
      );
      await tap("reset-pieces");
    }
  }
  assert.match(await resultText(), /all 7 ways/i);
  await page("teams");
  await page("score-hunt");
  assert.equal(
    await foundWays(),
    7,
    "Saved combinations survive page revisits",
  );
  assert.equal(
    await evaluate(
      `new Set(Array.from(document.querySelectorAll('.solution-card.is-found')).map(e => e.dataset.solution)).size`,
    ),
    7,
  );

  await page("challenge");
  const challengeTarget = await evaluate(
    `Number(document.querySelector('#puzzle-activity').dataset.target)`,
  );
  assert.ok(challengeTarget >= 9 && challengeTarget <= 18);
  const challengeWays = enumerateSolutions(challengeTarget, {
    paired: true,
  }).length;
  assert.equal(
    await evaluate(
      `Number(document.querySelector('#puzzle-activity').dataset.solutions)`,
    ),
    challengeWays,
    "The recurring hunt reports the exact number of legal combinations",
  );
  assert.equal(
    await evaluate(`document.querySelectorAll('.solution-card').length`),
    challengeWays,
  );
  assert.match(
    await evaluate(`document.querySelector('.puzzle-target').textContent`),
    new RegExp(`^${challengeTarget}⁄6`),
  );
  const challengeRecipe =
    challengeTarget % 2
      ? ["fieldGoal", ...Array((challengeTarget - 3) / 2).fill("safety")]
      : Array(challengeTarget / 2).fill("safety");
  await addScores(challengeRecipe);
  assert.equal(await foundWays(), 1);
  assert.equal(await puzzleTotal(), 0);
  await tap("sticker-safety");
  const priorChallenge = challengeTarget;
  await tap("roll-target");
  const nextChallenge = await evaluate(
    `Number(document.querySelector('#puzzle-activity').dataset.target)`,
  );
  assert.notEqual(nextChallenge, priorChallenge);
  assert.ok(nextChallenge >= 9 && nextChallenge <= 18);
  assert.equal(await foundWays(), 0, "Reroll starts a fresh collection");
  assert.equal(await puzzleTotal(), 0, "Reroll clears a partial try");
  assert.equal(
    await evaluate(`document.querySelectorAll('.solution-card').length`),
    enumerateSolutions(nextChallenge, { paired: true }).length,
  );

  await page("points");
  assert.deepEqual(await divisions(), [6]);
  for (const [type, points] of [
    ["touchdown", 6],
    ["fieldGoal", 3],
    ["safety", 2],
    ["extraKick", 1],
  ]) {
    await tap(`sticker-${type}`);
    assert.deepEqual(await amounts(), [points]);
    assert.match(await resultText(), new RegExp(`${points} point`));
  }

  await page("whole");
  assert.deepEqual(await divisions(), [1]);
  await evaluate(
    `document.querySelector('[data-action="match-whole"]').focus()`,
  );
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
  });
  assert.notEqual(
    await resultText(),
    "",
    "Keyboard activation should explain the whole",
  );
  assert.deepEqual(
    await divisions(),
    [1],
    "Exploring the whole must not reveal sixths early",
  );
  await evaluate(`document.querySelector('#page-title').focus()`);
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "ArrowRight",
    code: "ArrowRight",
    windowsVirtualKeyCode: 39,
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "ArrowRight",
    code: "ArrowRight",
    windowsVirtualKeyCode: 39,
  });
  await until(`location.hash === '#/fieldGoal'`);

  await page("fieldGoal");
  assert.deepEqual(await divisions(), [1]);
  await click("#motion-toggle");
  await tap("kick");
  await solidMovingPiece(300);
  await until(
    `document.querySelector('.goal-bar').dataset.filled === '3' && document.querySelector('.goal-bar').dataset.divisions === '6' && !document.querySelector('.moving-piece')`,
  );
  assert.deepEqual(
    await divisions(),
    [6],
    "A field goal first reveals a half and finishes as three sixths",
  );
  assert.equal(
    await evaluate(`document.querySelector('.goal-bar').dataset.groupSize`),
    "3",
    "The six boxes retain a visible three-box grouping for one half",
  );
  const kickNodes = await evaluate(
    `document.querySelectorAll('#scene *').length`,
  );
  await tap("kick");
  await until(
    `document.querySelector('.goal-bar').dataset.filled === '3' && document.querySelector('.goal-bar').dataset.divisions === '6' && !document.querySelector('.moving-piece')`,
  );
  assert.equal(
    await evaluate(`document.querySelectorAll('#scene *').length`),
    kickNodes,
    "Animated field-goal replay must not accumulate drawing nodes",
  );

  await page("puzzle-thirds");
  await tap("sticker-fieldGoal");
  assert.equal(await puzzleTotal(), 8);
  assert.equal(
    await evaluate(
      `Number(document.querySelector('#puzzle-activity').dataset.overflow)`,
    ),
    3,
  );
  await until(
    `document.querySelector('#puzzle-activity').dataset.overflow === '0'`,
  );
  assert.deepEqual(
    await amounts(),
    [6, 2],
    "Animated overshoot returns to the accepted arrangement",
  );

  await page("score-hunt");
  await addScores(recipes[0]);
  assert.equal(await foundWays(), 7);
  assert.ok(
    await evaluate(`document.querySelector('.solution-card.is-duplicate')`),
  );
  await until(
    `document.querySelector('#puzzle-activity').dataset.total === '0'`,
  );
  assert.ok(
    await evaluate(`document.querySelector('.solution-card.is-duplicate')`),
    "Duplicate card remains highlighted until the next deliberate input",
  );
  assert.equal(
    await foundWays(),
    7,
    "The duplicate timer clears only the current try, never saved solutions",
  );

  await page("puzzle-mix");
  await tap("sticker-safety");
  assert.equal(
    await evaluate(
      `Number(document.querySelector('#puzzle-activity').dataset.overflow)`,
    ),
    2,
  );
  await page("whole");
  await new Promise((resolve) => setTimeout(resolve, 1800));
  assert.deepEqual(await divisions(), [1]);
  assert.equal(
    await resultText(),
    "",
    "A puzzle feedback timer cannot change the next story page",
  );
  await page("puzzle-mix");
  assert.equal(
    await puzzleTotal(),
    10,
    "Returning keeps accepted pieces but discards the preview",
  );
  assert.equal(
    await evaluate(
      `Number(document.querySelector('#puzzle-activity').dataset.overflow)`,
    ),
    0,
  );

  await page("safety");
  await tap("safety-stop");
  await solidMovingPiece(198);
  await until(
    `document.querySelector('.goal-bar').dataset.filled === '2' && document.querySelector('.goal-bar').dataset.divisions === '6' && !document.querySelector('.moving-piece')`,
  );
  assert.deepEqual(await divisions(), [6]);

  // Cancelling a running scene must not send its result into the next page.
  await page("touchdown");
  await tap("throw-pass");
  await solidMovingPiece(606);
  await page("compose");
  const compositionNotice = await resultText();
  await new Promise((resolve) => setTimeout(resolve, 2200));
  assert.deepEqual(await amounts(), [0]);
  assert.equal(
    await resultText(),
    compositionNotice,
    "A cancelled football animation cannot overwrite the puzzle notice",
  );

  // Small-screen coordinates exercise pointer hit targets after SVG scaling.
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await click("#motion-toggle");
  await page("thirds");
  await tap("collect-0");
  assert.deepEqual(await amounts(), [2]);
  assert.equal(
    await evaluate(`document.documentElement.scrollWidth > innerWidth`),
    false,
    "Phone layout must not overflow horizontally",
  );
  await page("ending");
  await tap("ending-fieldGoal");
  assert.deepEqual(await amounts(), [3]);
  await tap("read-again");
  await until(`location.hash === '#/cover'`);

  // Audit every illustrated control at the narrowest supported phone width.
  await send("Accessibility.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 320,
    height: 740,
    deviceScaleFactor: 1,
    mobile: true,
  });
  const smallTargets = [],
    blockedTargets = [];
  for (const entry of PAGES) {
    await page(entry.id);
    await divisions();
    assert.doesNotMatch(
      await evaluate(`document.querySelector('#page').innerText`),
      /sticker/i,
      `${entry.id}: reader-facing UI consistently calls them pieces`,
    );
    assert.equal(
      await evaluate("innerWidth"),
      320,
      `${entry.id}: content must not widen the mobile viewport`,
    );
    const controls =
      await evaluate(`Array.from(document.querySelectorAll('#page [role="button"], #page button')).map(e => {
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = (e.querySelector('.hit-area') || e).getBoundingClientRect();
      const reachable = e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      const name = e.getAttribute('aria-label') || e.textContent.trim().replace(/\\s+/g, ' ');
      return { action: e.dataset.action || e.id || name, name, width: b.width, height: b.height, reachable, disabled: e.disabled || e.getAttribute('aria-disabled') === 'true' };
    })`);
    blockedTargets.push(
      ...controls
        .filter((control) => !control.disabled && !control.reachable)
        .map((control) => ({ page: entry.id, ...control })),
    );
    smallTargets.push(
      ...controls
        .filter((control) => control.width < 43.95 || control.height < 43.95)
        .map((control) => ({ page: entry.id, ...control })),
    );
    const tree = await send("Accessibility.getFullAXTree");
    const names = tree.nodes
      .filter((node) => !node.ignored && node.role?.value === "button")
      .map((node) => node.name?.value);
    for (const control of controls)
      assert.ok(
        names.includes(control.name),
        `${entry.id}/${control.action} needs an accessible button role and name`,
      );
    await evaluate(`document.querySelector('#page-title').focus()`);
    const reached = new Set();
    for (let n = 0; n < controls.length + 8; n++) {
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Tab",
        code: "Tab",
        windowsVirtualKeyCode: 9,
      });
      await send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Tab",
        code: "Tab",
        windowsVirtualKeyCode: 9,
      });
      reached.add(
        await evaluate(
          `(() => { const e = document.activeElement; return e?.dataset.action || e?.id || e?.getAttribute('aria-label') || e?.textContent.trim().replace(/\\s+/g, ' '); })()`,
        ),
      );
    }
    for (const control of controls.filter((control) => !control.disabled))
      assert.ok(
        reached.has(control.action),
        `${entry.id}/${control.action} must be reachable with Tab`,
      );
    assert.equal(
      await evaluate(`document.documentElement.scrollWidth > innerWidth`),
      false,
      `${entry.id}: narrow phone layout must not overflow`,
    );
  }
  assert.deepEqual(
    smallTargets,
    [],
    "Every illustrated control needs a 44×44px touch target at 320px",
  );
  assert.deepEqual(
    blockedTargets,
    [],
    "Every illustrated control must be pointer reachable at 320px",
  );
  await page("sixths");
  for (let n = 0; n < 6; n++) await tap(`collect-${n}`);
  assert.deepEqual(
    await amounts(),
    [6],
    "Both rows of stars work on a narrow phone",
  );
  await page("compose");
  await tap("sticker-extraKick");
  assert.deepEqual(await amounts(), [1]);
  await tap("reset-pieces");
  assert.deepEqual(
    await amounts(),
    [0],
    "Reset stays separate from the adjacent star sticker",
  );
  await page("puzzle-thirds");
  await click('.chosen-piece[data-score="safety"]');
  assert.equal(
    await puzzleTotal(),
    6,
    "Placed stickers remain removable on a narrow phone",
  );
  await tap("undo-piece");
  assert.equal(await puzzleTotal(), 8);
  await page("score-hunt");
  assert.equal(
    await foundWays(),
    7,
    "The gallery survives mobile resizing and another revisit",
  );

  // Landscape keeps one short story sentence beside the interactive frame.
  await send("Emulation.setDeviceMetricsOverride", {
    width: 844,
    height: 390,
    deviceScaleFactor: 1,
    mobile: true,
    screenOrientation: { type: "landscapePrimary", angle: 90 },
  });
  await page("touchdown");
  const landscapeStory = await evaluate(`(() => {
    const copy = document.querySelector('.story-copy').getBoundingClientRect();
    const scene = document.querySelector('#scene-wrap').getBoundingClientRect();
    return {
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight, copyRight: copy.right, sceneLeft: scene.left,
      sceneWidth: scene.width, visibleParagraphs: Array.from(document.querySelectorAll('#page-prose p')).filter(p => !p.hidden).length,
      moreHidden: document.querySelector('#page-prose .story-more').hidden,
    };
  })()`);
  assert.equal(landscapeStory.width, 844);
  assert.equal(landscapeStory.height, 390);
  assert.equal(
    landscapeStory.scrollWidth,
    844,
    "Landscape must not overflow horizontally",
  );
  assert.equal(
    landscapeStory.scrollHeight,
    390,
    "The outer landscape book stays in one viewport",
  );
  assert.ok(
    landscapeStory.copyRight <= landscapeStory.sceneLeft,
    "Story and scene use separate landscape columns",
  );
  assert.equal(
    landscapeStory.visibleParagraphs,
    1,
    "Only the short lead sentence is initially visible",
  );
  await click("#story-toggle");
  assert.ok(
    await evaluate(
      `Array.from(document.querySelectorAll('#page-prose .story-more')).every(p => !p.hidden)`,
    ),
  );
  await evaluate(
    `document.documentElement.classList.remove('navigation-idle')`,
  );
  const restingNav = await evaluate(`(() => {
    const page = document.querySelector('.book-page').getBoundingClientRect();
    const next = document.querySelector('#next-page'), box = next.getBoundingClientRect();
    return { opacity: Number(getComputedStyle(next).opacity), center: box.x + box.width / 2, pageLeft: page.left, pageRight: page.right };
  })()`);
  assert.ok(
    restingNav.opacity >= 0.4 && restingNav.opacity < 0.8,
    "The page arrow remains visible but translucent during reading",
  );
  assert.ok(
    restingNav.center >= restingNav.pageLeft &&
      restingNav.center <= restingNav.pageRight,
    "The page arrow sits inside the book frame",
  );
  await evaluate(`document.documentElement.classList.add('navigation-idle')`);
  const landscapeNav = await evaluate(`(() => {
    const next = document.querySelector('#next-page'), box = next.getBoundingClientRect();
    return { opacity: Number(getComputedStyle(next).opacity), width: box.width, height: box.height, left: box.left, right: box.right, label: next.getAttribute('aria-label') };
  })()`);
  assert.ok(
    landscapeNav.opacity > 0.8,
    "The edge arrow becomes clear after inactivity",
  );
  assert.ok(
    Math.min(844, landscapeNav.right) - Math.max(0, landscapeNav.left) >= 44 &&
      landscapeNav.height >= 44,
    "The page-edge tab keeps at least a 44px visible touch area",
  );
  assert.equal(landscapeNav.label, "Next page");

  await page("score-hunt");
  const landscapePuzzle = await evaluate(`(() => {
    const title = document.querySelector('.story-copy').getBoundingClientRect();
    const activity = document.querySelector('#puzzle-activity');
    const box = activity.getBoundingClientRect(), board = document.querySelector('.puzzle-board').getBoundingClientRect();
    return { titleRight: title.right, activityLeft: box.left, boardWidth: board.width, scrollable: activity.scrollHeight > activity.clientHeight, bodyWidth: document.documentElement.scrollWidth, bodyHeight: document.documentElement.scrollHeight };
  })()`);
  assert.ok(
    landscapePuzzle.titleRight <= landscapePuzzle.activityLeft,
    "Puzzle stays beside the compact story column",
  );
  assert.ok(
    Math.abs(landscapePuzzle.boardWidth - landscapeStory.sceneWidth) <= 3,
    "Puzzle and story frames keep the same landscape scale",
  );
  assert.equal(
    landscapePuzzle.scrollable,
    true,
    "The long final hunt scrolls inside its frame",
  );
  assert.equal(landscapePuzzle.bodyWidth, 844);
  assert.equal(landscapePuzzle.bodyHeight, 390);
  const shortLandscapeControls =
    await evaluate(`Array.from(document.querySelectorAll('button')).map(button => {
    const box = button.getBoundingClientRect();
    return { id: button.dataset.action || button.id || button.textContent.trim(), width: box.width, height: box.height };
  }).filter(control => control.width < 43.95 || control.height < 43.95)`);
  assert.deepEqual(
    shortLandscapeControls,
    [],
    "Landscape keeps every button at least 44×44px",
  );

  // A fresh normal-motion session celebrates and banks a novel exact answer.
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  await send("Page.reload", { ignoreCache: true });
  await until(
    `document.querySelector('#puzzle-activity:not([hidden]) [data-action="sticker-touchdown"]')`,
  );
  assert.equal(
    await foundWays(),
    0,
    "Reloading begins a fresh, untracked play session",
  );
  await addScores(["touchdown", "fieldGoal", "fieldGoal"]);
  assert.equal(await foundWays(), 1);
  assert.equal(
    await evaluate(`document.querySelectorAll('.puzzle-burst').length`),
    1,
    "D3 draws a brief success burst",
  );
  await until(
    `document.querySelector('#puzzle-activity').dataset.total === '0'`,
  );
  assert.equal(
    await evaluate(
      `document.querySelectorAll('.solution-card.is-found').length`,
    ),
    1,
    "The answer saves automatically before the next attempt",
  );
  assert.deepEqual(exceptions, [], "No browser runtime errors");
  console.log(
    "Browser checks passed: story fractions, automatic editable puzzles, paired extras, seven unique solutions, duplicate/overflow feedback, persistence, 320px targets, 844×390 landscape, accessible names and keyboard reachability.",
  );
} catch (error) {
  if (exceptions.length)
    console.error("Browser errors:", JSON.stringify(exceptions));
  console.error(
    "Last scene:",
    await evaluate(
      `({ hash: location.hash, bars: Array.from(document.querySelectorAll('.goal-bar')).map(e => ({ filled: e.dataset.filled, divisions: e.dataset.divisions })), moving: document.querySelectorAll('.moving-piece').length, result: document.querySelector('#page-result')?.textContent })`,
    ),
  );
  throw error;
} finally {
  ws.close();
  await fetch(`${base}/json/close/${target.id}`);
}
