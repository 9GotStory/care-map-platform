import type { UserAccountStatus } from '@shared/schemas/session';
import {
  userAccountsSchema,
  type NewUserAccount,
  type UserAccount,
  type UserAccountDetails,
} from '@shared/schemas/user-account';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { followRefusal, sessionQueryOptions } from '@/features/session/queries';
import { apiClient, assertOk, parseApiResponse } from '@/lib/api';

const client = apiClient.api['user-accounts'];

export const userAccountsQueryOptions = queryOptions({
  queryKey: ['user-accounts'] as const,
  // Each refusal is an entry of the Audit Log, so a list that was refused is not asked for twice.
  retry: false,
  queryFn: async ({ client: queryClient }): Promise<UserAccount[]> => {
    const response = await client.$get();
    try {
      await assertOk(response);
    } catch (error) {
      followRefusal(queryClient, error);
      throw error;
    }
    return parseApiResponse(userAccountsSchema, await response.json());
  },
});

function useAccountMutation<T>(mutationFn: (variables: T) => Promise<void>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onError: (error) => {
      followRefusal(queryClient, error);
    },
    onSuccess: async () => {
      // Who changed their own account may not be let in any more, or may not manage accounts: ask
      // that first, and the list only when they still may.
      await queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey });
      const session = queryClient.getQueryData(sessionQueryOptions.queryKey);
      if (session?.status === 'signed_in' && session.user.isSystemAdministrator) {
        await queryClient.invalidateQueries({ queryKey: userAccountsQueryOptions.queryKey });
      }
    },
  });
}

export function useAddUserAccount() {
  return useAccountMutation(async (account: NewUserAccount) => {
    await assertOk(await client.$post({ json: account }));
  });
}

export function useChangeUserAccount(id: number) {
  return useAccountMutation(async (details: UserAccountDetails) => {
    await assertOk(await client[':id'].$put({ param: { id: String(id) }, json: details }));
  });
}

export function useSetUserAccountStatus(id: number) {
  return useAccountMutation(async (status: UserAccountStatus) => {
    await assertOk(
      await client[':id'].status.$put({ param: { id: String(id) }, json: { status } }),
    );
  });
}
