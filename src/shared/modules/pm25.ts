import { moduleIdSchema } from '../schemas/modules';

/**
 * What the PM2.5 Module's backend and frontend manifests share (ADR-0015): the
 * Module ID they agree on, which never changes, and the name it is shown under.
 */
export const PM25_MODULE = {
  moduleId: moduleIdSchema.parse('pm25'),
  displayName: 'ฝุ่น PM2.5',
} as const;

/** Where the Module serves its watch view, under its Module path (#41). */
export const PM25_WATCH_PATH = '/watch';

/** The PM2.5 section in the shell, which opens to the watch view (information architecture §7). */
export const PM25_SECTION_PATH = '/pm25';

/** A PM2.5 Episode's own page (#43): where the open-event strip leads. The episode ID names no Person. */
export const PM25_EPISODE_PATH = `${PM25_SECTION_PATH}/episodes/:episodeId`;
export const pm25EpisodePath = (episodeId: string) =>
  PM25_EPISODE_PATH.replace(':episodeId', encodeURIComponent(episodeId));

/** One subdistrict's readings over time (#42). A subdistrict code is master data and names no Person. */
export const PM25_READING_HISTORY_PATH = `${PM25_SECTION_PATH}/subdistricts/:subdistrictCode`;
export const pm25ReadingHistoryPath = (subdistrictCode: string) =>
  PM25_READING_HISTORY_PATH.replace(':subdistrictCode', encodeURIComponent(subdistrictCode));

/**
 * The kinds of PM2.5 criteria the health officer approves (OI-26), each declared in
 * versions. What depends on a kind is off while no version of it is approved (#43).
 */
export const CRITERIA_KINDS = [
  'enrollment',
  'episode_rules',
  'level_bands',
  'warning_sign_screening',
  'follow_up_guidance',
  'hazard_risk_assessment',
] as const;
export type CriteriaKind = (typeof CRITERIA_KINDS)[number];

/** The subdistricts an episode's Domain Events name, by their codes: master data, never a Person's. */
const SUBDISTRICT_CODES = {
  kind: 'list',
  of: { kind: 'area-code', level: 'subdistrict' },
} as const;

/**
 * The Domain Event written when an episode is proposed: the episode ID as the aggregate, its
 * status and its subdistrict codes, and no personal data (BEH-063). It enrols nobody,
 * contacts nobody and grants nothing (BEH-046).
 */
export const PM25_EPISODE_PROPOSED = {
  eventType: 'pm25.episode-proposed',
  schemaVersion: 1,
  payloadSchema: {
    status: { kind: 'code', oneOf: ['proposed'] },
    subdistrictCodes: SUBDISTRICT_CODES,
  },
} as const;

/** Where the Module serves its episodes, under its Module path (#43). */
export const PM25_EPISODES_PATH = '/episodes';

/** Where the Module serves what it holds of a Person, under its Module path (#44). */
export const PM25_PEOPLE_PATH = '/people';

/** The Domain Event written when an Event Coordinator confirms an episode; it carries what a proposal's does. */
export const PM25_EPISODE_CONFIRMED = {
  eventType: 'pm25.episode-confirmed',
  schemaVersion: 1,
  payloadSchema: {
    status: { kind: 'code', oneOf: ['confirmed'] },
    subdistrictCodes: SUBDISTRICT_CODES,
  },
} as const;

/** The Domain Event written when an Event Coordinator dismisses a proposal; the reason stays in the Module. */
export const PM25_EPISODE_DISMISSED = {
  eventType: 'pm25.episode-dismissed',
  schemaVersion: 1,
  payloadSchema: {
    status: { kind: 'code', oneOf: ['dismissed'] },
    subdistrictCodes: SUBDISTRICT_CODES,
  },
} as const;

/** The Domain Event written when an Event Coordinator adjusts an open episode's area: the area now in force. */
export const PM25_EPISODE_AREA_ADJUSTED = {
  eventType: 'pm25.episode-area-adjusted',
  schemaVersion: 1,
  payloadSchema: {
    status: { kind: 'code', oneOf: ['confirmed'] },
    subdistrictCodes: SUBDISTRICT_CODES,
  },
} as const;

/** Where the Module serves what a follow-up is recorded by choosing from (#47), under its Module path. */
export const PM25_FOLLOW_UP_OPTIONS_PATH = '/follow-up-options';

/** Where the Module records what became of a referral (#47), even after its episode closed. */
export const PM25_REFERRAL_OUTCOMES_PATH = '/referral-outcomes';

/** Where the Module puts a mistaken follow-up right (#47), keeping the original. */
export const PM25_FOLLOW_UP_CORRECTIONS_PATH = '/follow-up-corrections';
