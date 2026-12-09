import type { ApiErrorResponse } from '@shared/schemas/api-error';
import { hc } from 'hono/client';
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
