const guide = (slug, title, description) => ({
  href: slug ? `/${slug}/` : '/',
  source: `content/${slug || 'index'}.mdoc`,
  title,
  description,
});

const reference = (slug, title, packageName, file) => ({
  href: `/${slug}/`,
  source: `src/${packageName}/${file}.md`,
  title,
  packageName,
});

const core = (slug, title, file) => reference(`reference/${slug}`, title, 'modelhike', file);
const cli = (slug, title, file) => reference(`reference/${slug}`, title, 'modelhike-cli', `docs/${file}`);

export const home = guide('', 'ModelHike documentation', 'Write a model. Ship verified software. Generate React, NestJS, or Spring Boot code from plain text and verify its behavior before it ships.');

export const groups = [
  {
    title: 'Get started',
    pages: [
      guide('concepts', 'Core concepts', 'Understand models, validation, blueprints, and bounded verification before you write your first model.'),
      guide('guides/model', 'Write your first model', 'Start with a blank file, define entities and relationships, and generate your first code.'),
      { ...guide('lab', 'Live Lab', 'Edit HelpDesk, run the actual ModelHike engine in your browser, and inspect diagnostics and verification evidence.'), source: 'content/model-lab.mdoc', wide: true, showInSidebar: false },
      guide('guides/helpdesk-example', 'Complete HelpDesk example', 'Copy one model, run the generated REST API, and verify the same model in Live Lab.'),
      guide('playground', 'Run the CLI playground locally', 'Use the installed CLI to serve the separate offline WASM playground on localhost.'),
      guide('faq', 'FAQ', 'Short answers about ModelHike, blueprints, verification, AI agents, and supported platforms.'),
      { ...guide('windows', 'Windows setup', 'Set up Blood and the ModelHike workspace on Windows.'), showInSidebar: false },
    ],
  },
  {
    title: 'Learn modeling',
    pages: [
      guide('guides/model-behavior', 'Add behavior to your model', 'Write a ticket lifecycle, test a business rule, and guard transitions.'),
      guide('guides/verify', 'Verify the HelpDesk lifecycle', 'Use Live Lab to explore the ticket lifecycle and read the verification result.'),
    ],
  },
  {
    title: 'Guides',
    collapsible: true,
    pages: [
      guide('quickstart', 'Quickstart', 'Install the ModelHike CLI and turn the HelpDesk model into a running React scaffold.'),
      guide('guides/generate', 'Generate and inspect files', 'Choose a blueprint, preview the output, and generate files when ready.'),
      guide('guides/review-model-changes', 'Review model changes', 'Find affected references, compare generated files, and set a validation gate in CI.'),
      guide('guides/nestjs', 'Run the HelpDesk REST API', 'Generate the HelpDesk NestJS service and send REST requests against local MongoDB.'),
      guide('guides/springboot', 'Run the HelpDesk GraphQL API', 'Generate and build the HelpDesk GraphQL service and send requests against local MongoDB.'),
      guide('troubleshooting', 'Troubleshooting', 'Resolve common build, generation, and frontend startup issues.'),
    ],
  },
  {
    title: 'Blueprints',
    collapsible: true,
    pages: [
      guide('blueprints', 'Choose a blueprint', 'Compare the React, NestJS, and Spring Boot generation targets.'),
      reference('blueprints/catalog', 'Blueprint catalog', 'modelhike-blueprints', 'docs/blueprints-catalog'),
      reference('blueprints/authoring', 'Author a blueprint', 'modelhike-blueprints', 'docs/authoring-and-embedding'),
    ],
  },
  {
    title: 'Reference',
    collapsible: true,
    pages: [
      cli('cli', 'CLI commands', 'cli-reference'),
      guide('reference/dsl', 'DSL specifications', 'Find the canonical grammar for models, flows, rules, and templates.'),
      core('pipeline', 'Pipeline and diagnostics', 'docs/pipeline-and-diagnostics'),
      core('model-space', 'Model space', 'docs/modelling-and-dsl'),
      core('templates', 'Scripting and templates', 'docs/scripting-and-templates'),
      core('verification', 'Semantics and verification', 'docs/semantics-and-verification'),
      cli('engine', 'CLI engine API', 'kit-api'),
    ],
  },
  {
    title: 'Package internals',
    collapsible: true,
    pages: [
      core('architecture', 'Core architecture', 'docs/architecture'),
      core('blood', 'Use ModelHike with Blood', 'docs/using-with-blood'),
      reference('reference/wasm', 'WASM bridge', 'modelhike-blueprints', 'docs/wasm-playground'),
      cli('cli-blood', 'Use the CLI package with Blood', 'using-with-blood'),
      cli('playground-server', 'Playground server and devtester', 'wasm-playground-and-devtester'),
      reference('reference/blueprint-api', 'Blueprint package API', 'modelhike-blueprints', 'docs/api-reference'),
      ...[
        ['api', 'Regex builder API', 'api-reference'],
        ['guides', 'Regex builder guides', 'guides'],
        ['engines', 'Regex engines and dialects', 'engines-and-dialects'],
        ['performance', 'Regex performance', 'performance'],
      ].map(([slug, title, file]) => reference(`reference/regex/${slug}`, title, 'regex_builder', `docs/${file}`)),
    ],
  },
];

const specifications = [
  ['model', 'Architecture and domain models', 'modelHike'],
  ['flows', 'Flows', 'flow'],
  ['rules', 'Rules', 'rules'],
  ['config', 'Configuration', 'config'],
  ['printables', 'Printables', 'printable'],
  ['ui-views', 'UI views', 'uiview'],
  ['agents', 'Agents', 'agent'],
  ['hierarchies', 'Hierarchies', 'hierarchy'],
  ['attached-sections', 'Attached sections', 'attached-sections'],
  ['code-logic', 'Code logic', 'codelogic'],
  ['templates', 'TemplateSoup and SoupyScript', 'templatesoup'],
].map(([slug, title, file]) => core(`dsl/${slug}`, title, `dsl/${file}.dsl`));

export const pages = [home, ...groups.flatMap((group) => group.pages), ...specifications];

const byHref = new Map(pages.map((page) => [page.href, page]));

export const learningPath = [
  '/guides/model/',
  '/guides/helpdesk-example/',
  '/guides/verify/',
].map((href) => byHref.get(href));

const orderedPages = pages.filter(({ href }) => href !== '/');

export function adjacentPages(page) {
  const index = orderedPages.findIndex(({ href }) => href === page.href);
  if (index === -1) return {};
  return { previous: orderedPages[index - 1], next: orderedPages[index + 1] };
}
