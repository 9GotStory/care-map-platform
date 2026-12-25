import type { ListReader } from '../../registry/public-contract';
import { membersOf } from '../event-list/event-list';

/** How many people a change of an open event's area moves (Spec #2 story 8), as counts: never who. */
export interface AreaMovement {
  joining: number;
  leaving: number;
  /** Of those leaving, who is recorded as awaiting evacuation: they still are, off the list. */
  leavingAwaiting: number;
}

/**
 * Who joins the event's list and who leaves it when its area becomes these villages. Each Person
 * is on it by the one village they live in, so only the villages that change are read.
 */
export async function movementTo(
  reader: ListReader,
  { eventId, villageCodes: before }: { eventId: string; villageCodes: readonly string[] },
  after: readonly string[],
): Promise<AreaMovement> {
  const listedIn = async (villageCodes: readonly string[]) =>
    villageCodes.length === 0
      ? []
      : (await membersOf(reader, { eventId, villageCodes }, undefined)).members;
  const [joining, leaving] = await Promise.all([
    listedIn(after.filter((code) => !before.includes(code))),
    listedIn(before.filter((code) => !after.includes(code))),
  ]);
  return {
    joining: joining.length,
    leaving: leaving.length,
    leavingAwaiting: leaving.filter(({ status }) => status === 'awaiting').length,
  };
}
