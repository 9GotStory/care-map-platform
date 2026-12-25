import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { issueEquipmentSchema, returnEquipmentSchema } from '@shared/schemas/pm25-equipment';
import { Hono } from 'hono';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { thaiDateOf } from '../../../platform/thai-calendar';
import { commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import type { DeclaredCriteria } from '../criteria/criteria';
import { momentOf, monitoredPerson } from '../enrollment/monitored-person';
import { EQUIPMENT_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { equipmentKindsInForce } from './declared-equipment-kinds';
import { equipmentIssuedFor, issueStatement, returnStatement } from './equipment-repository';
import { currentDwellingOf, issuingStanding, type IssuingStanding } from './issuing';

const action = (name: string): AuditedAction => ({ moduleId: PM25_MODULE.moduleId, action: name });

const ISSUE = action(EQUIPMENT_ACTIONS.issue);
const RETURN = action(EQUIPMENT_ACTIONS.return);

/** Who the Person is, whose they are, the enrollment and the reason it cites, and where they live. */
const FIELDS: readonly ProtectedField[] = ['identity', 'residence', 'care', 'health'];

/**
 * What the Audit Log holds when the Person themselves is why: never whether they died, left or
 * are monitored, which those who read the log may not be allowed to know (BEH-050).
 */
const NOT_ISSUABLE = 'NOT_ISSUABLE';

const NOT_ENROLLED = {
  code: 'NOT_ENROLLED',
  message: 'Equipment is issued only for someone under Individual Monitoring',
  status: 409,
  auditedAs: NOT_ISSUABLE,
} as const satisfies Refusal;

/** Why nothing can be issued for the Person, whatever it is. */
const CLOSED: Record<Extract<IssuingStanding, { open: false }>['because'], Refusal> = {
  not_enrolled: NOT_ENROLLED,
  person_not_active: {
    code: 'PERSON_NOT_ACTIVE',
    message: 'Equipment is issued only for an Active Person',
    status: 409,
    auditedAs: NOT_ISSUABLE,
  },
  person_deceased: {
    code: 'PERSON_DECEASED',
    message: 'No equipment is issued for a Deceased Person',
    status: 409,
    auditedAs: NOT_ISSUABLE,
  },
  no_primary_residence: {
    code: 'NO_PRIMARY_RESIDENCE',
    message: 'There is no Dwelling to issue it to',
    status: 409,
    auditedAs: NOT_ISSUABLE,
  },
};

const TYPE_NOT_DECLARED: Refusal = {
  code: 'TYPE_NOT_DECLARED',
  message: 'The kind is chosen from the declared list',
  status: 422,
};

const DWELLING_CHANGED: Refusal = {
  code: 'CHANGED_MEANWHILE',
  message: 'The Person no longer lives at the Dwelling the page showed',
  status: 409,
};

/** The client gave the same ID to two different items: neither is taken for the other. */
const RECORD_ID_TAKEN = {
  code: 'RECORD_ID_TAKEN',
  message: 'This record ID names another item',
  status: 409,
} as const satisfies Refusal;

const BEFORE_START: Refusal = {
  code: 'BEFORE_START',
  message: 'Equipment is issued on or after the day the enrollment began',
  status: 422,
};

const EQUIPMENT_NOT_FOUND: Refusal = {
  code: 'EQUIPMENT_NOT_FOUND',
  message: 'No such equipment issued for this Person',
  status: 404,
};

const ALREADY_RETURNED = {
  code: 'ALREADY_RETURNED',
  message: 'The return of this item was already recorded',
  status: 409,
} as const satisfies Refusal;

const BEFORE_ISSUE: Refusal = {
  code: 'BEFORE_ISSUE',
  message: 'A return is dated on or after the day the item was issued',
  status: 422,
};

/** Equipment lent to the Dwelling of a Person under Individual Monitoring (Spec #3 stories 71, 72). */
export const equipmentRoutes = (criteria: DeclaredCriteria) =>
  new Hono<AppEnv>()
    .post(
      '/:handle/equipment',
      requirePermission(PM25_PERMISSIONS, EQUIPMENT_ACTIONS.issue, ISSUE, FIELDS),
      checkedBody(issueEquipmentSchema, ISSUE),
      zValidator('json', issueEquipmentSchema),
      async (c) => {
        const found = await monitoredPerson(c, criteria);
        if ('refusal' in found) return refuse(c, ISSUE, found.refusal);
        const { personId } = found.person;
        const { record, kind, dwelling, effectiveDate } = c.req.valid('json');
        const dwellingId = await c.var.handles.resolve('dwelling', dwelling);
        // Looked for first, as a save sent again may find much changed since it was made.
        const earlierSave = (await equipmentIssuedFor(c.env.DB, personId)).find(
          ({ equipmentId }) => equipmentId === record,
        );
        if (earlierSave) {
          // Saved before, and sent again because the answer never came back: recorded once.
          const repeat =
            earlierSave.issued.enteredBy === c.var.account.userId &&
            earlierSave.kind === kind &&
            earlierSave.dwellingId === dwellingId &&
            // Left out, it stands for the day first given.
            (effectiveDate ?? thaiDateOf(earlierSave.issued.effectiveAt)) ===
              thaiDateOf(earlierSave.issued.effectiveAt);
          if (!repeat) return refuse(c, ISSUE, { ...RECORD_ID_TAKEN, target: personId });
          await c.var.audit.record({
            ...ISSUE,
            outcome: 'granted',
            reason: 'ALREADY_RECORDED',
            targetReference: personId,
          });
          return c.json({ issued: true as const }, 201);
        }
        const standing = issuingStanding(found.person, await currentDwellingOf(c, found.person));
        if (!standing.open) {
          return refuse(c, ISSUE, { ...CLOSED[standing.because], target: personId });
        }
        const kinds = equipmentKindsInForce();
        if (!kinds?.kinds.some(({ code }) => code === kind)) {
          return refuse(c, ISSUE, { ...TYPE_NOT_DECLARED, target: personId });
        }
        if (dwellingId === undefined || dwellingId !== standing.dwelling.dwellingId) {
          return refuse(c, ISSUE, { ...DWELLING_CHANGED, target: personId });
        }
        const issued = momentOf(c, found.person, effectiveDate, [
          { instant: standing.enrollment.started.effectiveAt, refusal: BEFORE_START },
        ]);
        if ('refusal' in issued) return refuse(c, ISSUE, { ...issued.refusal, target: personId });
        const guard = await registryContractOf(c).newReferences(c.var.authorization, {
          personIds: [personId],
        });
        await commitChange(c.env.DB, {
          changes: [
            ...guard.changes,
            issueStatement(c.env.DB, {
              equipmentId: record,
              enrollmentId: standing.enrollment.enrollmentId,
              dwellingId,
              kind,
              kindsVersion: kinds.version,
              issued,
            }),
          ],
          audit: c.var.audit,
          entry: { ...ISSUE, outcome: 'granted', targetReference: personId },
          refusals: [
            ...guard.refusals,
            // Two saves of one item at once: the second finds the first already written.
            {
              matches: /UNIQUE constraint failed: pm25_issued_equipment\.equipment_id/,
              ...RECORD_ID_TAKEN,
            },
            // The enrollment ended as this was saved.
            { matches: /only under a PM2\.5 enrollment in effect/, ...NOT_ENROLLED },
          ],
        });
        return c.json({ issued: true as const }, 201);
      },
    )
    // Whatever has become of the Person since, for equipment is often fetched only afterwards.
    .post(
      '/:handle/equipment/return',
      requirePermission(PM25_PERMISSIONS, EQUIPMENT_ACTIONS.return, RETURN, FIELDS),
      checkedBody(returnEquipmentSchema, RETURN),
      zValidator('json', returnEquipmentSchema),
      async (c) => {
        const found = await monitoredPerson(c, criteria);
        if ('refusal' in found) return refuse(c, RETURN, found.refusal);
        const { personId } = found.person;
        const { equipment, effectiveDate } = c.req.valid('json');
        const equipmentId = await c.var.handles.resolve('issued-equipment', equipment);
        const item = (await equipmentIssuedFor(c.env.DB, personId)).find(
          (each) => each.equipmentId === equipmentId,
        );
        if (!item) return refuse(c, RETURN, { ...EQUIPMENT_NOT_FOUND, target: personId });
        if (item.returned) return refuse(c, RETURN, { ...ALREADY_RETURNED, target: personId });
        const returned = momentOf(c, found.person, effectiveDate, [
          { instant: item.issued.effectiveAt, refusal: BEFORE_ISSUE },
        ]);
        if ('refusal' in returned) {
          return refuse(c, RETURN, { ...returned.refusal, target: personId });
        }
        const guard = await registryContractOf(c).newReferences(c.var.authorization, {
          personIds: [personId],
        });
        await commitChange(c.env.DB, {
          changes: [...guard.changes, returnStatement(c.env.DB, item.equipmentId, returned)],
          audit: c.var.audit,
          entry: { ...RETURN, outcome: 'granted', targetReference: personId },
          refusals: [
            ...guard.refusals,
            { matches: /the issued equipment was already returned/, ...ALREADY_RETURNED },
          ],
        });
        return c.json({ returned: true as const });
      },
    );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type EquipmentRoutes = ReturnType<typeof equipmentRoutes>;
