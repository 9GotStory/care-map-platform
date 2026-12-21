import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { VULNERABILITY_GROUPS } from '@shared/modules/adl-criteria';
import { CARE_RESPONSIBILITY_CHANGED, PERSON_RELOCATED } from '@shared/modules/registry';
import type { DwellingChoice } from '@shared/schemas/person';
import { returnToActiveSchema, type ReturnToActive } from '@shared/schemas/registration-status';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { effectiveTimeOn } from '../../../platform/thai-calendar';
import { commitChange } from '../../../platform/transactions';
import { exists, SERVICE_UNIT_NOT_FOUND } from '../master-data/master-data-repository';
import { REGISTRY_PERMISSIONS, RETURN_ACTIONS } from '../permissions';
import { writerOf } from '../registry-writer';
import { assignmentStatement, queueStandingOf } from '../work-queues/unassigned-repository';
import { adlStateOf, membershipChanges } from './adl';
import { assessmentToRecord } from './adl-recording';
import { currentAssessment, membershipStatement, membershipVersions } from './adl-repository';
import { createdDwellingStatements, dwellingNamedIn, settleDwelling } from './dwelling-choice';
import { membershipEvents } from './membership-events';
import {
  DECEASED_MEANWHILE,
  DISPOSITION_STARTED_MEANWHILE,
  livingPersonOf,
  REGISTERED_IN_ERROR,
  registryAction,
  STATUS_FORBIDS,
} from './person-operation';
import {
  lastResidence,
  residenceStatement,
  type PersonRow,
  type Recorded,
} from './person-repository';
import { NO_REGISTRY_REASON, responsibleUnitFor } from './registration';
import { statusChangeOf } from './registration-status-change';
import {
  conditionsSeen,
  conditionsUnchangedStatement,
  REGISTRATION_STATUS_CHANGED_MEANWHILE,
} from './registration-status-repository';
import { temporaryReasonsOf } from './temporary-reason-repository';

const RETURN = registryAction(RETURN_ACTIONS.returnToActive);

const ALREADY_ACTIVE: Refusal = {
  code: 'ALREADY_ACTIVE',
  message: 'The Person is Active',
  status: 409,
  auditedAs: STATUS_FORBIDS,
};

const DWELLING_REQUIRED: Refusal = {
  code: 'DWELLING_REQUIRED',
  message: 'State where the Person lives now',
  status: 422,
};

/** What is still in effect is changed by its own operation, never by returning. */
const RESIDENCE_IN_EFFECT: Refusal = {
  code: 'RESIDENCE_IN_EFFECT',
  message: 'The Residence never ended; record a Relocation once the Person is Active',
  status: 409,
};
const RESPONSIBLE_UNIT_IN_EFFECT: Refusal = {
  code: 'RESPONSIBLE_UNIT_IN_EFFECT',
  message: 'A Primary Responsible Unit is in effect; only a Transfer changes it',
  status: 409,
};

/** What one condition adds to the change: its statements, and the events that say what began. */
interface Begun {
  statements: D1PreparedStatement[];
  events: D1PreparedStatement[];
}
const NOTHING: Begun = { statements: [], events: [] };

/** Who returns, from when and why. */
interface Returning {
  row: PersonRow;
  returnedOn: string;
  reason: string;
  recorded: Recorded & { source: 'return_to_active' };
}

/** The Dwelling chosen as for a registration, with what creates it when it is a new one. */
async function chosenHome(c: Context<AppEnv>, choice: DwellingChoice, recorded: Recorded) {
  const writer = writerOf(c);
  const settled = await settleDwelling(writer, await dwellingNamedIn(c, choice));
  return 'refusal' in settled
    ? settled
    : {
        dwellingId: settled.dwellingId,
        created: createdDwellingStatements(writer, settled, recorded),
      };
}

/** Somewhere to live: the Residence in effect, or one that begins with the return. */
async function residenceOnReturn(
  c: Context<AppEnv>,
  { row: { personId }, returnedOn, recorded }: Returning,
  choice: ReturnToActive['dwelling'],
): Promise<Begun | { refusal: Refusal }> {
  const last = await lastResidence(c.env.DB, personId);
  if (last !== null && last.endedFrom === null) {
    return choice ? { refusal: RESIDENCE_IN_EFFECT } : NOTHING;
  }
  if (!choice) return { refusal: DWELLING_REQUIRED };
  const home =
    'lastLivedAt' in choice
      ? last && { dwellingId: last.dwellingId, created: [] }
      : await chosenHome(c, choice, recorded);
  if (home === null) return { refusal: DWELLING_REQUIRED };
  if ('refusal' in home) return home;
  const version = (last?.version ?? 0) + 1;
  return {
    statements: [
      ...home.created,
      residenceStatement(c.env.DB, personId, version, home.dwellingId, {
        ...recorded,
        effectiveFrom: effectiveTimeOn(returnedOn, c.var.now(), last?.endedFrom ?? undefined),
      }),
    ],
    events: [
      c.var.outbox.event({
        ...PERSON_RELOCATED,
        aggregateId: personId,
        aggregateVersion: version,
        payload: {},
      }),
    ],
  };
}

/** Someone responsible: the unit in effect, or as a registration settles it (ADR-0007). */
async function responsibilityOnReturn(
  c: Context<AppEnv>,
  {
    row: { personId, serviceUnitId: inEffect, careEffectiveFrom },
    returnedOn,
    reason,
    recorded,
  }: Returning,
  requested: ReturnToActive['responsibleUnit'],
): Promise<Begun | { refusal: Refusal }> {
  if (inEffect !== null) return requested ? { refusal: RESPONSIBLE_UNIT_IN_EFFECT } : NOTHING;
  const unit = responsibleUnitFor(c.var.organizationScope, requested);
  if ('refusal' in unit) return unit;
  const { serviceUnitId } = unit;
  // Unassigned already: the queue takes them up again as they are.
  if (serviceUnitId === null) return NOTHING;
  if (!(await exists(c.env.DB, 'service-unit', serviceUnitId))) {
    return { refusal: SERVICE_UNIT_NOT_FOUND };
  }
  const version = ((await queueStandingOf(c.env.DB, personId))?.careVersion ?? 0) + 1;
  return {
    statements: [
      assignmentStatement(c.env.DB, {
        personId,
        version,
        serviceUnitId,
        reason,
        effectiveFrom: effectiveTimeOn(returnedOn, c.var.now(), careEffectiveFrom),
        ...recorded,
      }),
    ],
    events: [
      c.var.outbox.event({
        ...CARE_RESPONSIBILITY_CHANGED,
        aggregateId: personId,
        aggregateVersion: version,
        payload: {},
      }),
    ],
  };
}

/**
 * A reason to be in the registry, as a registration needs one (brief decision 4): a group the
 * Current Assessment places the Person in, the one recorded now included, or a temporary reason
 * that stands. Memberships follow that assessment (ADR-0005), beginning again with the return.
 */
async function reasonOnReturn(
  c: Context<AppEnv>,
  { row: { personId }, returnedOn, recorded }: Returning,
  adl: ReturnToActive['adl'],
): Promise<Begun | { refusal: Refusal }> {
  const recording = adl && (await assessmentToRecord(c, personId, adl));
  if (recording && 'refusal' in recording) return recording;
  const before = await currentAssessment(c.env.DB, personId);
  const current =
    adl && recording?.isCurrent ? { ...adl, assessmentId: recording.assessmentId } : before;
  const state = adlStateOf(current);
  const placed =
    state.state === 'assessed' && VULNERABILITY_GROUPS.some((group) => group === state.level);
  if (!placed && (await temporaryReasonsOf(c.env.DB, personId)).every(({ ended }) => ended)) {
    return { refusal: NO_REGISTRY_REASON };
  }
  const changes = current
    ? membershipChanges(
        await membershipVersions(c.env.DB, personId),
        state,
        // Never before the assessment that explains it.
        current.carriedOutOn > returnedOn ? current.carriedOutOn : returnedOn,
      )
    : [];
  return {
    statements: [
      ...(recording ? [recording.statement] : []),
      ...(current
        ? changes.map((change) =>
            membershipStatement(c.env.DB, personId, current.assessmentId, change, recorded),
          )
        : []),
    ],
    events: [
      ...(recording ? [recording.event] : []),
      ...membershipEvents(c.var.outbox, personId, changes),
    ],
  };
}

/**
 * Return to Active (#22; #1 story 116; ADR-0008), under the Person's session-bound handle: the
 * same Person ID, once everything a registration needs holds again. What never ended stays as it
 * began; no Module Enrollment is reopened.
 */
export const returnToActiveRoutes = new Hono<AppEnv>().post(
  '/return-to-active',
  requirePermission(REGISTRY_PERMISSIONS, RETURN_ACTIONS.returnToActive, RETURN, [
    'identity',
    'residence',
    'care',
    'health',
  ]),
  checkedBody(returnToActiveSchema, RETURN),
  zValidator('json', returnToActiveSchema),
  async (c) => {
    const person = await livingPersonOf(c);
    if ('refusal' in person) return refuse(c, RETURN, person.refusal);
    const { row } = person;
    const { personId, registrationStatus } = row;
    const refused = (refusal: Refusal) => refuse(c, RETURN, { ...refusal, target: personId });
    if (registrationStatus === 'active') return refused(ALREADY_ACTIVE);
    if (registrationStatus === 'registered_in_error') return refused(REGISTERED_IN_ERROR);
    const { returnedOn, reason, dwelling, adl, responsibleUnit } = c.req.valid('json');
    const seen = await conditionsSeen(c.env.DB, personId);
    const change = await statusChangeOf(c, personId, {
      from: registrationStatus,
      status: 'active',
      operation: 'return_to_active',
      effectiveDate: returnedOn,
      reason,
    });
    if ('refusal' in change) return refused(change.refusal);
    const returning: Returning = {
      row,
      returnedOn,
      reason: change.reason,
      recorded: {
        at: new Date(c.var.now()).toISOString(),
        by: c.var.account.userId,
        source: 'return_to_active',
      },
    };
    const residence = await residenceOnReturn(c, returning, dwelling);
    if ('refusal' in residence) return refused(residence.refusal);
    const responsibility = await responsibilityOnReturn(c, returning, responsibleUnit);
    if ('refusal' in responsibility) return refused(responsibility.refusal);
    const explained = await reasonOnReturn(c, returning, adl);
    if ('refusal' in explained) return refused(explained.refusal);
    const begun = [residence, responsibility, explained];
    await commitChange(c.env.DB, {
      changes: [
        conditionsUnchangedStatement(c.env.DB, personId, seen),
        // First, for nothing begins for a Person who is not Active.
        change.statement,
        ...begun.flatMap(({ statements }) => statements),
      ],
      events: [change.event, ...begun.flatMap(({ events }) => events)],
      audit: c.var.audit,
      entry: { ...RETURN, outcome: 'granted', targetReference: personId, reason: change.reason },
      refusals: [
        REGISTRATION_STATUS_CHANGED_MEANWHILE,
        DECEASED_MEANWHILE,
        DISPOSITION_STARTED_MEANWHILE,
      ],
    });
    return c.json({ returned: true as const }, 201);
  },
);
