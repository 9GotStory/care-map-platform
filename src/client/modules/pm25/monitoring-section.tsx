import { PM25_MODULE } from '@shared/modules/pm25';
import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { FailureMessage } from '@/components/shell/failure-message';
import { History } from '@/components/shell/history';
import { PageSection } from '@/components/shell/page-section';
import { RereadPage } from '@/components/shell/reread-page';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import { isRefused } from '@/lib/failure-code';
import { MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
import { useOrganizationText } from '@/features/session/district-health-office';
import { thaiDateOfInstant } from '@/lib/thai-date';
import { FollowUpHistory } from './follow-up-history';
import { EndMonitoringAction, StartMonitoringAction } from './monitoring-actions';
import {
  monitoringQueryOptions,
  type CurrentEnrollment,
  type Monitoring,
  type PastEnrollment,
} from './monitoring-queries';
import {
  ENROLLING_CLOSED,
  MONITORING_REFUSAL,
  registryEndingText,
  SECTION_REFUSAL,
  SYNTHETIC_RULE_SHORT,
  SYNTHETIC_RULE,
} from './pm25-labels';

/**
 * The PM2.5 section of the person page (#44; Spec #3 stories 56–62), shown for someone not
 * enrolled too, since enrolling starts here (Product Owner, 2026-12-16).
 */
export function MonitoringSection({ handle }: { handle: string }) {
  const query = useQuery(monitoringQueryOptions(handle));
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const reread = () => queryClient.invalidateQueries(monitoringQueryOptions(handle));
  /** What follows a save made from the form open on this offer. */
  const after = (offer: Offer, saved: 'started' | 'ended') => ({
    onOpen: () => setOutcome({ kind: 'open', offer }),
    // What was saved is still to be said once the form has closed; a failure went with its form.
    onClose: () =>
      setOutcome((last) => (last?.kind === 'open' || last?.kind === 'failed' ? null : last)),
    onSaved: async () => {
      const at = Date.now();
      setOutcome(null);
      await reread();
      setOutcome({ kind: saved, at });
    },
    onFailed: (failure: unknown) => {
      setOutcome({ kind: 'failed', offer, failure });
      // A colleague may have acted first, or this save may have happened after all.
      void reread();
    },
  });
  // What was read before the last save is known to be wrong, so it is neither shown nor acted on.
  const overtaken = outcome !== null && 'at' in outcome && query.dataUpdatedAt < outcome.at;
  const monitoring = overtaken || isRefused(query.error, SECTION_REFUSAL) ? undefined : query.data;
  return (
    <PageSection
      title={PM25_MODULE.displayName}
      action={
        monitoring?.enrolling.open &&
        monitoring.eligibility.state === 'eligible' && (
          <StartMonitoringAction
            handle={handle}
            accepted={monitoring.eligibility.reasons}
            lastEnded={monitoring.earlier[0]?.ended.effectiveAt}
            {...after('start', 'started')}
          />
        )
      }
    >
      {outcome && <OutcomeNotice outcome={outcome} monitoring={monitoring} />}
      <RereadPage
        query={query}
        title="โหลดส่วนฝุ่น PM2.5 ไม่สำเร็จ"
        notShown="ข้อมูลส่วนนี้ยังไม่ได้แสดง ส่วนอื่นของหน้านี้ยังใช้ได้"
        refusals={SECTION_REFUSAL}
        outdated={(readAt) =>
          overtaken
            ? 'บันทึกแล้ว แต่ยังอ่านสถานะล่าสุดมาแสดงไม่ได้'
            : `ข้อมูลด้านล่างอ่านไว้เมื่อ ${readAt} อาจไม่เป็นปัจจุบัน`
        }
      >
        {() =>
          monitoring && (
            <MonitoringFacts
              handle={handle}
              monitoring={monitoring}
              end={
                monitoring.enrollment && (
                  <EndMonitoringAction
                    // Another enrolment gets a form of its own: what was written was for this one.
                    key={offerOf(monitoring)}
                    handle={handle}
                    enrollment={monitoring.enrollment}
                    {...after(offerOf(monitoring), 'ended')}
                  />
                )
              }
            />
          )
        }
      </RereadPage>
    </PageSection>
  );
}

/** What the section offers to do: start, end the enrolment entered at this time, or nothing. */
type Offer = 'start' | `end ${string}` | 'nothing';

const offerOf = ({ enrollment, enrolling }: Monitoring): Offer => {
  if (enrollment) return `end ${enrollment.started.enteredAt}`;
  return enrolling.open ? 'start' : 'nothing';
};

/** What became of the form last opened from the section. */
type Outcome =
  | { kind: 'open'; offer: Offer }
  | { kind: 'failed'; offer: Offer; failure: unknown }
  | { kind: 'started' | 'ended'; /** When it was saved. */ at: number };

const SEE_STATE = 'ดูสถานะล่าสุดในส่วนนี้';

/**
 * Says what was saved. A form tells its own failure, unless what it was about is no longer
 * offered: then the form is gone, and this says why.
 */
function OutcomeNotice({
  outcome,
  monitoring,
}: {
  outcome: Outcome;
  monitoring: Monitoring | undefined;
}) {
  if ('at' in outcome) {
    const started = outcome.kind === 'started';
    const day = started
      ? monitoring?.enrollment?.started.effectiveAt
      : monitoring?.earlier[0]?.ended.effectiveAt;
    return (
      <SavedNotice key={outcome.kind}>
        <strong>{started ? 'เริ่มการติดตามรายบุคคลแล้ว' : 'ยุติการติดตามรายบุคคลแล้ว'}</strong>
        {day !== undefined && (
          <span className="text-sm tabular-nums">
            {' '}
            {started ? 'ตั้งแต่วันที่' : 'ถึงวันที่'} {thaiDateOfInstant(day)}
          </span>
        )}
      </SavedNotice>
    );
  }
  if (monitoring === undefined || outcome.offer === offerOf(monitoring)) return null;
  if (outcome.kind === 'open') {
    return (
      <FailureMessage
        tone="ink"
        what="ฟอร์มปิดแล้ว เพราะสถานะเปลี่ยนไป"
        details={['ยังไม่ได้บันทึกสิ่งที่กรอกไว้', SEE_STATE]}
      />
    );
  }
  return (
    <SaveFailure
      failure={outcome.failure}
      reasons={MONITORING_REFUSAL}
      whenNotSaved={SEE_STATE}
      whenUnsure={SEE_STATE}
    />
  );
}

/** Enrolment, eligibility and risk, each said on its own: none is ever read from another. */
function MonitoringFacts({
  handle,
  monitoring,
  end,
}: {
  handle: string;
  monitoring: Monitoring;
  end: ReactNode;
}) {
  const { approvedCriteria, enrollment, earlier, followUps } = monitoring;
  return (
    <>
      <dl className="space-y-3">
        <Fact term="การติดตามรายบุคคล">
          {enrollment ? (
            <>
              <EnrollmentText enrollment={enrollment} />
              {end}
            </>
          ) : (
            <p>ไม่ได้อยู่ในการติดตามรายบุคคล</p>
          )}
          <EnrollingClosed enrolling={monitoring.enrolling} />
        </Fact>
        <Fact term="การเข้าเกณฑ์">
          <EligibilityText monitoring={monitoring} />
        </Fact>
        <Fact term="การประเมินความเสี่ยง">
          {approvedCriteria.hazard_risk_assessment === null ? (
            <p>
              <NoCriteria /> จึงไม่แสดงระดับความเสี่ยง
            </p>
          ) : (
            <DataQualityTag>ยังไม่ได้ประเมินความเสี่ยง</DataQualityTag>
          )}
        </Fact>
        {(enrollment !== null || earlier.length > 0 || followUps.length > 0) && (
          <Fact term="บันทึกการติดตาม">
            <FollowUpHistory handle={handle} followUps={followUps} />
          </Fact>
        )}
      </dl>
      <History label="ประวัติการติดตามรายบุคคล" count={earlier.length}>
        {earlier.map((past) => (
          <PastEnrollmentEntry key={past.started.enteredAt} past={past} />
        ))}
      </History>
    </>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-mute">{term}</dt>
      <dd className="space-y-0.5 text-pretty tabular-nums">{children}</dd>
    </div>
  );
}

function useStampOf() {
  const organizationText = useOrganizationText();
  return ({ enteredAt, by, organization }: RecordedStamp) =>
    `บันทึก ${thaiDateOfInstant(enteredAt)} โดย ${by ?? 'ไม่ทราบชื่อ'} (${organizationText(organization)})`;
}

const criteriaText = ({ version, synthetic }: CurrentEnrollment['criteria']) =>
  `เกณฑ์ ${version}${synthetic ? ` ${SYNTHETIC_RULE_SHORT}` : ''}`;

/** What cannot be worked out for want of approved criteria, in the data-quality language. */
const NoCriteria = () => <DataQualityTag>ยังไม่มีเกณฑ์</DataQualityTag>;

/** The registry fact an enrolment cites, as the registry holds it now. */
function ReasonText({ reason }: { reason: CurrentEnrollment['reason'] }) {
  if (reason === null) return <DataQualityTag>ไม่พบเหตุผลที่อ้างในทะเบียนแล้ว</DataQualityTag>;
  return (
    <>
      {MEDICAL_DEVICE_LABEL[reason.device]}
      {reason.until !== null && ` (เลิกใช้ ${thaiDateOfInstant(reason.until)})`}
    </>
  );
}

function EnrollmentText({ enrollment }: { enrollment: CurrentEnrollment }) {
  const stampOf = useStampOf();
  const { criteria, reason, started } = enrollment;
  return (
    <>
      <p>
        <strong className="font-bold">อยู่ในการติดตามรายบุคคล</strong> ตั้งแต่{' '}
        {thaiDateOfInstant(started.effectiveAt)}
      </p>
      <p>
        เหตุผล: <ReasonText reason={reason} />
      </p>
      <p className="text-sm text-mute">{criteriaText(criteria)}</p>
      <p className="text-sm text-mute">{stampOf(started)}</p>
    </>
  );
}

function EnrollingClosed({ enrolling }: { enrolling: Monitoring['enrolling'] }) {
  // Someone enrolled already is said to be, just above.
  if (enrolling.open || enrolling.because === 'already_enrolled') return null;
  return <p>{ENROLLING_CLOSED[enrolling.because]}</p>;
}

function EligibilityText({ monitoring: { criteria, eligibility } }: { monitoring: Monitoring }) {
  if (criteria === null || eligibility.state === 'no_approved_criteria') {
    return (
      <p>
        <NoCriteria /> จึงบอกไม่ได้ว่าเข้าเกณฑ์หรือไม่
      </p>
    );
  }
  return (
    <>
      <p>
        {eligibility.state === 'eligible'
          ? `เข้าเกณฑ์: ${eligibility.reasons
              .map(
                ({ device, since }) =>
                  `${MEDICAL_DEVICE_LABEL[device]} ตั้งแต่ ${thaiDateOfInstant(since)}`,
              )
              .join(', ')}`
          : 'ยังไม่พบเหตุผลตามเกณฑ์ในข้อมูลที่บันทึกไว้ ถ้าใช้อุปกรณ์อยู่ ให้เพิ่มในส่วนสุขภาพ'}
      </p>
      <p className="text-sm text-mute">
        เกณฑ์ที่ใช้อยู่ ({criteria.version}): {criteria.statement}
        {criteria.synthetic && ` ${SYNTHETIC_RULE}`}
      </p>
    </>
  );
}

function PastEnrollmentEntry({ past }: { past: PastEnrollment }) {
  const stampOf = useStampOf();
  const { criteria, reason, started, ended, endReason, endedBecause } = past;
  return (
    <li className="space-y-0.5 py-1.5 text-sm text-pretty break-words tabular-nums">
      <p>
        {thaiDateOfInstant(started.effectiveAt)} – {thaiDateOfInstant(ended.effectiveAt)} ·{' '}
        <ReasonText reason={reason} />
      </p>
      <p>เหตุผลที่ยุติ: {endedBecause === null ? endReason : registryEndingText(endedBecause)}</p>
      <p className="text-mute">{criteriaText(criteria)}</p>
      <p className="text-mute">เริ่ม: {stampOf(started)}</p>
      <p className="text-mute">
        ยุติ:{' '}
        {endedBecause === null
          ? stampOf(ended)
          : `ระบบยุติให้ตามทะเบียน ${thaiDateOfInstant(ended.enteredAt)}`}
      </p>
    </li>
  );
}
