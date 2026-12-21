import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import {
  recordProtectionActionSchema,
  type ProtectionActionView,
  type ProtectionSubdistrictChoice,
} from '@shared/schemas/pm25-protection';
import { Hono, type Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { organizationOf, recordedStampOf } from '../../../platform/accounts/recorded-stamp';
import { ownOrganization } from '../../../platform/accounts/recording-unit';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { subdistrictsOf } from '../../../platform/configuration';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import {
  registryContractOf,
  type ServiceUnitName,
  type SubdistrictName,
} from '../../registry/public-contract';
import { namingOf } from '../episodes/area';
import { visibleEpisode } from '../episodes/visible-episode';
import { EFFECTIVE_BEFORE_EPISODE, effectiveTimeOf } from '../follow-up/follow-up-values';
import { PM25_PERMISSIONS, PROTECTION_ACTIONS } from '../permissions';
import { declaredType, protectionTypesInForce } from './declared-protection-types';
import {
  protectionActionById,
  protectionActionsOf,
  protectionActionStatement,
  type ProtectionActionRow,
} from './protection-repository';
import { totalsOf } from './protection-totals';

const RECORD = { moduleId: PM25_MODULE.moduleId, action: PROTECTION_ACTIONS.record };
const VIEW = { moduleId: PM25_MODULE.moduleId, action: PROTECTION_ACTIONS.view };

const SUBDISTRICT_OUT_OF_SCOPE: Refusal = {
  code: 'SUBDISTRICT_OUT_OF_SCOPE',
  message: 'The subdistrict is outside the Geographic Scope',
  status: 422,
};

/** In V1 a Protection Action is recorded only within an episode someone confirmed and nobody has closed. */
const EPISODE_NOT_OPEN: Refusal = {
  code: 'EPISODE_NOT_OPEN',
  message: 'A Protection Action is recorded only within a confirmed, open episode',
  status: 409,
};

/** The client gave the same ID to two different actions: neither is taken for the other. */
const ACTION_ID_TAKEN = {
  code: 'ACTION_ID_TAKEN',
  message: 'This action ID names another Protection Action',
  status: 409,
} as const satisfies Refusal;

const TYPE_NOT_DECLARED: Refusal = {
  code: 'TYPE_NOT_DECLARED',
  message: 'The type is chosen from the declared list',
  status: 422,
};

/** What the names of things read as now. */
interface Naming {
  subdistricts: readonly SubdistrictName[];
  units: readonly ServiceUnitName[];
  people: ReadonlyMap<string, string>;
}

/** The names now of the places, units and recorders these rows mention. */
async function namingFor(
  c: Context<AppEnv>,
  rows: readonly ProtectionActionRow[],
): Promise<Naming> {
  const registry = registryContractOf(c);
  const [subdistricts, units, people] = await Promise.all([
    registry.subdistrictNames(c.var.authorization),
    registry.serviceUnitNames(c.var.authorization),
    displayNamesOf(
      c.env.DB,
      rows.map(({ enteredBy }) => enteredBy),
    ),
  ]);
  return { subdistricts, units, people };
}

function viewOf(row: ProtectionActionRow, naming: Naming): ProtectionActionView {
  // Every version of the list stays declared, so a type it was chosen from always has its unit.
  const type = declaredType(row.typesVersion, row.type);
  return {
    subdistrict: {
      code: row.subdistrictCode,
      name: namingOf(naming.subdistricts)(row.subdistrictCode),
    },
    type: row.type,
    label: type?.label ?? row.type,
    quantity: row.quantity,
    unit: type?.unit ?? '',
    recorded: recordedStampOf(row, naming.people, naming.units),
  };
}

/** Area-based Protection within a PM2.5 Episode (Spec #3 stories 63–70): no Person is named. */
export const protectionRoutes = new Hono<AppEnv>()
  .get(
    '/:episodeId/protection-actions',
    requirePermission(PM25_PERMISSIONS, PROTECTION_ACTIONS.view, VIEW),
    async (c) => {
      const found = await visibleEpisode(c, c.req.param('episodeId'));
      if ('refusal' in found) return refuse(c, VIEW, found.refusal);
      const { episodeId, subdistrictCodes } = found.episode;
      const rows = await protectionActionsOf(c.env.DB, episodeId);
      const naming = await namingFor(c, rows);
      const declared = protectionTypesInForce()?.types ?? [];
      const nameOf = namingOf(naming.subdistricts);
      const counted = rows.map((row) => ({ row, view: viewOf(row, naming) }));
      return c.json({
        types: declared,
        actions: counted.map(({ view }) => view),
        totals: totalsOf(
          counted,
          declared.map(({ code }) => code),
        ),
        subdistricts: subdistrictsOf(c.var.configuration).map(
          (code): ProtectionSubdistrictChoice => ({
            code,
            name: nameOf(code),
            inArea: subdistrictCodes.includes(code),
          }),
        ),
        recorder: organizationOf(ownOrganization(c.var.account), naming.units),
      });
    },
  )
  .post(
    '/:episodeId/protection-actions',
    requirePermission(PM25_PERMISSIONS, PROTECTION_ACTIONS.record, RECORD),
    checkedBody(recordProtectionActionSchema, RECORD),
    zValidator('json', recordProtectionActionSchema),
    async (c) => {
      const sent = c.req.valid('json');
      const found = await visibleEpisode(c, c.req.param('episodeId'));
      if ('refusal' in found) return refuse(c, RECORD, found.refusal);
      const { episodeId, status, decidedAt } = found.episode;
      // Looked for first, as a save sent again may find the episode closed since it was made.
      const earlierSave = await protectionActionById(c.env.DB, sent.action);
      if (earlierSave) {
        // Saved before, and sent again because the answer never came back: recorded once.
        const repeat =
          earlierSave.episodeId === episodeId &&
          earlierSave.enteredBy === c.var.account.userId &&
          earlierSave.subdistrictCode === sent.subdistrictCode &&
          earlierSave.type === sent.type &&
          earlierSave.quantity === sent.quantity &&
          // Left out, it stands for the time first given.
          (sent.effectiveAt === undefined ||
            Date.parse(sent.effectiveAt) === Date.parse(earlierSave.effectiveAt));
        if (!repeat) return refuse(c, RECORD, { ...ACTION_ID_TAKEN, target: episodeId });
        await c.var.audit.record({
          ...RECORD,
          outcome: 'granted',
          reason: 'ALREADY_RECORDED',
          targetReference: episodeId,
        });
        const naming = await namingFor(c, [earlierSave]);
        return c.json({ protectionAction: viewOf(earlierSave, naming) }, 201);
      }
      if (status !== 'confirmed' || decidedAt === null) {
        return refuse(c, RECORD, { ...EPISODE_NOT_OPEN, target: episodeId });
      }
      // Any subdistrict of the Geographic Scope, not only the episode's area (story 63).
      if (!subdistrictsOf(c.var.configuration).includes(sent.subdistrictCode)) {
        return refuse(c, RECORD, { ...SUBDISTRICT_OUT_OF_SCOPE, target: episodeId });
      }
      const types = protectionTypesInForce();
      if (!types?.types.some(({ code }) => code === sent.type)) {
        return refuse(c, RECORD, { ...TYPE_NOT_DECLARED, target: episodeId });
      }
      const now = c.var.now();
      const effectiveAt = effectiveTimeOf(sent.effectiveAt, {
        now,
        byDefault: now,
        notBefore: { instant: decidedAt, refusal: EFFECTIVE_BEFORE_EPISODE },
      });
      if (typeof effectiveAt !== 'number') {
        return refuse(c, RECORD, { ...effectiveAt.refusal, target: episodeId });
      }
      const row: ProtectionActionRow = {
        actionId: sent.action,
        episodeId,
        subdistrictCode: sent.subdistrictCode,
        type: sent.type,
        typesVersion: types.version,
        quantity: sent.quantity,
        effectiveAt: new Date(effectiveAt).toISOString(),
        enteredAt: new Date(now).toISOString(),
        enteredBy: c.var.account.userId,
        serviceUnitId: ownOrganization(c.var.account),
      };
      // Worked out before the save, so that nothing after it can fail and deny it.
      const naming = await namingFor(c, [row]);
      await commitChange(c.env.DB, {
        changes: [protectionActionStatement(c.env.DB, row)],
        audit: c.var.audit,
        entry: { ...RECORD, outcome: 'granted', targetReference: episodeId },
        refusals: [
          // Two saves of one action at once: the second finds the first already written.
          {
            matches: /UNIQUE constraint failed: pm25_protection_action\.action_id/,
            ...ACTION_ID_TAKEN,
          },
        ],
      });
      return c.json({ protectionAction: viewOf(row, naming) }, 201);
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type ProtectionRoutes = typeof protectionRoutes;
