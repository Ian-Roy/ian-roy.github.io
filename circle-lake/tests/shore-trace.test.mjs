import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shoreTrace } from '../src/shore-trace.ts';

test('shore traces use arcs, preserve full turns and reverse along the circle', () => {
  const path = shoreTrace([0, Math.PI, Math.PI * 2, Math.PI * 2.5, Math.PI * 2]);
  assert.match(path, /^M/);
  assert.equal((path.match(/A/g) || []).length, 4);
  assert.doesNotMatch(path, /L/);
  assert.match(path, / 0 0,1 /);
  assert.match(path, / 0 0,0 /);
});

test('stationary or empty paths do not draw a line through the lake', () => {
  assert.equal(shoreTrace([]), '');
  assert.doesNotMatch(shoreTrace([1, 1, 1]), /[AL]/);
});
