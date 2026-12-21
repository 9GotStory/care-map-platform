import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { MEMBERSHIP_REQUEST_DECIDED } from '@shared/modules/registry';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { Refusal } from '../../../platform/http/refusal';
import { todayInThailand } from '../../../platform/thai-calendar';
import {
  ChangeRefusedError,
  commitChange,
  type ExpectedRefusal,
  type ModuleChange,
} from '../../../platform/transactions';
import { resolveIds, type GivenAlias } from '../aliases/alias-repository';
import { hasStarted } from '../disposition/disposition-started';
import type { RegistryWriter } from '../registry-writer';
import { adlStateOf, membershipChanges } from './adl';
import {
  currentAssessment,
  currentAssessmentIdOf,
  membershipStatement,
  membershipVersions,
} from './adl-repository';
import { membershipEvents } from './membership-events';
import {
  DECEASED_MEANWHILE,
  DISPOSITION_STARTED,
  DISPOSITION_STARTED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
  PERSON_DECEASED,
  PERSON_NOT_ACTIVE,
  PERSON_NOT_FOUND,
} from './person-operation';
import { findPerson } from './person-repository';

/** What the registry decided of a request for a membership. */
export type MembershipRequestOutcome = 'granted' | 'declined';

export interface MembershipRequest {
  personId: string;
  vulnerabilityGroup: VulnerabilityGroup;
  /** What the Audit Log records it as, under the Module that asks. */
  action: AuditedAction;
  /** The calling Module's own change, given what was decided, saved with it or not at all. */
  alongside?: (outcome: MembershipRequestOutcome) => ModuleChange;
}

/**
 * What it was decided on changed before it was saved: another assessment counts by now, or
 * another request began the membership. It is then decided again, a few times at most.
 */
const DECIDED_TOO_EARLY: ExpectedRefusal = {
  matches:
    /NOT NULL constraint failed: registry_membership_request\.outcome|UNIQUE constraint failed: registry_vulnerability_membership_version\./,
  code: 'CHANGED_MEANWHILE',
  message: 'What the request is decided on changed meanwhile; ask again',
};
const DECISION_TRIES = 3;

/**
 * The request and its outcome, which holds only for the Current Assessment it was decided on:
 * when another counts by now the outcome is left empty, which the database refuses.
 */
function requestStatement(
  db: D1Database,
  request: {
    requestId: string;
    personId: string;
    vulnerabilityGroup: VulnerabilityGroup;
    moduleId: string;
    outcome: MembershipRequestOutcome;
    assessmentId: string | null;
    at: string;
    by: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_membership_request (request_id, person_id, vulnerability_group,
         module_id, outcome, assessment_id, requested_at, requested_by)
       VALUES (?, ?, ?, ?, CASE WHEN ${currentAssessmentIdOf('?')} IS ? THEN ? END, ?, ?, ?)`,
    )
    .bind(
      request.requestId,
      request.personId,
      request.vulnerabilityGroup,
      request.moduleId,
      request.personId,
      request.assessmentId,
      request.outcome,
      request.assessmentId,
      request.at,
      request.by,
    );
}

/**
 * Records and decides a Module's request for a Vulnerability Membership (ADR-0002; Product
 * Owner, 2026-12-17, #114). Both groups follow the Current Assessment alone (ADR-0005), so it is
 * granted when that assessment places the Person in the group, beginning the membership if it is
 * not in effect, and declined otherwise. A refusal is answered, never recorded here.
 */
export async function requestMembership(
  writer: RegistryWriter,
  request: MembershipRequest,
): Promise<{ outcome: MembershipRequestOutcome; aliases: GivenAlias[] } | { refusal: Refusal }> {
  const { db } = writer;
  const { standingOf, aliases } = await resolveIds(db, 'person', [request.personId]);
  const target = standingOf(request.personId);
  for (let tries = 1; ; tries += 1) {
    const person = await findPerson(db, target, writer.organizationScope);
    if (!person) return { refusal: { ...PERSON_NOT_FOUND, target } };
    if (await hasStarted(db, target)) return { refusal: { ...DISPOSITION_STARTED, target } };
    if (person.vitalStatus === 'deceased') return { refusal: { ...PERSON_DECEASED, target } };
    if (person.registrationStatus !== 'active')
      return { refusal: { ...PERSON_NOT_ACTIVE, target } };
    try {
      return { outcome: await decide(writer, { ...request, personId: target }), aliases };
    } catch (error) {
      if (
        error instanceof ChangeRefusedError &&
        error.code === DECIDED_TOO_EARLY.code &&
        tries < DECISION_TRIES
      ) {
        continue;
      }
      throw error;
    }
  }
}

/** Decides a request on the Current Assessment of the moment, and saves what was decided. */
async function decide(
  writer: RegistryWriter,
  { personId, vulnerabilityGroup, action, alongside }: MembershipRequest,
): Promise<MembershipRequestOutcome> {
  const { db, audit, outbox } = writer;
  const assessment = await currentAssessment(db, personId);
  const adl = adlStateOf(assessment);
  /** The assessment that places them in the group, if it does. */
  const placing = adl.state === 'assessed' && adl.level === vulnerabilityGroup ? assessment : null;
  const outcome = placing ? 'granted' : 'declined';
  const recorded = { at: new Date(writer.now()).toISOString(), by: writer.userId };
  const begun = placing
    ? membershipChanges(
        await membershipVersions(db, personId),
        adl,
        todayInThailand(writer.now()),
      ).filter((change) => change.vulnerabilityGroup === vulnerabilityGroup)
    : [];
  const requestId = writer.newId();
  await commitChange(db, {
    alongside: alongside?.(outcome),
    changes: [
      ...(placing
        ? begun.map((change) =>
            membershipStatement(db, personId, placing.assessmentId, change, recorded),
          )
        : []),
      requestStatement(db, {
        requestId,
        personId,
        vulnerabilityGroup,
        moduleId: action.moduleId,
        outcome,
        assessmentId: assessment?.assessmentId ?? null,
        ...recorded,
      }),
    ],
    events: [
      outbox.event({
        ...MEMBERSHIP_REQUEST_DECIDED,
        aggregateId: requestId,
        aggregateVersion: 1,
        payload: { outcome },
      }),
      ...membershipEvents(outbox, personId, begun),
    ],
    audit,
    entry: { ...action, outcome: 'granted', targetReference: personId },
    refusals: [
      DECEASED_MEANWHILE,
      NOT_ACTIVE_MEANWHILE,
      DECIDED_TOO_EARLY,
      DISPOSITION_STARTED_MEANWHILE,
    ],
  });
  return outcome;
}
