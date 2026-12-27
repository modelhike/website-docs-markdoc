import { existsSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import Markdoc from '@markdoc/markdoc';
import GithubSlugger from 'github-slugger';
import { groups, home, pages } from './pages.mjs';
import { helpdeskExample, siteRoot, workspaceRoot } from './paths.mjs';

const root = workspaceRoot;
const bySource = new Map(pages.map((page) => [page.source, page]));
const pageRoutes = new Set(pages.map(({ href }) => href));
const repository = 'https://github.com/modelhike/';

export function readHelpDesk() {
  return readFileSync(helpdeskExample, 'utf8');
}


const schema = {
  nodes: {
    heading: {
      ...Markdoc.nodes.heading,
      attributes: { ...Markdoc.nodes.heading.attributes, id: { type: String } },
      transform(node, config) {
        const { level, id } = node.attributes;
        return new Markdoc.Tag('Heading', { level, id }, node.transformChildren(config));
      },
    },
    fence: {
      ...Markdoc.nodes.fence,
      transform(node, config) {
        const fence = Markdoc.nodes.fence.transform(node, config);
        return new Markdoc.Tag('CodeBlock', fence.attributes, fence.children);
      },
    },
    table: { ...Markdoc.nodes.table, render: 'DocTable' },
  },
  tags: {
    'helpdesk-model': {
      transform() {
        return new Markdoc.Tag('CodeBlock', { 'data-language': 'modelhike' }, [readHelpDesk()]);
      },
    },
    'model-lab': {
      transform() {
        return new Markdoc.Tag('ModelLab', { initialSource: readHelpDesk() });
      },
    },
    callout: {
      render: 'Callout',
      attributes: {
        title: { type: String, required: true },
        kind: { type: String, matches: ['note', 'warning'], default: 'note' },
      },
    },
    step: {
      render: 'Step',
      attributes: {
        number: { type: Number, required: true },
      },
    },
    hero: {
      render: 'Hero',
      attributes: {
        title: { type: String, required: true },
        highlight: { type: String, required: true },
        description: { type: String, required: true },
      },
    },
    cards: {
      render: 'CardGrid',
      children: ['tag'],
      attributes: {
        layout: { type: String },
      },
    },
    'learning-path': {
      render: 'LearningPath',
      children: ['heading', 'list'],
      attributes: {
        eyebrow: { type: String },
        meta: { type: String },
      },
    },
    'hero-example': { render: 'HeroExample', children: ['fence'] },
    card: {
      render: 'Card',
      attributes: {
        title: { type: String, required: true },
        href: { type: String, required: true },
        eyebrow: { type: String },
        tone: { type: String },
        size: { type: String },
        visual: { type: String },
      },
    },
    pipeline: {
      render: 'Pipeline',
      children: ['tag'],
      attributes: {
        eyebrow: { type: String },
        title: { type: String },
      },
    },
    'pipeline-stage': {
      render: 'PipelineStage',
      attributes: {
        index: { type: String, required: true },
        title: { type: String, required: true },
        href: { type: String, required: true },
        description: { type: String, required: true },
      },
    },
    tabs: { render: 'Tabs', children: ['tag'] },
    tab: {
      render: 'Tab',
      attributes: {
        title: { type: String, required: true },
      },
    },
  },
};

function astText(node) {
  if (node.type === 'softbreak') return ' ';
  return node.attributes.content ?? node.children.map(astText).join('');
}

function docsLink(href, page) {
  const [target, fragment] = href.split('#', 2);
  if (!target || target.startsWith('/') || /^(?!https?:)[\w+.-]+:/i.test(target)) return href;

  const canonical = target.match(/^https:\/\/github\.com\/modelhike\/([^/]+)\/blob\/main\/(.+)$/);
  if (!canonical && /^(?:https?:)?\/\//i.test(target)) return href;

  const source = canonical
    ? `src/${canonical[1]}/${canonical[2]}`
    : posix.normalize(posix.join(posix.dirname(page.source), decodeURI(target)));
  const route = bySource.get(source)?.href;
  const hash = fragment === undefined ? '' : `#${fragment}`;
  // The package CLI reference uses the shorter DevTester anchor.
  if (route === '/reference/playground-server/' && fragment === 'devtester') {
    return `${route}#devtester-devtester`;
  }
  if (route) return `${route}${hash}`;
  if (canonical) return href;

  if (page.packageName && source.startsWith(`src/${page.packageName}/`) && existsSync(resolve(root, source))) {
    return `${repository}${page.packageName}/blob/main/${source.split('/').slice(2).join('/')}${hash}`;
  }
  throw new Error(`unresolved relative link ${href}`);
}

function sourcePath(page) {
  return resolve(page.packageName ? root : siteRoot, page.source);
}

export function readPage(page) {
  const location = sourcePath(page);
  const ast = Markdoc.parse(readFileSync(location, 'utf8'));
  const issues = Markdoc.validate(ast, schema).map(({ lines, error }) => `line ${(lines[0] ?? 0) + 1}: ${error.message}`);
  const slugger = new GithubSlugger();
  const headings = [];
  const links = [];
  const sections = [{ title: page.title, href: page.href, text: page.description || '' }];
  let section = sections[0];

  for (const node of ast.walk()) {
    if (node.type === 'heading') {
      const title = astText(node);
      const id = slugger.slug(title);
      node.attributes.id = id;
      headings.push({ title, id, level: node.attributes.level });
      if (node.attributes.level > 1) {
        section = { title, href: `${page.href}#${encodeURIComponent(id)}`, text: '' };
        sections.push(section);
      }
    }
    if (node.type === 'paragraph' || node.type === 'fence') {
      section.text = `${section.text} ${astText(node).replace(/\s+/g, ' ')}`.trim().slice(0, 650);
    }
    if (typeof node.attributes.href === 'string') {
      try {
        node.attributes.href = docsLink(node.attributes.href, page);
        links.push(node.attributes.href);
      } catch (error) {
        issues.push(error.message);
      }
    }
  }
  return { page, headings, links, issues, sections, tree: Markdoc.transform(ast, schema) };
}

export function searchIndex() {
  return pages.flatMap((page) => readPage(page).sections.map((section) => ({
    ...section,
    page: page.title,
  })));
}

export function markdownHref(href) {
  return `${href}index.md`;
}

export function toMarkdown(page) {
  const ast = Markdoc.parse(readFileSync(sourcePath(page), 'utf8'));
  const blocks = (source) => Markdoc.parse(source).children;

  function agentHref(href) {
    const target = docsLink(href, page);
    const [path, fragment] = target.split('#', 2);
    return pageRoutes.has(path) ? `${markdownHref(path)}${fragment === undefined ? '' : `#${fragment}`}` : target;
  }

  function unwrap(node) {
    node.children = node.children.flatMap(unwrap);
    if (node.type === 'link') node.attributes.href = agentHref(node.attributes.href);
    if (node.type !== 'tag') return node;

    const { title, highlight, description, href } = node.attributes;
    switch (node.tag) {
      case 'hero':
        return [...blocks(`# ${title} ${highlight}\n\n${description}`), ...node.children];
      case 'callout':
        return [...blocks(`**${title}**`), ...node.children];
      case 'card':
        return [...blocks(`[${title}](${agentHref(href)})`), ...node.children];
      case 'helpdesk-model':
        return blocks(`\`\`\`modelhike\n${readHelpDesk().trimEnd()}\n\`\`\``);
      case 'model-lab':
        return blocks('Edit the [HelpDesk source](/examples/helpdesk.modelhike) and run it in the [browser model lab](/model-lab/). Choose a preset or edit the model, then select **Run** to see the evidence.');
      default:
        return node.children;
    }
  }

  return Markdoc.format(unwrap(ast));
}

export function agentIndex() {
  const link = (page) => `- [${page.title}](${markdownHref(page.href)})${page.description ? `: ${page.description}` : ''}`;
  const grouped = new Set(groups.flatMap((group) => group.pages));
  return [
    '# ModelHike',
    '> ModelHike validates plain-text software models, generates code from blueprints, and verifies bounded model behavior.',
    `${link(home)}\n- [Complete HelpDesk model](/examples/helpdesk.modelhike): The runnable model used throughout the guides.\n- [Full documentation in one file](/llms-full.txt): Every documentation page as Markdown.`,
    ...groups.map((group) => `## ${group.title}\n\n${group.pages.map(link).join('\n')}`),
    `## DSL specifications\n\n${pages.filter((page) => page !== home && !grouped.has(page)).map(link).join('\n')}`,
    '',
  ].join('\n\n');
}

export function agentFullIndex() {
  return `${pages.map((page) => `# ${page.title}\n\nURL: ${page.href}\n\n${toMarkdown(page).trim()}`).join('\n\n---\n\n')}\n`;
}

export function sourceHref(page) {
  if (page.packageName) {
    return `${repository}${page.packageName}/blob/main/${page.source.split('/').slice(2).join('/')}`;
  }
  return `${repository}website-docs-markdoc/blob/main/${page.source}`;
}
