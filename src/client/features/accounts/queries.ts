import { queryOptions } from '@tanstack/react-query';
import type { Access } from '@shared/schemas/access';
import type {
  ChangeAccess,
  ChangeStatus,
  CreateAccount,
  LinkIdentity,
} from '@shared/schemas/accounts';
import type { InferResponseType } from 'hono/client';
import { apiClient, okBody } from '@/lib/api';

export type { Access };
export type AccountSummary = InferResponseType<
  typeof apiClient.api.accounts.$get,
  200
>['accounts'][number];
export type AccountDetail = InferResponseType<
  (typeof apiClient.api.accounts)[':userId']['$get'],
  200
>['account'];

/** The server's refusal or failure code, so the screen can say what happened. */
export class AccountRequestError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

const fromAccounts = <R extends { ok: boolean; json(): Promise<unknown> }>(response: R) =>
  okBody(response, (code) => new AccountRequestError(code));

// Every read is audited on the server, so reads are not repeated behind the user's back.
export const accountsQueryOptions = queryOptions({
  queryKey: ['accounts'] as const,
  staleTime: Infinity,
  retry: false,
  queryFn: async () => fromAccounts(await apiClient.api.accounts.$get()),
});

export function accountQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ['accounts', userId] as const,
    staleTime: Infinity,
    retry: false,
    queryFn: async () =>
      fromAccounts(await apiClient.api.accounts[':userId'].$get({ param: { userId } })),
  });
}

export async function createAccount(input: CreateAccount) {
  return fromAccounts(await apiClient.api.accounts.$post({ json: input }));
}

export async function changeAccess(userId: string, input: ChangeAccess) {
  return fromAccounts(
    await apiClient.api.accounts[':userId'].access.$put({ param: { userId }, json: input }),
  );
}

export async function changeStatus(userId: string, input: ChangeStatus) {
  return fromAccounts(
    await apiClient.api.accounts[':userId'].status.$put({ param: { userId }, json: input }),
  );
}

export async function linkIdentity(userId: string, input: LinkIdentity) {
  return fromAccounts(
    await apiClient.api.accounts[':userId'].identities.$post({ param: { userId }, json: input }),
  );
}
