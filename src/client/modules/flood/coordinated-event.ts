import { FLOOD_MODULE } from '@shared/modules/flood';
import type { ErrorCode } from '@shared/schemas/error-code';
import { useQueryClient } from '@tanstack/react-query';
import { openEventsQueryOptions } from '@/features/open-events/queries';
import { failureCode } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { UNKNOWN_CHANGER, villageName } from './flood-labels';
import { eventQueryOptions, type AreaSubdistrict, type FloodEventPage } from './flood-queries';

/** An open event as an Event Coordinator reads it: with what a change is made from. */
export type CoordinatedEvent = FloodEventPage & {
  coordination: NonNullable<FloodEventPage['coordination']>;
};

export const isCoordinated = (event: FloodEventPage): event is CoordinatedEvent =>
  event.coordination !== null;

/** How a change ended by itself: with the event as it was asked to be. */
export type ChangeOutcome =
  | { kind: 'saved'; text: string }
  /** It stands as asked, though this save was not seen to make it so: `what`, and by whom. */
  | { kind: 'already'; what: string; details: readonly string[] };

/** No answer came, and the event turned out to be as asked. */
export const UNANSWERED = 'ไม่ได้รับคำตอบตอนบันทึก';

/**
 * Reads again all that a change of an event shows in, the Module's own reads and the strip, and
 * gives the event as it now stands, or nothing where it can no longer be changed.
 */
export function useReadEventAgain(eventId: string) {
  const queryClient = useQueryClient();
  return async (): Promise<CoordinatedEvent | undefined> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [FLOOD_MODULE.moduleId] }),
      queryClient.invalidateQueries({ queryKey: openEventsQueryOptions.queryKey }),
    ]);
    const event = queryClient.getQueryData(eventQueryOptions(eventId).queryKey);
    return event && isCoordinated(event) ? event : undefined;
  };
}

/**
 * The event as it stands after a change of it failed, if it was changed since `seen`: a colleague's
 * came first, which `overtaken` says, or this one was saved and only its answer was lost.
 */
export function useChangedSince(eventId: string) {
  const readAgain = useReadEventAgain(eventId);
  return async (
    failure: unknown,
    overtaken: ErrorCode,
    versionOf: (event: CoordinatedEvent) => number,
    seen: number,
  ) => {
    const code = failureCode(failure);
    if (code !== undefined && code !== overtaken) return undefined;
    const now = await readAgain();
    return now && versionOf(now) !== seen ? now : undefined;
  };
}

/** Who last changed the event this way, and when, in words; empty when nobody has. */
export function lastChangeText({ history }: FloodEventPage, kind: 'area' | 'correction'): string {
  const latest = history.find((entry) => entry.kind === kind);
  return latest
    ? `โดย ${latest.changedBy ?? UNKNOWN_CHANGER} เมื่อ ${thaiDateTimeOfInstant(latest.changedAt)}`
    : '';
}

/** These villages in words as the server says an area, a whole subdistrict as one: "ต.… ทั้งตำบล · ต.… ม.2 …". */
const placesText = (subdistricts: readonly AreaSubdistrict[], codes: ReadonlySet<string>) =>
  subdistricts
    .flatMap(({ name, villages }) => {
      const named = villages.filter(({ code }) => codes.has(code));
      if (named.length === 0) return [];
      return named.length === villages.length
        ? [`ต.${name} ทั้งตำบล`]
        : [`ต.${name} ${named.map(villageName).join(', ')}`];
    })
    .join(' · ');

/** What moves between two areas, a line each for what is added and what is taken out. */
export function movedLines(
  { subdistricts, villageCodes }: CoordinatedEvent['coordination'],
  chosen: ReadonlySet<string>,
): string[] {
  const added = new Set([...chosen].filter((code) => !villageCodes.includes(code)));
  const removed = new Set(villageCodes.filter((code) => !chosen.has(code)));
  return [
    ...(added.size > 0 ? [`เพิ่ม ${placesText(subdistricts, added)}`] : []),
    ...(removed.size > 0 ? [`นำออก ${placesText(subdistricts, removed)}`] : []),
  ];
}
