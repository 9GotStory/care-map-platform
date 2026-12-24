import { queryOptions } from '@tanstack/react-query';
import type { HeldPermissionSet, RoleAssignment } from '@shared/schemas/access';
import type { DistrictHealthOffice } from '@shared/schemas/district-health-office';
import { loadFailureDetailsSchema } from '@shared/schemas/api-error';
import type { ModuleId } from '@shared/schemas/modules';
import { apiClient, apiError, parseApiError, sessionEndOf, type SessionEnd } from '@/lib/api';

export type Session =
  | {
      kind: 'signed-in';
      userId: string;
      displayName: string;
      roles: RoleAssignment[];
      permissionSets: HeldPermissionSet[];
      syntheticDataLabel: boolean;
      districtHealthOffice: DistrictHealthOffice;
      /** The Modules whose contributions the shell may show. */
      activatedModules: ModuleId[];
    }
  | SessionEnd;

/** The account could not be loaded. An unexpected error names the office to contact; no other failure does. */
export class SessionLoadError extends Error {
  constructor(
    message: string,
    readonly districtHealthOffice: DistrictHealthOffice | undefined,
  ) {
    super(message);
  }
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
        districtHealthOffice: body.districtHealthOffice,
        activatedModules: body.activatedModules,
      };
    }
    const error = await apiError(response.clone());
    const end = sessionEndOf(error);
    if (end) return end;
    throw new SessionLoadError(
      await parseApiError(response),
      loadFailureDetailsSchema.safeParse(error?.details).data?.districtHealthOffice,
    );
  },
});

/** The label is shown unless the deployment has explicitly turned it off (ADR-0039). */
export const showsSyntheticDataLabel = (session: Session | undefined) =>
  !(session && session.kind !== 'session-expired' && session.syntheticDataLabel === false);
