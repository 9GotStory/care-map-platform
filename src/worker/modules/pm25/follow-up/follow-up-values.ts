import type { RecordFollowUp, Referral } from '@shared/schemas/pm25-follow-up';
import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import type { PlatformConfiguration } from '../../../platform/configuration';
import type { Refusal } from '../../../platform/http/refusal';
import type { ServiceUnitName } from '../../registry/public-contract';
import { inForce, type DeclaredCriteria, type WarningSignScreening } from '../criteria/criteria';
import { allDeclared, listsInForce } from './declared-follow-up-options';
import {
  contentStatements,
  monitoringRecordStatement,
  referralStatement,
  type FollowUpContent,
} from './monitoring-record-repository';

/** In V1 a follow-up is recorded only within an episode someone confirmed and nobody has closed. */
export const EPISODE_NOT_OPEN: Refusal = {
  code: 'EPISODE_NOT_OPEN',
  message: 'A follow-up is recorded only within a confirmed, open episode',
  status: 409,
};

const EFFECTIVE_IN_FUTURE: Refusal = {
  code: 'EFFECTIVE_IN_FUTURE',
  message: 'It took effect now or earlier',
  status: 422,
};

/** What is recorded within an episode happened once someone confirmed it. */
export const EFFECTIVE_BEFORE_EPISODE: Refusal = {
  code: 'EFFECTIVE_BEFORE_EPISODE',
  message: 'It took effect once the episode was confirmed',
  status: 422,
};

export const OPTION_NOT_DECLARED: Refusal = {
  code: 'OPTION_NOT_DECLARED',
  message: 'It is chosen from the declared lists',
  status: 422,
};

const SCREENING_NOT_APPROVED: Refusal = {
  code: 'SCREENING_NOT_APPROVED',
  message: 'No Warning-sign Screening items are approved',
  status: 422,
};

const SCREENING_NOT_AS_APPROVED: Refusal = {
  code: 'SCREENING_NOT_AS_APPROVED',
  message: 'Every item of the screening in force is answered, and nothing else',
  status: 422,
};

const REFERRAL_DESTINATION_NOT_FOUND: Refusal = {
  code: 'REFERRAL_DESTINATION_NOT_FOUND',
  message: 'No such Service Unit in master data',
  status: 422,
};

/**
 * When something took effect as stated, or at the default when it is not: never after now,
 * nor before what it follows (Spec #3 story 50). Given in milliseconds, or the refusal.
 */
export function effectiveTimeOf(
  stated: string | undefined,
  {
    now,
    byDefault,
    notBefore,
  }: { now: number; byDefault: number; notBefore: { instant: string; refusal: Refusal } },
): number | { refusal: Refusal } {
  const effectiveAt = stated === undefined ? byDefault : Date.parse(stated);
  if (effectiveAt > now) return { refusal: EFFECTIVE_IN_FUTURE };
  if (effectiveAt < Date.parse(notBefore.instant)) return { refusal: notBefore.refusal };
  return effectiveAt;
}

/** What a follow-up holds as it is sent, whether recorded or corrected. */
export type SentFollowUp = RecordFollowUp extends infer Each
  ? Each extends RecordFollowUp
    ? Omit<Each, 'record' | 'person'>
    : never
  : never;

/** What a follow-up holds as it is written, once every value has been checked. */
export interface CheckedFollowUp {
  channel: SentFollowUp['channel'];
  result: SentFollowUp['result'];
  effectiveAt: string;
  content: FollowUpContent;
  referral: Referral | undefined;
  /** The declared lists it was chosen from; null for an attempt that reached nobody. */
  listsVersion: string | null;
}

/** Why these answers are not the screening in force, if they are not. */
function screeningRefusalOf(
  screening: Extract<SentFollowUp, { result: 'reached' }>['screening'],
  approved: WarningSignScreening | undefined,
): Refusal | undefined {
  if (screening === undefined) return undefined;
  if (approved === undefined) return SCREENING_NOT_APPROVED;
  const answered = screening.answers.map(({ item }) => item).toSorted();
  const asked = approved.items.map(({ code }) => code).toSorted();
  const asApproved =
    screening.version === approved.version &&
    answered.length === asked.length &&
    answered.every((item, index) => item === asked[index]);
  return asApproved ? undefined : SCREENING_NOT_AS_APPROVED;
}

/**
 * A follow-up as it is written, or why it cannot be: advice and measures from the declared lists
 * (story 46), screening only as the approved items ask (story 47), a referral to master data or
 * elsewhere (story 48), and an Effective Time that is neither in the future nor before the
 * episode was confirmed (story 50).
 */
export function checkedFollowUp(
  sent: SentFollowUp,
  {
    criteria,
    configuration,
    units,
    now,
    defaultEffectiveAt,
    episodeConfirmedAt,
  }: {
    criteria: DeclaredCriteria;
    configuration: Pick<PlatformConfiguration, 'syntheticCriteria'>;
    units: readonly ServiceUnitName[];
    now: number;
    /** When it took effect if the sender does not say. */
    defaultEffectiveAt: number;
    episodeConfirmedAt: string;
  },
): CheckedFollowUp | { refusal: Refusal } {
  const reached = sent.result === 'reached' ? sent : undefined;
  const { lists, advice, measures } = listsInForce(configuration);
  if (
    reached &&
    !(allDeclared(reached.advice, advice) && allDeclared(reached.measures, measures))
  ) {
    return { refusal: OPTION_NOT_DECLARED };
  }
  const screeningRefusal = screeningRefusalOf(
    reached?.screening,
    inForce(criteria.warning_sign_screening, configuration),
  );
  if (screeningRefusal) return { refusal: screeningRefusal };
  const referral = reached?.referral;
  if (
    referral?.kind === 'service_unit' &&
    !units.some(({ serviceUnitId }) => serviceUnitId === referral.serviceUnitId)
  ) {
    return { refusal: REFERRAL_DESTINATION_NOT_FOUND };
  }
  const effectiveAt = effectiveTimeOf(sent.effectiveAt, {
    now,
    byDefault: defaultEffectiveAt,
    notBefore: { instant: episodeConfirmedAt, refusal: EFFECTIVE_BEFORE_EPISODE },
  });
  if (typeof effectiveAt !== 'number') return effectiveAt;
  return {
    channel: sent.channel,
    result: sent.result,
    effectiveAt: new Date(effectiveAt).toISOString(),
    content: {
      advice: reached?.advice ?? [],
      measures: reached?.measures ?? [],
      screening: reached?.screening ?? null,
    },
    referral,
    listsVersion: reached ? (lists?.version ?? null) : null,
  };
}

/** Everything a checked follow-up writes: the record, what it holds, and any referral. */
export function followUpStatements(
  db: D1Database,
  { recordId, episodeId, personId }: { recordId: string; episodeId: string; personId: string },
  { content, referral, ...how }: CheckedFollowUp,
  entered: Omit<RecordedMoment, 'effectiveAt'>,
): D1PreparedStatement[] {
  return [
    monitoringRecordStatement(db, { recordId, episodeId, personId, ...how, ...entered }),
    ...contentStatements(db, recordId, content),
    ...(referral ? [referralStatement(db, recordId, referral)] : []),
  ];
}
