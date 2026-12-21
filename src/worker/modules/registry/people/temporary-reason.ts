import { TEMPORARY_REASON_ENDED } from '@shared/modules/registry';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { Refusal } from '../../../platform/http/refusal';
import { commitChange, type ModuleChange } from '../../../platform/transactions';
import { resolveIds, type GivenAlias } from '../aliases/alias-repository';
import { hasStarted } from '../disposition/disposition-started';
import type { RegistryWriter } from '../registry-writer';
import {
  isUnderRegistrationReview,
  registrationReviewStatement,
} from '../work-items/registration-review';
import {
  ALREADY_ENDED,
  DISPOSITION_STARTED,
  DISPOSITION_STARTED_MEANWHILE,
  PERSON_NOT_FOUND,
} from './person-operation';
import { findPerson } from './person-repository';
import {
  temporaryReasonEndStatement,
  temporaryReasonsOf,
  type TemporaryReason,
} from './temporary-reason-repository';

/** What a Module that gave no such reason gets: nothing that says whether another Module did. */
const TEMPORARY_REASON_NOT_FOUND = {
  code: 'TEMPORARY_REASON_NOT_FOUND',
  message: 'This Module gave the Person no such temporary reason',
  status: 404,
} as const;

const REASON_REQUIRED = {
  code: 'REASON_REQUIRED',
  message: 'State why the temporary reason ends',
  status: 422,
} as const;

export interface TemporaryReasonEnding {
  personId: string;
  /** The reason that ends, by the Module that asks and its own reference. */
  ended: TemporaryReason;
  /** Why it ends. */
  reason: string;
  /** What the Audit Log records it as. */
  action: AuditedAction;
  /** The calling Module's own change, saved with the ending or not at all. */
  alongside?: ModuleChange;
}

/** What ending a temporary reason left, of the Person by the ID that stands. */
export interface TemporaryReasonEnded {
  underRegistrationReview: boolean;
  aliases: GivenAlias[];
}

/**
 * Ends a temporary reason for being in the registry (#114). The Person stays Active and on
 * every list: when nothing else explains them, they go to Registration Review. A refusal is
 * answered, never recorded here.
 */
export async function endTemporaryReason(
  writer: RegistryWriter,
  { personId, ended, reason, action, alongside }: TemporaryReasonEnding,
): Promise<TemporaryReasonEnded | { refusal: Refusal }> {
  const { db, audit, outbox, newId } = writer;
  const { standingOf, aliases } = await resolveIds(db, 'person', [personId]);
  const target = standingOf(personId);
  if (!(await findPerson(db, target, writer.organizationScope))) {
    return { refusal: { ...PERSON_NOT_FOUND, target } };
  }
  if (await hasStarted(db, target)) return { refusal: { ...DISPOSITION_STARTED, target } };
  const why = reason.trim();
  if (why === '') return { refusal: { ...REASON_REQUIRED, target } };
  const given = await temporaryReasonsOf(db, target);
  const named = given.filter(
    ({ moduleId, eventReference }) =>
      moduleId === ended.moduleId && eventReference === ended.eventReference,
  );
  if (named.length === 0) return { refusal: { ...TEMPORARY_REASON_NOT_FOUND, target } };
  // Two Persons since merged may both have been given it: it ends for both.
  const standing = named.filter((one) => !one.ended);
  if (standing.length === 0) return { refusal: { ...ALREADY_ENDED, target } };
  const recorded = { at: new Date(writer.now()).toISOString(), by: writer.userId };
  await commitChange(db, {
    alongside,
    changes: [
      registrationReviewStatement(db, {
        itemId: newId(),
        personId: target,
        ended,
        opened: recorded,
      }),
      ...standing.map((one) =>
        temporaryReasonEndStatement(db, one.personId, ended, { ...recorded, reason: why }),
      ),
    ],
    events: [
      outbox.event({
        ...TEMPORARY_REASON_ENDED,
        aggregateId: target,
        aggregateVersion: given.filter((one) => one.ended).length + standing.length,
        payload: {},
      }),
    ],
    audit,
    entry: { ...action, outcome: 'granted', targetReference: target, reason: why },
    // Two endings at once: the second finds the first already written.
    refusals: [
      DISPOSITION_STARTED_MEANWHILE,
      {
        matches: /UNIQUE constraint failed: registry_temporary_reason_end\./,
        code: ALREADY_ENDED.code,
        message: ALREADY_ENDED.message,
      },
    ],
  });
  return { underRegistrationReview: await isUnderRegistrationReview(db, target), aliases };
}
