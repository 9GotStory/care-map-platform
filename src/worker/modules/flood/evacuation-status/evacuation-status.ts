import type { EvacuationStatus, StayingReason } from '@shared/schemas/evacuation-status';
import { toTheMinute } from '../to-the-minute';

/**
 * Evacuation Status (GLOSSARY) as Flood's records hold it: pure domain rules, free of the
 * Cloudflare runtime (ADR-0012).
 */

/** One record of a Person's evacuation in one event; version counts them as they were entered. */
export interface StatusRecord {
  personId: string;
  version: number;
  status: EvacuationStatus;
  /** Evacuated: one of these two, and for no other status. */
  evacuationLocationId: string | null;
  elsewhereNote: string | null;
  stayingReason: StayingReason | null;
  unreachableNote: string | null;
  effectiveAt: string;
  enteredAt: string;
  enteredBy: string;
  /** The Service Unit it was recorded for; null for the District Health Office. */
  serviceUnitId: string | null;
}

/**
 * The record that says how a Person stands now: the latest by Effective Time, and of those
 * that took effect together the one entered last. A late entry for an earlier time only
 * joins the history (Spec #2 story 50).
 */
export const currentOf = (records: readonly StatusRecord[]): StatusRecord | undefined =>
  records.reduce<StatusRecord | undefined>(
    (current, record) => (current === undefined || supersedes(record, current) ? record : current),
    undefined,
  );

/** Where these records of one Person leave them: with none at all, not yet contacted (GLOSSARY). */
export const statusBy = (records: readonly StatusRecord[]): EvacuationStatus =>
  currentOf(records)?.status ?? 'not_contacted';

/** Each Person's own records among these, in the order they come. */
export function recordsByPerson(
  records: readonly StatusRecord[],
): (personId: string) => readonly StatusRecord[] {
  const byPerson = new Map<string, StatusRecord[]>();
  for (const record of records) {
    const own = byPerson.get(record.personId);
    if (own) own.push(record);
    else byPerson.set(record.personId, [record]);
  }
  return (personId) => byPerson.get(personId) ?? [];
}

/** Instants are ISO timestamps in UTC, so their text sorts as they do. */
const supersedes = (a: StatusRecord, b: StatusRecord) =>
  a.effectiveAt !== b.effectiveAt
    ? a.effectiveAt > b.effectiveAt
    : a.enteredAt !== b.enteredAt
      ? a.enteredAt > b.enteredAt
      : a.version > b.version;

/** What a record says of a Person, apart from its times. */
const said = (record: StatusRecord) =>
  JSON.stringify([
    record.personId,
    record.version,
    record.enteredBy,
    record.status,
    record.evacuationLocationId,
    record.elsewhereNote,
    record.stayingReason,
    record.unreachableNote,
  ]);

/**
 * Whether an update is a record already made, saved again because its answer never arrived:
 * the same account said the same thing, having seen the same version. With no time stated,
 * both took effect as they were entered, so their times differ and say nothing.
 */
export const isRepeat = (
  update: StatusRecord,
  recorded: StatusRecord,
  { timeStated }: { timeStated: boolean },
): boolean =>
  said(update) === said(recorded) &&
  (timeStated
    ? update.effectiveAt === recorded.effectiveAt
    : toTheMinute(Date.parse(recorded.enteredAt)) === Date.parse(recorded.effectiveAt));
