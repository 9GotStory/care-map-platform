import { userSchema, type User } from '@shared/schemas/session';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, assertOk, parseApiResponse } from '@/lib/api';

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
