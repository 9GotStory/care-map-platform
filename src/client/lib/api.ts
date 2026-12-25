import {
  apiErrorSchema,
  notApprovedDetailsSchema,
  type ApiErrorResponse,
  type NotApprovedDetails,
} from '@shared/schemas/api-error';
import {
  REGISTRY_BOUNDARIES_PATH,
  REGISTRY_DWELLINGS_PATH,
  REGISTRY_MASTER_DATA_PATH,
  REGISTRY_MODULE,
  REGISTRY_PEOPLE_PATH,
  REGISTRY_REGISTRATION_OPTIONS_PATH,
  REGISTRY_TRANSFER_REQUESTS_PATH,
  REGISTRY_WORK_QUEUES_PATH,
} from '@shared/modules/registry';
import { FLOOD_EVENTS_PATH, FLOOD_MODULE } from '@shared/modules/flood';
import {
  PM25_EPISODES_PATH,
  PM25_FOLLOW_UP_CORRECTIONS_PATH,
  PM25_FOLLOW_UP_OPTIONS_PATH,
  PM25_MODULE,
  PM25_REFERRAL_OUTCOMES_PATH,
  PM25_PEOPLE_PATH,
  PM25_WATCH_PATH,
} from '@shared/modules/pm25';
import { isErrorCode } from '@shared/schemas/error-code';
import { hc } from 'hono/client';
import type { SuccessStatusCode } from 'hono/utils/http-status';
import type {
  AppType,
  BoundaryRoutes,
  CorrectionRoutes,
  DwellingRoutes,
  EvacuationStatusRoutes,
  FloodEnrollmentRoutes,
  FloodEventChangeRoutes,
  FloodEventListRoutes,
  FloodEventRoutes,
  FollowUpOptionsRoutes,
  FollowUpRoutes,
  MasterDataRoutes,
  EquipmentRoutes,
  MonitoringRoutes,
  PersonRoutes,
  Pm25EpisodeRoutes,
  PriorityOverrideRoutes,
  ProtectionRoutes,
  RecordRoutes,
  ReferralOutcomeRoutes,
  RegistrationOptionsRoutes,
  UnitTransferRoutes,
  WatchRoutes,
  WorkQueueRoutes,
  ReadingHistoryRoutes,
} from '../../worker/app';

/** Every request carries the Care Map request header, which the Worker requires for CSRF protection. */
const REQUEST_HEADERS = { 'X-Care-Map-Request': '1' };

export const apiClient = hc<AppType>('/', { headers: REQUEST_HEADERS });

/** The registry's master data routes, served under its Module path while it is Activated. */
export const masterDataClient = hc<MasterDataRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_MASTER_DATA_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The registry's Persons (#12), reached only by session-bound handles. */
export const peopleClient = hc<PersonRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_PEOPLE_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The Dwellings a registration or Relocation chooses from (#17), by session-bound handles. */
export const dwellingsClient = hc<DwellingRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_DWELLINGS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The master data registration chooses from (#12). */
export const registrationOptionsClient = hc<RegistrationOptionsRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_REGISTRATION_OPTIONS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The self-hosted subdistrict boundaries every map is drawn on (#32). */
export const boundariesClient = hc<BoundaryRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_BOUNDARIES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The District Health Office's work queues (Spec #4), reached only by session-bound handles. */
export const workQueuesClient = hc<WorkQueueRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_WORK_QUEUES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The Transfer requests a unit made (#59), reached only by session-bound handles. */
export const unitTransfersClient = hc<UnitTransferRoutes>(
  `/api/modules/${REGISTRY_MODULE.moduleId}${REGISTRY_TRANSFER_REQUESTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** The PM2.5 watch view (#41): the only place the browser gets an Air Quality Reading from. */
export const watchClient = hc<WatchRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_WATCH_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** One subdistrict's readings over time (#42), beside the watch view. */
export const readingHistoryClient = hc<ReadingHistoryRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_WATCH_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** PM2.5 Episodes (#43): read by staff, confirmed or dismissed by an Event Coordinator. */
export const pm25EpisodesClient = hc<Pm25EpisodeRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_EPISODES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** An open episode's follow-up list (#45), its people reached only by session-bound handles. */
export const followUpClient = hc<FollowUpRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_EPISODES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** What a follow-up is recorded by choosing from (#47): declared lists, destinations, screening. */
export const followUpOptionsClient = hc<FollowUpOptionsRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_FOLLOW_UP_OPTIONS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Recording a follow-up within an open episode (#47), of a Person named by the list's handle. */
export const followUpRecordClient = hc<RecordRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_EPISODES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** What became of a referral (#47), named by the handle a Person's history gave. */
export const referralOutcomeClient = hc<ReferralOutcomeRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_REFERRAL_OUTCOMES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Putting a mistaken follow-up right (#47), keeping the original. */
export const followUpCorrectionClient = hc<CorrectionRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_FOLLOW_UP_CORRECTIONS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** An open episode's Protection Actions (#49), seen and recorded; none of them names a Person. */
export const protectionClient = hc<ProtectionRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_EPISODES_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Individual Monitoring (#44): a Person's PM2.5 section, reached only by session-bound handles. */
export const monitoringClient = hc<MonitoringRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_PEOPLE_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Equipment issued to the Dwelling of someone under Individual Monitoring (#50), and its return. */
export const equipmentClient = hc<EquipmentRoutes>(
  `/api/modules/${PM25_MODULE.moduleId}${PM25_PEOPLE_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Flood Events (#27): listed for staff, previewed and declared by an Event Coordinator. */
export const floodEventsClient = hc<FloodEventRoutes>(
  `/api/modules/${FLOOD_MODULE.moduleId}${FLOOD_EVENTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Adjusting an open Flood Event's area, and correcting its name or start (#33). */
export const floodEventChangesClient = hc<FloodEventChangeRoutes>(
  `/api/modules/${FLOOD_MODULE.moduleId}${FLOOD_EVENTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** A Flood Event's list (#28), its people reached only by session-bound handles. */
export const floodEventListClient = hc<FloodEventListRoutes>(
  `/api/modules/${FLOOD_MODULE.moduleId}${FLOOD_EVENTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Recording an Evacuation Status (#29) for someone on a Flood Event's list. */
export const evacuationStatusClient = hc<EvacuationStatusRoutes>(
  `/api/modules/${FLOOD_MODULE.moduleId}${FLOOD_EVENTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Overriding a Person's Evacuation Priority within a Flood Event, and withdrawing it (#31). */
export const priorityOverrideClient = hc<PriorityOverrideRoutes>(
  `/api/modules/${FLOOD_MODULE.moduleId}${FLOOD_EVENTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

/** Adding a Person found during a Flood Event (#34). */
export const floodEnrollmentClient = hc<FloodEnrollmentRoutes>(
  `/api/modules/${FLOOD_MODULE.moduleId}${FLOOD_EVENTS_PATH}`,
  { headers: REQUEST_HEADERS },
);

interface ErrorLikeResponse {
  status: number;
  statusText: string;
  json(): Promise<unknown>;
}

/** The server's error, read through the shared envelope schema; undefined if the body is not one. */
export async function apiError(response: { json(): Promise<unknown> }) {
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => undefined));
  return parsed.success ? parsed.data.error : undefined;
}

export async function parseApiError(response: ErrorLikeResponse): Promise<string> {
  const error = await apiError(response);
  return error?.message || response.statusText || `Request failed with status ${response.status}`;
}

/**
 * The body type Hono RPC infers for the successful responses of a route. A response
 * whose status was left to the default can be any status, so it counts as one.
 */
type OkBody<R> = R extends { status: infer S; json(): Promise<infer T> }
  ? [S & SuccessStatusCode] extends [never]
    ? never
    : T
  : never;

/** How a session can end while a screen is open. */
export type SessionEnd = (
  { kind: 'session-expired' } | ({ kind: 'not-approved' } & NotApprovedDetails)
) & {
  /** It was a save that found it out: what was to be saved was not. */
  unsaved?: boolean;
};

/** The `meta` of a mutation that only reads, so that its failure is never told as a lost save. */
export const READS_ONLY = { readsOnly: true } as const;

/** The session end an error reports, if it reports one. */
export function sessionEndOf(error: ApiErrorResponse['error'] | undefined): SessionEnd | undefined {
  if (error === undefined || !isErrorCode(error.code)) return undefined;
  if (error.code === 'SESSION_EXPIRED') return { kind: 'session-expired' };
  if (error.code === 'NOT_APPROVED') {
    const details = notApprovedDetailsSchema.safeParse(error.details);
    if (details.success) return { kind: 'not-approved', ...details.data };
  }
  return undefined;
}

/** Thrown in place of a screen's own error when the session has ended, so the shell can say so. */
export class SessionEndedError extends Error {
  constructor(readonly end: SessionEnd) {
    super(end.kind);
  }
}

/**
 * The code given to an answer below 500 that is not Care Map's error envelope: something in
 * front of the Worker (an edge limit, say) refused the request, so it certainly did nothing.
 * A failure with no code at all is then one that got no answer, or a 5xx without the envelope,
 * either of which may have been carried out.
 */
export const REFUSED_BEFORE_CARE_MAP = 'REFUSED_BEFORE_CARE_MAP';

/**
 * The body of a successful response, typed from the route; otherwise the error the
 * caller builds from the server's error code and details. TypeScript cannot narrow a generic
 * response by `ok`, so the one cast lives here instead of at every call.
 */
export async function okBody<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(
  response: R,
  toError: (code: string | undefined, details?: unknown) => Error,
): Promise<OkBody<R>> {
  if (response.ok) return (await response.json()) as OkBody<R>;
  const error = await apiError(response);
  const end = sessionEndOf(error);
  if (end) throw new SessionEndedError(end);
  throw toError(
    error?.code ?? (response.status < 500 ? REFUSED_BEFORE_CARE_MAP : undefined),
    error?.details,
  );
}
