import { queryOptions } from '@tanstack/react-query';
import type { PermissionSet, RoleAssignment } from '@shared/schemas/access';
import { apiClient, apiError, parseApiError, sessionEndOf, type SessionEnd } from '@/lib/api';

export type Session =
  | {
      kind: 'signed-in';
      userId: string;
      displayName: string;
      roles: RoleAssignment[];
      permissionSets: PermissionSet[];
      syntheticDataLabel: boolean;
    }
  | SessionEnd;

export const sessionQueryOptions = queryOptions({
  queryKey: ['session'] as const,
  queryFn: async (): Promise<Session> => {
    const response = await apiClient.api.me.$get();
    if (response.ok) {
      const body = await response.json();
      return {
        kind: 'signed-in',
        userId: body.user.userId,
        displayName: body.user.displayName,
        roles: body.roles,
        permissionSets: body.permissionSets,
        syntheticDataLabel: body.syntheticDataLabel,
      };
    }
    const end = sessionEndOf(await apiError(response.clone()));
    if (end) return end;
    throw new Error(await parseApiError(response));
  },
});
