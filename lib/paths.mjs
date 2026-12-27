import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const siteRoot = fileURLToPath(new URL('../', import.meta.url));

function isWorkspaceRoot(directory) {
  return existsSync(resolve(directory, 'scripts/workspace')) && existsSync(resolve(directory, 'src/modelhike'));
}

export function findWorkspaceRoot() {
  if (process.env.MODELHIKE_WORKSPACE) {
    const configured = resolve(process.env.MODELHIKE_WORKSPACE);
    if (!isWorkspaceRoot(configured)) {
      throw new Error(`MODELHIKE_WORKSPACE does not look like the ModelHike monorepo: ${configured}`);
    }
    return configured;
  }

  let directory = siteRoot;
  while (true) {
    if (isWorkspaceRoot(directory)) return directory;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error('ModelHike monorepo not found. Run inside the monorepo or set MODELHIKE_WORKSPACE.');
}

export const workspaceRoot = findWorkspaceRoot();
export const helpdeskExample = resolve(siteRoot, 'public/examples/helpdesk.modelhike');
