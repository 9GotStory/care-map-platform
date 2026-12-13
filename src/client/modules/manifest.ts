import type { ReactNode } from 'react';
import type { Role } from '@shared/schemas/access';

/**
 * Who a navigation entry or route is for: holders of any of these roles. With no
 * roles, everyone who reaches the Activated Module. The server still decides
 * every request; this only keeps the shell from offering what would be refused.
 */
export interface ForRoles {
  roles?: readonly Role[];
}

/**
 * A Module's frontend Module Manifest (ADR-0015): what it adds to the shell. It
 * agrees with the backend manifest through the Module ID, and the shell shows
 * none of it unless the server reports the Module as Activated.
 */
export interface FrontendModuleManifest {
  moduleId: string;
  navigation: readonly ({ to: string; label: string } & ForRoles)[];
  routes: readonly ({ path: string; element: ReactNode } & ForRoles)[];
  /** The home a role starts on, when this Module provides it (information architecture §2). */
  roleHomes?: readonly { role: Role; element: ReactNode }[];
  homeTiles: readonly ShellContribution[];
  /** Its section of the person page; rendered once the page exists (#20). */
  personPageSections: readonly ShellContribution[];
  /** Its entries in the open-event strip; rendered once the strip exists (#26). */
  openEventEntries: readonly ShellContribution[];
}

/** One piece a Module adds to the shell, shown only while the Module is Activated. */
export interface ShellContribution {
  key: string;
  element: ReactNode;
}

/** The manifests of the Modules the server reports as Activated; nothing of the others is shown. */
export function activatedManifests(
  manifests: readonly FrontendModuleManifest[],
  activatedModules: readonly string[],
): FrontendModuleManifest[] {
  return manifests.filter((manifest) => activatedModules.includes(manifest.moduleId));
}

/** Whether an entry is for someone holding these roles. */
export function isForRoles(entry: ForRoles, held: readonly Role[]): boolean {
  return entry.roles === undefined || entry.roles.some((role) => held.includes(role));
}
