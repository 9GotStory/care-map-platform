import { serviceUnitsSchema, type ServiceUnit } from '@shared/schemas/service-unit';
import { queryOptions } from '@tanstack/react-query';
import { assertAllowed } from '@/features/session/queries';
import { apiClient, parseApiResponse } from '@/lib/api';

export const serviceUnitsQueryOptions = queryOptions({
  queryKey: ['service-units'] as const,
  queryFn: async ({ client: queryClient }): Promise<ServiceUnit[]> => {
    const response = await apiClient.api['service-units'].$get();
    await assertAllowed(queryClient, response);
    const units = parseApiResponse(serviceUnitsSchema, await response.json());
    return units.toSorted((a, b) => a.name.localeCompare(b.name, 'th'));
  },
});
