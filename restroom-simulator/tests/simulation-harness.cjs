/*
 * Exercise the actual app's state machine without a browser or graphics.
 * D3 selections below are inert; only the few data helpers used by the
 * simulation are implemented. Tests replace rendering, never movement rules.
 */
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function createHarness({ profile = false, seed = null } = {}) {
  const chain = new Proxy(function () { return chain; }, {
    get: (target, key) => key === Symbol.toPrimitive ? () => 0 : chain,
    apply: () => chain,
  });
  const element = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, value: 0 };
  const d3 = new Proxy({
    range(start, stop, step = 1) {
      if (stop === undefined) { stop = start; start = 0; }
      return Array.from({ length: Math.max(0, Math.ceil((stop - start) / step)) }, (_, i) => start + i * step);
    },
    group(items, key) {
      const groups = new Map();
      for (const item of items) {
        const value = key(item);
        if (!groups.has(value)) groups.set(value, []);
        groups.get(value).push(item);
      }
      return groups;
    },
    min: (items, value = (x) => x) => Math.min(...items.map(value)),
    max: (items, value = (x) => x) => Math.max(...items.map(value)),
    mean: (items) => items.reduce((sum, x) => sum + x, 0) / items.length,
  }, { get: (target, key) => target[key] ?? chain });
  // Each harness owns its random source. A reproducible crowd must not change
  // Math.random in another test or another application model in this process.
  const simulationMath = Object.create(Math);
  if (seed !== null) {
    let value = seed >>> 0;
    simulationMath.random = () => {
      value = (1664525 * value + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }
  const context = vm.createContext({
    d3, console,
    Math: simulationMath,
    document: { body: element, querySelector: () => element, querySelectorAll: () => [], addEventListener() {} },
    window: { clearTimeout() {}, setTimeout() {} },
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  });
  const directory = path.join(__dirname, "..");
  // Lexical aliases avoid the VM's expensive global-proxy lookup in hot
  // geometry loops. They are the SAME built-ins, not replacement algorithms.
  vm.runInContext('const { Math, Number, Array, Map, Set, JSON } = globalThis;', context);
  vm.runInContext(fs.readFileSync(path.join(directory, "simulation-core.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(directory, "report.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(directory, "observer.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(directory, "people-animation.js"), "utf8"), context);
  const profileStats = {};
  if (profile) {
    for (const name of ["findWalkablePath", "chooseSteeringStep"]) {
      const original = context.SimulationCore[name];
      profileStats[name] = { calls: 0, milliseconds: 0 };
      context.SimulationCore[name] = (...args) => {
        const started = performance.now();
        const result = original(...args);
        profileStats[name].calls += 1;
        profileStats[name].milliseconds += performance.now() - started;
        return result;
      };
    }
  }
  vm.runInContext(fs.readFileSync(path.join(directory, "app.js"), "utf8"), context);
  vm.runInContext(`
    renderFixtures = renderPeople = renderPeopleList = renderInterface = renderReportCard = renderFollowedPerson = () => {};
    showToast = (message) => { state.lastTestMessage = message; };
  `, context);
  return {
    profileStats,
    evaluate: (source) => vm.runInContext(source, context),
    snapshot: (source) => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context)),
  };
}

module.exports = { createHarness };
