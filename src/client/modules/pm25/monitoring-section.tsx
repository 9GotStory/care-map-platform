import { PM25_MODULE } from '@shared/modules/pm25';
import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { FailureMessage } from '@/components/shell/failure-message';
import { History } from '@/components/shell/history';
import { PageSection } from '@/components/shell/page-section';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { isRefused, saveOutcomeOf } from '@/lib/failure-code';
import { MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
import { organizationText } from '@/lib/recorded-by';
import { thaiDateOfInstant } from '@/lib/thai-date';
import { EndMonitoringAction, StartMonitoring } from './monitoring-actions';
import {
  monitoringQueryOptions,
  type CurrentEnrollment,
  type Monitoring,
  type PastEnrollment,
} from './monitoring-queries';
import {
  ENROLLING_CLOSED,
  MONITORING_REFUSAL,
  SECTION_REFUSAL,
  SYNTHETIC,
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
  const after = (offer: string, saved: 'started' | 'ended') => ({
    onOpen: () => setOutcome(null),
    onSaved: async () => {
      const at = Date.now();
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
  const overtaken =
    outcome !== null && outcome.kind !== 'failed' && query.dataUpdatedAt < outcome.at;
  const monitoring = overtaken || isRefused(query.error, SECTION_REFUSAL) ? undefined : query.data;
  const offer = monitoring && offerOf(monitoring);
  return (
    <PageSection
      title={PM25_MODULE.displayName}
      action={
        monitoring?.enrolling.open &&
        monitoring.eligibility.state === 'eligible' && (
          <StartMonitoring
            handle={handle}
            accepted={monitoring.eligibility.reasons}
            lastEnded={monitoring.earlier[0]?.ended.effectiveAt}
            {...after(TO_START, 'started')}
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
              monitoring={monitoring}
              end={
                monitoring.enrollment && (
                  <EndMonitoringAction
                    // Another enrolment gets a form of its own: what was written was for this one.
                    key={offer}
                    handle={handle}
                    enrollment={monitoring.enrollment}
                    {...after(offer ?? '', 'ended')}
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

const TO_START = 'start';

/** What the section offers to do: start, end this very enrolment, or nothing. */
const offerOf = ({ enrollment, enrolling }: Monitoring) =>
  enrollment?.started.enteredAt ?? (enrolling.open ? TO_START : undefined);

/** How the last save made from the section ended. */
type Outcome =
  | { kind: 'started' | 'ended'; /** When it was saved. */ at: number }
  | { kind: 'failed'; offer: string; failure: unknown };

/**
 * Says what was saved. A failed save is told by its own form, unless what it was about is no
 * longer offered: then the form is gone, and this says why.
 */
function OutcomeNotice({
  outcome,
  monitoring,
}: {
  outcome: Outcome;
  monitoring: Monitoring | undefined;
}) {
  if (outcome.kind !== 'failed') {
    const endedAt = monitoring?.earlier[0]?.ended.effectiveAt;
    return (
      <SavedNotice key={outcome.kind}>
        <strong>
          {outcome.kind === 'started' ? 'เริ่มการติดตามรายบุคคลแล้ว' : 'ยุติการติดตามรายบุคคลแล้ว'}
        </strong>
        {outcome.kind === 'ended' && endedAt !== undefined && (
          <span className="text-sm tabular-nums"> ถึงวันที่ {thaiDateOfInstant(endedAt)}</span>
        )}
      </SavedNotice>
    );
  }
  if (monitoring === undefined || outcome.offer === offerOf(monitoring)) return null;
  const save = saveOutcomeOf(outcome.failure, MONITORING_REFUSAL);
  return (
    <FailureMessage
      tone="critical"
      what={save.saved === 'no' ? 'ยังไม่ได้บันทึก' : 'ยังไม่แน่ใจว่าบันทึกแล้ว'}
      details={[save.saved === 'no' ? save.reason : 'ไม่ได้รับคำตอบจากระบบ', 'ดูสถานะล่าสุดในส่วนนี้']}
    />
  );
}

/** Enrolment, eligibility and risk, each said on its own: none is ever read from another. */
function MonitoringFacts({ monitoring, end }: { monitoring: Monitoring; end: ReactNode }) {
  const { approvedCriteria, enrollment, earlier } = monitoring;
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
            <p>ยังไม่ได้ประเมินความเสี่ยง</p>
          )}
        </Fact>
        {/* Recording one comes with #47. */}
        {(enrollment !== null || earlier.length > 0) && (
          <Fact term="บันทึกการติดตาม">
            <p>ยังไม่มีบันทึกการติดตาม</p>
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

const stampOf = ({ enteredAt, by, organization }: RecordedStamp) =>
  `บันทึก ${thaiDateOfInstant(enteredAt)} โดย ${by ?? 'ไม่ทราบชื่อ'} (${organizationText(organization)})`;

const criteriaText = ({ version, synthetic }: CurrentEnrollment['criteria']) =>
  `เกณฑ์ ${version}${synthetic ? ` ${SYNTHETIC}` : ''}`;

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
  const { criteria, reason, started, ended, endReason } = past;
  return (
    <li className="space-y-0.5 py-1.5 text-sm text-pretty break-words tabular-nums">
      <p>
        {thaiDateOfInstant(started.effectiveAt)} – {thaiDateOfInstant(ended.effectiveAt)} ·{' '}
        <ReasonText reason={reason} />
      </p>
      <p>เหตุผลที่ยุติ: {endReason}</p>
      <p className="text-mute">{criteriaText(criteria)}</p>
      <p className="text-mute">เริ่ม: {stampOf(started)}</p>
      <p className="text-mute">ยุติ: {stampOf(ended)}</p>
    </li>
  );
}
