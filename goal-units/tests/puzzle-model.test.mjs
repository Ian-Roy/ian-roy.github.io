import test from "node:test";
import assert from "node:assert/strict";
import {
  totalPieces,
  solutionKey,
  enumerateSolutions,
  addPiece,
  removePiece,
  validateSelection,
  chooseChallengeTarget,
  CHALLENGE_MIN,
  CHALLENGE_MAX,
} from "../puzzle-model.js";

const types = ["touchdown", "fieldGoal", "safety", "extraKick"];
const piece = (type, id, parentId) =>
  parentId === undefined ? { type, id } : { type, id, parentId };
const countsTuple = (counts) => types.map((type) => counts[type]).join(",");

// Independent bounded arithmetic oracle: enumerate the four integer counts.
function expectedTuples(target, paired, allowed = types) {
  const answers = [];
  for (let touchdown = 0; touchdown <= target / 6; touchdown += 1) {
    for (let fieldGoal = 0; fieldGoal <= target / 3; fieldGoal += 1) {
      for (let safety = 0; safety <= target / 2; safety += 1) {
        const extraKick = target - 6 * touchdown - 3 * fieldGoal - 2 * safety;
        if (extraKick < 0 || (paired && extraKick > touchdown)) continue;
        const counts = { touchdown, fieldGoal, safety, extraKick };
        if (types.some((type) => !allowed.includes(type) && counts[type] > 0))
          continue;
        answers.push(countsTuple(counts));
      }
    }
  }
  return answers.sort();
}

test("integer-piece totals cover thirds, halves, sixths, and extra wholes", () => {
  assert.equal(totalPieces([]), 0);
  assert.equal(
    totalPieces([
      piece("fieldGoal", "a"),
      piece("safety", "b"),
      piece("extraKick", "c"),
    ]),
    6,
  );
  assert.equal(
    totalPieces([piece("touchdown", "a"), piece("extraKick", "b")]),
    7,
  );
  assert.equal(totalPieces([piece("touchdown", "a"), piece("safety", "b")]), 8);
  assert.equal(
    totalPieces([
      piece("touchdown", "a"),
      piece("fieldGoal", "b"),
      piece("extraKick", "c"),
    ]),
    10,
  );
  assert.equal(
    totalPieces([piece("touchdown", "a"), piece("touchdown", "b")]),
    12,
  );
  assert.throws(() => totalPieces([piece("not-a-score", "a")]), TypeError);
});

test("solution identity counts types without depending on order or IDs", () => {
  const original = [
    piece("fieldGoal", "f"),
    piece("safety", "s"),
    piece("extraKick", "e"),
  ];
  const permutations = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const order of permutations) {
    assert.equal(
      solutionKey(order.map((index) => original[index])),
      solutionKey(original),
    );
  }
  assert.equal(
    solutionKey(original),
    solutionKey(original.map((item, index) => ({ ...item, id: index }))),
  );
  assert.notEqual(
    solutionKey(original),
    solutionKey([piece("touchdown", "td")]),
  );
  assert.equal(
    solutionKey([piece("touchdown", "td"), piece("extraKick", "e", "td")]),
    solutionKey([piece("extraKick", "other"), piece("touchdown", "another")]),
  );
});

test("all free and paired solutions through four wholes match exhaustive arithmetic", () => {
  for (const paired of [false, true]) {
    for (let target = 0; target <= 24; target += 1) {
      const actual = enumerateSolutions(target, { paired });
      assert.deepEqual(
        actual.map(({ counts }) => countsTuple(counts)).sort(),
        expectedTuples(target, paired),
        `target ${target}, paired=${paired}`,
      );
      assert.equal(new Set(actual.map(({ key }) => key)).size, actual.length);
      for (const solution of actual) {
        assert.equal(totalPieces(solution.items), target);
        assert.equal(solutionKey(solution.items), solution.key);
        assert.deepEqual(validateSelection(solution.items, { paired }), {
          ok: true,
          reason: null,
        });
      }
    }
  }
});

test("paired puzzle totals have four answers at ten and seven at twelve", () => {
  assert.equal(enumerateSolutions(10, { paired: true }).length, 4);
  assert.equal(enumerateSolutions(12, { paired: true }).length, 7);
  assert.equal(enumerateSolutions(7, { paired: true }).length, 2);
  for (const target of [8, 10]) {
    assert.ok(
      enumerateSolutions(target).length >
        enumerateSolutions(target, { paired: true }).length,
    );
  }
});

test("the replayable hunt stays random, exact, and finishable", () => {
  assert.deepEqual([CHALLENGE_MIN, CHALLENGE_MAX], [9, 18]);
  assert.equal(
    chooseChallengeTarget(() => 0),
    9,
  );
  assert.equal(
    chooseChallengeTarget(() => 0.999999),
    18,
  );
  assert.equal(
    chooseChallengeTarget(() => 0, 9),
    10,
    "rerolling never repeats the current target",
  );
  assert.throws(() => chooseChallengeTarget(() => 1), RangeError);
  assert.throws(() => chooseChallengeTarget(() => -0.01), RangeError);
  const counts = [];
  for (let target = CHALLENGE_MIN; target <= CHALLENGE_MAX; target += 1) {
    const solutions = enumerateSolutions(target, { paired: true });
    assert.deepEqual(
      solutions.map(({ counts: value }) => countsTuple(value)).sort(),
      expectedTuples(target, true),
    );
    counts.push(solutions.length);
  }
  assert.equal(Math.min(...counts), 4);
  assert.equal(Math.max(...counts), 14);
  assert.equal(
    enumerateSolutions(60, { paired: true }).length,
    220,
    "sixty sixths would be too large for a collect-them-all activity",
  );
});

test("restricted score sets never leak excluded types or duplicate solutions", () => {
  for (const allowed of [
    [],
    ["extraKick"],
    ["fieldGoal", "safety"],
    ["touchdown", "extraKick"],
  ]) {
    for (const paired of [false, true]) {
      for (let target = 0; target <= 12; target += 1) {
        assert.deepEqual(
          enumerateSolutions(target, { paired, types: allowed })
            .map(({ counts }) => countsTuple(counts))
            .sort(),
          expectedTuples(target, paired, allowed),
        );
      }
    }
  }
  assert.deepEqual(
    enumerateSolutions(10, { types: ["safety", "fieldGoal", "safety"] }),
    enumerateSolutions(10, { types: ["fieldGoal", "safety"] }),
  );
});

test("a paired extra kick needs its immediately preceding touchdown", () => {
  const empty = [];
  assert.equal(
    addPiece(empty, "extraKick", { paired: true }).reason,
    "extra-needs-touchdown",
  );
  const touchdown = addPiece(empty, "touchdown", { paired: true, id: "td" });
  const extra = addPiece(touchdown.items, "extraKick", {
    paired: true,
    id: "star",
  });
  assert.equal(extra.ok, true);
  assert.deepEqual(extra.items[1], {
    id: "star",
    type: "extraKick",
    parentId: "td",
  });
  assert.equal(
    addPiece(extra.items, "extraKick", { paired: true }).reason,
    "extra-needs-touchdown",
  );
  const interrupted = addPiece(touchdown.items, "fieldGoal", {
    paired: true,
    id: "fg",
  });
  assert.equal(
    addPiece(interrupted.items, "extraKick", { paired: true }).reason,
    "extra-needs-touchdown",
  );
  const nextTouchdown = addPiece(extra.items, "touchdown", {
    paired: true,
    id: "td2",
  });
  const nextExtra = addPiece(nextTouchdown.items, "extraKick", {
    paired: true,
    id: "star2",
  });
  assert.equal(nextExtra.ok, true);
  assert.equal(nextExtra.items[3].parentId, "td2");
  assert.equal(totalPieces(nextExtra.items), 14);
  assert.deepEqual(empty, []);
  assert.deepEqual(touchdown.items, [{ id: "td", type: "touchdown" }]);
});

test("free collections can add sixths on their own and retain exact capacities", () => {
  let items = [];
  for (let index = 0; index < 10; index += 1) {
    const result = addPiece(items, "extraKick");
    assert.equal(result.ok, true);
    items = result.items;
    assert.equal(totalPieces(items), index + 1);
  }
  assert.equal(new Set(items.map(({ id }) => id)).size, 10);
  assert.ok(items.every((item) => !Object.hasOwn(item, "parentId")));
  assert.equal(validateSelection(items).ok, true);
  assert.equal(validateSelection(items, { paired: true }).ok, false);
});

test("pair validation rejects invented, nonadjacent, repeated, or missing parents", () => {
  const invalid = [
    [piece("extraKick", "e", "absent")],
    [piece("touchdown", "t"), piece("extraKick", "e")],
    [piece("touchdown", "t"), piece("extraKick", "e", "other")],
    [
      piece("touchdown", "t"),
      piece("safety", "s"),
      piece("extraKick", "e", "t"),
    ],
    [
      piece("touchdown", "t"),
      piece("extraKick", "e", "t"),
      piece("extraKick", "e2", "t"),
    ],
    [
      piece("touchdown", "t"),
      piece("touchdown", "t2"),
      piece("extraKick", "e", "t"),
    ],
    [piece("touchdown", "t"), piece("fieldGoal", "f", "t")],
  ];
  for (const items of invalid)
    assert.equal(validateSelection(items, { paired: true }).ok, false);
  const valid = [
    piece("touchdown", "t"),
    piece("touchdown", "t2"),
    piece("extraKick", "e", "t2"),
  ];
  assert.equal(validateSelection(valid, { paired: true }).ok, true);
});

test("removal cascades only to the removed touchdown's own extra kick", () => {
  const items = [
    piece("touchdown", "t"),
    piece("extraKick", "e", "t"),
    piece("safety", "s"),
    piece("touchdown", "t2"),
    piece("extraKick", "e2", "t2"),
  ];
  const withoutFirst = removePiece(items, "t");
  assert.deepEqual(
    withoutFirst.map(({ id }) => id),
    ["s", "t2", "e2"],
  );
  assert.equal(validateSelection(withoutFirst, { paired: true }).ok, true);
  assert.deepEqual(
    removePiece(items, "e").map(({ id }) => id),
    ["t", "s", "t2", "e2"],
  );
  assert.deepEqual(
    removePiece(items, "s").map(({ id }) => id),
    ["t", "e", "t2", "e2"],
  );
  assert.deepEqual(removePiece(items, "missing"), items);
  assert.deepEqual(removePiece(items, undefined), items);
  assert.equal(items.length, 5);
  const withoutLastExtra = removePiece(items, "e2");
  assert.equal(
    addPiece(withoutLastExtra, "extraKick", { paired: true, id: "replacement" })
      .ok,
    true,
  );
  assert.equal(totalPieces(items) - totalPieces(withoutFirst), 7);
});

test("invalid IDs and unknown scores are rejected without changing the selection", () => {
  const items = [piece("touchdown", "taken")];
  for (const [type, options, reason] of [
    ["fieldGoal", { id: "taken" }, "duplicate-id"],
    ["fieldGoal", { id: "" }, "invalid-id"],
    ["fieldGoal", { id: null }, "invalid-id"],
    ["fieldGoal", { id: Infinity }, "invalid-id"],
    ["mystery", {}, "unknown-score"],
  ]) {
    const result = addPiece(items, type, options);
    assert.equal(result.ok, false);
    assert.equal(result.reason, reason);
    assert.equal(result.items, items);
  }
  assert.equal(
    validateSelection([piece("touchdown", "x"), piece("safety", "x")]).reason,
    "duplicate-id",
  );
  assert.equal(validateSelection(null).reason, "invalid-selection");
  assert.equal(
    addPiece([piece("extraKick", "e")], "touchdown", { paired: true }).reason,
    "extra-needs-touchdown",
  );
  assert.equal(addPiece([], "touchdown", { id: 0 }).ok, true);
});

test("zero is one empty solution and impossible or invalid targets are explicit", () => {
  const [zero] = enumerateSolutions(0, { paired: true });
  assert.deepEqual(zero.items, []);
  assert.equal(totalPieces(zero.items), 0);
  assert.deepEqual(enumerateSolutions(1, { paired: true }), []);
  for (const target of [
    -1,
    0.5,
    Infinity,
    NaN,
    "6",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(() => enumerateSolutions(target), RangeError);
  }
  assert.throws(() => enumerateSolutions(6, { types: ["unknown"] }), TypeError);
});
