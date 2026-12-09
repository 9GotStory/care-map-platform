import type { SignedInAccount } from '../accounts/account-repository';
import type { AuditLog } from '../audit/audit-log';
import type { PlatformConfiguration } from '../configuration';

export interface AppEnv {
  Bindings: Cloudflare.Env;
  Variables: {
    configuration: PlatformConfiguration;
    account: SignedInAccount;
    audit: AuditLog;
    now: () => number;
    newId: () => string;
  };
}

export function errorBody(code: string, message: string, extra: Record<string, unknown> = {}) {
  return { error: { code, message, ...extra } };
}
