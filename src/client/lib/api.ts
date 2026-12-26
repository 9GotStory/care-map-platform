import type { ApiErrorResponse } from '@shared/schemas/item';
import { hc } from 'hono/client';
import type { z } from 'zod';
import type { AppType } from '../../worker/app';

export const apiClient = hc<AppType>('/');

interface ErrorLikeResponse {
  status: number;
  statusText: string;
  json(): Promise<unknown>;
}

export async function parseApiError(response: ErrorLikeResponse): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorResponse>;
    if (data.error?.message) {
      return data.error.message;
    }
  } catch {
    // Fall back to HTTP status text when response is not JSON.
  }

  return response.statusText || `Request failed with status ${response.status}`;
}

// The Hono RPC types describe what the Worker should send; this checks what actually arrived.
export function parseApiResponse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error('The server returned an unexpected response', { cause: result.error });
  }
  return result.data;
}
