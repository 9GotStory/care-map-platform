import type { SignedInAccount } from '../accounts/account-repository';
import { authorize } from '../authorization/authorization';
import type { BackendModuleManifest } from './manifest';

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
};

/** What a Module reads its open events from. */
export interface OpenEventSource {
  db: D1Database;
}

/** An entry of the strip as one user sees it: without a link when they may not open it. */
export type OpenEventEntry = EventSummary & { moduleId: string; link: string | null };

export interface OpenEventList {
  entries: OpenEventEntry[];
  /** Whether a Module could not report, so that an event may be missing. */
  incomplete: boolean;
}

/** The strip as this user sees it, from the events these Activated Modules report. */
export async function collectOpenEvents(
  modules: readonly BackendModuleManifest[],
  account: Pick<SignedInAccount, 'roles' | 'permissionSets'>,
  source: OpenEventSource,
): Promise<OpenEventList> {
  // An event nobody has confirmed is shown only to an Event Coordinator, so units are not alarmed.
  const seesProposed = account.permissionSets.includes('event_coordinator');
  const entries: OpenEventEntry[] = [];
  let incomplete = false;
  for (const manifest of modules) {
    if (!manifest.openEvents) continue;
    let events: readonly OpenEvent[];
    try {
      events = await manifest.openEvents(source);
    } catch {
      // One Module failing must not hide the others' events, nor pass for "nothing is open".
      incomplete = true;
      continue;
    }
    for (const { opens, ...event } of events) {
      if (event.state === 'proposed' && !seesProposed) continue;
      // The central service decides, on the Module's own permissions, as it will for the page itself.
      const mayOpen = authorize(account, {
        permissions: manifest.permissions,
        action: opens.action,
      }).allowed;
      entries.push({ moduleId: manifest.moduleId, ...event, link: mayOpen ? opens.path : null });
    }
  }
  return { entries, incomplete };
}
