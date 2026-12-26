import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Markdoc from '@markdoc/markdoc';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = resolve(root, process.env.MODELHIKE_CLI || 'bin/modelhike');

function snippets(page, language) {
  const ast = Markdoc.parse(readFileSync(join(root, 'docs/content', page), 'utf8'));
  return [...ast.walk()]
    .filter((node) => node.type === 'fence' && node.attributes.language === language)
    .map((node) => node.attributes.content.trim());
}

function run(command, input, options = [], expectedExit = 0) {
  const result = spawnSync(cli, [command, '--input', input, ...options, '--format', 'json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, expectedExit, `${command}: ${result.stderr || result.stdout}`);
  return JSON.parse(result.stdout);
}

const authorship = 'guides/model.mdoc';
const behavior = 'guides/model-behavior.mdoc';
const modelSnippets = snippets(authorship, 'modelhike');
const typeSnippets = snippets(authorship, 'ts');
const behaviorSnippets = snippets(behavior, 'modelhike');
assert.equal(modelSnippets.length, 3);
assert.equal(typeSnippets.length, 2);
assert.equal(behaviorSnippets.length, 3);

const [starter, relatedEntity, apiBlock] = modelSnippets;
const [requesterType, ticketType] = typeSnippets;
const [flow, constraint, guardedTransitions] = behaviorSnippets;
assert.deepEqual(snippets('index.mdoc', 'modelhike'), [starter], 'homepage model');
assert.deepEqual(snippets('index.mdoc', 'ts'), [requesterType], 'homepage output');

const workspace = mkdtempSync(join(tmpdir(), 'modelhike-docs-lesson-'));
const input = join(workspace, 'helpdesk.modelhike');
const target = ['--container', 'HelpDesk'];

function validate(source) {
  writeFileSync(input, `${source}\n`);
  const result = run('validate', input);
  assert.equal(result.valid, true);
  assert.deepEqual(result.diagnostics, []);
}

function checkGenerated(name, expected, count, directory) {
  const output = join(workspace, directory);
  const result = run('generate', input, [...target, '--output', output]);
  assert.equal(result.persisted, true);
  assert.equal(result.files.length, count);
  const path = join(output, 'HelpDesk', 'src', 'types', name);
  assert.equal(readFileSync(path, 'utf8').trim(), expected, name);
}

try {
  validate(starter);
  checkGenerated('Requester.ts', requesterType, 11, 'starter');

  const relationships = `${starter}\n\n${relatedEntity}`;
  validate(relationships);
  checkGenerated('Ticket.ts', ticketType, 12, 'relationships');
  const ticket = run('inspect', input, ['Ticket']).entity;
  const requester = ticket.properties.find((property) => property.name === 'requester');
  assert.equal(requester.typeName, 'Ref@Requester');
  assert.equal(requester.required, 'yes');
  assert.equal(ticket.properties.find((property) => property.name === 'urgency').required, 'no');

  const withApis = `${relationships}\n\n${apiBlock}`;
  validate(withApis);
  const inspected = run('inspect', input, ['Ticket']);
  assert.deepEqual(inspected.entity.apis.map(({ name }) => name), ['addTicket', 'listTickets', 'getTicketById']);
  const rest = join(workspace, 'rest');
  const generated = run('generate', input, [...target, '--blueprint', 'api-nestjs-monorepo', '--output', rest]);
  assert.equal(generated.persisted, true);
  const ticketDirectory = join(rest, 'HelpDesk', 'apps', 'support', 'src', 'ticket');
  const requests = readFileSync(join(ticketDirectory, 'requests.http'), 'utf8');
  assert.match(requests, /^@baseurl = .*\/api\/v1\/ticket$/m);
  assert.deepEqual(requests.match(/^(?:GET|POST|PUT|DELETE) \{\{baseurl\}\}.*$/gm), [
    'POST {{baseurl}}',
    'GET {{baseurl}}?page=1&limit=10',
    'GET {{baseurl}}/000000000000000000000001',
  ]);

  writeFileSync(input, `${withApis.replace('Reference@Requester', 'Reference@Requesterr')}\n`);
  const invalid = run('validate', input, [], 1);
  assert.equal(invalid.diagnostics[0].code, 'W301');
  assert.match(invalid.diagnostics[0].message, /Requesterr/);

  const lifecycle = `${withApis}\n\n${flow}`;
  validate(lifecycle);
  const invariant = lifecycle.replace('- urgency: Int\n', `${constraint}\n`);
  assert.notEqual(invariant, lifecycle, 'the field edit applied');
  validate(invariant);
  const unguardedTransitions = flow.split('\n').filter((line) => line.startsWith('\\__ ')).join('\n');
  const guarded = invariant.replace(unguardedTransitions, guardedTransitions);
  assert.notEqual(guarded, invariant, 'the transition edit applied');
  validate(guarded);
  const fullExample = readFileSync(join(root, 'docs/public/examples/helpdesk.modelhike'), 'utf8');
  assert.equal(fullExample.trim(), guarded.trim(), 'download matches the completed tutorial');

  console.log('Verified the HelpDesk lesson snippets, generated types and REST requests, reference diagnostic, and behavior model syntax.');
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
