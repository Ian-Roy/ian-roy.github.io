/* Run the real app with fixed 50ms physics and rendering disabled.
 * No packages are needed; use Node 22+ and an existing Chromium CDP endpoint.
 * Example, with restroom-simulator/ served on port 8000:
 *   chromium --headless --no-sandbox --remote-debugging-port=9222 --user-data-dir=/tmp/stall-lab-browser-test about:blank
 *   npm run test:stadium:browser
 * Optional: STALL_LAB_URL, STALL_LAB_CDP, STALL_LAB_COUNT, STALL_LAB_SEED.
 * The runner creates its own tab and keeps failed runs open for inspection.
 */
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { stadium, fixedCrowd } = require('./scenarios.cjs');
const { createStressMonitor, assertStressResult } = require('./stress-metrics.cjs');

const pageURL = process.env.STALL_LAB_URL ?? 'http://localhost:8000/';
const endpoint = (process.env.STALL_LAB_CDP ?? 'http://127.0.0.1:9222').replace(/\/$/, '');
const count = Number(process.env.STALL_LAB_COUNT ?? 320);
const seed = Number(process.env.STALL_LAB_SEED ?? 217);
assert.ok(Number.isInteger(count) && count > 0 && count <= 1000, 'STALL_LAB_COUNT must be 1–1000.');
assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'STALL_LAB_SEED must be an unsigned 32-bit integer.');
assert.ok(typeof WebSocket === 'function', 'This browser runner requires Node 22 or later.');

async function connectCDP(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let sequence = 0;
  const browserErrors = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    } else if (message.method === 'Runtime.consoleAPICalled'
      && message.params.args[0]?.value === 'STALL_STRESS_PROGRESS') {
      console.log(message.params.args[1]?.value);
    } else if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails);
    }
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) request.reject(new Error('Chromium disconnected.'));
    pending.clear();
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  return { browserErrors, close: () => socket.close(), send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  } };
}

async function evaluate(cdp, expression, awaitPromise = false) {
  const response = await cdp.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}

async function main() {
  const response = await fetch(`${endpoint}/json/new?${encodeURIComponent(pageURL)}`, { method: 'PUT' });
  if (!response.ok) throw new Error(`Cannot open Chromium test tab: ${response.status} ${await response.text()}`);
  const target = await response.json();
  const cdp = await connectCDP(target.webSocketDebuggerUrl);
  let passed = false;
  try {
    await cdp.send('Runtime.enable');
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      ready = await evaluate(cdp, `(() => {try{return typeof state==='object' && typeof stepSimulation==='function'
        && typeof SimulationCore==='object';}catch{return false;}})()`);
      if (ready) break;
      await delay(250);
    }
    assert.equal(ready, true, `The application did not load at ${pageURL}; check the server and D3 network access.`);
    console.log(`Browser stadium test: ${count} visitors, seed ${seed}, fixed 50ms steps, 3,600s limit; rendering disabled.`);
    const result = await evaluate(cdp, `(async () => {
      cancelAnimationFrame(state.animationFrameId);
      renderPeople=renderFixtures=renderInterface=renderPeopleList=renderFollowedPerson=renderReportCard=()=>{};
      const oldRandom=Math.random;let seededValue=${seed};
      Math.random=()=>{seededValue=(1664525*seededValue+1013904223)>>>0;return seededValue/4294967296;};
      const started=performance.now();
      try {
        ${stadium}
        ${fixedCrowd(count)}
        cancelAnimationFrame(state.animationFrameId);
        window.stallStress=(${createStressMonitor.toString()})();
        stallStress.sample();
        for(let batch=0;batch<360 && state.simulationRunning;batch+=1){
          for(let step=0;step<200 && state.simulationRunning;step+=1){stepSimulation(50);stallStress.sample();}
          if((batch+1)%10===0 || !state.simulationRunning){
            const sample=stallStress.snapshot();
            console.log('STALL_STRESS_PROGRESS', JSON.stringify({seconds:sample.seconds,counts:sample.counts,
              minimumSeparation:sample.minimumSeparation,overlaps:sample.bodyOverlapSamples,
              boundaryViolations:sample.boundaryViolations,ownershipViolations:sample.ownershipViolations}));
          }
          await new Promise(resolve=>setTimeout(resolve,0));
        }
        state.simulationPaused=true;
        return {...stallStress.snapshot(),seed:${seed},rendering:false,physicsStepMs:50,
          wallSeconds:(performance.now()-started)/1000};
      } finally {Math.random=oldRandom;state.simulationPaused=true;cancelAnimationFrame(state.animationFrameId);}
    })()`, true);
    console.log(JSON.stringify(result, null, 2));
    assert.equal(cdp.browserErrors.length, 0, JSON.stringify(cdp.browserErrors));
    assertStressResult(result, count);
    passed = true;
    console.log(`${count} visitors passed in ${result.seconds.toFixed(1)} simulated seconds (${result.wallSeconds.toFixed(1)}s runtime).`);
  } finally {
    cdp.close();
    if (passed && process.env.STALL_LAB_KEEP_TAB !== '1') await fetch(`${endpoint}/json/close/${target.id}`);
    else console.log(`Inspection tab retained: ${pageURL} (Chromium target ${target.id}); inspect window.stallStress.snapshot().`);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
