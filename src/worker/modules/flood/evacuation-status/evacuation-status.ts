import type { EvacuationStatus, StayingReason } from '@shared/schemas/evacuation-status';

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

/** Instants are ISO timestamps in UTC, so their text sorts as they do. */
const supersedes = (a: StatusRecord, b: StatusRecord) =>
  a.effectiveAt !== b.effectiveAt
    ? a.effectiveAt > b.effectiveAt
    : a.enteredAt !== b.enteredAt
      ? a.enteredAt > b.enteredAt
      : a.version > b.version;
