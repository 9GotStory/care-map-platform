import type { ExpectedRefusal } from '../../../platform/transactions';
import {
  endMembershipStatement,
  endResidenceStatement,
  endResponsibilityStatement,
  endSupportingUnitStatement,
  type FactEnd,
  type FactsInEffect,
} from './facts-in-effect';
import { latest, residenceInEffect, type RecordedRow } from './person-repository';

/**
 * Ends everything in effect for a Person (BEH-015) on the day of the death, though never before
 * each began, and refuses the change it is part of when anything else is in effect by then.
 * `deathVersion` is the Vital Status version that confirms the death.
 */
export function endFactsStatements(
  db: D1Database,
  personId: string,
  facts: FactsInEffect,
  { diedOn, ...death }: RecordedRow & { diedOn: string; now: number; deathVersion: number },
): D1PreparedStatement[] {
  const end: FactEnd = { ...death, endedOn: diedOn };
  return [
    ...facts.memberships.map((held) => endMembershipStatement(db, personId, held, end)),
    ...(facts.residence === null
      ? []
      : [endResidenceStatement(db, personId, facts.residence, end)]),
    ...(facts.responsibility === null
      ? []
      : [
          endResponsibilityStatement(db, personId, facts.responsibility, end, {
            source: 'death_confirmation',
            reason: null,
          }),
        ]),
    ...facts.supporting.map((unit) => endSupportingUnitStatement(db, unit, end)),
    nothingElseInEffect(db, personId),
  ];
}

/**
 * Refuses the change it is part of when anything of the kind is still in effect by then: it writes
 * nothing otherwise. The row it would write lacks what every Vital Status has, so the
 * database refuses it.
 */
const nothingElseInEffect = (db: D1Database, personId: string) =>
  db
    .prepare(
      `INSERT INTO registry_vital_status_version (person_id, version, status, effective_from,
         recorded_at, recorded_by, source)
       SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL
        WHERE EXISTS (SELECT 1 FROM registry_residence_version res
                       WHERE res.person_id = ?1 AND ${residenceInEffect('res')})
           OR EXISTS (SELECT 1 FROM registry_care_responsibility_version c
                       WHERE c.person_id = ?1 AND c.primary_service_unit_id IS NOT NULL
                         AND ${latest('registry_care_responsibility_version', 'c')})
           OR EXISTS (SELECT 1 FROM registry_vulnerability_membership_version m
                       WHERE m.person_id = ?1 AND m.state = 'member'
                         AND m.version = (SELECT MAX(version)
                                            FROM registry_vulnerability_membership_version
                                           WHERE person_id = m.person_id
                                             AND vulnerability_group = m.vulnerability_group))
           OR EXISTS (SELECT 1 FROM registry_supporting_care_unit s
                       WHERE s.person_id = ?1
                         AND s.entry_id NOT IN (SELECT entry_id
                                                  FROM registry_supporting_care_unit_end))`,
    )
    .bind(personId);

/** What was to end changed after it was shown: the rows it would end are not the ones in effect. */
export const FACTS_CHANGED: ExpectedRefusal = {
  matches:
    /(UNIQUE constraint failed: registry_(vulnerability_membership_version|residence_end|care_responsibility_version|supporting_care_unit_end)|NOT NULL constraint failed: registry_vital_status_version)\./,
  code: 'CONSEQUENCES_CHANGED',
  message: 'What the death would end has changed; read it again',
};
