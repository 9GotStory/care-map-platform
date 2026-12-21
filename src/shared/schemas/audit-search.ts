import { z } from 'zod';

/** The Audit Viewer shows this many entries per page. */
export const PAGE_SIZE = 50;

export const AUDIT_OUTCOMES = ['granted', 'refused', 'failed'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/** Until OI-37, a list read records the list, its filters and the result count. */
export const listReadDetailsSchema = z.object({
  list: z.string(),
  filters: z.record(z.string(), z.union([z.string(), z.number()])),
  resultCount: z.number(),
  /** How many people's homes the map beside the list placed (#32): more than the page names. */
  mappedCount: z.number().optional(),
});
export type ListReadDetails = z.infer<typeof listReadDetailsSchema>;

/** A closed list of filters; they travel in the body, since a target reference may identify a Person. */
export const auditFiltersSchema = z
  .object({
    actorId: z.string().trim().min(1).max(100).optional(),
    action: z.string().trim().min(1).max(100).optional(),
    outcome: z.enum(AUDIT_OUTCOMES).optional(),
    moduleId: z.string().trim().min(1).max(50).optional(),
    targetReference: z.string().trim().min(1).max(200).optional(),
    /** Inclusive dates, YYYY-MM-DD. */
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .strict();
export type AuditFilters = z.infer<typeof auditFiltersSchema>;

export const auditSearchSchema = z.object({
  filters: auditFiltersSchema.default({}),
  page: z.number().int().min(1).max(10_000).default(1),
});

export type AuditSearch = z.infer<typeof auditSearchSchema>;
