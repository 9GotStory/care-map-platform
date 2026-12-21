import type { Condition } from '../condition';

/**
 * Retention Holds (GLOSSARY; ADR-0011; #25): a pause on Data Disposition for stated records. One
 * stays in force past its review date, until a person ends it. Managing them is outside V1.
 */

const NOT_ENDED = `NOT EXISTS (SELECT 1 FROM platform_retention_hold_end e WHERE e.hold_id = h.hold_id)`;

/** Whether a hold on any of the Module's records is in force. */
export const moduleUnderHold = (moduleId: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_retention_hold h WHERE h.module_id = ? AND ${NOT_ENDED})`,
  binds: [moduleId],
});

/**
 * Whether a hold in force may cover anything about the Person: one that names them, or one on
 * all of a Module's records, whether or not that Module holds anything about them.
 */
export const personUnderHold = (personId: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_retention_hold h
                 WHERE (h.person_id = ? OR h.person_id IS NULL) AND ${NOT_ENDED})`,
  binds: [personId],
});
