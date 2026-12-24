import { moduleIdSchema } from '../schemas/modules';

/**
 * What the Flood Module's backend and frontend manifests share (ADR-0015): the
 * Module ID they agree on, which never changes, and the name it is shown under.
 */
export const FLOOD_MODULE = {
  moduleId: moduleIdSchema.parse('flood'),
  displayName: 'น้ำท่วม',
} as const;

/** Where the Module serves its Flood Events, under its Module path (#27). */
export const FLOOD_EVENTS_PATH = '/events';

/**
 * The Domain Event written with every declaration: the event ID as the aggregate,
 * version 1, and nothing else. It states a fact and grants nothing (BEH-041).
 */
export const FLOOD_EVENT_DECLARED = {
  eventType: 'flood.event-declared',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every Evacuation Status: the event and the Person as the
 * aggregate, how many records that makes as its version, and never the status itself.
 */
export const EVACUATION_STATUS_RECORDED = {
  eventType: 'flood.evacuation-status-recorded',
  schemaVersion: 1,
  payloadSchema: {},
};

/** The Flood section in the shell: the events, open and closed (information architecture §6). */
export const FLOOD_SECTION_PATH = '/flood';

/** A Flood Event's own page, with its list (#28): where the open-event strip leads. The event ID names no Person. */
export const FLOOD_EVENT_PATH = `${FLOOD_SECTION_PATH}/events/:eventId`;
export const floodEventPath = (eventId: string) =>
  FLOOD_EVENT_PATH.replace(':eventId', encodeURIComponent(eventId));

/** Where a Person found during the event is added to its list (#34). */
export const FLOOD_ADD_PERSON_PATH = `${FLOOD_EVENT_PATH}/add-person`;
export const addPersonPath = (eventId: string) => `${floodEventPath(eventId)}/add-person`;

/** Where an Event Coordinator declares a Flood Event. */
export const FLOOD_DECLARE_PATH = `${FLOOD_SECTION_PATH}/declare`;
