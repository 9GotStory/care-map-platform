import { queryOptions } from '@tanstack/react-query';
import { apiClient, parseApiError } from '@/lib/api';

export interface HealthStatus {
  status: 'ok';
  environment: string;
  database: 'connected';
}

export const healthQueryOptions = queryOptions({
  queryKey: ['health'] as const,
  queryFn: async (): Promise<HealthStatus> => {
    const response = await apiClient.api.health.$get();
    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }
    return response.json();
  },
});
