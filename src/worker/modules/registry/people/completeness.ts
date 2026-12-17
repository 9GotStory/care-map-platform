import { PERSON_SECTIONS, type PersonSection } from '@shared/schemas/person';
import type { NoneSubject } from './fact-repository';
import { CURRENT_ASSESSMENT, CURRENT_FACTS, VILLAGE_IF_ANY } from './person-repository';

/**
 * What is still to complete about a Person (Spec #1, Completeness; confirmed by the Product
 * Owner), decided here once for the person page and every list, as SQL over PERSON_FACTS.
 */

/** Everything the conditions here read, joined on the Person `p`. */
export const PERSON_FACTS = `${CURRENT_FACTS} ${VILLAGE_IF_ANY} ${CURRENT_ASSESSMENT}`;

/** Whether a fact of the Person `p` is recorded, stands as none, or is not recorded (see factStateOf). */
const factState = (subject: NoneSubject, inEffect: string) => `
  CASE WHEN EXISTS (${inEffect}) THEN 'recorded'
       WHEN (SELECT n.state FROM registry_none_fact_version n
              WHERE n.person_id = p.person_id AND n.subject = '${subject}'
              ORDER BY n.version DESC LIMIT 1) = 'none' THEN 'none'
       ELSE 'not_recorded' END`;

export const DEVICE_STATE = factState(
  'device',
  `SELECT 1 FROM registry_device_dependency d
    WHERE d.person_id = p.person_id
      AND d.entry_id NOT IN (SELECT entry_id FROM registry_device_dependency_end)`,
);

export const CAREGIVER_STATE = factState(
  'caregiver',
  `SELECT 1 FROM registry_care_network_member m
    WHERE m.person_id = p.person_id AND m.kind = 'caregiver'
      AND m.member_id NOT IN (SELECT member_id FROM registry_care_network_member_end)`,
);

/** When each section is still to complete. No national ID number can be recorded until #13. */
const TO_COMPLETE: Record<PersonSection, string> = {
  date_of_birth: "i.birth_date_precision = 'unknown'",
  national_id: `EXISTS (SELECT 1 FROM registry_national_id_answer_version n
                         WHERE n.person_id = p.person_id)`,
  dwelling_location: "COALESCE(a.location_state, 'none') = 'none'",
  caregiver: `${CAREGIVER_STATE} = 'not_recorded'`,
  adl: 'ca.assessment_id IS NULL',
  medical_device_dependency: `${DEVICE_STATE} = 'not_recorded'`,
  responsible_unit: 'c.primary_service_unit_id IS NULL',
};

/** The Person `p` is incomplete: any of it is still to complete. */
export const IS_INCOMPLETE = `(${Object.values(TO_COMPLETE).join(' OR ')})`;

/** The sections still to complete about a Person already found in scope, in the spec's order. */
export async function sectionsToComplete(
  db: D1Database,
  personId: string,
): Promise<PersonSection[]> {
  const columns = PERSON_SECTIONS.map((section) => `${TO_COMPLETE[section]} AS ${section}`);
  const row = await db
    .prepare(
      `SELECT ${columns.join(', ')} FROM registry_person p ${PERSON_FACTS}
               WHERE p.person_id = ?`,
    )
    .bind(personId)
    .first<Record<PersonSection, 0 | 1>>();
  return PERSON_SECTIONS.filter((section) => row?.[section] === 1);
}
