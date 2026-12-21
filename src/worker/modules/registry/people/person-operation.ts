import type { Context } from 'hono';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { AppEnv } from '../../../platform/http/app-env';
import { refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { effectiveTimeOn, thaiDateOf, todayInThailand } from '../../../platform/thai-calendar';
import { hasStarted, STARTED_ERROR } from '../disposition/disposition-started';
import { latestNoneFact, noneFactStatement, type NoneSubject } from './fact-repository';
import { findPerson, type PersonRow } from './person-repository';

/**
 * What the registry's named operations on a Person's facts share (#16): the
 * Person they are about, their Effective Time, and the refusals they give.
 */

export const registryAction = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: name,
});

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
export const PERSON_NOT_FOUND = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
} as const;

export const FUTURE_DATE: Refusal = {
  code: 'FUTURE_DATE',
  message: 'Nothing is recorded as happening after today',
  status: 422,
};

/**
 * What the Audit Log holds when a Person's status refuses something: only that it did. A
 * refusal never tells a reader of the log what the status is (BEH-050).
 */
export const STATUS_FORBIDS = 'STATUS_FORBIDS';

/** Nothing begins for a Person whose death is confirmed (BEH-014, BEH-015). */
export const PERSON_DECEASED = {
  code: 'PERSON_DECEASED',
  message: 'The Person is Deceased',
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** The death was confirmed while something that cannot begin after it was being saved. */
export const DECEASED_MEANWHILE: ExpectedRefusal = {
  matches: /nothing begins for a deceased person/,
  code: PERSON_DECEASED.code,
  message: PERSON_DECEASED.message,
  auditedAs: PERSON_DECEASED.auditedAs,
};

/** Nothing that places a Person in the registry begins while they are not Active (#22). */
export const PERSON_NOT_ACTIVE = {
  code: 'PERSON_NOT_ACTIVE',
  message: 'The Registration Status of the Person is not Active',
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** A record that should never have existed has no return: its status changes by a reversal alone (#22). */
export const REGISTERED_IN_ERROR = {
  code: 'REGISTERED_IN_ERROR',
  message: 'The record is Registered in Error; a Registry Steward reverses that first',
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** The Person stopped being Active while something that cannot begin after it was being saved. */
export const NOT_ACTIVE_MEANWHILE: ExpectedRefusal = {
  matches: /nothing begins for a person who is not active/,
  code: PERSON_NOT_ACTIVE.code,
  message: PERSON_NOT_ACTIVE.message,
  auditedAs: PERSON_NOT_ACTIVE.auditedAs,
};

/** Nothing new is recorded about a Person whose Data Disposition has started (BEH-016). */
export const DISPOSITION_STARTED = {
  code: 'DISPOSITION_STARTED',
  message: "The Person's Data Disposition has started",
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** It started while something about the Person was being saved. */
export const DISPOSITION_STARTED_MEANWHILE: ExpectedRefusal = {
  matches: STARTED_ERROR,
  code: DISPOSITION_STARTED.code,
  message: DISPOSITION_STARTED.message,
  auditedAs: DISPOSITION_STARTED.auditedAs,
};

/** A change of Registration Status states why (ADR-0008). */
export const REASON_REQUIRED = {
  code: 'REASON_REQUIRED',
  message: 'State why the status changes',
  status: 422,
} as const;

/** A fact already stated, until something ends or withdraws it. */
export const ALREADY_RECORDED = {
  code: 'ALREADY_RECORDED',
  message: 'This is already recorded',
  status: 409,
} as const;

/** A fact is ended once. */
export const ALREADY_ENDED = {
  code: 'ALREADY_ENDED',
  message: 'This is already ended',
  status: 409,
} as const;

/** Nothing ends before it began. */
export const BEFORE_START = {
  code: 'BEFORE_START',
  message: 'An end is dated on or after the day it began',
  status: 422,
} as const;

/** A member of the Person's Care Network the handle does not name. */
export const MEMBER_NOT_FOUND = {
  code: 'MEMBER_NOT_FOUND',
  message: "No such member of this Person's Care Network",
  status: 404,
} as const;

/** "None" never begins before the last one ended: history never says both. */
export const BEFORE_LAST_END = {
  code: 'BEFORE_LAST_END',
  message: 'None is dated on or after the day the last one ended',
  status: 422,
} as const;

/** Nothing in effect begins before the "none" it contradicts began. */
export const BEFORE_NONE_RECORDED = {
  code: 'BEFORE_NONE_RECORDED',
  message: 'This is dated on or after the day none was recorded from',
  status: 422,
} as const;

/**
 * The Person a request is about, by the handle in its path, in the caller's scope;
 * a Person out of reach is answered as none, though the refusal names them (BEH-006). Every
 * operation on the path of a Person's page comes through here, so none begins once their
 * disposition started.
 */
export async function personOf(
  c: Context<AppEnv>,
): Promise<{ row: PersonRow } | { refusal: Refusal }> {
  const personId = await c.var.handles.resolve('person', c.req.param('handle') ?? '');
  const row = personId ? await findPerson(c.env.DB, personId, c.var.organizationScope) : null;
  if (!row) return { refusal: { ...PERSON_NOT_FOUND, target: personId } };
  return (await hasStarted(c.env.DB, row.personId))
    ? { refusal: { ...DISPOSITION_STARTED, target: row.personId } }
    : { row };
}

/** The same Person, for something a death rules out: refused once theirs is confirmed. */
export async function livingPersonOf(
  c: Context<AppEnv>,
): Promise<{ row: PersonRow } | { refusal: Refusal }> {
  const person = await personOf(c);
  return 'row' in person && person.row.vitalStatus === 'deceased'
    ? { refusal: { ...PERSON_DECEASED, target: person.row.personId } }
    : person;
}

/** The same Person, for something only an Active registration allows (#22). */
export async function activePersonOf(
  c: Context<AppEnv>,
): Promise<{ row: PersonRow } | { refusal: Refusal }> {
  const person = await livingPersonOf(c);
  return 'row' in person && person.row.registrationStatus !== 'active'
    ? { refusal: { ...PERSON_NOT_ACTIVE, target: person.row.personId } }
    : person;
}

/** The day a change took effect: today when left out; never after today (#1 story 111). */
export function effectiveDateOf(c: Context<AppEnv>, stated: string | undefined): string | null {
  const today = todayInThailand(c.var.now());
  const date = stated ?? today;
  return date > today ? null : date;
}

/** Who recorded a change, and when. */
export const recordedBy = (c: Context<AppEnv>) => ({
  recordedAt: new Date(c.var.now()).toISOString(),
  recordedBy: c.var.account.userId,
});

/**
 * The withdrawal of a "none" fact that something now in effect from `date`
 * contradicts, if one is stated; refused when it is dated before that "none" began,
 * so history never says nobody and someone over the same days.
 */
export async function withdrawNone(
  c: Context<AppEnv>,
  personId: string,
  subject: NoneSubject,
  date: string,
  effectiveFrom: string,
): Promise<{ changes: D1PreparedStatement[] } | { refusal: Refusal }> {
  const before = await latestNoneFact(c.env.DB, personId, subject);
  if (before?.state !== 'none') return { changes: [] };
  if (date < thaiDateOf(before.effectiveFrom)) {
    return { refusal: { ...BEFORE_NONE_RECORDED, target: personId } };
  }
  return {
    changes: [
      noneFactStatement(c.env.DB, personId, subject, {
        version: before.version + 1,
        state: 'withdrawn',
        // On the day "none" began, it ends no earlier than it was stated.
        effectiveFrom: effectiveFrom < before.effectiveFrom ? before.effectiveFrom : effectiveFrom,
        ...recordedBy(c),
      }),
    ],
  };
}

/** What a Domain Event about one kind of a Person's facts says: its type and schema. */
export interface FactsEvent {
  eventType: string;
  schemaVersion: number;
}

/** The event a change to one kind of the Person's facts writes, with their next version. */
export async function factsChanged(
  c: Context<AppEnv>,
  event: FactsEvent,
  personId: string,
  factCount: (db: D1Database, personId: string) => Promise<number>,
) {
  return c.var.outbox.event({
    ...event,
    aggregateId: personId,
    aggregateVersion: (await factCount(c.env.DB, personId)) + 1,
    payload: {},
  });
}

/**
 * Records that there is none (#1 stories 107, 108): No Caregiver or No Device, an
 * established fact told apart from nothing recorded. Only when none is in effect,
 * from a day on or after the last one ended, and never after today.
 */
export async function recordNone(
  c: Context<AppEnv>,
  {
    audited,
    subject,
    entries,
    inEffect,
    event,
    factCount,
    effectiveDate,
  }: {
    audited: AuditedAction;
    subject: NoneSubject;
    /** The Person's entries of this kind, in effect or ended. */
    entries: (personId: string) => Promise<{ endedFrom: string | null }[]>;
    inEffect: Omit<Refusal, 'target'>;
    event: FactsEvent;
    factCount: (db: D1Database, personId: string) => Promise<number>;
    effectiveDate: string | undefined;
  },
) {
  const person = await personOf(c);
  if ('refusal' in person) return refuse(c, audited, person.refusal);
  const { row } = person;
  const target = row.personId;
  const date = effectiveDateOf(c, effectiveDate);
  if (date === null) return refuse(c, audited, { ...FUTURE_DATE, target });
  const known = await entries(row.personId);
  // None only when nothing is in effect: end them first.
  if (known.some((entry) => entry.endedFrom === null)) {
    return refuse(c, audited, { ...inEffect, target });
  }
  const lastEnd = known
    .map((entry) => entry.endedFrom)
    .filter((end): end is string => end !== null)
    .sort()
    .at(-1);
  if (lastEnd !== undefined && date < thaiDateOf(lastEnd)) {
    return refuse(c, audited, { ...BEFORE_LAST_END, target });
  }
  const before = await latestNoneFact(c.env.DB, row.personId, subject);
  if (before?.state === 'none') return refuse(c, audited, { ...ALREADY_RECORDED, target });
  await commitChange(c.env.DB, {
    changes: [
      noneFactStatement(c.env.DB, row.personId, subject, {
        version: (before?.version ?? 0) + 1,
        state: 'none',
        effectiveFrom: effectiveTimeOn(date, c.var.now(), lastEnd),
        ...recordedBy(c),
      }),
    ],
    events: [await factsChanged(c, event, row.personId, factCount)],
    audit: c.var.audit,
    entry: { ...audited, outcome: 'granted', targetReference: row.personId },
    refusals: [DISPOSITION_STARTED_MEANWHILE],
  });
  return c.json({ recorded: true as const }, 201);
}
