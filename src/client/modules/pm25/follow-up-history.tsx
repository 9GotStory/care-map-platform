import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { SavedNotice } from '@/components/shell/saved-notice';
import {
  useOrganizationText,
  type OrganizationText,
} from '@/features/session/district-health-office';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { CorrectionPanel, OutcomePanel } from './follow-up-history-panels';
import { howText, SCREENING_WORD } from './follow-up-labels';
import {
  destinationText,
  wordingOf,
  type FollowUpDone,
  type FollowUpEntry,
  type Wording,
} from './follow-up-entry';
import { followUpOptionsQueryOptions } from './follow-up-record-queries';
import { monitoringQueryOptions } from './monitoring-queries';

type Stamp = FollowUpEntry['recorded'];

const stampText = ({ effectiveAt, organization, by }: Stamp, organizationText: OrganizationText) =>
  `${thaiDateTimeOfInstant(effectiveAt)} · ${organizationText(organization)} · ${by ?? 'ไม่ทราบชื่อ'}`;

/** What is being worked on in a panel: a follow-up, by one of the two things done to it later. */
type Working = { kind: 'outcome' | 'correction'; entry: FollowUpEntry };

/**
 * Every follow-up of this Person, the latest first (Spec #3 stories 51 and 61): what was done,
 * in words, with its dated stamp; any referral, its outcome or that it waits for one; and each
 * correction with its reason and what it replaced. A referral's outcome is recorded here, even
 * after its episode closed (story 49); a follow-up is corrected here while its episode is open.
 */
export function FollowUpHistory({
  handle,
  followUps,
}: {
  /** The Person's, to read the section again once something is saved. */
  handle: string;
  followUps: readonly FollowUpEntry[];
}) {
  const queryClient = useQueryClient();
  const options = useQuery(followUpOptionsQueryOptions);
  // Codes are never shown in place of their words: the lines that need words wait for them.
  const wording = options.isPending ? undefined : wordingOf(options.data);
  const [working, setWorking] = useState<Working>();
  const [saved, setSaved] = useState<{ text: string; at: number }>();
  const open = (kind: Working['kind'], entry: FollowUpEntry) => {
    setSaved(undefined);
    setWorking({ kind, entry });
  };
  /** Saved: the panel says what now stands, and the section is read again. */
  const onSaved = (text: string) => {
    setWorking(undefined);
    setSaved({ text, at: Date.now() });
    void queryClient.invalidateQueries(monitoringQueryOptions(handle));
  };
  return (
    <>
      {saved && <SavedNotice key={saved.at}>{saved.text}</SavedNotice>}
      {followUps.length === 0 ? (
        <p>ยังไม่มีบันทึกการติดตาม</p>
      ) : (
        <ul aria-label="บันทึกการติดตาม" className="mt-1 space-y-2">
          {followUps.map((entry) => (
            <Entry
              key={entry.handle}
              entry={entry}
              wording={wording}
              onOutcome={() => open('outcome', entry)}
              onCorrect={() => open('correction', entry)}
            />
          ))}
        </ul>
      )}
      {working?.kind === 'outcome' && (
        <OutcomePanel
          entry={working.entry}
          options={options}
          onSaved={onSaved}
          onClose={() => setWorking(undefined)}
        />
      )}
      {working?.kind === 'correction' && (
        <CorrectionPanel
          entry={working.entry}
          options={options}
          onSaved={onSaved}
          onClose={() => setWorking(undefined)}
        />
      )}
    </>
  );
}

function Entry({
  entry,
  wording,
  onOutcome,
  onCorrect,
}: {
  entry: FollowUpEntry;
  wording: Wording | undefined;
  onOutcome: () => void;
  onCorrect: () => void;
}) {
  const organizationText = useOrganizationText();
  const { episode, referral, recorded, corrections } = entry;
  return (
    <li className="space-y-1 rounded-xl border border-line bg-card p-3 text-pretty break-words">
      <p className="text-sm text-mute">{episode.name ?? 'เหตุการณ์ฝุ่น PM2.5'}</p>
      <ValuesText values={entry} wording={wording} />
      <p className="text-sm text-mute tabular-nums">{stampText(recorded, organizationText)}</p>
      {referral && (
        <div className="space-y-1 pt-1">
          <p>ส่งต่อ: {destinationText(referral)}</p>
          {referral.outcome ? (
            <p>
              {/* Recorded before outcomes were chosen from a list, it says only that one came. */}
              ผล:{' '}
              {referral.outcome.outcome === null
                ? 'ไม่ได้ระบุ'
                : (wording?.outcome(referral.outcome.outcome) ?? '…')}{' '}
              <span className="text-sm text-mute tabular-nums">
                {stampText(referral.outcome.recorded, organizationText)}
                {referral.outcome.afterClose && ' (บันทึกหลังปิดเหตุการณ์)'}
              </span>
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {/* Waiting for something, so dashed (DESIGN.md, The Dashed Means Pending Rule). */}
              <span className="rounded-[8px] border-[1.5px] border-dashed border-haze px-2 py-0.5 text-sm font-semibold text-haze">
                รอผลการส่งต่อ
              </span>
              <ActionButton onClick={onOutcome}>บันทึกผลการส่งต่อ…</ActionButton>
            </div>
          )}
        </div>
      )}
      {corrections.length > 0 && (
        <details className="pt-1 text-sm">
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold sm:min-h-0 sm:py-0">
            แก้ไขแล้ว {corrections.length} ครั้ง
          </summary>
          <ol className="mt-1 space-y-2 border-l-2 border-rule pl-3">
            {corrections.map(({ reason, recorded: corrected, replaced }) => (
              <li key={corrected.enteredAt} className="space-y-0.5">
                <p>เหตุผล: {reason}</p>
                <p className="text-mute tabular-nums">
                  แก้ไข {stampText(corrected, organizationText)}
                </p>
                <p className="text-mute">ค่าเดิม: {replacedText(replaced, wording)}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {episode.open && (
        <div className="pt-1">
          <ActionButton onClick={onCorrect}>แก้ไข…</ActionButton>
        </div>
      )}
    </li>
  );
}

/**
 * What was done on a follow-up, each line in words: never as codes where words are known, so
 * none until the words load.
 */
function doneLines(
  { advice, measures, screening }: FollowUpDone,
  wording: Wording | undefined,
): string[] {
  if (wording === undefined) return [];
  return [
    ...(advice.length > 0 ? [`คำแนะนำ: ${advice.map(wording.advice).join(', ')}`] : []),
    ...(measures.length > 0 ? [`สิ่งที่มอบให้: ${measures.map(wording.measure).join(', ')}`] : []),
    ...(screening
      ? [
          `คัดกรองสัญญาณเตือน: ${screening.answers
            .map(
              ({ item, answer }) =>
                `${wording.item(screening.version, item)} ${SCREENING_WORD[answer]}`,
            )
            .join(', ')}`,
        ]
      : []),
  ];
}

/** Everything a correction replaced, so that a choice it took away is seen to have been made. */
function replacedText(
  replaced: FollowUpEntry['corrections'][number]['replaced'],
  wording: Wording | undefined,
): string {
  const { referral, effectiveAt } = replaced;
  return [
    howText(replaced),
    ...doneLines(replaced, wording),
    ...(referral ? [`ส่งต่อ ${destinationText(referral)}`] : []),
    `มีผล ${thaiDateTimeOfInstant(effectiveAt)}`,
  ].join(' · ');
}

/** How, with what result, and what was done. */
function ValuesText({ values, wording }: { values: FollowUpDone; wording: Wording | undefined }) {
  return (
    <>
      <p className="font-semibold">{howText(values)}</p>
      {doneLines(values, wording).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </>
  );
}

const ActionButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-haspopup="dialog"
    onClick={onClick}
    className={`${secondaryButtonClass} max-sm:min-h-11`}
  >
    {children}
  </button>
);
