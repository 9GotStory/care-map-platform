import { apiErrorSchema } from '@shared/schemas/api-error';
import { hc } from 'hono/client';
import type { z } from 'zod';
import type { AppType } from '../../worker/app';

export type { TestIdentityRoutes } from '../../worker/test-identity';

export const apiClient = hc<AppType>('/');

interface ErrorLikeResponse {
  status: number;
  json(): Promise<unknown>;
}

/** What the Worker answered in its error envelope, with the code a screen can act on. */
export class ApiError extends Error {
  readonly code: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function parseApiError(response: ErrorLikeResponse): Promise<ApiError> {
  try {
    const { error } = apiErrorSchema.parse(await response.json());
    return new ApiError(error.message, error.code);
  } catch {
    // Fall back to the HTTP status when the response is not the envelope.
    return new ApiError(`คำขอไม่สำเร็จ (รหัส ${response.status})`);
  }
}

export async function assertOk(response: ErrorLikeResponse & { ok: boolean }): Promise<void> {
  if (!response.ok) {
    throw await parseApiError(response);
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
