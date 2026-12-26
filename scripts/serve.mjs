import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../out/', import.meta.url));
const notFound = Bun.file(join(root, '404.html'));
if (!(await notFound.exists())) throw new Error('Build the docs before running preview.');

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT || 3000),
  async fetch(request) {
    const url = new URL(request.url);
    const head = request.method === 'HEAD';
    if (request.method !== 'GET' && !head) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    let path;
    try {
      path = resolve(root, `.${decodeURIComponent(url.pathname)}`);
    } catch {
      return new Response('Invalid URL', { status: 400 });
    }
    const fromRoot = relative(root, path);
    if (isAbsolute(fromRoot) || fromRoot === '..' || fromRoot.startsWith(`..${sep}`)) {
      return new Response(null, { status: 404 });
    }

    const entry = Bun.file(join(path, 'index.html'));
    if (!url.pathname.endsWith('/') && await entry.exists()) {
      return Response.redirect(new URL(`${url.pathname}/${url.search}`, url), 308);
    }

    const file = url.pathname.endsWith('/') ? entry : Bun.file(path);
    if (await file.exists()) {
      const type = path.endsWith('.md') ? 'text/markdown; charset=utf-8' : file.type;
      return new Response(head ? null : file, {
        headers: { 'Content-Type': type, 'Cache-Control': 'no-store' },
      });
    }
    return new Response(head ? null : notFound, { status: 404, headers: { 'Content-Type': notFound.type } });
  },
});

console.log(`ModelHike docs running at ${server.url}`);
