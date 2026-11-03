/* Optional, slower whole-model regression. No browser or dependencies needed.
 * Visit times are short on purpose: this stresses door and aisle turnover.
 */
const assert = require('node:assert/strict');
const { createHarness } = require('./simulation-harness.cjs');
const { stadium, fixedCrowd } = require('./scenarios.cjs');
const { createStressMonitor, assertStressResult } = require('./stress-metrics.cjs');
const started = performance.now();
const harness = createHarness({ seed: 217 });
harness.evaluate(stadium + fixedCrowd(320));
assert.equal(harness.evaluate('state.simulationRunning'), true);
harness.evaluate(`const stressMonitor = (${createStressMonitor.toString()})();stressMonitor.sample();`);
let result;
for (let batch = 0; batch < 36 && harness.evaluate('state.simulationRunning'); batch += 1) {
  result = harness.snapshot(`(() => {
    for(let step=0;step<2000 && state.simulationRunning;step+=1){stepSimulation(50);stressMonitor.sample();}
    return stressMonitor.snapshot();
  })()`);
  console.log(`${result.seconds.toFixed(0)} simulated seconds: ${result.counts.done ?? 0} served, ${result.counts.recovered ?? 0} safeguard removals.`);
}
// Keep this strict: a recovery is useful protection, NOT a passing result for
// a layout whose regression should ultimately serve everybody normally.
assertStressResult(result, 320);
console.log(`Seed 217; minimum body separation ${result.minimumSeparation?.toFixed(4)}px; zero overlaps, boundary or ownership violations.`);
console.log(`320 visitors finished in ${result.seconds.toFixed(1)} simulated seconds; ${((performance.now()-started)/1000).toFixed(1)}s test runtime.`);
