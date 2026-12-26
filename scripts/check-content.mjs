import { readFileSync, statSync } from 'node:fs';
import { readPage } from '../lib/content.mjs';
import { pages } from '../lib/pages.mjs';

const documents = new Map(pages.map((page) => [page.href, readPage(page)]));
const issues = [];
if (documents.size !== pages.length) issues.push('Duplicate documentation route');

const helpdesk = readFileSync(new URL('../public/examples/helpdesk.modelhike', import.meta.url));
for (const path of [
  'src/modelhike/devtester/examples/helpdesk.modelhike',
  'src/modelhike-cli/examples/helpdesk/helpdesk.modelhike',
  'src/modelhike-blueprints/examples/helpdesk/helpdesk.modelhike',
]) {
  const copy = new URL(`../../${path}`, import.meta.url);
  if (!statSync(copy, { throwIfNoEntry: false })?.isFile() || !helpdesk.equals(readFileSync(copy))) {
    issues.push(`${path}: expected an exact copy of docs/public/examples/helpdesk.modelhike`);
  }
}

for (const { page, headings, links, issues: contentIssues } of documents.values()) {
  issues.push(...contentIssues.map((issue) => `${page.source}: ${issue}`));
  const headingCount = headings.filter(({ level }) => level === 1).length;
  if (headingCount !== (page.href === '/' ? 0 : 1)) {
    issues.push(`${page.source}: expected ${page.href === '/' ? 'no Markdown H1 (the hero sets it)' : 'one H1'}`);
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
