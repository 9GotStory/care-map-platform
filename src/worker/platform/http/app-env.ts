import type { JSONValue } from 'hono/utils/types';
import type { SignedInAccount } from '../accounts/account-repository';
import type { AuditLog } from '../audit/audit-log';
import type { PlatformConfiguration } from '../configuration';
import type { Outbox } from '../outbox/outbox';

export interface AppEnv {
  Bindings: Cloudflare.Env;
  Variables: {
    configuration: PlatformConfiguration;
    account: SignedInAccount;
    audit: AuditLog;
    outbox: Outbox;
    now: () => number;
    newId: () => string;
  };
}

/** The uniform error envelope: anything more than the code and message goes in details. */
export function errorBody(code: string, message: string, details?: JSONValue) {
  return { error: { code, message, ...(details === undefined ? {} : { details }) } };
}
