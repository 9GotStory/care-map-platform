import type { ModuleConfirmation } from '@shared/schemas/data-disposition';
import type { Condition } from '../../../platform/condition';
import { carriedOutByAll, lifecycleProgress } from '../../../platform/lifecycle/progress';
import type { ScheduledJobContext } from '../../../platform/modules/scheduled-jobs';
import { personUnderHold } from '../../../platform/retention/retention-holds';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { registryAction } from '../people/person-operation';
import { COMPLETE_DISPOSITION_AUDIT_ACTION } from '../permissions';
import { recordStatement, underwayPeople, type UnderwayPerson } from './disposition-repository';
import { hasStarted } from './disposition-started';
import { deleteHeldStatements, heldCounts, heldRecords } from './held-records';

const COMPLETE = registryAction(COMPLETE_DISPOSITION_AUDIT_ACTION);

/** A Person is disposed of once, so the version of the event that starts it is always this. */
const ONLY_VERSION = 1;

/** Whether this holds of the disposition `s` now. */
const holds = async (db: D1Database, { dispositionId }: UnderwayPerson, condition: Condition) =>
  (await db
    .prepare(
      `SELECT (${condition.sql}) AS holds FROM registry_disposition_approval s
        WHERE s.disposition_id = ?`,
    )
    .bind(...condition.binds, dispositionId)
    .first<number>('holds')) === 1;

/** A Retention Hold was placed since the disposition started: it waits until the hold is ended. */
class UnderRetentionHold extends Error {
  readonly code = 'UNDER_RETENTION_HOLD';
}

/**
 * Whether a started disposition still stands, asked before each Module disposes of its data. It
 * always does; a hold placed meanwhile puts it off, as a failed attempt the review can see.
 */
export async function dispositionStands(db: D1Database, personId: string): Promise<boolean> {
  const { sql, binds } = personUnderHold(personId);
  const held = await db
    .prepare(`SELECT (${sql}) AS held`)
    .bind(...binds)
    .first<number>('held');
  if (held !== 0) throw new UnderRetentionHold();
  return hasStarted(db, personId);
}

/** Something changed between looking and saving: the next run looks again. */
const NOT_READY: ExpectedRefusal = {
  matches: /NOT NULL constraint failed: registry_disposition_record\.disposition_id/,
  code: 'NOT_VERIFIED',
  message: 'The Data Disposition is not verified in every Module',
};

/**
 * The registry's own final step (ADR-0014): once every Module confirmed, and none is found to
 * hold anything about the Person still, their Disposition Record is written and everything the
 * registry holds about them is deleted, together or not at all. Anyone it cannot finish yet
 * waits for the next run.
 */
export async function finishDispositions(context: ScheduledJobContext): Promise<void> {
  const { db, now, audit, personData } = context;
  const failures: unknown[] = [];
  for (const person of await underwayPeople(db)) {
    const { personId } = person;
    const confirmed = carriedOutByAll('data-disposition', 's.person_id', ONLY_VERSION);
    const held = [personData.heldByAny(personId), personUnderHold(personId)];
    const ready: Condition = {
      sql: `(${confirmed.sql}) AND NOT (${held.map(({ sql }) => `(${sql})`).join(' OR ')})`,
      binds: [...confirmed.binds, ...held.flatMap(({ binds }) => binds)],
    };
    if (!(await holds(db, person, ready))) continue;
    const progress = await lifecycleProgress(db, 'data-disposition', {
      personId,
      aggregateVersion: ONLY_VERSION,
    });
    try {
      await commitChange(db, {
        changes: [
          recordStatement(db, person, ready, {
            disposed: heldRecords(await heldCounts(db, personId)),
            modules: progress.flatMap(({ moduleId, settledAt }): ModuleConfirmation[] =>
              settledAt === null ? [] : [{ moduleId, confirmedAt: settledAt }],
            ),
            at: new Date(now()).toISOString(),
          }),
          ...deleteHeldStatements(db, personId),
        ],
        audit,
        entry: { ...COMPLETE, outcome: 'granted', targetReference: personId },
        refusals: [NOT_READY],
      });
    } catch (error) {
      // One that fails, already recorded as such, does not keep the others from finishing.
      failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some dispositions did not finish');
}
