import { generateHydrationScript, NoHydration, renderToString } from 'solid-js/web';
import { Document, NotFound } from '../components/document.jsx';
import { ModelLab } from '../components/model-lab.jsx';
import { Search } from '../components/search.jsx';

function hasTag(node, name) {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some((child) => hasTag(child, name));
  if (node.name === name) return true;
  return hasTag(node.children, name);
}

function jsonLd(metadata, data) {
  const organizationId = `${metadata.origin}/#organization`;
  const websiteId = `${metadata.origin}/#website`;
  const graph = [
    {
      '@type': 'Organization',
      '@id': organizationId,
      name: 'ModelHike',
      url: 'https://modelhike.com/',
      logo: `${metadata.origin}/brand/modelhike-mark.svg`,
    },
    {
      '@type': 'WebSite',
      '@id': websiteId,
      name: 'ModelHike Docs',
      url: metadata.origin,
      publisher: { '@id': organizationId },
    },
  ];
  if (data) {
    graph.push({
      '@type': 'TechArticle',
      headline: metadata.title,
      description: metadata.description,
      url: metadata.canonical,
      mainEntityOfPage: metadata.canonical,
      isPartOf: { '@id': websiteId },
      publisher: { '@id': organizationId },
    });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c');
}

export function renderDocument(data, assets, metadata) {
  const searchHtml = renderToString(() => <Search />, { renderId: 'search-' });
  const modelLabSource = data?.modelLabSource || null;
  const modelLabHtml = data && hasTag(data.tree, 'ModelLab')
    ? renderToString(() => <ModelLab initialSource={modelLabSource} />, { renderId: 'lab-' })
    : '';
  const islands = { searchHtml, modelLabHtml, modelLabSource };
  const app = data
    ? renderToString(() => <NoHydration><Document {...data} islands={islands} /></NoHydration>)
    : renderToString(() => <NoHydration><NotFound islands={islands} /></NoHydration>);
  const hydration = `${generateHydrationScript({ eventNames: ['click', 'input', 'keydown', 'change'] })}
    <script type="module" src="${assets.script}"></script>`;
  const pageType = data && data.page.href !== '/' ? 'article' : 'website';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="theme-color" content="#0a1128">
  <link rel="preload" href="/brand/wremena-bold.woff" as="font" type="font/woff" crossorigin>
  <link rel="preload" href="/brand/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <title>${Bun.escapeHTML(metadata.title)}</title>
  <meta name="description" content="${Bun.escapeHTML(metadata.description)}">
  <link rel="canonical" href="${Bun.escapeHTML(metadata.canonical)}">
  <meta property="og:type" content="${pageType}">
  <meta property="og:site_name" content="ModelHike Docs">
  <meta property="og:title" content="${Bun.escapeHTML(metadata.title)}">
  <meta property="og:description" content="${Bun.escapeHTML(metadata.description)}">
  <meta property="og:url" content="${Bun.escapeHTML(metadata.canonical)}">
  <meta property="og:image" content="${Bun.escapeHTML(metadata.ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${Bun.escapeHTML(metadata.title)}">
  <meta name="twitter:description" content="${Bun.escapeHTML(metadata.description)}">
  <meta name="twitter:image" content="${Bun.escapeHTML(metadata.ogImage)}">
  <link rel="icon" href="/brand/modelhike-mark.svg">
  ${data ? `<link rel="alternate" type="text/markdown" href="${data.markdown}">` : ''}
  <link rel="stylesheet" href="${assets.css}">
  <script type="application/ld+json">${jsonLd(metadata, data)}</script>
</head>
<body>
  <div id="docs-root">${app}</div>
  ${hydration}
</body>
</html>`;
}
