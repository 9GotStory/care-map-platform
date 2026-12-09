import type { CreateItemInput, Item } from '@shared/schemas/item';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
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

export const itemsQueryOptions = queryOptions({
  queryKey: ['items'] as const,
  queryFn: async (): Promise<Item[]> => {
    const response = await apiClient.api.items.$get();
    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }
    const data = await response.json();
    return data.items;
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

      const data = await response.json();
      return data.item;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: itemsQueryOptions.queryKey });
    },
  });
}
