import type { ModuleId } from '@shared/schemas/modules';
import type { DataQualityItemType } from '@shared/schemas/data-quality';
import { createMiddleware } from 'hono/factory';
import type { AuditLog } from '../audit/audit-log';
import {
  permissionsDeciding,
  type AuthorizationContext,
  type ModulePermissions,
  type ProtectedField,
} from '../authorization/authorization';
import type { SubdistrictBoundaries } from '../geography/subdistrict-boundaries';
import type { AppEnv } from '../http/app-env';
import { RecordedRefusal, type Refusal } from '../http/refusal';
import type { Outbox } from '../outbox/outbox';
import type { BackendModuleManifest } from './manifest';

/**
 * Public Contracts (ADR-0013): the synchronous queries and commands one Module
 * offers the others, in-process and typed. The composition root hands a Module
 * only the contracts of the Modules it names in its manifest's `dependencies`.
 */

/** What a contract is built from for one request of one calling Module. */
export interface ContractRequest {
  db: D1Database;
  audit: AuditLog;
  /** The calling Module: its refused calls are recorded under it. */
  callerModuleId: string;
  /** The permissions its manifest declares; a context decided on any others is refused. */
  callerPermissions: ModulePermissions;
  /** The Data Quality Review item types its manifest declares: the only ones it may raise. */
  callerItemTypes: readonly DataQualityItemType[];
  /** The context the central authorization service issued for this request, if any. */
  currentContext(): AuthorizationContext | undefined;
  /** The request's clock, for what is worked out as of today, such as an age. */
  now(): number;
  /** What a command writes with; left out where a Module may only read, as for its open events. */
  writing?: ContractWriting;
}

/** What a command of a contract writes with, for one request (#114). */
export interface ContractWriting {
  /** The User ID of whoever the calling Module acts for. */
  userId: string;
  outbox: Outbox;
  subdistrictBoundaries: SubdistrictBoundaries;
  newId(): string;
}

/** A Public Contract a Module offers, built anew for each request. */
export interface PublicContractOffer {
  contractId: string;
  provide(request: ContractRequest): unknown;
}

/** A Public Contract, with the Module that offers it. */
interface OfferedContract {
  offer: PublicContractOffer;
  offeredBy: ModuleId;
}

/** The Public Contracts one Module may use in this request. */
export class PublicContracts {
  constructor(
    private readonly offers: ReadonlyMap<string, OfferedContract>,
    private readonly request: Omit<ContractRequest, 'writing'>,
    private readonly writing?: CallerWriting,
  ) {}

  /** The contract, or an error: a Module may use only the contracts it declared a dependency on. */
  get(contractId: string): unknown {
    const offered = this.offers.get(contractId);
    if (!offered) {
      throw new Error(`${this.request.callerModuleId} has no dependency offering ${contractId}`);
    }
    const { offer, offeredBy } = offered;
    if (!this.writing) return offer.provide(this.request);
    const { outboxOf, ...writing } = this.writing;
    // A command's events are its own Module's, whoever asked for it (BEH-063).
    return offer.provide({ ...this.request, writing: { ...writing, outbox: outboxOf(offeredBy) } });
  }
}

/** What a request brings for a command: all but the outbox, which is the offering Module's own. */
export type CallerWriting = Omit<ContractWriting, 'outbox'> & {
  outboxOf(moduleId: ModuleId): Outbox;
};

/** What a request brings to the contracts; who is calling comes from the Module's manifest. */
export type ContractCaller = Omit<
  ContractRequest,
  'callerModuleId' | 'callerPermissions' | 'callerItemTypes' | 'writing'
> & { writing?: CallerWriting };

/** Who calls: a Module by its manifest, or a part of the platform by the same declarations (#97). */
export type ContractUser = Pick<
  BackendModuleManifest,
  'permissions' | 'dependencies' | 'dataQualityItemTypes'
> & {
  /** Whom the owning Module records as the caller: wider than a Module ID, as the platform calls too. */
  moduleId: string;
};

/** The contracts of the Modules this one depends on, and of no others, for one request at a time. */
export function contractsFor(
  manifest: ContractUser,
  manifests: readonly BackendModuleManifest[],
): (caller: ContractCaller) => PublicContracts {
  const offers = new Map<string, OfferedContract>();
  for (const dependency of manifests.filter((m) => manifest.dependencies.includes(m.moduleId))) {
    for (const offer of dependency.publicContracts) {
      offers.set(offer.contractId, { offer, offeredBy: dependency.moduleId });
    }
  }
  return ({ writing, ...caller }) =>
    new PublicContracts(
      offers,
      {
        ...caller,
        callerModuleId: manifest.moduleId,
        callerPermissions: manifest.permissions,
        callerItemTypes: manifest.dataQualityItemTypes ?? [],
      },
      writing,
    );
}

/**
 * Gives a Module's routes the contracts of the Modules it depends on. A command of one writes
 * its events to the outbox of the Module that offers it, which `outboxOf` makes.
 */
export function provideContracts(
  manifest: BackendModuleManifest,
  manifests: readonly BackendModuleManifest[],
  outboxOf: (db: D1Database, moduleId: ModuleId) => Outbox,
) {
  const contracts = contractsFor(manifest, manifests);
  return createMiddleware<AppEnv>(async (c, next) => {
    c.set(
      'publicContracts',
      contracts({
        db: c.env.DB,
        audit: c.var.audit,
        // Read when the call is made: the Module's own check sets it after this runs.
        currentContext: () => c.get('authorization') as AuthorizationContext | undefined,
        now: () => c.var.now(),
        writing: {
          userId: c.var.account.userId,
          outboxOf: (moduleId) => outboxOf(c.env.DB, moduleId),
          subdistrictBoundaries: c.var.configuration.subdistrictBoundaries,
          newId: () => c.var.newId(),
        },
      }),
    );
    await next();
  });
}

/** One call of a contract: what it is recorded as, and the protected fields it reads. */
export interface ContractCall {
  action: string;
  fields: readonly ProtectedField[];
}

type ContextRefusal =
  | 'NO_AUTHORIZATION_CONTEXT'
  | 'CONTEXT_FOR_ANOTHER_MODULE'
  | 'CONTEXT_FROM_ANOTHER_REQUEST'
  | 'FIELDS_NOT_COVERED';

/** Why a context does not authorize this call, or undefined when it does. */
function refusalOf(
  request: ContractRequest,
  call: ContractCall,
  context: AuthorizationContext | undefined,
): ContextRefusal | undefined {
  const permissions = permissionsDeciding(context);
  // Only a context the central authorization service issued counts (BEH-062).
  if (context === undefined || permissions === undefined) return 'NO_AUTHORIZATION_CONTEXT';
  // Decided on the calling Module's declared permissions, not another's or made-up ones.
  if (permissions !== request.callerPermissions) return 'CONTEXT_FOR_ANOTHER_MODULE';
  // Issued for this request: a context kept from another user's request reaches nothing.
  if (context !== request.currentContext()) return 'CONTEXT_FROM_ANOTHER_REQUEST';
  // The whole call is refused, never trimmed to the fields that happen to be covered.
  if (call.fields.some((field) => !context.fields.includes(field))) return 'FIELDS_NOT_COVERED';
  return undefined;
}

/** Records under the calling Module that a call was refused, and why. */
export async function recordRefusal(
  request: ContractRequest,
  call: ContractCall,
  reason: string,
  targetReference?: string,
) {
  await request.audit.record({
    moduleId: request.callerModuleId,
    action: call.action,
    outcome: 'refused',
    targetReference,
    reason,
  });
}

/**
 * The context a contract call carries, once checked: issued by the central
 * authorization service for this request, on the calling Module's declared
 * permissions, covering every field the call reads. A refusal is recorded in
 * the Audit Log under the calling Module, then thrown.
 */
export async function checkedContext(
  request: ContractRequest,
  call: ContractCall,
  context: AuthorizationContext | undefined,
): Promise<AuthorizationContext> {
  const reason = refusalOf(request, call, context);
  if (context !== undefined && reason === undefined) return context;
  await recordRefusal(request, call, reason ?? 'NO_AUTHORIZATION_CONTEXT');
  throw new RecordedRefusal({
    code: 'FORBIDDEN',
    message: 'This call is not authorized',
    status: 403,
  });
}

/** Refuses, and records, a command for the reason its named operation gives (#114). */
export async function refuseCommand(
  request: ContractRequest,
  call: ContractCall,
  refusal: Refusal,
): Promise<never> {
  await recordRefusal(request, call, refusal.auditedAs ?? refusal.code, refusal.target);
  throw new RecordedRefusal(refusal);
}

/** Refuses, and records, a query outside the bounds the contract serves. */
export async function refuseQuery(request: ContractRequest, call: ContractCall): Promise<never> {
  await recordRefusal(request, call, 'INVALID_CONTRACT_QUERY');
  throw new RecordedRefusal({
    code: 'INVALID_CONTRACT_QUERY',
    message: 'This query is outside what the contract serves',
    status: 400,
  });
}
