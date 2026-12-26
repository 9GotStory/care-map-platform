import { healthStatusSchema, type HealthStatus } from '@shared/schemas/health';
import {
  createItemResponseSchema,
  listItemsResponseSchema,
  type CreateItemInput,
  type Item,
} from '@shared/schemas/item';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, parseApiError, parseApiResponse } from '@/lib/api';

export const healthQueryOptions = queryOptions({
  queryKey: ['health'] as const,
  queryFn: async (): Promise<HealthStatus> => {
    const response = await apiClient.api.health.$get();
    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }
    return parseApiResponse(healthStatusSchema, await response.json());
  },
});

export const itemsQueryOptions = queryOptions({
  queryKey: ['items'] as const,
  queryFn: async (): Promise<Item[]> => {
    const response = await apiClient.api.items.$get();
    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }
    return parseApiResponse(listItemsResponseSchema, await response.json()).items;
  },
});

export function useCreateItemMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateItemInput): Promise<Item> => {
      const response = await apiClient.api.items.$post({
        json: input,
      });

      if (!response.ok) {
        throw new Error(await parseApiError(response));
      }

      return parseApiResponse(createItemResponseSchema, await response.json()).item;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: itemsQueryOptions.queryKey });
    },
  });
}
