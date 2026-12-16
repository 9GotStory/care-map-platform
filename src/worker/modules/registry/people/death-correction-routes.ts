import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import {
  CARE_RESPONSIBILITY_CHANGED,
  DEATH_CORRECTED,
  MEMBERSHIP_STARTED,
  RESIDENCE_RESTORED,
  SUPPORTING_CARE_UNIT_RESTORED,
} from '@shared/modules/registry';
import {
  deathCorrectionSchema,
  restoreMembershipSchema,
  restoreOneSchema,
  restoreSupportingUnitSchema,
} from '@shared/schemas/death';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import type { DomainEvent } from '../../../platform/outbox/outbox';
import { commitChange } from '../../../platform/transactions';
import { DEATH_CORRECTION_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { addressView } from './address-view';
import {
  correctedDeath,
  endedByDeath,
  NOTHING_TO_RESTORE,
  restoreMembershipStatement,
  restoreResidenceStatement,
  restoreSupportingUnitStatement,
  restoreUnitStatement,
  SETTLED_MEANWHILE,
  type EndedByDeath,
} from './death-correction-repository';
import {
  DECEASED_MEANWHILE,
  PERSON_DECEASED,
  personOf,
  recordedBy,
  registryAction,
} from './person-operation';
import type { RecordedRow } from './person-repository';
import {
  vitalStatusStatement,
  VITAL_STATUS_CHANGED,
  vitalStatusVersions,
} from './vital-status-repository';

/** The actions correcting a death leaves in the Audit Log: each item restored is its own. */
const ACTION = {
  correct: registryAction(DEATH_CORRECTION_ACTIONS.correct),
  residence: registryAction(DEATH_CORRECTION_ACTIONS.restoreResidence),
  membership: registryAction(DEATH_CORRECTION_ACTIONS.restoreMembership),
  responsibleUnit: registryAction(DEATH_CORRECTION_ACTIONS.restoreResponsibleUnit),
  supportingUnit: registryAction(DEATH_CORRECTION_ACTIONS.restoreSupportingUnit),
} satisfies Record<string, AuditedAction>;

/** The checklist as a page shows it: what the death ended, and which of it waits to be confirmed. */
export function checklistView(ended: EndedByDeath) {
  const unitOf = ({ serviceUnitId, name }: { serviceUnitId: string; name: string }) => ({
    serviceUnitId,
    name,
  });
  return [
    ...ended.memberships.map(({ vulnerabilityGroup, state }) => ({
      kind: 'membership' as const,
      vulnerabilityGroup,
      state,
    })),
    ...(ended.residence === null
      ? []
      : [
          {
            kind: 'residence' as const,
            address: addressView(ended.residence),
            state: ended.residence.state,
          },
        ]),
    ...(ended.responsibility === null
      ? []
      : [
          {
            kind: 'responsible_unit' as const,
            unit: unitOf(ended.responsibility),
            state: ended.responsibility.state,
          },
        ]),
    ...ended.supporting.map((unit) => ({
      kind: 'supporting_unit' as const,
      unit: unitOf(unit),
      state: unit.state,
    })),
  ];
}

/** What restoring one item writes: its statement, and the Domain Event that says it began. */
interface Restoration {
  statement: D1PreparedStatement;
  event: Pick<DomainEvent, 'eventType' | 'schemaVersion' | 'aggregateVersion'> &
    Partial<Pick<DomainEvent, 'payload'>>;
}

/**
 * Restores one item of the checklist as a named operation of its own, with its own audit
 * entry and event. `restorationOf` picks it from what the death ended, if it still waits.
 */
async function restoreItem(
  c: Context<AppEnv>,
  audited: AuditedAction,
  restorationOf: (
    ended: EndedByDeath,
    personId: string,
    recorded: RecordedRow,
    reason: string | null,
  ) => Restoration | null,
) {
  const person = await personOf(c);
  if ('refusal' in person) return refuse(c, audited, person.refusal);
  const { personId, vitalStatus } = person.row;
  if (vitalStatus === 'deceased') {
    return refuse(c, audited, { ...PERSON_DECEASED, target: personId });
  }
  const corrected = correctedDeath(await vitalStatusVersions(c.env.DB, personId));
  const restoration =
    corrected &&
    restorationOf(
      await endedByDeath(c.env.DB, personId, corrected.death.version),
      personId,
      recordedBy(c),
      corrected.correction.reason,
    );
  if (!restoration) return refuse(c, audited, { ...NOTHING_TO_RESTORE, target: personId });
  await commitChange(c.env.DB, {
    changes: [restoration.statement],
    events: [c.var.outbox.event({ payload: {}, ...restoration.event, aggregateId: personId })],
    audit: c.var.audit,
    entry: { ...audited, outcome: 'granted', targetReference: personId },
    refusals: [DECEASED_MEANWHILE, SETTLED_MEANWHILE],
  });
  return c.json({ restored: true as const }, 201);
}

/** An item of the checklist, only while it waits for someone to confirm it. */
const waiting = <T extends { state: string }>(item: T | null | undefined): T | null =>
  item?.state === 'to_confirm' ? item : null;

/**
 * Correcting a mistaken record of death (#21; #1 story 114), by District Health Office Staff
 * (proposed; OI-52). It restores the Vital Status and nothing else; each thing the death ended
 * is restored only when someone confirms it here, and no Module Enrollment ever is (BEH-067).
 */
export const deathCorrectionRoutes = new Hono<AppEnv>()
  .post(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_CORRECTION_ACTIONS.correct, ACTION.correct, [
      'identity',
      'residence',
      'care',
      'health',
    ]),
    checkedBody(deathCorrectionSchema, ACTION.correct),
    zValidator('json', deathCorrectionSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.correct, person.refusal);
      const { personId } = person.row;
      const versions = await vitalStatusVersions(c.env.DB, personId);
      const mistaken = versions.at(-1);
      if (mistaken === undefined || mistaken.status === 'alive') {
        return refuse(c, ACTION.correct, {
          code: 'NOTHING_TO_CORRECT',
          message: 'No death is recorded or reported',
          status: 409,
          target: personId,
        });
      }
      const reason = c.req.valid('json').reason.trim();
      if (reason === '') {
        return refuse(c, ACTION.correct, {
          code: 'REASON_REQUIRED',
          message: 'State why the record of death is corrected',
          status: 422,
          target: personId,
        });
      }
      const version = mistaken.version + 1;
      await commitChange(c.env.DB, {
        changes: [
          vitalStatusStatement(c.env.DB, personId, {
            version,
            status: 'alive',
            // It never happened, so the Person was alive from the moment it was said to.
            effectiveFrom: mistaken.effectiveFrom,
            source: 'district_health_office',
            operation: 'death_correction',
            reason,
            ...recordedBy(c),
          }),
        ],
        events: [
          c.var.outbox.event({
            ...DEATH_CORRECTED,
            aggregateId: personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.correct, outcome: 'granted', targetReference: personId, reason },
        refusals: [VITAL_STATUS_CHANGED],
      });
      const checklist =
        mistaken.status === 'deceased'
          ? checklistView(await endedByDeath(c.env.DB, personId, mistaken.version))
          : [];
      c.header('Cache-Control', 'no-store');
      return c.json({ corrected: true as const, checklist }, 201);
    },
  )
  .post(
    '/residence',
    requirePermission(
      REGISTRY_PERMISSIONS,
      DEATH_CORRECTION_ACTIONS.restoreResidence,
      ACTION.residence,
      ['residence'],
    ),
    checkedBody(restoreOneSchema, ACTION.residence),
    zValidator('json', restoreOneSchema),
    (c) =>
      restoreItem(c, ACTION.residence, ({ residence }, personId, recorded) => {
        const item = waiting(residence);
        return (
          item && {
            statement: restoreResidenceStatement(c.env.DB, personId, item, recorded),
            event: { ...RESIDENCE_RESTORED, aggregateVersion: item.version },
          }
        );
      }),
  )
  .post(
    '/membership',
    requirePermission(
      REGISTRY_PERMISSIONS,
      DEATH_CORRECTION_ACTIONS.restoreMembership,
      ACTION.membership,
      ['health'],
    ),
    checkedBody(restoreMembershipSchema, ACTION.membership),
    zValidator('json', restoreMembershipSchema),
    (c) => {
      const { vulnerabilityGroup } = c.req.valid('json');
      return restoreItem(c, ACTION.membership, ({ memberships }, personId, recorded) => {
        const item = waiting(
          memberships.find((held) => held.vulnerabilityGroup === vulnerabilityGroup),
        );
        return (
          item && {
            statement: restoreMembershipStatement(c.env.DB, personId, item, recorded),
            event: {
              ...MEMBERSHIP_STARTED,
              aggregateVersion: item.version,
              payload: { vulnerabilityGroup },
            },
          }
        );
      });
    },
  )
  .post(
    '/responsible-unit',
    requirePermission(
      REGISTRY_PERMISSIONS,
      DEATH_CORRECTION_ACTIONS.restoreResponsibleUnit,
      ACTION.responsibleUnit,
      ['care'],
    ),
    checkedBody(restoreOneSchema, ACTION.responsibleUnit),
    zValidator('json', restoreOneSchema),
    (c) =>
      restoreItem(c, ACTION.responsibleUnit, ({ responsibility }, personId, recorded, reason) => {
        const item = waiting(responsibility);
        return (
          item && {
            statement: restoreUnitStatement(c.env.DB, personId, item, reason, recorded),
            event: { ...CARE_RESPONSIBILITY_CHANGED, aggregateVersion: item.version },
          }
        );
      }),
  )
  .post(
    '/supporting-unit',
    requirePermission(
      REGISTRY_PERMISSIONS,
      DEATH_CORRECTION_ACTIONS.restoreSupportingUnit,
      ACTION.supportingUnit,
      ['care'],
    ),
    checkedBody(restoreSupportingUnitSchema, ACTION.supportingUnit),
    zValidator('json', restoreSupportingUnitSchema),
    (c) => {
      const { serviceUnitId } = c.req.valid('json');
      return restoreItem(c, ACTION.supportingUnit, ({ supporting }, personId, recorded) => {
        const item = waiting(supporting.find((unit) => unit.serviceUnitId === serviceUnitId));
        return (
          item && {
            statement: restoreSupportingUnitStatement(
              c.env.DB,
              personId,
              c.var.newId(),
              item,
              recorded,
            ),
            event: { ...SUPPORTING_CARE_UNIT_RESTORED, aggregateVersion: item.version },
          }
        );
      });
    },
  );
