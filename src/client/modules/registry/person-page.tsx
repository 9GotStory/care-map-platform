import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { PageReadState } from '@/components/shell/page-read-state';
import { failureCode } from '@/lib/failure-code';
import { usePageRead } from '@/lib/use-page-read';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { linkClass } from '@/components/shell/form-controls';
import { beYearOf, thaiDate, thaiDateOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import type { PersonSection } from '@shared/schemas/person';
import { AgeText } from './person-age';
import {
  DEPENDENCY_LEVEL_LABEL,
  DWELLING_REVIEW_LABEL,
  NO_NATIONAL_ID_REASON_LABEL,
  NUMBER_STILL_TO_COMPLETE,
  PERSON_SECTION_LABEL,
  RECORDED_AGE_SOURCE_LABEL,
  REGISTRATION_STATUS_LABEL,
  SEX_LABEL,
  VITAL_STATUS_LABEL,
} from './people-labels';
import { LocationText } from './location-text';
import { personQueryOptions, type PersonView } from './people-queries';

/**
 * The person page (#12; information architecture §5): the hub that summarises
 * every registry fact, each section saying whether it is recorded and when. The
 * handle travels in the fragment, which the browser never sends to the server,
 * so back and reload work and no Person ID reaches a URL or a log (ADR-0029).
 */
export function PersonPage() {
  // The title never names the Person: the browser keeps it in history.
  useDocumentTitle('หน้าบุคคล');
  const location = useLocation();
  const navigate = useNavigate();
  const handle = location.hash.slice(1);
  // Said once: the saved message is not kept in history, so a reload never repeats it.
  const [saved] = useState<Saved | null>(() => savedOf(location.state));
  useEffect(() => {
    if (saved) void navigate({ hash: location.hash }, { replace: true, state: null });
  }, [saved, navigate, location.hash]);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const read = usePageRead(person);
  const code = failureCode(read.failure);

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN') {
    return (
      <section className="max-w-xl space-y-2 rounded-xl border border-line bg-card p-6">
        <h1 className="text-title font-bold">เปิดหน้าบุคคลนี้ไม่ได้</h1>
        <p className="text-mute">หน้าบุคคลเปิดได้จากรายชื่อเท่านั้น และเปิดได้เฉพาะคนที่อยู่ในความรับผิดชอบของคุณ</p>
        <Link to="/people" className={linkClass}>
          กลับไปที่คนในความดูแล
        </Link>
      </section>
    );
  }
  if (read.status !== 'ready' || person.data === undefined) {
    return <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />;
  }
  return <PersonHub handle={handle} person={person.data} saved={saved} />;
}

/** What was just saved, as the page that saved it says through navigation state. */
type Saved =
  { kind: 'registered' } | { kind: 'relocated' } | { kind: 'corrected'; residents: number };

function savedOf(state: unknown): Saved | null {
  const said = state as { registered?: boolean; relocated?: boolean; corrected?: number } | null;
  if (said?.registered === true) return { kind: 'registered' };
  if (said?.relocated === true) return { kind: 'relocated' };
  if (typeof said?.corrected === 'number') return { kind: 'corrected', residents: said.corrected };
  return null;
}

function PersonHub({
  handle,
  person,
  saved,
}: {
  handle: string;
  person: PersonView;
  saved: Saved | null;
}) {
  const unit =
    person.responsibleUnit.kind === 'unit' ? (
      person.responsibleUnit.name
    ) : (
      <DataQualityTag>ยังไม่มีหน่วยรับผิดชอบ</DataQualityTag>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_288px] lg:items-start">
      <header className="space-y-2">
        <Link
          to="/people"
          className={`${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`}
        >
          ‹ คนในความดูแล
        </Link>
        {saved && (
          <SavedNotice>
            {saved.kind === 'registered' ? (
              <>
                <strong>ลงทะเบียนแล้ว</strong>
                <span className="text-sm">เพิ่มข้อมูลส่วนที่เหลือได้จากหน้านี้</span>
              </>
            ) : saved.kind === 'corrected' ? (
              <>
                <strong>แก้ไขข้อมูลหลังคาเรือนแล้ว</strong>
                <span className="text-sm tabular-nums">
                  มีผลกับทุกคนที่อยู่บ้านหลังนี้ {saved.residents} คน
                </span>
              </>
            ) : (
              <>
                <strong>ย้ายที่พักอาศัยแล้ว</strong>
                <span className="text-sm">
                  {person.responsibleUnit.kind === 'unit'
                    ? `หน่วยบริการหลักที่รับผิดชอบยังเป็น ${person.responsibleUnit.name} ถ้าหน่วยอื่นควรดูแลต่อ ให้ขอโอนความรับผิดชอบผ่าน สสอ.`
                    : 'ยังไม่มีหน่วยบริการหลักที่รับผิดชอบ สสอ. เป็นผู้กำหนดหน่วย'}
                </span>
              </>
            )}
          </SavedNotice>
        )}
        <h1 className="text-xl leading-snug font-bold tracking-[-0.01em] text-balance sm:text-2xl">
          {person.fullName}
        </h1>
        <p className="tabular-nums">
          <AgeText age={person.age} source={person.recordedAge?.source} explained /> ·{' '}
          {person.sex === 'unknown' ? (
            <DataQualityTag>ไม่ทราบเพศ</DataQualityTag>
          ) : (
            SEX_LABEL[person.sex]
          )}
        </p>
        <p>
          <span className="text-mute">หน่วยบริการหลักที่รับผิดชอบ: </span>
          {unit}
        </p>
        <p className="flex flex-wrap gap-x-6 gap-y-1">
          <span>สถานะการขึ้นทะเบียน: {REGISTRATION_STATUS_LABEL[person.registrationStatus]}</span>
          {person.vitalStatus === 'unknown' ? (
            <DataQualityTag>ไม่ทราบสถานะการมีชีวิต</DataQualityTag>
          ) : (
            <span>สถานะการมีชีวิต: {VITAL_STATUS_LABEL[person.vitalStatus]}</span>
          )}
        </p>
      </header>

      <ToComplete sections={person.toComplete} />

      <div className="space-y-3 lg:col-start-1">
        <Section title="ตัวตน" recorded={person.recorded.identity}>
          <p className="tabular-nums">
            <BirthText dateOfBirth={person.dateOfBirth} />
          </p>
          {person.recordedAge && (
            <p className="tabular-nums">
              อายุที่บันทึก {person.recordedAge.years} ปี เมื่อ {thaiDate(person.recordedAge.asOf)} จาก
              {RECORDED_AGE_SOURCE_LABEL[person.recordedAge.source]}
            </p>
          )}
        </Section>
        <Section title="เลขประจำตัวประชาชน" recorded={person.recorded.nationalId}>
          {person.nationalId ? (
            <p>
              {NUMBER_STILL_TO_COMPLETE.has(person.nationalId.reason) ? (
                <DataQualityTag>
                  {NO_NATIONAL_ID_REASON_LABEL[person.nationalId.reason]}
                </DataQualityTag>
              ) : (
                NO_NATIONAL_ID_REASON_LABEL[person.nationalId.reason]
              )}
            </p>
          ) : (
            <Missing>เลขประจำตัวประชาชนยังไม่บันทึก</Missing>
          )}
        </Section>
        <Section
          title="ที่อยู่อาศัย"
          recorded={person.recorded.dwelling}
          action={
            person.dwelling && (
              <span className="flex flex-wrap gap-x-4">
                <Link
                  to={`/person/relocation#${handle}`}
                  className={`${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`}
                >
                  ย้ายที่พักอาศัย
                </Link>
                <Link
                  to={`/person/dwelling-correction#${handle}`}
                  className={`${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`}
                >
                  แก้ไขข้อมูลหลังคาเรือน
                </Link>
              </span>
            )
          }
        >
          {person.dwelling ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {person.dwelling.houseNumber} {person.dwelling.village.name} ม.
                {person.dwelling.village.villageNumber} ต.{person.dwelling.subdistrict.name}
              </span>
              <LocationText location={person.dwelling.location} />
              {person.dwelling.dataQualityReviews.map((review) => (
                <DataQualityTag key={review}>{DWELLING_REVIEW_LABEL[review]}</DataQualityTag>
              ))}
            </p>
          ) : (
            <Missing>ที่อยู่ยังไม่บันทึก</Missing>
          )}
          {person.dwelling && (
            <p className="text-sm text-mute tabular-nums">
              อยู่ที่นี่ตั้งแต่ {thaiDate(person.dwelling.residenceFrom)}
            </p>
          )}
        </Section>
        <Section title="เครือข่ายผู้ดูแล">
          <Missing>ผู้ดูแลยังไม่บันทึก</Missing>
        </Section>
        <Section title="สุขภาพ" recorded={person.recorded.health}>
          {person.dependencyLevel ? (
            <>
              <p>
                <span className="text-mute">ระดับภาวะพึ่งพิง: </span>
                <strong className="font-bold">
                  {DEPENDENCY_LEVEL_LABEL[person.dependencyLevel.level]}
                </strong>
              </p>
              <p className="text-sm text-mute tabular-nums">
                {[
                  `คะแนน ADL ${person.dependencyLevel.totalScore}/20`,
                  person.dependencyLevel.provisional ? 'เกณฑ์ชั่วคราว' : undefined,
                  `ประเมินเมื่อ ${thaiDate(person.dependencyLevel.carriedOutOn)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </>
          ) : (
            <DataQualityTag>ยังไม่ได้ประเมิน ADL</DataQualityTag>
          )}
          <Missing>อุปกรณ์การแพทย์ยังไม่บันทึก</Missing>
        </Section>
        <Section title="หน่วยบริการหลักที่รับผิดชอบ" recorded={person.recorded.responsibleUnit}>
          <p>{unit}</p>
        </Section>
      </div>
    </div>
  );
}

/** A saved change, said once in the success colours with a tick (DESIGN.md: OK). */
function SavedNotice({ children }: { children: ReactNode }) {
  const notice = useRef<HTMLParagraphElement>(null);
  // The page opens wherever the form was scrolled to: the keyboard and the view go to what was saved.
  useEffect(() => notice.current?.focus(), []);
  return (
    <p
      ref={notice}
      tabIndex={-1}
      role="status"
      className="flex scroll-mt-4 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border-[1.5px] border-ok bg-ok-tint px-3 py-2 text-ok-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
      {children}
    </p>
  );
}

/** What the page still asks for, named in the data-quality language (DESIGN.md: violet, dotted). */
function ToComplete({ sections }: { sections: readonly string[] }) {
  if (sections.length === 0) return null;
  return (
    <section
      aria-labelledby="to-complete-title"
      className="rounded-xl border border-dq-line bg-card p-4 lg:col-start-2 lg:row-span-2 lg:row-start-1"
    >
      <h2 id="to-complete-title" className="mb-2 text-label font-semibold text-dq">
        ยังต้องเพิ่ม
      </h2>
      <ul className="space-y-1.5">
        {sections.map((section) => (
          <li key={section} className="flex items-center gap-2">
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 text-dq">
              <circle
                cx="8"
                cy="8"
                r="6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="0.1 3"
                strokeLinecap="round"
              />
            </svg>
            {PERSON_SECTION_LABEL[section as PersonSection] ?? section}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A registry section of the page, with when and by whom it was last recorded. */
function Section({
  title,
  recorded,
  action,
  children,
}: {
  title: string;
  recorded?: { at: string; by: string | null } | null;
  /** What can be done to this section, beside its title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5 rounded-xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="text-title font-bold">
          {title}
        </h2>
        {action}
      </div>
      {children}
      {recorded && (
        <p className="text-label font-medium text-mute tabular-nums">
          บันทึกเมื่อ {thaiDateOfInstant(recorded.at)}
          {recorded.by ? ` โดย ${recorded.by}` : ''}
        </p>
      )}
    </section>
  );
}

/** Something not yet recorded, as its own line: never blank. */
function Missing({ children }: { children: ReactNode }) {
  return (
    <p>
      <NotRecorded>{children}</NotRecorded>
    </p>
  );
}

/** The Date of Birth as recorded: a full date, a Buddhist Era year only, or unknown. */
function BirthText({ dateOfBirth }: { dateOfBirth: PersonView['dateOfBirth'] }) {
  if (dateOfBirth.precision === 'date') return <>วันเกิด {thaiDate(dateOfBirth.date)}</>;
  if (dateOfBirth.precision === 'year') return <>ปีเกิด พ.ศ. {beYearOf(dateOfBirth.year)}</>;
  return <DataQualityTag>ไม่ทราบวันเกิด</DataQualityTag>;
}
