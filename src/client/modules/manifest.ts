import type { ReactNode } from 'react';

/**
 * A Module's frontend Module Manifest (ADR-0015): what it adds to the shell. It
 * agrees with the backend manifest through the Module ID, and the shell shows
 * none of it unless the server reports the Module as Activated.
 */
export interface FrontendModuleManifest {
  moduleId: string;
  navigation: readonly { to: string; label: string }[];
  routes: readonly { path: string; element: ReactNode }[];
  homeTiles: readonly { key: string; element: ReactNode }[];
}

/** The manifests of the Modules the server reports as Activated; nothing of the others is shown. */
export function activatedManifests(
  manifests: readonly FrontendModuleManifest[],
  activatedModules: readonly string[],
): FrontendModuleManifest[] {
  return manifests.filter((manifest) => activatedModules.includes(manifest.moduleId));
}
