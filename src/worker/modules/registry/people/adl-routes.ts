import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { ADL_CRITERIA_BY_VERSION } from '@shared/modules/adl-criteria';
import {
  ADL_ASSESSMENT_MARKED_IN_ERROR,
  ADL_ASSESSMENT_RECORDED,
  MEMBERSHIP_ENDED,
  MEMBERSHIP_STARTED,
  REGISTRY_MODULE,
} from '@shared/modules/registry';
import { markAdlInErrorSchema, recordAdlAssessmentSchema } from '@shared/schemas/adl';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { todayInThailand } from '../../../platform/thai-calendar';
import { ADL_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { adlStateOf, mayMarkInError, membershipChanges, type MembershipChange } from './adl';
import {
  assessmentCount,
  assessmentHistory,
  assessmentStatement,
  currentAssessment,
  errorStatement,
  membershipStatement,
  membershipVersions,
} from './adl-repository';
import { findPerson } from './person-repository';

const action = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: name,
});

const ACTION = {
  record: action(ADL_ACTIONS.record),
  markInError: action(ADL_ACTIONS.markInError),
} satisfies Record<string, AuditedAction>;

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
} as const;

/**
 * ADL Assessments of one Person, under the person's session-bound handle (#15).
 * A changed condition is a new assessment: no score and no Dependency Level is
 * ever edited (ADR-0005), so there is nothing here that changes one.
 */
export const adlRoutes = new Hono<AppEnv>()
  .post(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, ADL_ACTIONS.record, ACTION.record, ['health']),
    checkedBody(recordAdlAssessmentSchema, ACTION.record),
    zValidator('json', recordAdlAssessmentSchema),
    async (c) => {
      const personId = await c.var.handles.resolve('person', c.req.param('handle') ?? '');
      const row = personId ? await findPerson(c.env.DB, personId, c.var.organizationScope) : null;
      if (!row) return refuse(c, ACTION.record, { ...PERSON_NOT_FOUND, target: personId });
      const input = c.req.valid('json');
      const now = c.var.now();
      if (input.carriedOutOn > todayInThailand(now)) {
        return refuse(c, ACTION.record, {
          code: 'FUTURE_DATE',
          message: 'Nothing is recorded as happening after today',
          status: 422,
        });
      }
      if (ADL_CRITERIA_BY_VERSION[input.criteriaVersion] === undefined) {
        return refuse(c, ACTION.record, {
          code: 'CRITERIA_VERSION_UNKNOWN',
          message: 'The registry holds no Assessment Criteria of this version',
          status: 422,
        });
      }
      const recorded = { at: new Date(now).toISOString(), by: c.var.account.userId };
      const assessmentId = c.var.newId();
      const before = await currentAssessment(c.env.DB, row.personId);
      // The new assessment is current unless one already counting was carried out later.
      const isCurrent = before === null || input.carriedOutOn >= before.carriedOutOn;
      const changes = isCurrent
        ? membershipChanges(
            await membershipVersions(c.env.DB, row.personId),
            adlStateOf(input),
            input.carriedOutOn,
          )
        : [];
      await commitChange(c.env.DB, {
        changes: [
          assessmentStatement(c.env.DB, {
            ...input,
            assessmentId,
            personId: row.personId,
            assessor:
              input.assessor.kind === 'account'
                ? { kind: 'account', userId: recorded.by }
                : { kind: 'named', name: input.assessor.name },
            recordedAt: recorded.at,
            recordedBy: recorded.by,
          }),
          ...changes.map((change) =>
            membershipStatement(c.env.DB, row.personId, assessmentId, change, recorded),
          ),
        ],
        events: [
          c.var.outbox.event({
            ...ADL_ASSESSMENT_RECORDED,
            aggregateId: row.personId,
            aggregateVersion: (await assessmentCount(c.env.DB, row.personId)) + 1,
            payload: {},
          }),
          ...membershipEvents(c, row.personId, changes),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.record, outcome: 'granted', targetReference: row.personId },
      });
      return c.json({ recorded: true as const }, 201);
    },
  )
  .post(
    '/:assessment/error',
    requirePermission(REGISTRY_PERMISSIONS, ADL_ACTIONS.markInError, ACTION.markInError, [
      'health',
    ]),
    checkedBody(markAdlInErrorSchema, ACTION.markInError),
    zValidator('json', markAdlInErrorSchema),
    async (c) => {
      const personId = await c.var.handles.resolve('person', c.req.param('handle') ?? '');
      const row = personId ? await findPerson(c.env.DB, personId, c.var.organizationScope) : null;
      if (!row) return refuse(c, ACTION.markInError, { ...PERSON_NOT_FOUND, target: personId });
      const assessmentId = await c.var.handles.resolve('adl-assessment', c.req.param('assessment'));
      const history = await assessmentHistory(c.env.DB, row.personId);
      const marked = history.find((entry) => entry.assessmentId === assessmentId);
      if (!marked) {
        return refuse(c, ACTION.markInError, { ...ASSESSMENT_NOT_FOUND, target: row.personId });
      }
      if (marked.errorReason !== null) {
        return refuse(c, ACTION.markInError, {
          ...ALREADY_IN_ERROR,
          target: row.personId,
        });
      }
      const now = c.var.now();
      if (!mayMarkInError(marked, c.var.account, now)) {
        return refuse(c, ACTION.markInError, {
          code: 'NOT_YOURS_TO_MARK',
          message:
            'Only its recorder on the day it was recorded, or District Health Office Staff, marks an assessment in error',
          status: 403,
          target: row.personId,
        });
      }
      const reason = c.req.valid('json').reason.trim();
      // A mark always states why: an empty reason is refused here, not only in the form.
      if (reason === '') {
        return refuse(c, ACTION.markInError, {
          code: 'REASON_REQUIRED',
          message: 'State why this assessment was recorded in error',
          status: 422,
          target: row.personId,
        });
      }
      const recorded = { at: new Date(now).toISOString(), by: c.var.account.userId };
      // What counts once it no longer does: the one carried out last of the others.
      const next = history.find((entry) => entry.errorReason === null && entry !== marked) ?? null;
      // What it brought about is undone from the day it took effect, never from the
      // day it is marked: an assessment in error shapes no membership.
      const changes = membershipChanges(
        await membershipVersions(c.env.DB, row.personId),
        adlStateOf(next),
        marked.carriedOutOn,
      );
      await commitChange(c.env.DB, {
        changes: [
          errorStatement(c.env.DB, marked.assessmentId, reason, recorded),
          ...changes.map((change) =>
            membershipStatement(
              c.env.DB,
              row.personId,
              (next ?? marked).assessmentId,
              change,
              recorded,
            ),
          ),
        ],
        events: [
          c.var.outbox.event({
            ...ADL_ASSESSMENT_MARKED_IN_ERROR,
            aggregateId: row.personId,
            aggregateVersion: history.filter((entry) => entry.errorReason !== null).length + 1,
            payload: {},
          }),
          ...membershipEvents(c, row.personId, changes),
        ],
        audit: c.var.audit,
        entry: {
          ...ACTION.markInError,
          outcome: 'granted',
          targetReference: row.personId,
          reason,
        },
        // Two marks at once: the second finds the first already written.
        refusals: [
          {
            matches: /UNIQUE constraint failed: registry_adl_assessment_error\./,
            ...ALREADY_IN_ERROR,
          },
        ],
      });
      return c.json({ markedInError: true as const });
    },
  );

/** An assessment is marked recorded in error once. */
const ALREADY_IN_ERROR = {
  code: 'ALREADY_IN_ERROR',
  message: 'This ADL Assessment is already recorded in error',
  status: 409,
} as const;

/** What an assessment handle of another Person, session or making gets. */
const ASSESSMENT_NOT_FOUND = {
  code: 'ASSESSMENT_NOT_FOUND',
  message: 'No such ADL Assessment of this Person',
  status: 404,
} as const;

/** The events that say which memberships began and ended, one for each version written. */
function membershipEvents(
  c: Context<AppEnv>,
  personId: string,
  changes: readonly MembershipChange[],
): D1PreparedStatement[] {
  return changes.map((change) =>
    c.var.outbox.event({
      ...(change.state === 'member' ? MEMBERSHIP_STARTED : MEMBERSHIP_ENDED),
      aggregateId: personId,
      aggregateVersion: change.version,
      payload: { vulnerabilityGroup: change.vulnerabilityGroup },
    }),
  );
}
