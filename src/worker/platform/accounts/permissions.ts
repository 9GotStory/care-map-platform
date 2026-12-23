import type { ModulePermissions } from '../authorization/authorization';

/** What account management asks the central service to allow (ADR-0009), by its audit action. */
export const ACCOUNT_ACTIONS = {
  list: 'account.list',
  read: 'account.read',
  readServiceUnits: 'account.service-units.read',
  create: 'account.create',
  changeAccess: 'account.access.change',
  changeStatus: 'account.status.change',
  linkIdentity: 'account.identity.link',
} as const;

/** Only a System Administrator manages accounts, their own included (ADR-0041). */
export const ACCOUNT_PERMISSIONS: ModulePermissions = {
  namespace: 'platform',
  actions: Object.values(ACCOUNT_ACTIONS),
  roleGrants: { system_administrator: Object.values(ACCOUNT_ACTIONS) },
};
