import type { FloodArea, OverlapDetails } from '@shared/schemas/flood-event';
import type { Context } from 'hono';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { ChangeRefusedError, type ExpectedRefusal } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import { expandArea, type ExpandedArea, type SettledArea } from './area';
import { openEventNamesOver } from './event-repository';

/** Nobody is in two open events at once (Spec #2 story 3); answered with the events in the way. */
const AREA_OVERLAPS = {
  code: 'AREA_OVERLAPS',
  message: 'The area overlaps an open Flood Event',
  status: 409,
} as const satisfies Refusal;

/** Another event took a village first; the database refused this one, whole. */
export const OVERLAPPED_MEANWHILE: ExpectedRefusal = {
  matches: /open flood events share a village/,
  code: AREA_OVERLAPS.code,
  message: AREA_OVERLAPS.message,
};

/**
 * The chosen area as an event may hold it: its places known, and none in another open event.
 * `eventId` is the event it is for, when that is open already.
 */
export async function settleArea(
  c: Context<AppEnv>,
  chosen: FloodArea,
  eventId?: string,
): Promise<SettledArea> {
  const expanded = expandArea(
    await registryContractOf(c).subdistricts(c.var.authorization),
    chosen,
  );
  if ('refusal' in expanded) return expanded;
  const events = await openEventNamesOver(c.env.DB, expanded.area.villageCodes, eventId);
  return events.length > 0
    ? { refusal: { ...AREA_OVERLAPS, details: { events } satisfies OverlapDetails } }
    : expanded;
}

/**
 * What a save the database refused is answered with, already recorded as refused: an event that
 * took a village first is named, as `settleArea` names it.
 */
export async function answerRefused(
  c: Context<AppEnv>,
  error: unknown,
  { villageCodes }: ExpandedArea,
  eventId?: string,
) {
  if (!(error instanceof ChangeRefusedError)) throw error;
  const details =
    error.code === AREA_OVERLAPS.code
      ? ({
          events: await openEventNamesOver(c.env.DB, villageCodes, eventId),
        } satisfies OverlapDetails)
      : undefined;
  return c.json(errorBody(error.code, error.message, details), error.status);
}
