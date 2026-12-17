import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { MEMBERSHIP_REQUEST_DECIDED } from '@shared/modules/registry';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { Refusal } from '../../../platform/http/refusal';
import { todayInThailand } from '../../../platform/thai-calendar';
import { commitChange, type ModuleChange } from '../../../platform/transactions';
import { resolveIds, type GivenAlias } from '../aliases/alias-repository';
import type { RegistryWriter } from '../registry-writer';
import { adlStateOf, membershipChanges } from './adl';
import { currentAssessment, membershipStatement, membershipVersions } from './adl-repository';
import { membershipEvents } from './membership-events';
import { DECEASED_MEANWHILE, PERSON_DECEASED, PERSON_NOT_FOUND } from './person-operation';
import { findPerson } from './person-repository';

/** What the registry decided of a request for a membership. */
export type MembershipRequestOutcome = 'granted' | 'declined';

export interface MembershipRequest {
  personId: string;
  vulnerabilityGroup: VulnerabilityGroup;
  /** The Module that asks. */
  moduleId: string;
  /** What the Audit Log records it as. */
  action: AuditedAction;
  /** The calling Module's own change, given what was decided, saved with it or not at all. */
  alongside?: (outcome: MembershipRequestOutcome) => ModuleChange;
}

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
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      request.requestId,
      request.personId,
      request.vulnerabilityGroup,
      request.moduleId,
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
  { personId, vulnerabilityGroup, moduleId, action, alongside }: MembershipRequest,
): Promise<{ outcome: MembershipRequestOutcome; aliases: GivenAlias[] } | { refusal: Refusal }> {
  const { db, audit, outbox } = writer;
  const { standingOf, aliases } = await resolveIds(db, 'person', [personId]);
  const target = standingOf(personId);
  const person = await findPerson(db, target, writer.organizationScope);
  if (!person) return { refusal: { ...PERSON_NOT_FOUND, target } };
  if (person.vitalStatus === 'deceased') return { refusal: { ...PERSON_DECEASED, target } };
  const assessment = await currentAssessment(db, target);
  const adl = adlStateOf(assessment);
  /** The assessment that places them in the group, if it does. */
  const placing = adl.state === 'assessed' && adl.level === vulnerabilityGroup ? assessment : null;
  const outcome = placing ? 'granted' : 'declined';
  const recorded = { at: new Date(writer.now()).toISOString(), by: writer.userId };
  const begun = placing
    ? membershipChanges(
        await membershipVersions(db, target),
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
            membershipStatement(db, target, placing.assessmentId, change, recorded),
          )
        : []),
      requestStatement(db, {
        requestId,
        personId: target,
        vulnerabilityGroup,
        moduleId,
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
      ...membershipEvents(outbox, target, begun),
    ],
    audit,
    entry: { ...action, outcome: 'granted', targetReference: target },
    refusals: [DECEASED_MEANWHILE],
  });
  return { outcome, aliases };
}
