import { zValidator } from '@hono/zod-validator';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

/** Reads the JSON body by a schema of `src/shared/schemas/`, or answers 400 in the error envelope. */
export function validJson<T extends z.ZodType>(schema: T) {
  return zValidator('json', schema, (result) => {
    if (!result.success) {
      throw new HTTPException(400);
    }
  });
}
