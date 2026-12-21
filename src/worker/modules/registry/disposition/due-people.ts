import type { DueUnder, RetentionTrigger } from '@shared/schemas/data-disposition';
import type { Condition } from '../../../platform/condition';
import {
  dateAfter,
  startOfDay,
  thaiDateOf,
  todayInThailand,
} from '../../../platform/thai-calendar';
import { CURRENT_FACTS } from '../people/person-repository';
import type { DataRetentionPolicy } from './retention-policy';

/** How many Persons the list of those due holds at most, the longest due first. */
const DUE_LIMIT = 200;

/** A Person whose retention period has ended, and the policy that says so. */
export interface DuePerson extends DueUnder {
  personId: string;
  fullName: string;
  method: DataRetentionPolicy['method'];
}

/** Whether a trigger has happened to the Person of CURRENT_FACTS, and since when. */
const TRIGGERED: Record<RetentionTrigger, { sql: string; since: string }> = {
  death_confirmed: { sql: "v.status = 'deceased'", since: 'v.effective_from' },
  moved_out: { sql: "r.status = 'moved_out'", since: 'r.effective_from' },
  inactive: { sql: "r.status = 'inactive'", since: 'r.effective_from' },
  registered_in_error: { sql: "r.status = 'registered_in_error'", since: 'r.effective_from' },
};

/**
 * Whether the Person is due: a policy applies to them, and the period of every one that does
 * has ended, so that whichever keeps them longest decides.
 */
function dueUnder(policies: readonly DataRetentionPolicy[], now: number): Condition {
  const today = todayInThailand(now);
  const applies = policies.map(({ trigger }) => TRIGGERED[trigger].sql);
  return {
    sql: `(${applies.join(' OR ')}) AND ${policies
      .map(({ trigger }) => `NOT (${TRIGGERED[trigger].sql} AND ${TRIGGERED[trigger].since} >= ?)`)
      .join(' AND ')}`,
    binds: policies.map(({ keepForDays }) => startOfDay(dateAfter(today, 1 - keepForDays))),
  };
}

/** The Persons due now under these policies, or the one named, if they are. */
export async function duePeople(
  db: D1Database,
  policies: readonly DataRetentionPolicy[],
  now: number,
  personId?: string,
): Promise<DuePerson[]> {
  // Without a policy there is no period to end (OI-12).
  if (policies.length === 0) return [];
  const due = dueUnder(policies, now);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, i.full_name AS fullName,
              json_array(${policies
                .map(
                  ({ trigger }) =>
                    `CASE WHEN ${TRIGGERED[trigger].sql} THEN ${TRIGGERED[trigger].since} END`,
                )
                .join(', ')}) AS sinceJson
         FROM registry_person p ${CURRENT_FACTS}
        WHERE ${due.sql}
          AND NOT EXISTS (SELECT 1 FROM registry_disposition_approval started
                           WHERE started.person_id = p.person_id)
          ${personId === undefined ? '' : 'AND p.person_id = ?'}
        ORDER BY MIN(r.effective_from, v.effective_from), p.person_id
        LIMIT ?`,
    )
    .bind(...due.binds, ...(personId === undefined ? [] : [personId]), DUE_LIMIT)
    .all<{ personId: string; fullName: string; sinceJson: string }>();
  return results.map(({ sinceJson, ...person }) => {
    const since = JSON.parse(sinceJson) as (string | null)[];
    const [last] = policies
      .flatMap(({ policyId, version, trigger, keepForDays, method }, index) => {
        const from = since[index];
        if (!from) return [];
        const day = thaiDateOf(from);
        const dueOn = dateAfter(day, keepForDays);
        return [{ policy: { policyId, version }, trigger, since: day, dueOn, method }];
      })
      .sort((one, other) => other.dueOn.localeCompare(one.dueOn));
    if (!last) throw new Error('A Person is due under no policy');
    return { ...person, ...last };
  });
}
