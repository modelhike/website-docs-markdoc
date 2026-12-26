import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = resolve(root, process.env.MODELHIKE_CLI || 'bin/modelhike');
const port = Number(process.env.SMOKE_PLAYGROUND_PORT || 3200);
const origin = `http://127.0.0.1:${port}`;
const browserName = process.env.SMOKE_UI_BROWSER || 'chromium';
const browserType = { chromium, firefox, webkit }[browserName];
if (!browserType) throw new Error(`Unsupported SMOKE_UI_BROWSER: ${browserName}`);

const server = spawn(cli, [
  'wasm-playground', '--no-open', '--port', String(port),
  '--input', 'docs/public/examples/helpdesk.modelhike',
], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });

async function waitForServer() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}/api/health`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error(`Playground server did not start on ${origin}`);
}

const errors = [];
const browser = await browserType.launch({ headless: true });

try {
  await waitForServer();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => document.getElementById('status')?.textContent.includes('Offline WASM'), null, { timeout: 30000 });

  // API mode: native worker execution of the generated playground-mock-backend-js app.
  await page.locator('[data-act="mode"][data-mode="api"]').click();
  await page.locator('.apiform').waitFor();
  await page.locator('[data-act="api-send"]').click();
  await page.waitForFunction(() => document.querySelector('.api-result')?.textContent.includes('"lifecycles"'), null, { timeout: 60000 });
  assert.ok((await page.locator('.api-result').textContent()).includes('"Ticket Lifecycle"'));

  await page.locator('[data-act="mode"][data-mode="spec"]').click();
  await page.locator('[data-act="spec-sub"][data-sub="blueprint"]').click();
  await page.locator('.bp-file').first().waitFor({ timeout: 30000 });
  assert.equal(await page.locator('.bp-file').count(), 12);
  assert.ok((await page.locator('.bp-card').textContent()).includes('12 files'));
  assert.equal(await page.locator('.bp-viewer .empty').textContent(), 'Select a file to view its content.');

  await page.locator('.bp-file[title="HelpDesk/src/types/Ticket.ts"]').click();
  await page.waitForFunction(() => document.querySelector('.bp-code')?.textContent.includes('export interface Ticket'), null, { timeout: 30000 });
  assert.ok((await page.locator('.bp-code').textContent()).includes("Partial<import('./Requester').Requester>"));

  await page.locator('[data-bp-choice]').selectOption('api-nestjs-monorepo');
  await page.locator('.bp-file[title="HelpDesk/apps/support/src/ticket/requests.http"]').waitFor({ timeout: 60000 });
  assert.equal(await page.locator('.bp-viewer .empty').textContent(), 'Select a file to view its content.');
  await page.locator('.bp-file[title="HelpDesk/apps/support/src/ticket/requests.http"]').click();
  await page.waitForFunction(() => document.querySelector('.bp-code')?.textContent.includes('/api/v1/ticket'), null, { timeout: 30000 });

  await page.locator('[data-bp-choice]').selectOption('api-springboot-monorepo');
  await page.locator('.bp-file[title="HelpDesk/gradle/wrapper/gradle-wrapper.jar"]').waitFor({ timeout: 60000 });
  await page.locator('.bp-file[title="HelpDesk/gradlew"]').click();
  await page.waitForFunction(() => document.querySelector('.bp-code')?.textContent.includes('#!/bin/sh'), null, { timeout: 30000 });
  await page.locator('.bp-file[title="HelpDesk/gradle/wrapper/gradle-wrapper.jar"]').click();
  await page.locator('.bp-binary').waitFor({ timeout: 30000 });
  assert.ok((await page.locator('.bp-binary').textContent()).includes('60756'));

  const originalModel = await page.locator('#model').inputValue();
  await page.locator('#model').fill(`${originalModel}\n// changed`);
  await page.waitForFunction(() => document.querySelector('.bp-viewer .empty')?.textContent.includes('Select a file'), null, { timeout: 60000 });
  await page.locator('.bp-file[title="HelpDesk/gradle/wrapper/gradle-wrapper.jar"]').waitFor({ timeout: 60000 });

  assert.deepEqual(errors, []);
  console.log('Verified the standalone WASM playground API mode, generated-files tree, lazy file fetches, blueprint override, and binary metadata.');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
