import type { ProjectView } from '../harness.ts';
import { importSpecifiers, resolve } from './imports.ts';

/** The Core Module (ADR-0013): every Feature Module depends on it, and it on none. */
export const CORE_MODULE = 'registry';

const MODULE_FILE = /^src\/worker\/modules\/([^/]+)\/.+\.ts$/;
const MODULE_PATH = /^src\/worker\/modules\/([^/]+)(\/.*)?$/;

/** One import from a file in one Module to a path in another. */
export interface CrossModuleImport {
  path: string;
  specifier: string;
  fromModule: string;
  toModule: string;
  /** The path inside the imported Module, without extension: '' for the Module folder itself. */
  target: string;
}

/**
 * Every import, type-only ones included, from a file inside one Module's folder
 * to another Module's. Files outside the Module folders, such as the composition
 * root, are not Modules and import them freely.
 */
export function crossModuleImports(project: ProjectView): CrossModuleImport[] {
  const found: CrossModuleImport[] = [];
  for (const path of project.paths) {
    const fromModule = MODULE_FILE.exec(path)?.[1];
    if (fromModule === undefined) continue;
    for (const specifier of importSpecifiers(path, project.read(path), { runtimeOnly: false })) {
      const resolved = resolve(path, specifier);
      const match = resolved === undefined ? null : MODULE_PATH.exec(resolved);
      if (!match?.[1] || match[1] === fromModule) continue;
      found.push({
        path,
        specifier,
        fromModule,
        toModule: match[1],
        target: (match[2] ?? '').replace(/^\//, '').replace(/\.ts$/, ''),
      });
    }
  }
  return found;
}
