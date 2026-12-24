import type { JSONValue } from 'hono/utils/types';
import type { ErrorCode } from '@shared/schemas/error-code';
import type { SignedInAccount } from '../accounts/account-repository';
import type { AuditLog } from '../audit/audit-log';
import type { AuthorizationContext, OrganizationScope } from '../authorization/authorization';
import type { BoundedGrants } from '../authorization/bounded-grants';
import type { PlatformConfiguration } from '../configuration';
import type { Handles } from '../handles/handles';
import type { PersonHoldings } from '../lifecycle/person-holdings';
import type { PublicContracts } from '../modules/public-contract';
import type { Outbox } from '../outbox/outbox';

export interface AppEnv {
  Bindings: Cloudflare.Env;
  Variables: {
    configuration: PlatformConfiguration;
    account: SignedInAccount;
    audit: AuditLog;
    /** Set for a Module's routes: its own outbox, which takes the events its manifest declares. */
    outbox: Outbox;
    /** Session-bound handles for this sign-in session (#12). */
    handles: Handles;
    /** Set only by requirePermission: whose Persons this request may reach. */
    organizationScope: OrganizationScope;
    /**
     * Set only by requirePermission, and by account management's own check, whose context reaches
     * no Person (#97): the decision a Public Contract call carries (ADR-0009).
     */
    authorization: AuthorizationContext;
    /** Set for a Module's routes: the Public Contracts of the Modules it depends on. */
    publicContracts: PublicContracts;
    /** Set for a Module's routes: the bounded grants it gives for its own events (#115). */
    boundedGrants: BoundedGrants;
    /** What each registered Module is called, by its ID, so no Module has to know another's name. */
    moduleNames: ReadonlyMap<string, string>;
    /** What the registered Modules hold about a Person, for disposing of it (#25). */
    personHoldings: PersonHoldings;
    now: () => number;
    newId: () => string;
    /** What ties this request's answer to what the logs hold of it; also sent as `X-Correlation-Id`. */
    correlationId: string;
  };
}

/** The uniform error envelope: anything more than the code and message goes in details. */
export function errorBody(code: ErrorCode, message: string, details?: JSONValue) {
  return { error: { code, message, ...(details === undefined ? {} : { details }) } };
}
