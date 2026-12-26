import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { readLabWasm, readLabWorker } from '../lib/lab-assets.mjs';

const source = readFileSync(new URL('../public/examples/helpdesk.modelhike', import.meta.url), 'utf8');
const module = { exports: {} };
runInNewContext(readLabWorker(), { module, TextEncoder, TextDecoder, WebAssembly });
const { initWorker, PROTOCOL_VERSION } = module.exports;
let deliver;
const scope = { postMessage: (reply) => deliver(reply) };
initWorker(scope, Promise.resolve(readLabWasm()));

let requestId = 0;
function send(method, modelBytes, optionsText) {
  return new Promise((resolve) => {
    deliver = resolve;
    scope.onmessage({ data: { method, requestId: ++requestId, protocolVersion: PROTOCOL_VERSION, modelBytes, optionsText } });
  });
}

assert.equal((await send('init')).status, 'ok');

async function run(method, modelBytes, optionsText) {
  const response = await send(method, modelBytes, optionsText);
  assert.equal(response.status, 'ok', response.error);
  return response.result;
}

const baseline = await run('verify', source);
assert.equal(baseline.verdict, 'exhaustive_finite');
assert.equal(baseline.states, 7);
assert.ok(baseline.rejectedEdges.some(({ code }) => code === 'guard-failed'));

const counterexample = await run('verify', source.replaceAll(' {urgency >= 0}', ''));
assert.equal(counterexample.verdict, 'violated');
assert.equal(counterexample.violationTrace[0].action, 'start@agent(urgency=-1)');

const invalid = await run('parse', source.replace('Reference@Requester', 'Reference@Requesterr'));
assert.ok(invalid.diagnostics.some(({ code, line }) => code === 'W301' && line === 18));

const bounded = await run('verify', source, 'max_states=2\nmax_depth=12');
assert.equal(bounded.verdict, 'bounded');

console.log('Verified the embedded ModelHike worker and WASM for the lab’s baseline, counterexample, bad reference, and bounded cutoff.');
