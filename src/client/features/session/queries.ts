import { userSchema, type User } from '@shared/schemas/session';
import { queryOptions, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiError, apiClient, assertOk, parseApiResponse } from '@/lib/api';

export type Session =
  { status: 'signed_in'; user: User } | { status: 'signed_out' } | { status: 'refused' };

export const sessionQueryOptions = queryOptions({
  queryKey: ['session'] as const,
  // A refusal has ended the sign-in, so asking again would wipe it off the screen unread.
  staleTime: ({ state }) => (state.data?.status === 'refused' ? Infinity : 0),
  queryFn: async (): Promise<Session> => {
    const response = await apiClient.api.session.$get();
    // Being refused is an answer to who is signed in, not a failure to find out.
    if (response.status === 401) {
      return { status: 'signed_out' };
    }
    if (response.status === 403) {
      return { status: 'refused' };
    }
    await assertOk(response);
    return { status: 'signed_in', user: parseApiResponse(userSchema, await response.json()) };
  },
});

/** Brings the page in line with a refusal: the account may have been closed, or changed, meanwhile. */
export function followRefusal(queryClient: QueryClient, error: unknown): void {
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === 'NO_USABLE_ACCOUNT') {
    // The refusal has ended the sign-in, so asking who is signed in would not tell why.
    queryClient.setQueryData(sessionQueryOptions.queryKey, { status: 'refused' });
  } else if (code === 'NOT_SIGNED_IN' || code === 'NOT_SYSTEM_ADMINISTRATOR') {
    void queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey });
  }
}

/** Throws what the server refused, once the page follows it. */
export async function assertAllowed(
  queryClient: QueryClient,
  response: Parameters<typeof assertOk>[0],
): Promise<void> {
  try {
    await assertOk(response);
  } catch (error) {
    followRefusal(queryClient, error);
    throw error;
  }
}

export function useSignOut() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const response = await apiClient.api.session.$delete();
      await assertOk(response);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey }),
  });
}
