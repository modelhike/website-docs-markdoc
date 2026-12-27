import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { readPage } from '../lib/content.mjs';
import { highlightCode } from '../lib/highlight.mjs';
import { renderMarkdown } from '../lib/markdown.mjs';
import { pages } from '../lib/pages.mjs';
import { workspaceRoot } from '../lib/paths.mjs';

const documents = new Map(pages.map((page) => [page.href, readPage(page)]));
const issues = [];
if (documents.size !== pages.length) issues.push('Duplicate documentation route');

const specSample = renderMarkdown('# Title\n\n<img src=x onerror=alert(1)>\n\n- `code` at playground.modelhike:18');
if (specSample.includes('<img')) issues.push('markdown renderer must escape raw HTML');
if (!specSample.includes('&lt;img')) issues.push('markdown renderer must preserve escaped HTML text');
if (!specSample.includes('<h1>Title</h1>') || !specSample.includes('<code>code</code>')) issues.push('markdown renderer must render headings and inline code');
if (!specSample.includes('data-line="18"')) issues.push('markdown renderer must render source line links');

function decodeHighlighted(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

function walkCodeBlocks(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walkCodeBlocks(child, visit);
    return;
  }
  if (node.name === 'CodeBlock') visit(node);
  walkCodeBlocks(node.children, visit);
}

const helpdesk = readFileSync(new URL('../public/examples/helpdesk.modelhike', import.meta.url));
for (const path of [
  'src/modelhike/devtester/examples/helpdesk.modelhike',
  'src/modelhike-cli/examples/helpdesk/helpdesk.modelhike',
  'src/modelhike-blueprints/examples/helpdesk/helpdesk.modelhike',
]) {
  const copy = resolve(workspaceRoot, path);
  if (!statSync(copy, { throwIfNoEntry: false })?.isFile() || !helpdesk.equals(readFileSync(copy))) {
    issues.push(`${path}: expected an exact copy of public/examples/helpdesk.modelhike`);
  }
}

for (const { page, headings, links, issues: contentIssues, tree } of documents.values()) {
  issues.push(...contentIssues.map((issue) => `${page.source}: ${issue}`));
  walkCodeBlocks(tree, (block) => {
    const language = block.attributes['data-language'];
    const source = block.children.join('').trimEnd();
    const highlighted = highlightCode(source, language);
    if (decodeHighlighted(highlighted) !== source) {
      issues.push(`${page.source}: syntax highlighting changed the content of a ${language || 'plain'} code block`);
    }
  });
  const headingCount = headings.filter(({ level }) => level === 1).length;
  const expectedHeadings = page.href === '/' || page.href === '/model-lab/' ? 0 : 1;
  if (headingCount !== expectedHeadings) {
    issues.push(`${page.source}: expected ${page.href === '/' ? 'no Markdown H1 (the hero sets it)' : page.href === '/model-lab/' ? 'no Markdown H1 (the lab is the page content)' : 'one H1'}`);
  }
  for (const link of links) {
    if ((!link.startsWith('/') && !link.startsWith('#')) || link.startsWith('//')) continue;
    const url = new URL(link, `https://docs.example${page.href}`);
    const target = documents.get(url.pathname);
    const asset = new URL(`../public${url.pathname}`, import.meta.url);
    if (!target && !url.hash && statSync(asset, { throwIfNoEntry: false })?.isFile()) continue;
    if (!target || (url.hash && !target.headings.some(({ id }) => id === decodeURIComponent(url.hash.slice(1))))) {
      issues.push(`${page.source}: invalid internal link ${link}`);
    }
  }
}
if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Validated ${documents.size} Markdoc pages and their internal links.`);
}
