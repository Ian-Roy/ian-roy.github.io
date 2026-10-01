import test from "node:test";
import assert from "node:assert/strict";
import { fraction, sixths, words, canAdd } from "../model.js";
import { PAGES, SCORES } from "../content.js";

test("all scoring amounts describe the same six-box whole", () => {
  assert.equal(SCORES.fieldGoal.pieces * 2, SCORES.touchdown.pieces);
  assert.equal(SCORES.safety.pieces * 3, SCORES.touchdown.pieces);
  assert.equal(SCORES.extraKick.pieces * 6, SCORES.touchdown.pieces);
  assert.equal(
    SCORES.fieldGoal.pieces + SCORES.safety.pieces + SCORES.extraKick.pieces,
    SCORES.touchdown.pieces,
  );
});

test("spoken names and notation handle empty, partial, and extra wholes", () => {
  for (const [amount, notation, spoken] of [
    [0, "0", "an empty whole"],
    [1, "⅙", "one sixth"],
    [2, "⅓", "one third"],
    [3, "½", "one half"],
    [4, "⅔", "two thirds"],
    [5, "⅚", "five sixths"],
    [6, "1", "one whole"],
    [7, "1⅙", "one whole and one sixth"],
    [12, "2", "two wholes"],
  ]) {
    assert.equal(fraction(amount), notation);
    assert.equal(sixths(amount), `${amount}⁄6`);
    assert.equal(words(amount), spoken);
  }
  for (const invalid of [-1, 0.5, Infinity, NaN, "6"]) {
    assert.throws(() => sixths(invalid), RangeError);
  }
});

test("composition accepts fitting pieces and rejects overflow", () => {
  assert.ok(canAdd(0, 3));
  assert.ok(canAdd(3, 2));
  assert.ok(canAdd(5, 1));
  assert.equal(canAdd(5, 2), false);
  assert.equal(canAdd(6, 1), false);
  assert.equal(canAdd(0, 0), false);
});

test("regular scoring waits until the final conversion lesson", () => {
  const conversion = PAGES.findIndex((page) => page.id === "points");
  assert.ok(conversion > PAGES.findIndex((page) => page.id === "sixths"));
  for (const page of PAGES.slice(0, conversion)) {
    assert.doesNotMatch(
      [page.title, ...page.paragraphs, page.hint, page.description].join(" "),
      /\bpoints?\b|two.minutes|2:00/i,
    );
  }
  assert.equal(
    new Set(PAGES.map((page) => page.id)).size,
    PAGES.length,
    "Page IDs must be unique for hash navigation",
  );
});

test("reader-facing manuscript consistently calls manipulatives pieces", () => {
  for (const page of PAGES) {
    assert.doesNotMatch(
      [
        page.title,
        page.chapter,
        ...page.paragraphs,
        page.hint,
        page.description,
      ].join(" "),
      /sticker/i,
      `${page.id}: avoid switching names for the score pieces`,
    );
  }
});

test("the sixths ruler supports, rather than replaces, named fractions", () => {
  const half = PAGES.find((page) => page.id === "fieldGoal");
  const third = PAGES.find((page) => page.id === "safety");
  assert.match(half.paragraphs.join(" "), /one half/i);
  assert.match(half.paragraphs.join(" "), /three sixths/i);
  assert.match(third.paragraphs.join(" "), /one third/i);
  assert.match(third.paragraphs.join(" "), /two sixths/i);
  assert.ok(
    PAGES.findIndex((page) => page.id === "whole") <
      PAGES.findIndex((page) => page.id === "fieldGoal"),
  );
  assert.ok(
    PAGES.findIndex((page) => page.id === "points") <
      PAGES.findIndex((page) => page.id === "challenge"),
  );
});
