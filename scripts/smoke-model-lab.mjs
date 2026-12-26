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
function send(method, modelBytes, optionsText, extra = {}) {
  return new Promise((resolve) => {
    deliver = resolve;
    scope.onmessage({ data: { method, requestId: ++requestId, protocolVersion: PROTOCOL_VERSION, modelBytes, optionsText, budgetMs: 9000, ...extra } });
  });
}

assert.equal((await send('init')).status, 'ok');

async function run(method, modelBytes, optionsText, extra) {
  const response = await send(method, modelBytes, optionsText, extra);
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

const explain = await run('explain', source);
assert.equal(explain.method, 'explain');
assert.ok(explain.markdown.length > 0);
assert.ok(explain.traceabilityBytes > 0);

const initial = await run('step', source, null, { eventsText: '' });
assert.equal(initial.method, 'step');
assert.equal(initial.initialState.lifecycles['Ticket Lifecycle'], 'OPEN');
assert.ok(initial.availableTransitions.some(({ trigger }) => trigger === 'start'));
assert.ok(initial.numericInputs.includes('urgency'));

const started = await run('step', source, null, { eventsText: 'start|agent|urgency=1' });
assert.equal(started.trace[0].outcome, 'accepted');
assert.equal(started.finalState.lifecycles['Ticket Lifecycle'], 'IN_PROGRESS');

const resolved = await run('step', source, null, { eventsText: 'start|agent|urgency=1\nresolve|agent|urgency=1' });
assert.equal(resolved.trace.length, 2);
assert.equal(resolved.finalState.lifecycles['Ticket Lifecycle'], 'RESOLVED');

const wrongState = await run('step', source, null, { eventsText: 'resolve|agent|urgency=1' });
assert.equal(wrongState.trace[0].outcome, 'rejected');
assert.ok(wrongState.trace[0].code.length > 0);
assert.ok(wrongState.trace[0].reason.length > 0);

const guardFailed = await run('step', source, null, { eventsText: 'start|agent|urgency=-1' });
assert.equal(guardFailed.trace[0].outcome, 'rejected');
assert.ok(guardFailed.trace[0].code.length > 0);
assert.ok(guardFailed.trace[0].reason.length > 0);

const metadata = await run('blueprint', source);
assert.equal(metadata.method, 'blueprint');
assert.deepEqual(metadata.availableBlueprints, ['api-nestjs-monorepo', 'api-springboot-monorepo', 'web-react-app']);
assert.equal(metadata.fileCount, 12);
assert.ok(metadata.files.every((file) => !('content' in file)));
assert.ok(metadata.files.some((file) => file.path === 'HelpDesk/src/types/Ticket.ts'));

const ticket = await run('blueprint-file', source, 'file=HelpDesk/src/types/Ticket.ts');
assert.equal(ticket.method, 'blueprint-file');
assert.equal(ticket.encoding, 'utf8');
assert.ok(ticket.content.includes("Partial<import('./Requester').Requester>"));

const springMetadata = await run('blueprint', source, 'blueprint=api-springboot-monorepo\n');
assert.equal(springMetadata.fileCount, 37);
assert.ok(springMetadata.files.some((file) => file.path === 'HelpDesk/gradle/wrapper/gradle-wrapper.jar'));
assert.ok(springMetadata.files.some((file) => file.path === 'HelpDesk/gradlew' && file.executable));

const binary = await run('blueprint-file', source, 'blueprint=api-springboot-monorepo\nfile=HelpDesk/gradle/wrapper/gradle-wrapper.jar\n');
assert.equal(binary.encoding, 'base64');
assert.equal(binary.bytes, 60756);
assert.equal(Buffer.from(binary.content, 'base64').length, binary.bytes);

const missingFile = await run('blueprint-file', source, 'file=HelpDesk/nope.ts');
assert.ok(missingFile.error.includes('file not found'));

console.log('Verified the embedded ModelHike worker and WASM for the lab’s verification, specification, simulation, blueprint, and diagnostic paths.');
