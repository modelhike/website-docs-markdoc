import { transformSync } from '@babel/core';
import solid from 'babel-preset-solid';
import { cp, mkdir, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { agentFullIndex, agentIndex, markdownHref, readHelpDesk, readPage, searchIndex, sourceHref, toMarkdown } from '../lib/content.mjs';
import { readLabWasm, readLabWorker } from '../lib/lab-assets.mjs';
import { pages } from '../lib/pages.mjs';

const directory = fileURLToPath(new URL('../', import.meta.url));
const build = join(directory, '.build');
const staging = join(build, 'site');
const output = join(directory, 'out');
const origin = (process.env.DOCS_ORIGIN || 'https://docs.modelhike.com').replace(/\/$/, '');
const ogImage = `${origin}/brand/og.png`;

function solidJsx(generate) {
  return {
    name: `solid-${generate}`,
    setup(builder) {
      builder.onLoad({ filter: /\.jsx$/ }, async ({ path }) => {
        const jsx = await Bun.file(path).text();
        const { code } = transformSync(jsx, {
          filename: path,
          babelrc: false,
          configFile: false,
          presets: [[solid, { generate, hydratable: true }]],
        });
        return { contents: code, loader: 'js' };
      });
    },
  };
}

async function bundle(options) {
  const result = await Bun.build(options);
  if (!result.success) throw new AggregateError(result.logs, 'Docs bundle failed.');
  return result.outputs;
}

await rm(staging, { recursive: true, force: true });
await mkdir(staging, { recursive: true });
await cp(join(directory, 'public'), staging, { recursive: true });

const assets = await bundle({
  entrypoints: [join(directory, 'app/client.jsx')],
  outdir: join(staging, 'assets'),
  naming: { entry: '[name]-[hash].[ext]', chunk: '[name]-[hash].[ext]', asset: '[name]-[hash].[ext]' },
  target: 'browser',
  splitting: true,
  external: ['/brand/*'],
  minify: true,
  plugins: [solidJsx('dom')],
});
const script = assets.find(({ kind, path }) => kind === 'entry-point' && path.endsWith('.js'));
const css = assets.find(({ path }) => path.endsWith('.css'));
if (!script || !css) throw new Error('Missing browser app or stylesheet.');
const publicAssets = { script: `/assets/${basename(script.path)}`, css: `/assets/${basename(css.path)}` };

const [server] = await bundle({
  entrypoints: [join(directory, 'app/server.jsx')],
  outdir: join(build, 'server'),
  target: 'bun',
  plugins: [solidJsx('ssr')],
});
const { renderDocument } = await import(pathToFileURL(server.path).href);

await Promise.all(pages.map(async (page) => {
  const document = readPage(page);
  const markdown = markdownHref(page.href);
  const title = page.href === '/' ? page.title : `${page.title} | ModelHike Docs`;
  const description = page.description || `${page.title} reference for ModelHike.`;
  const data = { page, headings: document.headings, tree: document.tree, source: sourceHref(page), markdown, modelLabSource: readHelpDesk() };
  const folder = join(staging, page.href);
  await mkdir(folder, { recursive: true });
  const metadata = { title, description, origin, canonical: `${origin}${page.href}`, ogImage };
  await Promise.all([
    Bun.write(join(folder, 'index.html'), renderDocument(data, publicAssets, metadata)),
    Bun.write(join(folder, 'index.md'), toMarkdown(page)),
  ]);
}));

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
  .map((page) => `  <url>\n    <loc>${origin}${page.href}</loc>\n  </url>`)
  .join('\n')}\n</urlset>\n`;
const robots = `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;

await mkdir(join(staging, 'lab-assets'), { recursive: true });
await Promise.all([
  Bun.write(join(staging, 'lab-assets/worker.js'), readLabWorker()),
  Bun.write(join(staging, 'lab-assets/modelhike_playground.wasm'), readLabWasm()),
  Bun.write(join(staging, 'search-index.json'), JSON.stringify(searchIndex())),
  Bun.write(join(staging, 'llms.txt'), agentIndex()),
  Bun.write(join(staging, 'llms-full.txt'), agentFullIndex()),
  Bun.write(join(staging, 'sitemap.xml'), sitemap),
  Bun.write(join(staging, 'robots.txt'), robots),
  Bun.write(join(staging, '404.html'), renderDocument(null, publicAssets, {
    title: 'Page not found | ModelHike Docs',
    description: 'Find a page in the ModelHike documentation.',
    origin,
    canonical: `${origin}/404.html`,
    ogImage,
  })),
]);

await rm(output, { recursive: true, force: true });
await rename(staging, output);
console.log(`Exported ${pages.length} SolidJS pages and their Markdown versions to docs/out/.`);
