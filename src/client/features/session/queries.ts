import { queryOptions } from '@tanstack/react-query';
import { apiClient, parseApiError } from '@/lib/api';

export type RoleAssignment =
  | { role: 'service_unit_staff'; serviceUnitId: string }
  | { role: 'district_health_office_staff' | 'system_administrator' };

export type Session =
  | {
      kind: 'signed-in';
      userId: string;
      displayName: string;
      roles: RoleAssignment[];
      permissionSets: string[];
      syntheticDataLabel: boolean;
    }
  | { kind: 'not-approved'; signInReference: string; syntheticDataLabel: boolean }
  | { kind: 'session-expired' };

interface MeErrorBody {
  error?: { code?: string; signInReference?: string };
  syntheticDataLabel?: boolean;
}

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
    const body = (await response
      .clone()
      .json()
      .catch(() => ({}))) as MeErrorBody;
    if (body.error?.code === 'NOT_APPROVED' && body.error.signInReference) {
      return {
        kind: 'not-approved',
        signInReference: body.error.signInReference,
        syntheticDataLabel: body.syntheticDataLabel !== false,
      };
    }
    if (body.error?.code === 'SESSION_EXPIRED') return { kind: 'session-expired' };
    throw new Error(await parseApiError(response));
  },
});
