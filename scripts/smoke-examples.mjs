import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = resolve(root, process.env.MODELHIKE_CLI || 'bin/modelhike');
const input = ['--input', 'docs/public/examples/helpdesk.modelhike'];
const extra = process.argv.slice(2);
assert.ok(extra.every((arg) => ['--build-apps', '--build-node'].includes(arg)), 'Usage: smoke-examples.mjs [--build-apps]');
const buildApps = extra.length > 0;

function modelhike(command, ...args) {
  return JSON.parse(execFileSync(cli, [command, ...input, ...args, '--format', 'json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  }));
}

const targets = [
  {
    blueprint: 'web-react-app',
    count: 12,
    entry: 'src/types/Ticket.ts',
    contains: "requester: Partial<import('./Requester').Requester>",
    buildWithBun: true,
  },
  {
    blueprint: 'api-nestjs-monorepo',
    count: 52,
    entry: 'apps/support/src/ticket/requests.http',
    contains: '/api/v1/ticket',
    buildWithBun: true,
  },
  {
    blueprint: 'api-springboot-monorepo',
    count: 37,
    entry: 'base-services/support/resources/graphql/support.graphqls',
    contains: 'input ReferenceInput {',
    binaryFiles: new Set(['HelpDesk/gradle/wrapper/gradle-wrapper.jar']),
    buildWithBun: false,
  },
  {
    blueprint: 'playground-mock-backend-js',
    count: 5,
    entry: 'app.js',
    contains: 'export function createApp',
    buildWithBun: false,
  },
  {
    blueprint: 'playground-mock-ui-js',
    count: 5,
    entry: 'index.html',
    contains: 'ui.js',
    buildWithBun: false,
  },
];

const workspace = mkdtempSync(join(tmpdir(), 'modelhike-docs-smoke-'));
try {
  assert.equal(modelhike('validate').valid, true, 'HelpDesk model validation');
  assert.equal(modelhike('preflight').ready, true, 'HelpDesk preflight');
  for (const target of targets) {
    const options = ['--container', 'HelpDesk', '--blueprint', target.blueprint];
    const output = join(workspace, target.blueprint);
    const preview = modelhike('dry-run', ...options);
    assert.equal(preview.persisted, false);
    assert.equal(preview.files.length, target.count, target.blueprint);
    assert.deepEqual(preview.diagnostics, []);
    const result = modelhike('generate', ...options, '--output', output);
    assert.equal(result.persisted, true);
    assert.deepEqual(result.files, preview.files);
    const paths = readdirSync(output, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile());
    assert.equal(paths.length, target.count);
    for (const file of preview.files) {
      const encoding = target.binaryFiles?.has(file.path) ? 'base64' : 'utf8';
      assert.deepEqual(readFileSync(join(output, file.path)), Buffer.from(file.content, encoding), file.path);
    }
    const cwd = join(output, 'HelpDesk');
    assert.ok(readFileSync(join(cwd, target.entry), 'utf8').includes(target.contains), target.entry);
    console.log(`${target.blueprint}: ${target.count} generated files match the dry run byte for byte.`);
    if (target.buildWithBun && buildApps) {
      execFileSync(process.execPath, ['install', '--no-save'], { cwd, stdio: 'inherit' });
      execFileSync(process.execPath, ['--bun', 'run', 'build'], { cwd, stdio: 'inherit' });
    }
  }
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
