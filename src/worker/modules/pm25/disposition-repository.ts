import type { Condition } from '../../platform/condition';
import type { Statement } from '../../platform/outbox/handler';

/** Every table of PM2.5 that names a Person; equipment is about one through an enrollment. */
const ABOUT_A_PERSON = ['pm25_enrollment', 'pm25_monitoring_record'] as const;

/**
 * What else a Monitoring Record holds, by its record alone, each before what it refers to: the
 * database lets no record go while one of these remains.
 */
const PART_OF_A_RECORD = [
  'pm25_referral_outcome',
  'pm25_referral',
  'pm25_monitoring_advice',
  'pm25_monitoring_measure',
  'pm25_screening_answer',
  'pm25_monitoring_correction',
] as const;

/** Whether PM2.5 holds anything about this Person, in an open episode, a closed one or none. */
export const pm25RecordsAbout = (personId: string): Condition => ({
  sql: ABOUT_A_PERSON.map((table) => `EXISTS (SELECT 1 FROM ${table} WHERE person_id = ?)`).join(
    ' OR ',
  ),
  binds: ABOUT_A_PERSON.map(() => personId),
});

/** Deletes everything PM2.5 holds about this Person for good; with nothing left, it changes nothing. */
export const everythingAboutDeleted = (personId: string): Statement[] => [
  ...PART_OF_A_RECORD.map((table) => ({
    sql: `DELETE FROM ${table}
           WHERE record_id IN (SELECT record_id FROM pm25_monitoring_record WHERE person_id = ?)`,
    binds: [personId],
  })),
  // Issued under their enrollments, and gone before them: still out or not (#50).
  {
    sql: `DELETE FROM pm25_issued_equipment
           WHERE enrollment_id IN (SELECT enrollment_id FROM pm25_enrollment WHERE person_id = ?)`,
    binds: [personId],
  },
  ...ABOUT_A_PERSON.map((table) => ({
    sql: `DELETE FROM ${table} WHERE person_id = ?`,
    binds: [personId],
  })),
];
