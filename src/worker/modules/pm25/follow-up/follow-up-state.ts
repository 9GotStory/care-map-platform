import type {
  FollowUpChannel,
  FollowUpResult,
  FollowUpState,
} from '@shared/schemas/pm25-follow-up';
import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';

/** A Monitoring Record (GLOSSARY), as far as a follow-up state turns on it. */
export interface MonitoringRecord extends RecordedMoment {
  personId: string;
  channel: FollowUpChannel;
  result: FollowUpResult;
  /** Whether it referred the Person on and nobody has recorded yet what came of it. */
  referralPending: boolean;
}

/** Where a Person stands in an episode, by their records in it: never stored on its own. */
export interface FollowUpStanding {
  state: FollowUpState;
  /** The latest follow-up by when it was made, and by when it was entered for two at once. */
  last: MonitoringRecord | null;
}

const STATE_OF: Record<FollowUpResult, FollowUpState> = {
  reached: 'followed_up',
  unreachable: 'unreachable',
};

/** The standing these records give, every record of one Person in one episode among them. */
export function standingBy(records: readonly MonitoringRecord[]): FollowUpStanding {
  const last = records.reduce<MonitoringRecord | null>(
    (latest, record) =>
      latest === null ||
      record.effectiveAt > latest.effectiveAt ||
      (record.effectiveAt === latest.effectiveAt && record.enteredAt > latest.enteredAt)
        ? record
        : latest,
    null,
  );
  if (last === null) return { state: 'not_followed_up', last };
  const pending = records.some(({ referralPending }) => referralPending);
  return { state: pending ? 'referral_pending' : STATE_OF[last.result], last };
}
