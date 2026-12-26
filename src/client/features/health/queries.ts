import { healthStatusSchema, type HealthStatus } from '@shared/schemas/health';
import { queryOptions } from '@tanstack/react-query';
import { apiClient, assertOk, parseApiResponse } from '@/lib/api';

export const healthQueryOptions = queryOptions({
  queryKey: ['health'] as const,
  queryFn: async (): Promise<HealthStatus> => {
    const response = await apiClient.api.health.$get();
    await assertOk(response);
    return parseApiResponse(healthStatusSchema, await response.json());
  },
});
