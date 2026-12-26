import { z } from 'zod';

export const itemSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(120),
  createdAt: z.string(),
});

export type Item = z.infer<typeof itemSchema>;

export const listItemsResponseSchema = z.object({ items: z.array(itemSchema) });
export const createItemResponseSchema = z.object({ item: itemSchema });

export const createItemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(120, 'Title must be 120 characters or fewer')
    // SQLite's length() stops at a NUL, so the items table CHECK rejects or mis-measures these.
    .refine((title) => !title.includes('\u0000'), 'Title must not contain null characters'),
});

export type CreateItemInput = z.infer<typeof createItemSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;
