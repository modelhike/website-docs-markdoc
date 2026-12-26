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
assert.deepEqual(metadata.availableBlueprints, ['api-nestjs-monorepo', 'api-springboot-monorepo', 'playground-mock-backend-js', 'playground-mock-ui-js', 'web-react-app']);
assert.ok(metadata.blueprintCapabilities);
assert.equal(metadata.blueprintCapabilities['playground-mock-backend-js'].kind, 'api');
assert.equal(metadata.blueprintCapabilities['playground-mock-backend-js'].playground, 'api');
assert.equal(metadata.blueprintCapabilities['playground-mock-ui-js'].kind, 'ui');
assert.equal(metadata.blueprintCapabilities['playground-mock-ui-js'].playground, 'ui');
assert.equal(metadata.blueprintCapabilities['web-react-app'].kind, 'ui');
assert.equal(metadata.blueprintCapabilities['web-react-app'].playground, 'none');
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

// Portable JS API blueprint + native worker execution with simulated storage.
const jsMetadata = await run('blueprint', source, 'blueprint=playground-mock-backend-js\n');
assert.equal(jsMetadata.fileCount, 5);
assert.ok(jsMetadata.files.some((file) => file.path === 'HelpDesk/app.js'));
const jsApp = await run('blueprint-file', source, 'blueprint=playground-mock-backend-js\nfile=HelpDesk/app.js\n');
assert.ok(jsApp.content.includes('export function createApp'));
assert.ok(jsApp.content.includes('"semantics":'));

const uiMetadata = await run('blueprint', source, 'blueprint=playground-mock-ui-js\n');
assert.equal(uiMetadata.fileCount, 5);
assert.ok(uiMetadata.files.some((file) => file.path === 'HelpDesk/index.html'));
assert.ok(uiMetadata.files.some((file) => file.path === 'HelpDesk/ui.js'));
const uiIndex = await run('blueprint-file', source, 'blueprint=playground-mock-ui-js\nfile=HelpDesk/index.html\n');
assert.ok(uiIndex.content.includes('ui.js'));
assert.ok(uiIndex.content.includes('styles.css'));
const uiApp = await run('blueprint-file', source, 'blueprint=playground-mock-ui-js\nfile=HelpDesk/ui.js\n');
assert.ok(uiApp.content.includes('export const MODEL'));
assert.ok(uiApp.content.includes('window.ModelHikeApi'));

const apiCreate = await send('api', source, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: {
    method: 'POST',
    path: '/api/v1/ticket',
    body: { id: 't1', title: 'Printer broken', urgency: 2, requester: { ref: 'u1', display: 'Alice' } },
  },
});
assert.equal(apiCreate.status, 'ok', apiCreate.error);
assert.equal(apiCreate.result.status, 200);
assert.equal(apiCreate.result.body.appCode, 2001);
assert.equal(apiCreate.result.state.collections.ticket.length, 1);

const apiList = await send('api', source, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/ticket' },
});
assert.equal(apiList.status, 'ok', apiList.error);
assert.equal(apiList.result.body.totalCount, 1);
assert.equal(apiList.result.body.data[0].title, 'Printer broken');

const apiInvalid = await send('api', source, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: {
    method: 'POST',
    path: '/api/v1/ticket',
    body: { id: 't2', title: 'Bad', urgency: -1, requester: { ref: 'u1', display: 'Alice' } },
  },
});
assert.equal(apiInvalid.status, 'ok', apiInvalid.error);
assert.equal(apiInvalid.result.status, 422);
assert.equal(apiInvalid.result.body.invariantId, 'entity:Ticket.urgency:constraint0');

const apiFlow = await send('api', source, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: {
    method: 'POST',
    path: '/api/v1/flows/Ticket Lifecycle/transitions/start',
    body: { role: 'agent' },
  },
});
assert.equal(apiFlow.status, 'ok', apiFlow.error);
assert.equal(apiFlow.result.body.outcome, 'accepted');
assert.equal(apiFlow.result.state.lifecycles['Ticket Lifecycle'], 'IN_PROGRESS');

const apiReset = await send('api', source, 'blueprint=playground-mock-backend-js\n', {
  reset: true,
  apiRequest: { method: 'GET', path: '/api/v1/state' },
});
assert.equal(apiReset.status, 'ok', apiReset.error);
assert.equal(apiReset.result.body.collections.ticket, undefined);
assert.equal(apiReset.result.body.lifecycles['Ticket Lifecycle'], 'OPEN');

// Rich model: module-level APIs, derived properties, defaults, unique fields.
const richModel = `===
Rich #blueprint(playground-mock-backend-js)
====
+ Ops

=== Ops ===
@ apis:: list

Item
====
** id: ID
* amount: Float
= doubled : Float = amount * 2
- status: String = "NEW" <"NEW", "DONE">
- code: String (unique = true)

# APIs ["/items"]
@ apis:: create, get-by-id, subscribe, subscribe-list
#

Item DTO (Item)
/===/
. id
. amount
. status

# APIs ["/item-dtos"]
@ apis:: create, list, get-by-id
#
`;
const richCreate = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'POST', path: '/api/v1/items', body: { id: 'i1', amount: 21, code: 'A' } },
});
assert.equal(richCreate.status, 'ok', richCreate.error);
assert.equal(richCreate.result.status, 200);
const richGet = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/items/i1' },
});
assert.equal(richGet.status, 'ok', richGet.error);
assert.equal(richGet.result.body.data.doubled, 42);
assert.equal(richGet.result.body.data.status, 'NEW');
const richList = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/items' },
});
assert.equal(richList.status, 'ok', richList.error);
assert.equal(richList.result.body.totalCount, 1);
const richDup = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'POST', path: '/api/v1/items', body: { id: 'i2', amount: 1, code: 'A' } },
});
assert.equal(richDup.status, 'ok', richDup.error);
assert.equal(richDup.result.status, 409);

const richDocument = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/document' },
});
assert.equal(richDocument.status, 'ok', richDocument.error);
assert.equal(richDocument.result.status, 200);
assert.ok(Array.isArray(richDocument.result.body.entities));
assert.ok(richDocument.result.body.dtos.some((dto) => dto.name === 'ItemDTO'));
assert.ok(richDocument.result.body.entities[0].apis.some((api) => api.apiType === 'push-data'));

const richDtoCreate = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'POST', path: '/api/v1/item-dtos', body: { id: 'd1', amount: 5, status: 'NEW' } },
});
assert.equal(richDtoCreate.status, 'ok', richDtoCreate.error);
assert.equal(richDtoCreate.result.status, 200);
const richDtoList = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/item-dtos' },
});
assert.equal(richDtoList.status, 'ok', richDtoList.error);
assert.equal(richDtoList.result.body.totalCount, 1);

const richSubscribe = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/items/subscribe' },
});
assert.equal(richSubscribe.status, 'ok', richSubscribe.error);
assert.equal(richSubscribe.result.status, 200);
assert.equal(richSubscribe.result.body.type, 'pushData');
assert.equal(richSubscribe.result.body.data.id, 'i1');
assert.ok(richSubscribe.result.body.events.length > 0);
const richSubscribeList = await send('api', richModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/items/subscribe-list' },
});
assert.equal(richSubscribeList.status, 'ok', richSubscribeList.error);
assert.equal(richSubscribeList.result.body.type, 'pushDataList');
assert.equal(richSubscribeList.result.body.data.length, 1);

// CodeLogic rendering: custom-logic APIs execute generated JavaScript.
const logicModel = `===
Logic #blueprint(playground-mock-backend-js)
====
+ Ops

=== Ops ===

Item
====
** id: ID
* amount: Float
* status: String = "NEW"

# APIs ["/items"]
@ apis:: create, get-by-id
## apply(percent: Float) : Item (route="/items/{id}/apply", method=POST)
## ping(url: String) : any (route="/items/ping", method=POST)
#

apply(percent: Float) : Item
-----------------------------
assign self.amount = amount * (1 - percent / 100)
|> DB-UPDATE Items -> i.id == id
| |> SET amount = self.amount

return this
---

ping(url: String) : any
-----------------------
|> HTTP GET https://api.example.com/items/{id}
| |> PATH
| |  id = url
| |> EXPECT 200
| |> LET response = _

return response
---
`;
const logicCreate = await send('api', logicModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'POST', path: '/api/v1/items', body: { id: 'i1', amount: 100 } },
});
assert.equal(logicCreate.status, 'ok', logicCreate.error);
assert.equal(logicCreate.result.status, 200);
const logicApply = await send('api', logicModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'POST', path: '/api/v1/items/i1/apply', body: { percent: 10 } },
});
assert.equal(logicApply.status, 'ok', logicApply.error);
assert.equal(logicApply.result.status, 200);
assert.equal(logicApply.result.body.data.amount, 90);
const logicGet = await send('api', logicModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/items/i1' },
});
assert.equal(logicGet.status, 'ok', logicGet.error);
assert.equal(logicGet.result.body.data.amount, 90);
const logicPing = await send('api', logicModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'POST', path: '/api/v1/items/ping', body: { url: 'abc' } },
});
assert.equal(logicPing.status, 'ok', logicPing.error);
assert.equal(logicPing.result.status, 200);
assert.equal(logicPing.result.body.data.simulated, true);
assert.ok(logicPing.result.body.data.url.endsWith('/abc'));
const logicEvents = await send('api', logicModel, 'blueprint=playground-mock-backend-js\n', {
  apiRequest: { method: 'GET', path: '/api/v1/events' },
});
assert.equal(logicEvents.status, 'ok', logicEvents.error);
assert.ok(logicEvents.result.body.events.some((event) => event.type === 'http'));

console.log('Verified the embedded ModelHike worker and WASM for the lab’s verification, specification, simulation, blueprint, JS API, and diagnostic paths.');
