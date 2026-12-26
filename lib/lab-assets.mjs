import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

export function readLabWorker() {
  return readFileSync(resolve(root, 'src/modelhike-blueprints/src/wasm/web/worker.js'), 'utf8');
}

export function readLabWasm() {
  const embedded = readFileSync(resolve(root, 'src/modelhike-cli/src/wasm_playground/wasm_assets_embedded.blood'), 'utf8');
  const chunks = Array.from(embedded.matchAll(/^\s+out\.push_str\("([A-Za-z0-9+/=]+)"\)$/gm), ([, chunk]) => chunk);
  const wasm = Buffer.from(chunks.join(''), 'base64');
  if (!WebAssembly.validate(wasm)) throw new Error('The embedded ModelHike playground binary is invalid.');
  return wasm;
}
