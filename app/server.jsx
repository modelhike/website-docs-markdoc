import { generateHydrationScript, renderToString } from 'solid-js/web';
import { Document } from '../components/document.jsx';

export function renderDocument(data, assets, metadata) {
  const app = data ? renderToString(() => <Document {...data} />)
    : '<main class="not-found"><h1>Page not found</h1><a href="/">Back to ModelHike docs</a></main>';
  const hydration = data ? `${generateHydrationScript()}
    <script type="application/json" id="docs-page">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
    <script type="module" src="${assets.script}"></script>` : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${Bun.escapeHTML(metadata.title)}</title>
  <meta name="description" content="${Bun.escapeHTML(metadata.description)}">
  <link rel="icon" href="/brand/modelhike-mark.svg">
  ${data ? `<link rel="alternate" type="text/markdown" href="${data.markdown}">` : ''}
  <link rel="stylesheet" href="${assets.css}">
</head>
<body>
  <div id="docs-root">${app}</div>
  ${hydration}
</body>
</html>`;
}
