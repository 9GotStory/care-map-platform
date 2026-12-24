import type { Context } from 'hono';
import type { AppEnv } from '../../../platform/http/app-env';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { refuse, type Refusal } from '../../../platform/http/refusal';
import {
  registryContractOf,
  type ListReader,
  type PrimaryResponsibleUnit,
} from '../../registry/public-contract';
import { EVENT_NOT_FOUND, findFloodEvent, type ListedEventRow } from '../events/event-repository';
import { PERSON_NOT_FOUND, standingOnList } from './event-list';

/** They moved, left or died since the list was read, or were never in this event. */
const PERSON_NOT_ON_LIST: Refusal = {
  code: 'PERSON_NOT_ON_LIST',
  message: "This Person is not on the event's list",
  status: 409,
};

/** A refusal as refuse answers it, typed for the client's Hono RPC client. */
type Refused = Awaited<ReturnType<typeof refuse>>;

/** A Person on an open event's list as it stands, found by the handle the list gave. */
export interface PersonOnList {
  event: ListedEventRow;
  personId: string;
  responsibleUnit: PrimaryResponsibleUnit;
  reader: ListReader;
}

/**
 * The open event and the Person a change about someone on its list is for, or the refusal,
 * already recorded, for an event that is closed or unknown, or a Person who is out of this
 * reader's reach or not on the list. Out of reach answers as if they never existed.
 */
export async function personOnOpenList(
  c: Context<AppEnv>,
  action: AuditedAction,
  { eventId, person, closed }: { eventId: string; person: string; closed: Refusal },
): Promise<PersonOnList | Refused> {
  const event = await findFloodEvent(c.env.DB, eventId);
  if (!event) return refuse(c, action, EVENT_NOT_FOUND);
  if (event.closedAt !== null) return refuse(c, action, { ...closed, target: event.eventId });
  const reader = { db: c.env.DB, registry: registryContractOf(c), context: c.var.authorization };
  const named = await c.var.handles.resolve('person', person);
  if (!named) return refuse(c, action, PERSON_NOT_FOUND);
  // Read first: whoever is out of reach has no row here, and is never taken for Unassigned.
  const [responsible] = await reader.registry.responsibleUnits(reader.context, {
    personIds: [named],
  });
  if (!responsible) return refuse(c, action, { ...PERSON_NOT_FOUND, target: named });
  // About the ID that stands, when the one the handle names was merged away (BEH-018).
  const personId = responsible.aliasOf ?? named;
  const standing = await standingOnList(reader, event, personId);
  if (standing !== 'listed') {
    const refusal = standing === 'not_listed' ? PERSON_NOT_ON_LIST : PERSON_NOT_FOUND;
    return refuse(c, action, { ...refusal, target: personId });
  }
  return { event, personId, responsibleUnit: responsible.responsibleUnit, reader };
}
