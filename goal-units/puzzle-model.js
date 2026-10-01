import { SCORES } from "./content.js";

// Three wholes is still a finishable hunt. Sixty sixths has 220 legal
// combinations, which is mathematically valid but not a child-sized game.
export const CHALLENGE_MIN = 9;
export const CHALLENGE_MAX = 18;

export function chooseChallengeTarget(random = Math.random, previous = null) {
  const count = CHALLENGE_MAX - CHALLENGE_MIN + 1;
  const sample = Number(random());
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
    throw new RangeError(
      "The random sample must be at least zero and less than one.",
    );
  }
  const omitPrevious =
    Number.isInteger(previous) &&
    previous >= CHALLENGE_MIN &&
    previous <= CHALLENGE_MAX;
  let offset = Math.floor(sample * (omitPrevious ? count - 1 : count));
  if (omitPrevious && offset >= previous - CHALLENGE_MIN) offset += 1;
  return CHALLENGE_MIN + offset;
}

const scoreKeys = Object.keys(SCORES);
const hasScore = (type) => Object.hasOwn(SCORES, type);
const validId = (id) =>
  (typeof id === "string" && id.length > 0) ||
  (typeof id === "number" && Number.isFinite(id));

function countsOf(items) {
  const counts = Object.fromEntries(scoreKeys.map((type) => [type, 0]));
  for (const item of items) {
    if (!item || !hasScore(item.type)) {
      throw new TypeError("Every puzzle piece must have a known score type.");
    }
    counts[item.type] += 1;
  }
  return counts;
}

function keyOfCounts(counts) {
  return scoreKeys.map((type) => `${type}:${counts[type]}`).join("|");
}

/** Quantities are sixth-sized pieces, never rounded decimal fractions. */
export function totalPieces(items) {
  const counts = countsOf(items);
  return scoreKeys.reduce(
    (total, type) => total + counts[type] * SCORES[type].pieces,
    0,
  );
}

/** A collection is the same solution regardless of order or instance IDs. */
export function solutionKey(items) {
  return keyOfCounts(countsOf(items));
}

/**
 * Paired play requires an extra kick directly after its own touchdown.
 * Free piece collections deliberately do not enforce that football rule.
 */
export function validateSelection(items, { paired = false } = {}) {
  if (!Array.isArray(items)) return { ok: false, reason: "invalid-selection" };
  const seen = new Set();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item || !hasScore(item.type)) {
      return { ok: false, reason: "unknown-score" };
    }
    if (!validId(item.id)) return { ok: false, reason: "invalid-id" };
    if (seen.has(item.id)) return { ok: false, reason: "duplicate-id" };
    seen.add(item.id);
    if (!paired) continue;
    if (item.type === "extraKick") {
      const previous = items[index - 1];
      if (previous?.type !== "touchdown" || item.parentId !== previous.id) {
        return { ok: false, reason: "extra-needs-touchdown" };
      }
    } else if (item.parentId !== undefined) {
      return { ok: false, reason: "invalid-parent" };
    }
  }
  return { ok: true, reason: null };
}

/**
 * Append a distinct piece. The caller controls target capacity and may pass
 * an ID; otherwise a deterministic unused piece-N ID is chosen. Never mutates.
 */
export function addPiece(items, type, { paired = false, id } = {}) {
  const valid = validateSelection(items, { paired });
  if (!valid.ok) return { ...valid, items };
  if (!hasScore(type)) return { ok: false, items, reason: "unknown-score" };

  const previous = items.at(-1);
  if (paired && type === "extraKick" && previous?.type !== "touchdown") {
    return { ok: false, items, reason: "extra-needs-touchdown" };
  }

  const existingIds = new Set(items.map((item) => item.id));
  if (id === undefined) {
    let next = 1;
    while (existingIds.has(`piece-${next}`)) next += 1;
    id = `piece-${next}`;
  }
  if (!validId(id)) return { ok: false, items, reason: "invalid-id" };
  if (existingIds.has(id)) return { ok: false, items, reason: "duplicate-id" };

  const piece = { id, type };
  if (paired && type === "extraKick") piece.parentId = previous.id;
  return { ok: true, items: [...items, piece], reason: null };
}

/** Removing a touchdown also removes the extra kick attached to it. */
export function removePiece(items, id) {
  const removed = items.find((item) => item.id === id);
  if (!removed) return [...items];
  return items.filter(
    (item) =>
      item.id !== id &&
      !(
        removed.type === "touchdown" &&
        item.type === "extraKick" &&
        item.parentId === id
      ),
  );
}

function exampleItems(counts, paired) {
  const items = [];
  let extras = counts.extraKick;
  const append = (type, parentId) => {
    const item = { id: `solution-${items.length + 1}`, type };
    if (parentId !== undefined) item.parentId = parentId;
    items.push(item);
    return item;
  };
  for (let index = 0; index < counts.touchdown; index += 1) {
    const touchdown = append("touchdown");
    if (paired && extras > 0) {
      append("extraKick", touchdown.id);
      extras -= 1;
    }
  }
  for (const type of scoreKeys.filter((key) => key !== "touchdown")) {
    const count = type === "extraKick" ? extras : counts[type];
    for (let index = 0; index < count; index += 1) append(type);
  }
  return items;
}

/**
 * Enumerate combinations, not permutations. Paired combinations are possible
 * iff their extra-kick count does not exceed their touchdown count. The
 * returned example items place each paired kick immediately after its parent.
 */
export function enumerateSolutions(
  target,
  { paired = false, types = scoreKeys } = {},
) {
  if (!Number.isSafeInteger(target) || target < 0) {
    throw new RangeError(
      "A puzzle target must be a nonnegative whole number of pieces.",
    );
  }
  if (!Array.isArray(types) || types.some((type) => !hasScore(type))) {
    throw new TypeError("Puzzle types must be known score types.");
  }
  // Preserve canonical order, even if a caller passes reordered or repeated types.
  const allowed = scoreKeys.filter((type) => types.includes(type));
  const counts = Object.fromEntries(scoreKeys.map((type) => [type, 0]));
  const solutions = [];

  function visit(index, remaining) {
    if (index === allowed.length) {
      if (remaining !== 0 || (paired && counts.extraKick > counts.touchdown))
        return;
      solutions.push({
        key: keyOfCounts(counts),
        counts: { ...counts },
        items: exampleItems(counts, paired),
      });
      return;
    }
    const type = allowed[index];
    const amount = SCORES[type].pieces;
    for (let count = Math.floor(remaining / amount); count >= 0; count -= 1) {
      counts[type] = count;
      visit(index + 1, remaining - count * amount);
    }
    counts[type] = 0;
  }

  visit(0, target);
  return solutions;
}
