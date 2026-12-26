import { testAccountsSchema, type TestAccount } from '@shared/schemas/test-identity';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { hc } from 'hono/client';
import { sessionQueryOptions } from '@/features/session/queries';
import { parseApiError, parseApiResponse, type TestIdentityRoutes } from '@/lib/api';

// A client of its own, so that no trace of the Test Identity is in the one that is deployed.
const client = hc<TestIdentityRoutes>('/api')['test-identity'];

export const testAccountsQueryOptions = queryOptions({
  queryKey: ['test-identity', 'accounts'] as const,
  queryFn: async (): Promise<TestAccount[]> => {
    const response = await client.accounts.$get();
    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }
    return parseApiResponse(testAccountsSchema, await response.json());
  },
});

export function useTestSignIn() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (email: string) => {
      const response = await client['sign-in'].$post({ json: { email } });
      if (response.status === 403) {
        return { isRefused: true };
      }
      if (!response.ok) {
        throw new Error(await parseApiError(response));
      }
      return { isRefused: false };
    },
    onSuccess: ({ isRefused }) => {
      if (isRefused) {
        queryClient.setQueryData(sessionQueryOptions.queryKey, { status: 'refused' });
        return;
      }
      return queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey });
    },
  });
}
