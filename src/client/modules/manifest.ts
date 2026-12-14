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
  /** Its figures on the district overview, the home of District Health Office Staff. */
  homeTiles: readonly HomeTile[];
  /**
   * An open event's list, which becomes a unit's home while the server says the event
   * holds the unit's people (information architecture §2).
   */
  eventHome?: (event: { key: string }) => ReactNode;
  /** Its section of the person page; rendered once the page exists (#20). */
  personPageSections: readonly ShellContribution[];
  // Its open events reach the strip from its backend manifest, where the server decides who sees them (#26).
}

/**
 * A figure a Module contributes to the district overview (information architecture §2):
 * the shell draws it, and the whole figure opens the list behind it.
 */
export interface HomeTile {
  key: string;
  label: string;
  /** The unit beside the figure (คน, หลัง), if it has one. */
  unit?: string;
  /** The list behind the figure. */
  to: string;
  /** Reads the figure; an unknown figure is never drawn as nought. */
  useFigure: () => FigureReading;
}

export type FigureReading =
  { status: 'loading' } | { status: 'known'; value: number } | { status: 'unknown' };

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
