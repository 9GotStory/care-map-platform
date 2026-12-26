import { serviceUnitsSchema, type ServiceUnit } from '@shared/schemas/service-unit';
import { queryOptions } from '@tanstack/react-query';
import { followRefusal } from '@/features/session/queries';
import { apiClient, assertOk, parseApiResponse } from '@/lib/api';

export const serviceUnitsQueryOptions = queryOptions({
  queryKey: ['service-units'] as const,
  queryFn: async ({ client: queryClient }): Promise<ServiceUnit[]> => {
    const response = await apiClient.api['service-units'].$get();
    try {
      await assertOk(response);
    } catch (error) {
      followRefusal(queryClient, error);
      throw error;
    }
    const units = parseApiResponse(serviceUnitsSchema, await response.json());
    return units.toSorted((a, b) => a.name.localeCompare(b.name, 'th'));
  },
});
