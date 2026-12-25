import type { SignedInAccount } from '../../platform/accounts/account-repository';
import { authorize, type ModulePermissions } from '../../platform/authorization/authorization';
import { isEventCoordinatorFor } from '../../platform/authorization/event-coordinator';
import type { EpisodeStatus } from './episodes/episode-repository';

/**
 * The PM2.5 Module's permissions (ADR-0009, ADR-0015). Service Unit Staff and
 * District Health Office Staff watch the air; a System Administrator does not.
 */
export const READING_ACTIONS = { view: 'reading.view' } as const;

/** PM2.5 Episodes (#43): seen by the staff who watch the air, decided by an Event Coordinator. */
export const EPISODE_ACTIONS = {
  view: 'episode.view',
  /** Seeing a proposal that was dismissed, and why: the District Health Office's (Spec #3 story 82). */
  viewDismissed: 'episode.view-dismissed',
  decide: 'episode.decide',
} as const;

/**
 * Individual Monitoring (#44): seeing a Person's PM2.5 section, enrolling them and ending it. A
 * unit for its own people, the District Health Office for anyone; provisional until OI-52
 * names the holders (Product Owner, 2026-12-16).
 */
export const MONITORING_ACTIONS = {
  view: 'monitoring.view',
  /** The follow-up list of an episode (#45). */
  viewList: 'monitoring.view-list',
  enroll: 'monitoring.enroll',
  end: 'monitoring.end',
  /** Recording a follow-up within an open episode (#47). */
  record: 'monitoring.record',
  /** Recording what became of a referral, even after the episode closed (#47). */
  recordOutcome: 'monitoring.record-outcome',
  /** Putting a mistaken follow-up right with a reason, within the open episode (#47). */
  correct: 'monitoring.correct',
} as const;

/**
 * Equipment issued to the Dwelling of someone under Individual Monitoring (#50): held as
 * Individual Monitoring is, and as provisionally (OI-52; Product Owner, 2026-12-25).
 */
export const EQUIPMENT_ACTIONS = {
  issue: 'equipment.issue',
  /** Recording that it came back, whatever has become of the Person since. */
  return: 'equipment.return',
} as const;

/**
 * Area-based Protection (#49): what was done for the public in a subdistrict. Any unit and the
 * District Health Office record it for any subdistrict, and see every unit's, as none names a
 * Person (Spec #3 stories 63–69).
 */
export const PROTECTION_ACTIONS = {
  view: 'protection.view',
  record: 'protection.record',
} as const;

const WATCHING = [READING_ACTIONS.view, EPISODE_ACTIONS.view];

const PROTECTING = Object.values(PROTECTION_ACTIONS);

const MONITORING = [...Object.values(MONITORING_ACTIONS), ...Object.values(EQUIPMENT_ACTIONS)];

/** District Health Office Staff's; deciding needs the Event Coordinator permission set besides (OI-52). */
const COORDINATING = [EPISODE_ACTIONS.viewDismissed, EPISODE_ACTIONS.decide];

export const PM25_PERMISSIONS: ModulePermissions = {
  namespace: 'pm25',
  actions: [...WATCHING, ...MONITORING, ...PROTECTING, ...COORDINATING],
  roleGrants: {
    service_unit_staff: [...WATCHING, ...MONITORING, ...PROTECTING],
    district_health_office_staff: [...WATCHING, ...MONITORING, ...PROTECTING, ...COORDINATING],
  },
};

/** Whether this account is an Event Coordinator here. */
export const mayCoordinate = (account: SignedInAccount): boolean =>
  isEventCoordinatorFor(account, PM25_PERMISSIONS, EPISODE_ACTIONS.decide);

/** Whether this account may see an episode in this state (Spec #3 stories 15, 16 and 82). */
export function maySee(account: SignedInAccount, status: EpisodeStatus): boolean {
  if (status === 'proposed') return mayCoordinate(account);
  const action = status === 'dismissed' ? EPISODE_ACTIONS.viewDismissed : EPISODE_ACTIONS.view;
  return authorize(account, { permissions: PM25_PERMISSIONS, action }).allowed;
}
