import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { ADL_ASSESSMENT_MARKED_IN_ERROR, REGISTRY_MODULE } from '@shared/modules/registry';
import { markAdlInErrorSchema, recordAdlAssessmentSchema } from '@shared/schemas/adl';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { ADL_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { adlStateOf, mayMarkInError, membershipChanges } from './adl';
import { assessmentToRecord } from './adl-recording';
import {
  assessmentHistory,
  errorStatement,
  membershipStatement,
  membershipVersions,
} from './adl-repository';
import {
  activePersonOf,
  DECEASED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
  REGISTERED_IN_ERROR,
} from './person-operation';
import { membershipEvents } from './membership-events';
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
      const person = await activePersonOf(c);
      if ('refusal' in person) return refuse(c, ACTION.record, person.refusal);
      const { row } = person;
      const input = c.req.valid('json');
      const now = c.var.now();
      const recording = await assessmentToRecord(c, row.personId, input);
      if ('refusal' in recording) return refuse(c, ACTION.record, recording.refusal);
      const { assessmentId, isCurrent } = recording;
      const recorded = { at: new Date(now).toISOString(), by: c.var.account.userId };
      const changes = isCurrent
        ? membershipChanges(
            await membershipVersions(c.env.DB, row.personId),
            adlStateOf(input),
            input.carriedOutOn,
          )
        : [];
      await commitChange(c.env.DB, {
        changes: [
          recording.statement,
          ...changes.map((change) =>
            membershipStatement(c.env.DB, row.personId, assessmentId, change, recorded),
          ),
        ],
        events: [recording.event, ...membershipEvents(c.var.outbox, row.personId, changes)],
        audit: c.var.audit,
        entry: { ...ACTION.record, outcome: 'granted', targetReference: row.personId },
        refusals: [DECEASED_MEANWHILE, NOT_ACTIVE_MEANWHILE],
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
      // Its memberships could only end, and a reversal begins none again: it is reversed first (#22).
      if (row.registrationStatus === 'registered_in_error') {
        return refuse(c, ACTION.markInError, { ...REGISTERED_IN_ERROR, target: row.personId });
      }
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
      // For someone Deceased it ends nothing more, and none begins (#21).
      const changes =
        row.vitalStatus === 'deceased'
          ? []
          : membershipChanges(
              await membershipVersions(c.env.DB, row.personId),
              adlStateOf(next),
              marked.carriedOutOn,
            )
              // Nor does any begin for someone who is not Active (#22).
              .filter(({ state }) => state === 'ended' || row.registrationStatus === 'active');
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
          ...membershipEvents(c.var.outbox, row.personId, changes),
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
          DECEASED_MEANWHILE,
          NOT_ACTIVE_MEANWHILE,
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
