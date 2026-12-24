import type { Condition } from '../../platform/condition';
import type { Statement } from '../../platform/outbox/handler';

/** Whose data is being disposed of: the database lets no other row of the histories go. */
const UNDER_DISPOSITION = 'flood_person_disposition';

/** Every table of Flood with rows about a Person. */
const ABOUT_A_PERSON = [
  'flood_enrollment',
  'flood_evacuation_status',
  'flood_priority_override',
] as const;

/** Whether Flood holds anything about this Person, in an open event, a closed one or none. */
export const floodRecordsAbout = (personId: string): Condition => {
  const tables = [...ABOUT_A_PERSON, UNDER_DISPOSITION];
  return {
    sql: tables.map((table) => `EXISTS (SELECT 1 FROM ${table} WHERE person_id = ?)`).join(' OR '),
    binds: tables.map(() => personId),
  };
};

/** Deletes everything Flood holds about this Person for good; with nothing left, it changes nothing. */
export const everythingAboutDeleted = (personId: string): Statement[] => [
  { sql: `INSERT OR IGNORE INTO ${UNDER_DISPOSITION} (person_id) VALUES (?)`, binds: [personId] },
  ...[...ABOUT_A_PERSON, UNDER_DISPOSITION].map((table) => ({
    sql: `DELETE FROM ${table} WHERE person_id = ?`,
    binds: [personId],
  })),
];
