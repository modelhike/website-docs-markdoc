import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';

const directory = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.SMOKE_UI_PORT || 3100);
const origin = `http://127.0.0.1:${port}`;
const browserName = process.env.SMOKE_UI_BROWSER || 'chromium';
const browserType = { chromium, firefox, webkit }[browserName];
if (!browserType) throw new Error(`Unsupported SMOKE_UI_BROWSER: ${browserName}`);
const supportsClipboard = browserName === 'chromium';

const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: directory,
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForServer() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}/`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Preview server did not start on ${origin}`);
}

const errors = [];
const browser = await browserType.launch({ headless: true });

try {
  await waitForServer();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    ...(supportsClipboard ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

  // Static-first guide page + lazy search island.
  await page.goto(`${origin}/guides/model/`);
  assert.equal(await page.locator('#docs-page').count(), 0, 'static pages must not embed docs-page JSON');
  assert.ok(await page.locator('.code-block code span').count() > 0, 'code blocks should be highlighted');
  assert.equal(await page.locator('.search-island, #search-island').count(), 1);
  assert.equal(await page.locator('.desktop-nav a[href="/lab/"]').count(), 0, 'Live Lab should not be duplicated in the sidebar');
  assert.equal(await page.locator('.mobile-navigation a[href="/lab/"]').count(), 0, 'Live Lab should not be duplicated in mobile navigation');
  assert.equal(await page.locator('.masthead-nav a[href="/lab/"]').count(), 1, 'Live Lab remains available from the masthead');

  // Page actions and copy feedback.
  if (supportsClipboard) {
    await page.locator('.page-rail [data-copy-page]').click();
    await page.waitForFunction(() => document.querySelector('.page-rail [data-copy-page]')?.textContent === 'Copied');
    assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes('Write your first model'));
    await page.locator('.code-block .copy-button').first().click();
    await page.waitForFunction(() => document.querySelector('.code-block .copy-button')?.textContent === 'Copied');
    assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes('mkdir -p out/learn-modeling'));
  }

  // Active TOC scrollspy.
  await page.evaluate(() => document.getElementById('add-a-related-entity')?.scrollIntoView());
  await page.waitForFunction(() => document.querySelector('.contents a[aria-current="location"]')?.textContent === 'Add a related entity');
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some((entry) => /search-island/.test(entry.name))), false, 'search chunk should be lazy');
  const shortcut = process.platform === 'darwin' ? 'Meta+K' : 'Control+K';
  await page.keyboard.press(shortcut);
  await page.locator('.search-dialog[open]').waitFor();
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((entry) => /search-island/.test(entry.name)));
  const input = page.locator('.search-dialog input');
  assert.equal(await input.evaluate((element) => element === document.activeElement), true, 'search input should be focused');
  await input.fill('zzzzzz');
  await page.locator('.search-status').filter({ hasText: 'No results found' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.search-dialog[open]').waitFor({ state: 'detached' });
  await page.keyboard.press(shortcut);
  await page.locator('.search-dialog[open]').waitFor();
  await input.fill('live lab');
  await page.locator('.search-results [role="option"]').first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.search-results mark').length > 0);
  assert.ok(await page.locator('.search-results mark').count() > 0, 'search results should highlight matches');
  const firstHref = await page.locator('.search-results [role="option"] a').first().getAttribute('href');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.search-results [role="option"]').nth(1).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('.search-results [role="option"]').nth(0).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.pathname === '/lab/');
  assert.ok(firstHref.startsWith('/lab/'), 'first search result should point at Live Lab');

  // Live Lab island, editor, and evidence tabs.
  await page.locator('#model-lab-island[data-hydrated="true"]').waitFor();
  const textarea = page.locator('#lab-model');
  const initialSource = await textarea.inputValue();
  assert.ok(initialSource.includes('HelpDesk #blueprint(web-react-app)'));
  if (supportsClipboard) {
    await page.locator('.lab-panel-title .copy-button').first().click();
    await page.waitForFunction(() => document.querySelector('.lab-panel-title .copy-button')?.textContent === 'Copied');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), initialSource);
  }
  const overlayMatches = await page.evaluate(() => {
    const lines = [...document.querySelectorAll('.lab-highlight .lab-line')].map((line) => line.textContent.replace(/\u00a0/g, ' '));
    const textareaValue = document.querySelector('#lab-model').value;
    return lines.join('\n') === textareaValue.split('\n').join('\n');
  });
  assert.equal(overlayMatches, true, 'editor overlay should match textarea text');
  const tokenColors = await page.evaluate(() => {
    const overlay = document.querySelector('.lab-highlight');
    const name = overlay.querySelector('.mh-name');
    const comment = overlay.querySelector('.mh-cmt');
    return {
      base: getComputedStyle(overlay).color,
      name: name ? getComputedStyle(name).color : null,
      comment: comment ? getComputedStyle(comment).color : null,
    };
  });
  assert.ok(tokenColors.name && tokenColors.name !== tokenColors.base, 'editor should color ModelHike names');
  assert.ok(tokenColors.comment && tokenColors.comment !== tokenColors.base, 'editor should color ModelHike comments');
  const scrollSynced = await page.evaluate(() => {
    const textareaElement = document.querySelector('#lab-model');
    textareaElement.scrollTop = 160;
    textareaElement.dispatchEvent(new Event('scroll'));
    return document.querySelector('.lab-highlight').scrollTop;
  });
  assert.ok(scrollSynced > 0, 'editor overlay scroll should sync');
  await textarea.fill(`${initialSource}\n// ui smoke`);
  assert.equal(await page.locator('.lab-highlight .lab-line').last().textContent(), '// ui smoke');
  assert.equal(await page.locator('.lab-scenarios .lab-custom-scenario').getAttribute('aria-pressed'), 'true');
  await page.locator('.lab-scenarios button').filter({ hasText: 'HelpDesk' }).click();
  assert.equal(await textarea.inputValue(), initialSource);

  assert.equal((await page.locator('.lab-run-button').textContent()).trim(), 'Run');
  assert.ok((await page.locator('.lab-pane-artifacts').textContent()).includes('Run the model to generate files and enable the API and UI runners.'));
  assert.ok((await page.locator('.lab-pane-analysis').textContent()).includes('Run the model to see diagnostics'));
  await page.locator('.lab-run-button').click();
  await page.locator('.lab-verdict').filter({ hasText: 'Verified within bounds' }).waitFor();
  assert.equal(await page.locator('.lab-metrics dd').count(), 4);
  assert.equal(await page.locator('.desktop-nav').count(), 0, 'Live Lab should not render the docs sidebar');
  assert.equal(await page.locator('.breadcrumb-bar').count(), 0, 'Live Lab should not render breadcrumbs');
  assert.equal(await page.locator('.doc-content h1').count(), 0, 'Live Lab should not render the docs title');
  assert.equal(await page.locator('.lab-page #model-lab-island').count(), 1, 'Live Lab should render in its own page layout');
  assert.ok((await page.locator('.lab-pane-analysis .lab-tab-hint').textContent()).includes('Explore reachable states'));
  if (supportsClipboard) {
    await page.locator('.lab-panel-title .copy-button').nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('.lab-panel-title .copy-button')[1]?.textContent === 'Copied');
    const payload = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    assert.ok(payload.verification && payload.explain && payload.simulation);
  }
  await page.locator('.lab-bound select').nth(1).selectOption('4');
  await page.locator('.lab-status').filter({ hasText: 'The model or bounds changed.' }).waitFor();
  await page.locator('.lab-bound select').nth(1).selectOption('12');
  await page.locator('.lab-bound select').nth(0).selectOption('2');
  await page.locator('.lab-run-button').click();
  await page.locator('.lab-verdict').filter({ hasText: 'Exploration cut off' }).waitFor();
  await page.locator('.lab-bound select').nth(0).selectOption('64');
  await page.locator('.lab-run-button').click();
  await page.locator('.lab-verdict').filter({ hasText: 'Verified within bounds' }).waitFor();
  const tabs = page.locator('.lab-tab-list [role="tab"]');
  assert.deepEqual(await tabs.allTextContents(), ['Generated files', 'API', 'UI', 'Verification', 'Simulate', 'Specification']);
  await tabs.filter({ hasText: 'Verification' }).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await tabs.filter({ hasText: 'Simulate' }).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await tabs.filter({ hasText: 'Verification' }).getAttribute('aria-selected'), 'true');

  // Three panes side by side, with drag and keyboard handles that resize the model pane.
  const paneLefts = await page.evaluate(() => ['.lab-source', '.lab-pane-artifacts', '.lab-pane-analysis'].map((selector) => document.querySelector(selector).getBoundingClientRect().left));
  assert.ok(paneLefts[0] < paneLefts[1] && paneLefts[1] < paneLefts[2], 'model, generated, and analysis panes should sit side by side');
  const splitters = page.locator('.lab-splitter');
  assert.equal(await splitters.count(), 2, 'two drag handles should separate the three panes');
  const defaultShare = Number(await splitters.first().getAttribute('aria-valuenow'));
  await splitters.first().focus();
  await page.keyboard.press('Shift+ArrowRight');
  const widened = Number(await splitters.first().getAttribute('aria-valuenow'));
  assert.ok(widened > defaultShare, 'keyboard resize should widen the model pane');
  const handle = await splitters.first().boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x - 120, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  assert.ok(Number(await splitters.first().getAttribute('aria-valuenow')) < widened, 'dragging the handle left should shrink the model pane');
  await splitters.first().focus();
  await page.keyboard.press('Home');
  assert.equal(Number(await splitters.first().getAttribute('aria-valuenow')), defaultShare, 'Home should reset the pane sizes');

  // Specification + line link.
  await tabs.filter({ hasText: 'Specification' }).click();
  await page.locator('.lab-spec h2').first().waitFor();
  assert.ok(await page.locator('.lab-spec [data-line]').count() > 0, 'specification should expose line links');
  await page.locator('.lab-spec [data-line]').first().click();
  assert.equal(await textarea.evaluate((element) => element === document.activeElement), true, 'line link should focus the editor');
  assert.ok(await textarea.evaluate((element) => element.selectionEnd > element.selectionStart), 'line link should select a line');

  // Generated files + lazy file fetch.
  await tabs.filter({ hasText: 'Generated files' }).click();
  await page.locator('.lab-file-button').filter({ hasText: 'Ticket.ts' }).waitFor();
  await page.locator('.lab-bp-caps').waitFor();
  assert.ok((await page.locator('.lab-bp-caps').textContent()).includes('playground: none'));
  assert.equal(await page.locator('.lab-file-button').count(), 12);
  assert.equal(await page.locator('.lab-pane-artifacts .lab-tab-hint').count(), 0, 'generated tabs should not spend space on redundant hints');
  assert.ok(await page.locator('.lab-artifacts-header .lab-blueprint-select').isVisible(), 'blueprint selector should be in the center-pane header');
  assert.ok(
    await page.locator('.lab-artifact-summary').evaluate((summary) => summary.compareDocumentPosition(document.querySelector('.lab-pane-artifacts .lab-tab-list')) & Node.DOCUMENT_POSITION_FOLLOWING),
    'blueprint capability details should appear above the center-pane tabs',
  );
  assert.equal(await page.locator('.lab-blueprint-assignments').count(), 0, 'the header selector makes the model-to-blueprint assignment tag redundant');
  assert.ok(await page.locator('.lab-file-tree').isVisible(), 'generated files should retain the file tree');
  assert.ok(await page.locator('.lab-file-viewer').isVisible(), 'generated files should retain the selected-file viewer');
  await page.locator('.lab-file-button').filter({ hasText: 'Ticket.ts' }).click();
  await page.locator('.lab-file-code').waitFor();
  assert.ok((await page.locator('.lab-file-code').textContent()).includes('export interface Ticket'));
  assert.ok((await page.locator('.lab-file-viewer-title').textContent()).includes('Ticket.ts'));
  await page.locator('.lab-blueprint-select').selectOption('api-springboot-monorepo');
  await page.waitForFunction(() => [...document.querySelectorAll('.lab-file-button')].some((button) => button.title.endsWith('gradle-wrapper.jar')), null, { timeout: 60000 });
  await page.locator('.lab-file-button').filter({ hasText: 'gradle-wrapper.jar' }).click();
  await page.locator('.lab-file-binary').waitFor();
  assert.ok((await page.locator('.lab-file-binary').textContent()).includes('60756'));

  // API runner: browse model APIs emitted by the generated blueprint and call editable defaults.
  await tabs.filter({ hasText: 'API' }).click();
  await page.locator('.lab-api-workbench').waitFor();
  assert.equal(await page.locator('.lab-api-item[data-api-id^="runtime:"]').count(), 0, 'API list must come from generated model metadata');
  await page.locator('.lab-api-item[data-api-name="addTicket"]').waitFor({ timeout: 60000 });
  await page.locator('.lab-api-item[data-api-name="addTicket"]').click();
  assert.equal(await page.locator('.lab-api-request select').inputValue(), 'POST');
  assert.equal(await page.locator('.lab-api-path input').inputValue(), '/api/v1/ticket');
  const defaultBody = JSON.parse(await page.locator('.lab-api-body textarea').inputValue());
  assert.ok(defaultBody.id && defaultBody.title && defaultBody.requester, 'create API should load generated defaults');
  defaultBody.id = 'api-t1';
  defaultBody.title = 'API smoke ticket';
  defaultBody.requester = { ref: 'u-api', display: 'API Smoke' };
  defaultBody.urgency = 2;
  await page.locator('.lab-api-body textarea').fill(JSON.stringify(defaultBody, null, 2));
  await page.locator('.lab-api-send').click();
  await page.locator('.lab-api-result').filter({ hasText: 'API smoke ticket' }).waitFor({ timeout: 60000 });
  await page.locator('.lab-api-item[data-api-name="listTickets"]').click();
  assert.equal(await page.locator('.lab-api-request select').inputValue(), 'GET');
  await page.locator('.lab-api-path input').fill('/api/v1/state');
  await page.locator('.lab-api-send').click();
  await page.waitForFunction(() => document.querySelector('.lab-api-result .lab-code')?.textContent.includes('"lifecycles"'), null, { timeout: 60000 });
  assert.equal(await page.locator('.lab-api-tree-footer .lab-api-reset').count(), 1);
  assert.equal(await page.locator('.lab-api-inspector .lab-api-reset').count(), 0);
  await page.locator('.lab-api-item[data-api-name="addTicket"]').click();
  await page.locator('.lab-api-tree-footer .lab-api-reset').click();
  await page.waitForFunction(() => {
    const response = document.querySelector('.lab-api-result .lab-code')?.textContent || '';
    const status = document.querySelector('.lab-api-result .lab-chip')?.textContent || '';
    return status.includes('HTTP 200') && response.includes('"lifecycles"') && !response.includes('API smoke ticket');
  }, null, { timeout: 60000 });

  // UI runner: generated browser UI in a sandboxed iframe bridged to the worker API.
  await tabs.filter({ hasText: 'UI' }).click();
  await page.locator('.lab-ui-frame').waitFor({ timeout: 60000 });
  const frame = page.frameLocator('.lab-ui-frame');
  await frame.locator('.ui-sidebar').waitFor({ timeout: 60000 });
  assert.ok((await frame.locator('.ui-sidebar').textContent()).includes('Ticket'));
  await frame.locator('[data-nav-kind="data"][data-nav-name="Ticket"]').click();
  await frame.locator('[data-action="new-record"]').click();
  await frame.locator('form[data-form="entity"]').waitFor();
  await frame.locator('[data-field="id"]').fill('ui-t1');
  await frame.locator('[data-field="title"]').fill('UI smoke ticket');
  await frame.locator('[data-field="requester"]').fill('{"ref":"u1","display":"Alice"}');
  await frame.locator('[data-field="urgency"]').fill('2');
  await frame.locator('form[data-form="entity"] button[type="submit"]').click();
  await frame.locator('.ui-table').filter({ hasText: 'UI smoke ticket' }).waitFor({ timeout: 60000 });
  await frame.locator('[data-nav-kind="flows"]').click();
  await frame.locator('.ui-flow').filter({ hasText: 'Ticket Lifecycle' }).waitFor({ timeout: 60000 });
  await frame.locator('#ui-role').fill('agent');
  await frame.locator('textarea[id^="flow-inputs-"]').first().fill('{"urgency":1}');
  await frame.locator('[data-action="run-transition"]').first().click();
  await frame.locator('.ui-flow .ui-chip.ok').filter({ hasText: 'IN_PROGRESS' }).waitFor({ timeout: 60000 });

  // Simulate flow.
  await tabs.filter({ hasText: 'Simulate' }).click();
  await page.locator('.lab-sim-hero').waitFor();
  assert.ok((await page.locator('.lab-pane-analysis .lab-tab-hint').textContent()).includes('Walk one event trace'));
  assert.ok((await page.locator('.lab-sim-hero').textContent()).includes('Ticket Lifecycle:OPEN'));
  await page.locator('.lab-chip-button').filter({ hasText: /^-1$/ }).first().click();
  await page.locator('.lab-transition').filter({ hasText: 'start' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.lab-timeline-step').length > 1);
  assert.ok((await page.locator('.lab-timeline').textContent()).includes('Rejected'));
  await page.locator('.lab-sim-actions button').filter({ hasText: 'Reset' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.lab-timeline-step').length === 1);
  await page.locator('.lab-input-row input').fill('1');
  await page.locator('.lab-transition').filter({ hasText: 'start' }).click();
  await page.waitForFunction(() => document.querySelector('.lab-sim-hero')?.textContent.includes('IN_PROGRESS'));
  await page.locator('.lab-sim-actions button').filter({ hasText: 'Undo' }).click();
  await page.waitForFunction(() => document.querySelector('.lab-sim-hero')?.textContent.includes('Ticket Lifecycle:OPEN'));
  await page.locator('.lab-transition').filter({ hasText: 'start' }).click();
  await page.waitForFunction(() => document.querySelector('.lab-sim-hero')?.textContent.includes('IN_PROGRESS'));
  await page.locator('.lab-transition').filter({ hasText: 'resolve' }).click();
  await page.waitForFunction(() => document.querySelector('.lab-sim-hero')?.textContent.includes('RESOLVED'));
  await page.locator('.lab-timeline-step').filter({ hasText: 'start [agent]' }).locator('.lab-link-button').click();
  await page.waitForFunction(() => document.querySelector('.lab-sim-hero')?.textContent.includes('IN_PROGRESS'));
  await page.locator('.lab-sim-actions button').filter({ hasText: 'Reset' }).click();
  await page.waitForFunction(() => document.querySelector('.lab-sim-hero')?.textContent.includes('Ticket Lifecycle:OPEN'));
  await page.locator('.lab-custom summary').click();
  await page.locator('.lab-custom-form input').first().fill('resolve');
  await page.locator('.lab-custom-form button').click();
  await page.waitForFunction(() => document.querySelectorAll('.lab-timeline-step').length > 1);
  assert.ok((await page.locator('.lab-timeline').textContent()).includes('Rejected'));

  // Stale state disables simulation controls.
  await textarea.fill(`${initialSource}\n// changed`);
  await page.locator('.lab-tab-panel').filter({ hasText: 'Run the model again to simulate it.' }).waitFor();

  // Diagnostics scenario shows guidance instead of simulation controls.
  await page.locator('.lab-scenarios button').filter({ hasText: 'Broken reference' }).click();
  await page.waitForFunction(() => document.querySelector('#lab-model')?.value.includes('Requesterr'));
  await page.locator('.lab-run-button').click();
  await page.locator('.lab-findings').waitFor();
  await page.locator('.lab-generation-state').filter({ hasText: 'Resolve model diagnostics' }).waitFor();
  assert.equal(await page.locator('.lab-pane-artifacts .lab-tab-list').count(), 0, 'invalid models should not expose generated/API/UI tabs');
  assert.equal(await page.locator('.lab-pane-analysis .lab-tab-list').count(), 0, 'invalid models should show diagnostics instead of empty analysis tabs');
  assert.ok((await page.locator('.lab-pane-analysis').textContent()).includes('Resolve the model diagnostics to see verification'));
  await page.locator('.lab-findings button').first().click();
  assert.equal(await textarea.evaluate((element) => element === document.activeElement), true);
  assert.ok((await textarea.evaluate((element) => element.value.slice(element.selectionStart, element.selectionEnd))).includes('Reference@Requesterr'));

  // Missing guards preset: counterexample + simulated invariant violation.
  await page.locator('.lab-scenarios button').filter({ hasText: 'Missing guards' }).click();
  await page.locator('.lab-run-button').click();
  await page.locator('.lab-verdict').filter({ hasText: 'Invariant violated' }).waitFor();
  assert.equal(await tabs.filter({ hasText: 'Verification' }).getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('.lab-witness').isVisible(), true);
  await tabs.filter({ hasText: 'Simulate' }).click();
  await page.locator('.lab-input-row input').fill('-1');
  await page.locator('.lab-transition').filter({ hasText: 'start' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.lab-timeline-step').length > 1);
  assert.ok((await page.locator('.lab-sim-status').textContent()).includes('Invariant violated'));

  // Try in Live Lab handoff.
  await page.goto(`${origin}/guides/model/`);
  const labBlock = page.locator('.code-block').filter({ has: page.locator('.try-lab-link') }).nth(1);
  const snippet = await labBlock.locator('pre code').textContent();
  await labBlock.locator('.try-lab-link').click();
  await page.waitForURL((url) => url.pathname === '/lab/');
  await page.locator('#model-lab-island[data-hydrated="true"]').waitFor();
  assert.equal(await page.locator('#lab-model').inputValue(), snippet);
  assert.equal(await page.locator('.lab-scenarios .lab-custom-scenario').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('modelhike:lab-source')), null);

  // Try in Live Lab from the home hero example.
  await page.goto(`${origin}/`);
  assert.equal(await page.locator('.pipeline .pipeline-stage').count(), 4);
  assert.equal(await page.locator('.card-grid-bento .task-card').count(), 3);
  assert.equal(await page.locator('.learning-path li').count(), 3);
  const heroBlock = page.locator('.hero-example .code-block').filter({ has: page.locator('.try-lab-link') });
  const heroSnippet = await heroBlock.locator('pre code').textContent();
  await heroBlock.locator('.try-lab-link').click();
  await page.waitForURL((url) => url.pathname === '/lab/');
  await page.locator('#model-lab-island[data-hydrated="true"]').waitFor();
  assert.equal(await page.locator('#lab-model').inputValue(), heroSnippet);

  // Blueprint tabs.
  await page.goto(`${origin}/blueprints/`);
  const blueprintTabs = page.locator('[data-tabs] [role="tab"]');
  assert.deepEqual((await blueprintTabs.allTextContents()).map((text) => text.trim()), ['React', 'NestJS', 'Spring Boot']);
  await blueprintTabs.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await blueprintTabs.nth(1).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('End');
  assert.equal(await blueprintTabs.nth(2).getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('[data-tabs] [role="tabpanel"]').nth(2).isVisible(), true);

  // Mobile layout: TOC + no horizontal overflow.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  let expectNotFound = false;
  mobilePage.on('console', (message) => {
    if (message.type() === 'error' && !(expectNotFound && message.text().includes('status of 404'))) {
      errors.push(`mobile console: ${message.text()}`);
    }
  });
  mobilePage.on('pageerror', (error) => errors.push(`mobile pageerror: ${error.message}`));
  await mobilePage.goto(`${origin}/guides/model/`);
  assert.equal(await mobilePage.locator('.mobile-contents').isVisible(), true);
  assert.equal(await mobilePage.locator('.mobile-doc-actions [data-copy-page]').isVisible(), true);
  assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'guide should not overflow horizontally');
  await mobilePage.goto(`${origin}/`);
  assert.equal(await mobilePage.locator('.pipeline').isVisible(), true);
  assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'home should not overflow horizontally');
  await mobilePage.goto(`${origin}/lab/`);
  await mobilePage.locator('#model-lab-island[data-hydrated="true"]').waitFor();
  assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'lab should not overflow horizontally');
  const boxes = await mobilePage.evaluate(() => {
    const textareaBox = document.querySelector('#lab-model').getBoundingClientRect();
    const highlightBox = document.querySelector('.lab-highlight').getBoundingClientRect();
    return { dx: Math.abs(textareaBox.left - highlightBox.left), dw: Math.abs(textareaBox.width - highlightBox.width) };
  });
  assert.ok(boxes.dx < 1 && boxes.dw < 1, 'editor overlay should align on mobile');
  expectNotFound = true;
  await mobilePage.goto(`${origin}/does-not-exist/`);
  assert.equal(await mobilePage.locator('.not-found h1').textContent(), 'Page not found');
  assert.equal(await mobilePage.locator('.mobile-navigation').isVisible(), true);
  assert.equal(await mobilePage.locator('.masthead-nav').isVisible(), false);
  await mobile.close();

  assert.deepEqual(errors, [], `browser errors: ${errors.join('\n')}`);
  console.log(`Verified docs UI (${browserName}): static-first output, lazy search, tabs, lab editor/evidence/simulation/generated files, Try-in-lab, and mobile layout.`);
} finally {
  await browser.close();
  server.kill();
}
