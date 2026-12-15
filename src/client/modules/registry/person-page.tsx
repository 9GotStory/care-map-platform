import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { CannotOpen } from './cannot-open';
import { pageTitleClass, smallLinkClass } from './page-style';
import { SavedNotice } from '@/components/shell/saved-notice';
import { PageReadState } from '@/components/shell/page-read-state';
import { failureCode } from '@/lib/failure-code';
import { usePageRead } from '@/lib/use-page-read';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { contactNumberText } from '@/lib/contact-number';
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
import { AdlHistory, MembershipsSection } from './adl-sections';
import { CareNetworkSection } from './care-network-sections';
import { ContactNumbers } from './contact-numbers';
import { DeviceDependency } from './device-dependency';
import { History, PastPeriod } from './person-history';
import { FactStamp, Missing, Section, stampText } from './person-section';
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
      <CannotOpen
        title="เปิดหน้าบุคคลนี้ไม่ได้"
        reason="หน้าบุคคลเปิดได้จากรายชื่อเท่านั้น และเปิดได้เฉพาะคนที่อยู่ในความรับผิดชอบของคุณ"
      />
    );
  }
  if (read.status !== 'ready' || person.data === undefined) {
    return <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />;
  }
  return <PersonHub handle={handle} person={person.data} saved={saved} />;
}

/** What was just saved, as the page that saved it says through navigation state. */
type Saved =
  | { kind: 'registered' }
  | { kind: 'relocated' }
  | { kind: 'corrected'; residents: number }
  | { kind: 'assessed' }
  | { kind: 'caregiverAdded' };

function savedOf(state: unknown): Saved | null {
  const said = state as {
    registered?: boolean;
    relocated?: boolean;
    correctedFor?: number;
    assessed?: boolean;
    caregiverAdded?: boolean;
  } | null;
  if (said?.registered === true) return { kind: 'registered' };
  if (said?.relocated === true) return { kind: 'relocated' };
  if (said?.assessed === true) return { kind: 'assessed' };
  if (said?.caregiverAdded === true) return { kind: 'caregiverAdded' };
  if (typeof said?.correctedFor === 'number') {
    return { kind: 'corrected', residents: said.correctedFor };
  }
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
        <Link to="/people" className={smallLinkClass}>
          ‹ คนในความดูแล
        </Link>
        {saved && (
          <SavedNotice>
            {saved.kind === 'registered' ? (
              <>
                <strong>ลงทะเบียนแล้ว</strong>
                <span className="text-sm">เพิ่มข้อมูลส่วนที่เหลือได้จากหน้านี้</span>
              </>
            ) : saved.kind === 'assessed' ? (
              <>
                <strong>บันทึกการประเมิน ADL แล้ว</strong>
                <span className="text-sm tabular-nums">
                  {person.adl.state === 'assessed'
                    ? `ระดับภาวะพึ่งพิงตอนนี้: ${DEPENDENCY_LEVEL_LABEL[person.adl.level]}${person.adl.provisional ? ' (เกณฑ์ชั่วคราว)' : ''} ตามการประเมินวันที่ ${thaiDate(person.adl.carriedOutOn)}`
                    : 'ยังไม่มีผลการประเมินที่ใช้ได้'}
                </span>
              </>
            ) : saved.kind === 'caregiverAdded' ? (
              <strong>เพิ่มผู้ดูแลแล้ว</strong>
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
        <h1 className={pageTitleClass}>{person.fullName}</h1>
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
        <Section title="ตัวตน" state={person.sections.identity}>
          <p className="tabular-nums">
            <BirthText dateOfBirth={person.dateOfBirth} />
          </p>
          {person.recordedAge && (
            <p className="tabular-nums">
              อายุที่บันทึก {person.recordedAge.years} ปี เมื่อ {thaiDate(person.recordedAge.asOf)} จาก
              {RECORDED_AGE_SOURCE_LABEL[person.recordedAge.source]}
            </p>
          )}
          <FactStamp recorded={person.recorded.identity} />
          {person.nationalId ? (
            <p className="pt-1.5">
              <span className="text-mute">เลขประจำตัวประชาชน: </span>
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
          <FactStamp recorded={person.recorded.nationalId} />
          <ContactNumbers handle={handle} person={person} />
          <History label="ประวัติเบอร์ติดต่อ" count={person.contactNumberHistory?.length ?? 0}>
            {person.contactNumberHistory?.map((entry, index) => (
              <PastPeriod key={index} {...entry}>
                {contactNumberText(entry.number)}
                {entry.memberName && ` ของ ${entry.memberName}`}
              </PastPeriod>
            ))}
          </History>
        </Section>
        <Section
          title="ที่อยู่อาศัย"
          state={person.sections.residence}
          action={
            person.dwelling && (
              <span className="flex flex-wrap gap-x-4">
                <Link to={`/person/relocation#${handle}`} className={smallLinkClass}>
                  ย้ายที่พักอาศัย
                </Link>
                <Link to={`/person/dwelling-correction#${handle}`} className={smallLinkClass}>
                  แก้ไขข้อมูลหลังคาเรือน
                </Link>
              </span>
            )
          }
        >
          {person.dwelling ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{addressText(person.dwelling)}</span>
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
          <FactStamp recorded={person.recorded.dwelling} />
          <ResidenceHistory history={person.residenceHistory} />
        </Section>
        <CareNetworkSection handle={handle} person={person} />
        <Section
          title="สุขภาพ"
          state={person.sections.health}
          action={
            <Link to={`/person/adl-assessment#${handle}`} className={smallLinkClass}>
              บันทึกการประเมิน ADL ใหม่
            </Link>
          }
        >
          {person.adl.state === 'assessed' ? (
            <>
              <p>
                <span className="text-mute">ระดับภาวะพึ่งพิง: </span>
                <strong className="font-bold">{DEPENDENCY_LEVEL_LABEL[person.adl.level]}</strong>
              </p>
              <p className="text-sm text-mute tabular-nums">
                {[
                  `คะแนน ADL ${person.adl.totalScore}/20`,
                  person.adl.provisional ? 'เกณฑ์ชั่วคราว' : undefined,
                  `ประเมินเมื่อ ${thaiDate(person.adl.carriedOutOn)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </>
          ) : person.adl.state === 'unknown' ? (
            <DataQualityTag>ไม่ทราบผลประเมิน ADL</DataQualityTag>
          ) : (
            <DataQualityTag>ยังไม่ได้ประเมิน ADL</DataQualityTag>
          )}
          <FactStamp recorded={person.recorded.health} />
          <AdlHistory handle={handle} history={person.adlHistory} />
          <DeviceDependency handle={handle} person={person} />
        </Section>
        <MembershipsSection person={person} />
        <Section title="หน่วยรับผิดชอบ" state={person.sections.responsible_units}>
          <p>
            <span className="text-mute">หน่วยบริการหลักที่รับผิดชอบ: </span>
            {unit}
          </p>
          <CareHistory history={person.careHistory} />
        </Section>
      </div>
    </div>
  );
}

type Address = PersonView['residenceHistory']['corrections'][number]['before'];

const addressText = ({
  houseNumber,
  village,
  subdistrict,
}: Pick<Address, 'houseNumber' | 'village' | 'subdistrict'>) =>
  `${houseNumber} ${village.name} ม.${village.villageNumber} ต.${subdistrict.name}`;

/** Where the Person lived before, then what each Dwelling Correction replaced: a correction is no move. */
function ResidenceHistory({ history }: { history: PersonView['residenceHistory'] }) {
  return (
    <History label="ประวัติที่อยู่อาศัย" count={history.earlier.length + history.corrections.length}>
      {history.earlier.map((entry, index) => (
        <PastPeriod key={`residence-${index}`} {...entry}>
          {addressText(entry.address)}
        </PastPeriod>
      ))}
      {history.corrections.map((entry, index) => (
        <li
          key={`correction-${index}`}
          className="py-1.5 text-sm text-pretty break-words tabular-nums"
        >
          ก่อนแก้ไข: {addressText(entry.before)}{' '}
          <span className="text-mute">· แก้ไข {stampText(entry.recorded)}</span>
        </li>
      ))}
    </History>
  );
}

const unitText = (unit: PersonView['responsibleUnit']) =>
  unit.kind === 'unit' ? unit.name : 'ยังไม่มีหน่วยบริการหลักที่รับผิดชอบ';

/**
 * Who was responsible before, and why the current unit was assigned (Spec #4 story 99):
 * an assignment is kept in history and never overwrites what came before.
 */
function CareHistory({ history }: { history: PersonView['careHistory'] }) {
  const [current, ...earlier] = history;
  return (
    <>
      {current?.reason && (
        <p className="text-sm text-pretty tabular-nums">
          มอบหมายเมื่อ {thaiDateOfInstant(current.from)}
          {current.recordedBy ? ` โดย ${current.recordedBy}` : ''} · เหตุผล: {current.reason}
        </p>
      )}
      {earlier.length > 0 && (
        <ul className="text-sm text-mute tabular-nums">
          {earlier.map((entry) => (
            <li key={`${entry.from}-${unitText(entry.responsibleUnit)}`}>
              ก่อนหน้านี้: {unitText(entry.responsibleUnit)} ตั้งแต่ {thaiDateOfInstant(entry.from)}
            </li>
          ))}
        </ul>
      )}
    </>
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

/** The Date of Birth as recorded: a full date, a Buddhist Era year only, or unknown. */
function BirthText({ dateOfBirth }: { dateOfBirth: PersonView['dateOfBirth'] }) {
  if (dateOfBirth.precision === 'date') return <>วันเกิด {thaiDate(dateOfBirth.date)}</>;
  if (dateOfBirth.precision === 'year') return <>ปีเกิด พ.ศ. {beYearOf(dateOfBirth.year)}</>;
  return <DataQualityTag>ไม่ทราบวันเกิด</DataQualityTag>;
}
