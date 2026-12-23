import { queryOptions } from '@tanstack/react-query';
import type {
  ChangeAccess,
  ChangeStatus,
  CreateAccount,
  LinkIdentity,
} from '@shared/schemas/accounts';
import type { InferResponseType } from 'hono/client';
import { apiClient, okBody } from '@/lib/api';

export type AccountSummary = InferResponseType<
  typeof apiClient.api.accounts.$get,
  200
>['accounts'][number];
export type AccountDetail = InferResponseType<
  (typeof apiClient.api.accounts)[':userId']['$get'],
  200
>['account'];

/** A role an account holds, with what registry master data says of the unit it names (#97). */
export type ShownRole = AccountSummary['roles'][number];

/** The server's refusal or failure code, so the screen can say what happened. */
export class AccountRequestError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

const unwrapAccountResponse = <R extends { ok: boolean; status: number; json(): Promise<unknown> }>(
  response: R,
) => okBody(response, (code) => new AccountRequestError(code));

// Every read is audited on the server, so reads are not repeated behind the user's back.
export const accountsQueryOptions = queryOptions({
  queryKey: ['accounts'] as const,
  staleTime: Infinity,
  retry: false,
  queryFn: async () => unwrapAccountResponse(await apiClient.api.accounts.$get()),
});

export function accountQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ['accounts', userId] as const,
    staleTime: Infinity,
    retry: false,
    queryFn: async () =>
      unwrapAccountResponse(await apiClient.api.accounts[':userId'].$get({ param: { userId } })),
  });
}

/**
 * The Service Units a role may name; null while the registry is not Activated. Read afresh
 * each time the field is shown, so that a unit just added to master data is there.
 */
export const serviceUnitsQueryOptions = queryOptions({
  queryKey: ['account-service-units'] as const,
  staleTime: 0,
  retry: false,
  queryFn: async () => unwrapAccountResponse(await apiClient.api.accounts['service-units'].$get()),
});

export async function createAccount(input: CreateAccount) {
  return unwrapAccountResponse(await apiClient.api.accounts.$post({ json: input }));
}

export async function changeAccess(userId: string, input: ChangeAccess) {
  return unwrapAccountResponse(
    await apiClient.api.accounts[':userId'].access.$put({ param: { userId }, json: input }),
  );
}

export async function changeStatus(userId: string, input: ChangeStatus) {
  return unwrapAccountResponse(
    await apiClient.api.accounts[':userId'].status.$put({ param: { userId }, json: input }),
  );
}

export async function linkIdentity(userId: string, input: LinkIdentity) {
  return unwrapAccountResponse(
    await apiClient.api.accounts[':userId'].identities.$post({ param: { userId }, json: input }),
  );
}
