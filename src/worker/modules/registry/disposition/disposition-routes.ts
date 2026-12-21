import { zValidator } from '@hono/zod-validator';
import { DATA_DISPOSITION_STARTED } from '@shared/modules/registry';
import {
  dispositionDecisionSchema,
  type DispositionBlocker,
  type ModuleHoldings,
} from '@shared/schemas/data-disposition';
import { Hono, type Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { requirePermissionSet } from '../../../platform/http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { lifecycleProgress } from '../../../platform/lifecycle/progress';
import { commitChange } from '../../../platform/transactions';
import { personOf, registryAction } from '../people/person-operation';
import { DISPOSITION_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { seenToken } from '../seen-token';
import {
  ALREADY_STARTED,
  approvalStatement,
  blockedBy,
  CHANGED_MEANWHILE,
  completedDispositions,
  lastReviews,
  reviewStatement,
  underwayPeople,
  type Review,
} from './disposition-repository';
import { DISPOSITION_VERSION } from './disposition-started';
import { duePeople, type DuePerson } from './due-people';
import { heldCounts, heldRecords } from './held-records';
import { policiesInForce, type DataRetentionPolicy } from './retention-policy';

/** The actions Data Disposition records in the Audit Log. */
const ACTION = {
  read: registryAction(DISPOSITION_ACTIONS.read),
  preview: registryAction(DISPOSITION_ACTIONS.preview),
  review: registryAction(DISPOSITION_ACTIONS.review),
  approve: registryAction(DISPOSITION_ACTIONS.approve),
} satisfies Record<string, AuditedAction>;

/** A preview says how much is held of each kind, health and contact numbers among them. */
const PREVIEW_FIELDS = ['identity', 'residence', 'care', 'health', 'contact'] as const;

const NOT_DUE: Refusal = {
  code: 'NOT_DUE',
  message: 'No retention period of this Person has ended',
  status: 409,
};

const NOT_UNDERWAY: Refusal = {
  code: 'NOT_UNDERWAY',
  message: 'No Data Disposition of such a Person is under way',
  status: 404,
};

const DISPOSITION_BLOCKED: Refusal = {
  code: 'DISPOSITION_BLOCKED',
  message: 'Something keeps this Data Disposition from starting',
  status: 409,
};

const CONSEQUENCES_CHANGED: Refusal = {
  code: CHANGED_MEANWHILE.code,
  message: CHANGED_MEANWHILE.message,
  status: 409,
};

const NOT_REVIEWED: Refusal = {
  code: 'NOT_REVIEWED',
  message: 'Nobody has reviewed this Data Disposition as it stands',
  status: 409,
};

const REVIEWED_BY_YOU: Refusal = {
  code: 'REVIEWED_BY_YOU',
  message: 'Someone other than its reviewer approves a Data Disposition',
  status: 409,
};

/** Why and since when a Person is due, as it is answered. */
const dueView = ({ policy, trigger, since, dueOn }: DuePerson) => ({
  policy,
  trigger,
  since,
  dueOn,
});

/** A disposition as it would start now. */
interface Planned {
  person: DuePerson;
  held: string;
  modules: ModuleHoldings[];
  blockedBy: DispositionBlocker[];
  /** The last review, and whether it was given for what stands now. */
  review: (Review & { stands: boolean }) | null;
  /** All of it as an opaque token. */
  seen: string;
}

/** Works out the disposition of the Person of the path, or why there is none to decide. */
async function planned(
  c: Context<AppEnv>,
  policies: readonly DataRetentionPolicy[],
): Promise<Planned | { refusal: Refusal }> {
  const found = await personOf(c);
  if ('refusal' in found) return found;
  const { personId } = found.row;
  const db = c.env.DB;
  const inForce = policiesInForce(policies, c.var.configuration);
  const [person] = await duePeople(db, inForce, c.var.now(), personId);
  if (!person) return { refusal: { ...NOT_DUE, target: personId } };
  const [held, modules, blockers, reviews] = await Promise.all([
    heldCounts(db, personId),
    c.var.personHoldings.heldBy(db, personId),
    blockedBy(db, personId),
    lastReviews(db, [personId]),
  ]);
  const last = reviews.get(personId);
  const review = last
    ? {
        ...last,
        stands:
          last.held === held &&
          JSON.stringify(last.modules) === JSON.stringify(modules) &&
          last.policy.policyId === person.policy.policyId &&
          last.policy.version === person.policy.version,
      }
    : null;
  return {
    person,
    held,
    modules,
    blockedBy: blockers,
    review,
    seen: await seenToken([
      `policy ${person.policy.policyId} ${person.policy.version} ${person.dueOn}`,
      `held ${held}`,
      ...modules.map(({ moduleId, holds }) => `module ${moduleId} ${holds}`),
      ...blockers,
      `review ${review?.dispositionId ?? 'none'}`,
    ]),
  };
}

/** The disposition to decide on, if it is the one that was shown and nothing is in its way. */
async function toDecide(
  c: Context<AppEnv>,
  policies: readonly DataRetentionPolicy[],
  seen: string,
): Promise<Planned | { refusal: Refusal }> {
  const plan = await planned(c, policies);
  if ('refusal' in plan) return plan;
  const target = plan.person.personId;
  if (plan.seen !== seen) return { refusal: { ...CONSEQUENCES_CHANGED, target } };
  if (plan.blockedBy.length > 0) return { refusal: { ...DISPOSITION_BLOCKED, target } };
  return plan;
}

/**
 * Data Disposition of a Person (ADR-0011; #1 stories 52 and 53; #25), under the policies it is
 * given: Preview, Review and Approval by two people. Each Module then disposes of its own data
 * and confirms, and the registry performs its own final step last.
 */
export const dispositionRoutes = (policies: readonly DataRetentionPolicy[]) =>
  new Hono<AppEnv>()
    .get(
      '/',
      requirePermission(REGISTRY_PERMISSIONS, DISPOSITION_ACTIONS.read, ACTION.read, ['identity']),
      async (c) => {
        const db = c.env.DB;
        const due = await duePeople(
          db,
          policiesInForce(policies, c.var.configuration),
          c.var.now(),
        );
        const reviews = await lastReviews(
          db,
          due.map(({ personId }) => personId),
        );
        const underway = await underwayPeople(db);
        const completed = await completedDispositions(db);
        const names = await displayNamesOf(
          db,
          completed.flatMap(({ reviewedBy, approvedBy }) => [reviewedBy, approvedBy]),
        );
        await c.var.audit.record({
          ...ACTION.read,
          outcome: 'granted',
          details: {
            list: 'data-disposition',
            filters: {},
            resultCount: due.length + underway.length + completed.length,
          },
        });
        c.header('Cache-Control', 'no-store');
        return c.json({
          due: await Promise.all(
            due.map(async (person) => ({
              handle: await c.var.handles.issue('person', person.personId),
              fullName: person.fullName,
              ...dueView(person),
              // The last one, which may no longer stand: the preview says.
              reviewedAt: reviews.get(person.personId)?.reviewedAt ?? null,
            })),
          ),
          underway: await Promise.all(
            underway.map(async ({ personId, fullName, startedAt }) => ({
              handle: await c.var.handles.issue('person', personId),
              fullName,
              startedAt,
            })),
          ),
          completed: completed.map((record) => ({
            ...record,
            reviewedBy: names.get(record.reviewedBy) ?? null,
            approvedBy: names.get(record.approvedBy) ?? null,
          })),
        });
      },
    )
    // Where one that started stands: what each Module confirmed, and what it still waits for.
    .get(
      '/people/:handle/progress',
      requirePermission(REGISTRY_PERMISSIONS, DISPOSITION_ACTIONS.read, ACTION.read, ['identity']),
      async (c) => {
        const db = c.env.DB;
        const personId = await c.var.handles.resolve('person', c.req.param('handle'));
        const [person] = personId ? await underwayPeople(db, personId) : [];
        if (!person) return refuse(c, ACTION.read, { ...NOT_UNDERWAY, target: personId });
        const [modules, holdings, blockers] = await Promise.all([
          lifecycleProgress(db, 'data-disposition', {
            personId: person.personId,
            aggregateVersion: DISPOSITION_VERSION,
          }),
          c.var.personHoldings.heldBy(db, person.personId),
          blockedBy(db, person.personId),
        ]);
        await c.var.audit.record({
          ...ACTION.read,
          outcome: 'granted',
          targetReference: person.personId,
        });
        c.header('Cache-Control', 'no-store');
        return c.json({
          fullName: person.fullName,
          startedAt: person.startedAt,
          modules,
          holdings,
          underHold: blockers.includes('retention_hold'),
        });
      },
    )
    .get(
      '/people/:handle',
      requirePermission(
        REGISTRY_PERMISSIONS,
        DISPOSITION_ACTIONS.preview,
        ACTION.preview,
        PREVIEW_FIELDS,
      ),
      async (c) => {
        const plan = await planned(c, policies);
        if ('refusal' in plan) return refuse(c, ACTION.preview, plan.refusal);
        const { person, review } = plan;
        const names = review
          ? await displayNamesOf(c.env.DB, [review.reviewedBy])
          : new Map<string, string>();
        // A protected read is recorded before anything is returned (ADR-0029).
        await c.var.audit.record({
          ...ACTION.preview,
          outcome: 'granted',
          targetReference: person.personId,
        });
        c.header('Cache-Control', 'no-store');
        return c.json({
          fullName: person.fullName,
          ...dueView(person),
          method: person.method,
          held: heldRecords(plan.held),
          modules: plan.modules,
          blockedBy: plan.blockedBy,
          review: review && {
            reviewedAt: review.reviewedAt,
            reviewedBy: names.get(review.reviewedBy) ?? null,
            stands: review.stands,
          },
          seen: plan.seen,
        });
      },
    )
    .post(
      '/people/:handle/review',
      requirePermission(
        REGISTRY_PERMISSIONS,
        DISPOSITION_ACTIONS.review,
        ACTION.review,
        PREVIEW_FIELDS,
      ),
      checkedBody(dispositionDecisionSchema, ACTION.review),
      zValidator('json', dispositionDecisionSchema),
      async (c) => {
        const plan = await toDecide(c, policies, c.req.valid('json').seen);
        if ('refusal' in plan) return refuse(c, ACTION.review, plan.refusal);
        const { person, held, modules } = plan;
        await commitChange(c.env.DB, {
          changes: [
            reviewStatement(c.env.DB, person, {
              dispositionId: c.var.newId(),
              policy: person.policy,
              held,
              modules,
              reviewedAt: new Date(c.var.now()).toISOString(),
              reviewedBy: c.var.account.userId,
            }),
          ],
          audit: c.var.audit,
          entry: { ...ACTION.review, outcome: 'granted', targetReference: person.personId },
        });
        return c.json({ reviewed: true as const }, 201);
      },
    )
    .post(
      '/people/:handle/approval',
      requirePermission(
        REGISTRY_PERMISSIONS,
        DISPOSITION_ACTIONS.approve,
        ACTION.approve,
        PREVIEW_FIELDS,
      ),
      requirePermissionSet(
        'disposition_approver',
        ACTION.approve,
        'The disposition approver permission is required',
      ),
      checkedBody(dispositionDecisionSchema, ACTION.approve),
      zValidator('json', dispositionDecisionSchema),
      async (c) => {
        const plan = await toDecide(c, policies, c.req.valid('json').seen);
        if ('refusal' in plan) return refuse(c, ACTION.approve, plan.refusal);
        const { person, review } = plan;
        const target = person.personId;
        if (!review?.stands) return refuse(c, ACTION.approve, { ...NOT_REVIEWED, target });
        const by = c.var.account.userId;
        if (review.reviewedBy === by) {
          return refuse(c, ACTION.approve, { ...REVIEWED_BY_YOU, target });
        }
        const unchanged = c.var.personHoldings.unchangedSince(target, review.modules);
        await commitChange(c.env.DB, {
          changes: [
            approvalStatement(c.env.DB, target, review, unchanged, {
              at: new Date(c.var.now()).toISOString(),
              by,
            }),
          ],
          events: [
            c.var.outbox.event({
              ...DATA_DISPOSITION_STARTED,
              aggregateId: target,
              aggregateVersion: DISPOSITION_VERSION,
              payload: {},
            }),
          ],
          audit: c.var.audit,
          entry: { ...ACTION.approve, outcome: 'granted', targetReference: target },
          refusals: [CHANGED_MEANWHILE, ALREADY_STARTED],
        });
        return c.json({ started: true as const }, 201);
      },
    );
