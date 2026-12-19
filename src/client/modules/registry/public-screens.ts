/**
 * The registry's screens that a Feature Module shows within its own, and the only part of the
 * registry's client another Module imports, as its Public Contract is on the server (ADR-0013).
 */
export { EmergencyRegistration } from './emergency-registration';
export type { FoundPerson } from './people-queries';
