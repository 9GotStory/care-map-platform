import { queryOptions } from '@tanstack/react-query';
import type { RoleAssignment } from '@/features/session/queries';
import { apiClient } from '@/lib/api';
import type { PermissionSet } from './labels';

export interface AccountSummary {
  userId: string;
  displayName: string;
  status: 'approved' | 'suspended';
  roles: RoleAssignment[];
  permissionSets: string[];
  lastSignInAt: string | null;
}

export interface AccountDetail extends AccountSummary {
  identities: { issuer: string; signInReference: string }[];
}

export interface Access {
  roles: RoleAssignment[];
  permissionSets: PermissionSet[];
}

/** The server's refusal or failure code, so the screen can say what happened. */
export class AccountRequestError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

async function unwrap<T>(response: { ok: boolean; json(): Promise<unknown> }): Promise<T> {
  if (response.ok) return (await response.json()) as T;
  const body = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
  throw new AccountRequestError(body.error?.code);
}

// Every read is audited on the server, so reads are not repeated behind the user's back.
export const accountsQueryOptions = queryOptions({
  queryKey: ['accounts'] as const,
  staleTime: Infinity,
  retry: false,
  queryFn: async () => unwrap<{ accounts: AccountSummary[] }>(await apiClient.api.accounts.$get()),
});

export function accountQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ['accounts', userId] as const,
    staleTime: Infinity,
    retry: false,
    queryFn: async () =>
      unwrap<{ account: AccountDetail }>(
        await apiClient.api.accounts[':userId'].$get({ param: { userId } }),
      ),
  });
}

export interface NewAccount extends Access {
  signInReference: string;
  email: string;
  displayName: string;
  reason: string;
}

export async function createAccount(input: NewAccount) {
  return unwrap<{ userId: string }>(await apiClient.api.accounts.$post({ json: input }));
}

export async function changeAccess(userId: string, input: Access & { reason: string }) {
  return unwrap<{ ok: true }>(
    await apiClient.api.accounts[':userId'].access.$put({ param: { userId }, json: input }),
  );
}

export async function changeStatus(
  userId: string,
  input: { status: 'approved' | 'suspended'; reason: string },
) {
  return unwrap<{ ok: true }>(
    await apiClient.api.accounts[':userId'].status.$put({ param: { userId }, json: input }),
  );
}

export async function linkIdentity(
  userId: string,
  input: { signInReference: string; email: string; reason: string },
) {
  return unwrap<{ ok: true }>(
    await apiClient.api.accounts[':userId'].identities.$post({ param: { userId }, json: input }),
  );
}
