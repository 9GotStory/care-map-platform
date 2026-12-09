import { queryOptions } from '@tanstack/react-query';
import type { PermissionSet, RoleAssignment } from '@shared/schemas/access';
import { notApprovedDetailsSchema } from '@shared/schemas/api-error';
import { apiClient, apiError, parseApiError } from '@/lib/api';

export type Session =
  | {
      kind: 'signed-in';
      userId: string;
      displayName: string;
      roles: RoleAssignment[];
      permissionSets: PermissionSet[];
      syntheticDataLabel: boolean;
    }
  | { kind: 'not-approved'; signInReference: string; syntheticDataLabel: boolean }
  | { kind: 'session-expired' };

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
    const error = await apiError(response.clone());
    if (error?.code === 'NOT_APPROVED') {
      const details = notApprovedDetailsSchema.safeParse(error.details);
      if (details.success) return { kind: 'not-approved', ...details.data };
    }
    if (error?.code === 'SESSION_EXPIRED') return { kind: 'session-expired' };
    throw new Error(await parseApiError(response));
  },
});
