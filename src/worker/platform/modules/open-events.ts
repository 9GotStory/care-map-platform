import { homeRoleOf } from '@shared/schemas/access';
import type { SignedInAccount } from '../accounts/account-repository';
import type { AuditLog } from '../audit/audit-log';
import {
  authorize,
  type AuthorizationContext,
  type ProtectedField,
} from '../authorization/authorization';
import { COORDINATOR_SET } from '../authorization/event-coordinator';
import type { BackendModuleManifest } from './manifest';
import { contractsFor, type PublicContracts } from './public-contract';

/**
 * The open-event strip's entries (information architecture §3, #26): each
 * Activated Module reports the events it has open, and the Platform decides
 * what of them a user sees and may open.
 */

/** What the strip says of an event, whoever reads it. */
type EventSummary = {
  /** Unique among its Module's events. */
  key: string;
  name: string;
  area: string;
} & ({ state: 'open'; declaredAt: string } | { state: 'proposed' });

/** An event a Module reports for the strip. */
export type OpenEvent = EventSummary & {
  /** Its work page in the shell, and the Module action a user needs to open it. */
  opens: { action: string; path: string };
  /**
   * Whether it holds people of the viewer's unit, so that its list becomes their home
   * (information architecture §2); `unknown` when that could not be read.
   */
  becomesHome?: boolean | 'unknown';
};

/** Who is reading the strip: a Module decides from their units whether an event is theirs. */
export type OpenEventViewer = Pick<SignedInAccount, 'roles'>;

/** What other Modules offer this one, with the context this viewer's reads carry. */
export interface ViewerReach {
  contracts: PublicContracts;
  context: AuthorizationContext;
}

/** What a Module reads its open events from. */
export interface OpenEventSource {
  db: D1Database;
  viewer: OpenEventViewer;
  /** Whether the viewer's home is one an event may become; when not, there is no need to work it out. */
  homeGivesWay: boolean;
  /**
   * The viewer's reach for one of the Module's own actions, decided by the central service
   * as it would be for a page; undefined when the viewer may not do it.
   */
  reachFor(action: string, fields: readonly ProtectedField[]): ViewerReach | undefined;
}

/** What the Platform brings to the Modules' reports: this request, and every registered Module. */
export interface OpenEventRequest {
  db: D1Database;
  audit: AuditLog;
  now(): number;
  registered: readonly BackendModuleManifest[];
}

/** An entry of the strip as one user sees it: without a link when they may not open it. */
export type OpenEventEntry = EventSummary & {
  moduleId: string;
  link: string | null;
  /** Whether the event's list becomes this user's home. */
  becomesHome: boolean;
};

export interface OpenEventList {
  entries: OpenEventEntry[];
  /** Whether a Module could not report, so that an event, or whose people it holds, may be missing. */
  incomplete: boolean;
}

/** The strip as this user sees it, from the events these Activated Modules report. */
export async function collectOpenEvents(
  modules: readonly BackendModuleManifest[],
  account: Pick<SignedInAccount, 'roles' | 'permissionSets'>,
  { registered, ...request }: OpenEventRequest,
): Promise<OpenEventList> {
  // An event nobody has confirmed is shown only to an Event Coordinator, so units are not alarmed.
  const seesProposed = account.permissionSets.includes(COORDINATOR_SET);
  // Only a unit's people list gives way to an event; other homes stay as they are.
  const homeGivesWay = homeRoleOf(account.roles) === 'service_unit_staff';
  const entries: OpenEventEntry[] = [];
  let incomplete = false;
  for (const manifest of modules) {
    if (!manifest.openEvents) continue;
    let events: readonly OpenEvent[];
    try {
      events = await manifest.openEvents({
        db: request.db,
        viewer: { roles: account.roles },
        homeGivesWay,
        reachFor(action, fields) {
          const { permissions } = manifest;
          const decision = authorize(account, { permissions, action, fields });
          if (!decision.allowed) return undefined;
          const { context } = decision;
          const contracts = contractsFor(manifest, registered);
          return { context, contracts: contracts({ ...request, currentContext: () => context }) };
        },
      });
    } catch {
      // One Module failing must not hide the others' events, nor pass for "nothing is open".
      incomplete = true;
      continue;
    }
    for (const { opens, becomesHome = false, ...event } of events) {
      if (event.state === 'proposed' && !seesProposed) continue;
      if (becomesHome === 'unknown') incomplete = true;
      // The central service decides, on the Module's own permissions, as it will for the page itself.
      const mayOpen = authorize(account, {
        permissions: manifest.permissions,
        action: opens.action,
      }).allowed;
      entries.push({
        moduleId: manifest.moduleId,
        ...event,
        link: mayOpen ? opens.path : null,
        // A proposed event, which nobody has confirmed, never becomes anyone's home.
        becomesHome: homeGivesWay && event.state === 'open' && becomesHome === true,
      });
    }
  }
  return { entries, incomplete };
}
