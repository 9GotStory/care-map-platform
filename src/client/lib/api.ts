import type { ApiErrorResponse } from '@shared/schemas/api-error';
import { hc } from 'hono/client';
import type { z } from 'zod';
import type { AppType } from '../../worker/app';

export type { TestIdentityRoutes } from '../../worker/test-identity';

export const apiClient = hc<AppType>('/');

interface ErrorLikeResponse {
  status: number;
  json(): Promise<unknown>;
}

async function parseApiError(response: ErrorLikeResponse): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorResponse>;
    if (data.error?.message) {
      return data.error.message;
    }
  } catch {
    // Fall back to the HTTP status when the response is not JSON.
  }

  return `คำขอไม่สำเร็จ (รหัส ${response.status})`;
}

export async function assertOk(response: ErrorLikeResponse & { ok: boolean }): Promise<void> {
  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
}

// The Hono RPC types describe what the Worker should send; this checks what actually arrived.
export function parseApiResponse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error('เซิร์ฟเวอร์ส่งข้อมูลที่อ่านไม่ได้', { cause: result.error });
  }
  return result.data;
}
