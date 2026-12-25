import type { ReactNode } from 'react';
import type { Role } from '@shared/schemas/access';
import type { ModuleId } from '@shared/schemas/modules';

/**
 * Who a navigation entry or route is for: holders of any of these roles. With no
 * roles, everyone who reaches the Activated Module. The server still decides
 * every request; this only keeps the shell from offering what would be refused.
 */
export interface ForRoles {
  roles?: readonly Role[];
}

/** One link of the shell's navigation; its label may depend on the roles the reader holds. */
export interface NavigationEntry extends ForRoles {
  to: string;
  label: string | ((held: readonly Role[]) => string);
}

/**
 * A Module's frontend Module Manifest (ADR-0015): what it adds to the shell. It
 * agrees with the backend manifest through the Module ID, and the shell shows
 * none of it unless the server reports the Module as Activated.
 */
export interface FrontendModuleManifest {
  moduleId: ModuleId;
  navigation: readonly NavigationEntry[];
  routes: readonly ({ path: string; element: ReactNode } & ForRoles)[];
  /** The home a role starts on, when this Module provides it (information architecture §2). */
  roleHomes?: readonly { role: Role; element: ReactNode }[];
  /** Its figures on the district overview, the home of District Health Office Staff. */
  homeTiles: readonly HomeTile[];
  /** Its sections of the district overview, for what one figure cannot say (#42). */
  overviewSections?: readonly OverviewSection[];
  /**
   * An open event's list, which becomes a unit's home while the server says the event
   * holds the unit's people (information architecture §2).
   */
  eventHome?: (event: { key: string }) => ReactNode;
  /** Its sections of the person page, after the registry's own (information architecture §5). */
  personPageSections: readonly PersonPageSection[];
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

/**
 * A section a Module draws on the district overview, beneath the figures: such as each
 * subdistrict's reading status (information architecture §2). It names itself, opens what is
 * behind it, and says so itself when it cannot be read.
 */
export interface OverviewSection {
  key: string;
  section: ReactNode;
}

/**
 * A section a Module adds to the person page (#1 story 94). It reads the Module's own
 * route with the page's handle, under a query key that begins with `personSectionsKey`. For a
 * Person not enrolled in the Module it draws nothing, unless enrolling starts there, as for
 * PM2.5 (#44). One that cannot be read says so itself, and the rest of the page stands. Like
 * every section of the page, it says whether its data is recorded, not recorded or
 * unknown, and when it was last confirmed (information architecture §5).
 */
export interface PersonPageSection extends ForRoles {
  key: string;
  section: (person: { handle: string }) => ReactNode;
}

/** The manifests of the Modules the server reports as Activated; nothing of the others is shown. */
export function activatedManifests(
  manifests: readonly FrontendModuleManifest[],
  activatedModules: readonly ModuleId[],
): FrontendModuleManifest[] {
  return manifests.filter((manifest) => activatedModules.includes(manifest.moduleId));
}

/** Whether an entry is for someone holding these roles. */
export function isForRoles(entry: ForRoles, held: readonly Role[]): boolean {
  return entry.roles === undefined || entry.roles.some((role) => held.includes(role));
}
