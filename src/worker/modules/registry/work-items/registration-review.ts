import { REGISTRY_MODULE } from '@shared/modules/registry';
import { UNEXPLAINED_REGISTRATION } from '@shared/schemas/data-quality';
import { idsLeadingTo } from '../aliases/alias-repository';
import { latest } from '../people/person-repository';
import { NOT_ENDED, type TemporaryReason } from '../people/temporary-reason-repository';
import type { WorkItemEvidence } from './work-item-repository';

/**
 * Registration Review (GLOSSARY; #114): the office establishes why a Person is in the registry
 * when nothing explains it. Its queue and decisions are #58's.
 */

/** The item `w` is an open Registration Review. */
const OPEN_REVIEW = `w.queue = 'registration_review' AND w.subject_kind = 'person'
  AND NOT EXISTS (SELECT 1 FROM registry_work_item_resolution d WHERE d.item_id = w.item_id)`;

/** Every ID the Person `about` was recorded under. */
const THEIR_IDS = idsLeadingTo('person', 'about.person_id');

/**
 * Opens a Registration Review for a Person whose temporary reason ends in the same change.
 * Opening changes nothing about the Person. It writes nothing while a Vulnerability Membership
 * in effect or another temporary reason explains them, while a review is already open, or when
 * they are Deceased or no longer Active, for nothing is left to establish; so never put it last
 * in a change whose event describes another statement.
 */
export function registrationReviewStatement(
  db: D1Database,
  review: {
    itemId: string;
    personId: string;
    /** The temporary reason that ends: what the item was opened on. */
    ended: TemporaryReason;
    opened: { at: string; by: string };
  },
): D1PreparedStatement {
  const { itemId, personId, ended, opened } = review;
  const evidence: WorkItemEvidence[] = [{ reference: { ...ended }, sourceRecord: null }];
  return db
    .prepare(
      `INSERT INTO registry_work_item (item_id, queue, item_type, item_type_version,
         owner_module_id, subject_kind, subject_id, origin, evidence, values_key,
         opened_at, opened_by)
       SELECT ?, 'registration_review', ?, ?, ?, 'person', about.person_id, 'automatic_check',
              ?, ?, ?, ?
         FROM (SELECT ? AS person_id) about
         JOIN registry_registration_status_version r
           ON r.person_id = about.person_id AND ${latest('registry_registration_status_version', 'r')}
         JOIN registry_vital_status_version v
           ON v.person_id = about.person_id AND ${latest('registry_vital_status_version', 'v')}
        WHERE r.status = 'active' AND v.status <> 'deceased'
          AND NOT EXISTS (
                SELECT 1 FROM registry_vulnerability_membership_version m
                 WHERE m.person_id IN ${THEIR_IDS} AND m.state = 'member'
                   AND m.version = (SELECT MAX(version) FROM registry_vulnerability_membership_version
                                     WHERE person_id = m.person_id
                                       AND vulnerability_group = m.vulnerability_group))
          AND NOT EXISTS (
                SELECT 1 FROM registry_temporary_reason t
                 WHERE t.person_id IN ${THEIR_IDS}
                   AND NOT (t.module_id = ? AND t.event_reference = ?)
                   AND ${NOT_ENDED})
          AND NOT EXISTS (
                SELECT 1 FROM registry_work_item w
                 WHERE ${OPEN_REVIEW} AND w.subject_id IN ${THEIR_IDS})`,
    )
    .bind(
      itemId,
      UNEXPLAINED_REGISTRATION.itemType,
      UNEXPLAINED_REGISTRATION.version,
      REGISTRY_MODULE.moduleId,
      JSON.stringify(evidence),
      `${ended.moduleId}|${ended.eventReference}`,
      opened.at,
      opened.by,
      personId,
      ended.moduleId,
      ended.eventReference,
    );
}

/** Whether the Person, by the ID that stands, waits for the office to establish why they are in the registry. */
export async function isUnderRegistrationReview(
  db: D1Database,
  personId: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS found FROM registry_work_item w JOIN (SELECT ? AS person_id) about WHERE ${OPEN_REVIEW} AND w.subject_id IN ${THEIR_IDS}`,
    )
    .bind(personId)
    .first<{ found: number }>();
  return row !== null;
}
