import type { DataQualityItemType } from '@shared/schemas/data-quality';
import { moduleIdSchema, type ModuleId } from '@shared/schemas/modules';
import type { Hono } from 'hono';
import type { Condition } from '../condition';
import type { ModulePermissions } from '../authorization/authorization';
import type { AppEnv } from '../http/app-env';
import type { LifecycleCause } from '../lifecycle/lifecycle';
import type { EventDeclaration } from '../outbox/event-declaration';
import type { EventSubscription, LifecycleHandler } from '../outbox/handler';
import type { OpenEvent, OpenEventSource } from './open-events';
import type { PublicContractOffer } from './public-contract';
import type { ScheduledJob } from './scheduled-jobs';

/**
 * A Module's Processing Declaration (ADR-0010): why it uses personal data, on
 * what basis, which data, who receives it and how long it is kept. Activation
 * is approved against one version of it.
 */
export interface ProcessingDeclaration {
  version: string;
  purpose: string;
  legalBasis: string | PendingReview;
  requiredData: readonly string[];
  recipients: readonly string[];
  retention: string | PendingReview;
}

/** A part of a declaration still awaiting a review or decision; never shown as settled. */
export interface PendingReview {
  /** What it waits for, such as the open items that decide it. */
  pending: string;
}

/**
 * A Module's backend Module Manifest (ADR-0015): a declaration only, with no
 * business logic, secrets or personal data. It agrees with the frontend
 * manifest through the Module ID.
 */
export interface BackendModuleManifest {
  /** Permanent; never changes with the display name. */
  moduleId: ModuleId;
  displayName: string;
  /** The Module IDs whose Public Contract this Module uses. */
  dependencies: readonly ModuleId[];
  /** The Public Contracts this Module offers to the others (ADR-0013). */
  publicContracts: readonly PublicContractOffer[];
  /** Every table it owns starts with its prefix (ADR-0014). */
  ownedTables: { prefix: string; tables: readonly string[] };
  /** Served at `/api/modules/<moduleId>`, and only while the Module is Activated. */
  routes?: Hono<AppEnv>;
  /** Its permissions, in a namespace of its own, decided by the central service. */
  permissions: ModulePermissions;
  /** The Domain Event types it raises, each with what its payload may hold; the outbox takes no other (BEH-063). */
  raisedEvents: readonly EventDeclaration[];
  /** The Domain Event types it listens to, each with its handler; delivered by the outbox. */
  eventSubscriptions: readonly EventSubscription[];
  /** The Lifecycle Commands it handles, each with its handler; sent by the Lifecycle Coordinator (#21). */
  lifecycleHandlers: readonly LifecycleHandler[];
  /** Its Domain Events that put every Module concerned under a Lifecycle Command (ADR-0013). */
  lifecycleCauses?: readonly LifecycleCause[];
  /**
   * Whether it holds any record about a Person, over its own tables: how the platform verifies
   * that it disposed of them (#25). One that declares Person data and not this is never verified
   * while it holds anything at all, so it states this with its handler (DEC-008). The Module
   * that coordinates the disposition is not asked: it disposes of its own last (#105).
   */
  recordsAbout?: (personId: string) => Condition;
  /** The Data Quality Review item types it raises, each with its version (ADR-0015, #55). */
  dataQualityItemTypes?: readonly DataQualityItemType[];
  /** Run by the scheduler port, and only while the Module is Activated (BEH-008). */
  scheduledJobs: readonly ScheduledJob[];
  /** The events it has open, for the open-event strip; asked only while it is Activated. */
  openEvents?: (source: OpenEventSource) => Promise<readonly OpenEvent[]>;
  /**
   * That it has an event open, over its own tables: it is not Suspended while this holds
   * (BEH-009). A Module with no such events leaves it out.
   */
  hasOpenEvent?: Condition;
  processingDeclaration: ProcessingDeclaration;
}

/** A Module Manifest that cannot be registered; the Worker does not start with it. */
export class ManifestError extends Error {}

/** Checks the registered manifests together, before anything is served (ADR-0015, DEC-002). */
export function validateManifests(manifests: readonly BackendModuleManifest[]): void {
  const seen = new Map<ModuleId, BackendModuleManifest>();
  for (const manifest of manifests) {
    const { moduleId } = manifest;
    // One declared through the schema passed it as its file loaded; this refuses one cast to the type.
    const format = moduleIdSchema.safeParse(moduleId);
    if (!format.success) throw new ManifestError(format.error.issues[0]?.message);
    if (seen.has(moduleId)) throw new ManifestError(`Module ID ${moduleId} is registered twice`);
    seen.set(moduleId, manifest);
  }
  unique(manifests, 'table prefix', (manifest) => manifest.ownedTables.prefix);
  unique(manifests, 'permission namespace', (manifest) => manifest.permissions.namespace);
  for (const manifest of manifests) {
    const { prefix, tables } = manifest.ownedTables;
    const stray = tables.find((table) => !table.startsWith(prefix));
    if (stray !== undefined) {
      throw new ManifestError(
        `${manifest.moduleId} declares the table ${stray} outside its prefix ${prefix}`,
      );
    }
    checkGrantable(manifest);
    checkRaisedEvents(manifest);
    for (const dependency of manifest.dependencies) {
      const offering = seen.get(dependency);
      if (offering === undefined) {
        throw new ManifestError(
          `${manifest.moduleId} depends on ${dependency}, which is not registered`,
        );
      }
      // A Module is used from outside only through its Public Contract (ADR-0013).
      if (offering.publicContracts.length === 0) {
        throw new ManifestError(
          `${manifest.moduleId} depends on ${dependency}, which offers no Public Contract`,
        );
      }
    }
  }
}

/**
 * A Module declares only its own events, each version of a type once (BEH-063): its outbox
 * checks an event against one declaration, and none is declared in the platform's name or
 * another Module's.
 */
function checkRaisedEvents({ moduleId, raisedEvents }: BackendModuleManifest): void {
  const seen = new Set<string>();
  for (const { eventType, schemaVersion } of raisedEvents) {
    if (!eventType.startsWith(`${moduleId}.`)) {
      throw new ManifestError(
        `${moduleId} declares the event ${eventType} outside its namespace ${moduleId}.`,
      );
    }
    const version = `${eventType} v${schemaVersion}`;
    if (seen.has(version)) {
      throw new ManifestError(
        `${moduleId} declares version ${schemaVersion} of the event ${eventType} twice`,
      );
    }
    seen.add(version);
  }
}

/** What a bounded grant may add is declared without a slip, and never an export (BEH-007). */
function checkGrantable({ moduleId, permissions }: BackendModuleManifest): void {
  const { actions, exportActions = [], grantableActions = [] } = permissions;
  const undeclared = actions.find((a) => /export/i.test(a) && !exportActions.includes(a));
  if (undeclared !== undefined) {
    throw new ManifestError(`${moduleId} does not declare its action ${undeclared} as an export`);
  }
  const unknown = [...exportActions, ...grantableActions].find((a) => !actions.includes(a));
  if (unknown !== undefined) {
    throw new ManifestError(`${moduleId} declares ${unknown}, which is not one of its actions`);
  }
  const opened = grantableActions.find((a) => exportActions.includes(a));
  if (opened !== undefined) {
    throw new ManifestError(`${moduleId} opens its export ${opened} to bounded grants`);
  }
}

function unique(
  manifests: readonly BackendModuleManifest[],
  what: string,
  valueOf: (manifest: BackendModuleManifest) => string,
): void {
  const owners = new Map<string, string>();
  for (const manifest of manifests) {
    const value = valueOf(manifest);
    const owner = owners.get(value);
    if (owner !== undefined) {
      throw new ManifestError(
        `The ${what} ${value} is declared by ${owner} and ${manifest.moduleId}`,
      );
    }
    owners.set(value, manifest.moduleId);
  }
}
