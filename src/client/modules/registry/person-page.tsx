import { useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { ReviewFlags } from '@/components/shell/review-flags';
import { failureCode } from '@/lib/failure-code';
import { wayBackOf } from '@/lib/way-back';
import { usePageRead } from '@/lib/use-page-read';
import { contactNumberText } from '@/lib/contact-number';
import { beYearOf, thaiDate } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { NAME_TITLE_TEXT } from '@shared/modules/person-name';
import type { PersonSection } from '@shared/schemas/person';
import { usePersonPageSections } from '../person-page-sections';
import { RECORDED_AGE_SOURCE_LABEL } from '@/lib/person-labels';
import { CannotOpen } from './cannot-open';
import { AgeText } from '@/components/shell/age-text';
import {
  DEPENDENCY_LEVEL_LABEL,
  NAME_PART_LABEL,
  NO_NATIONAL_ID_REASON_LABEL,
  NUMBER_STILL_TO_COMPLETE,
  PERSON_SECTION_LABEL,
  SEX_LABEL,
} from './people-labels';
import { LocationText } from '@/components/shell/location-text';
import { AdlHistory, MembershipsSection } from './adl-sections';
import { CareNetworkSection } from './care-network-sections';
import { ContactNumbers } from './contact-numbers';
import { DeviceDependency } from './device-dependency';
import { History, HistoryEntry } from '@/components/shell/history';
import { PastPeriod } from './person-history';
import { FactStamp, Missing, Section } from './person-section';
import { stampText } from './stamp-text';
import { CurrentUnitText } from './responsible-unit-text';
import { ResponsibleUnitsSection } from './responsible-units-section';
import { MovedOutChecklist } from './moved-out-checklist';
import { EndingEnrollments } from './ending-enrollments';
import { RecordStateContext, recordStateOf, useRecordState } from './record-state';
import { RegistrationStatusLines } from './registration-status-lines';
import { SavedMessage } from './saved-message';
import { savedIn, type Saved } from './saved-state';
import { RestoreChecklist } from './restore-checklist';
import { VitalStatusLines } from './vital-status-lines';
import { OpenItems } from './open-items';
import { personQueryOptions, type PersonView } from './people-queries';

/**
 * The person page (#12; information architecture §5): the hub that summarises
 * every registry fact, each section saying whether it is recorded and when, then
 * the sections of the Modules the Person is enrolled in. The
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
  const [saved] = useState<Saved | null>(() => savedIn(location.state));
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
  return (
    <RecordStateContext value={recordStateOf(person.data)}>
      <PersonHub handle={handle} person={person.data} saved={saved} />
    </RecordStateContext>
  );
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
  const wayBack = wayBackOf(useLocation().state) ?? { path: '/people', label: 'คนในความดูแล' };
  const state = useRecordState();
  const deceased = state === 'closed';
  const active = state === 'open';
  const moduleSections = usePersonPageSections();
  // A member's ended number is in the Care Network's history, where the number was.
  const endedOwnNumbers = (person.contactNumberHistory ?? []).filter(
    (entry) => entry.memberName === null,
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_288px] lg:items-start">
      <div className="space-y-4">
        <header className="space-y-2">
          <Link to={wayBack.path} className={smallLinkClass}>
            ‹ {wayBack.label}
          </Link>
          {saved && <SavedMessage saved={saved} person={person} />}
          <h1 className={pageTitleClass}>{person.fullName}</h1>
          <p className="tabular-nums">
            <AgeText age={person.age} source={person.recordedAge?.source} explained /> ·{' '}
            {person.sex === 'unknown' ? (
              <DataQualityTag>ไม่ทราบเพศ</DataQualityTag>
            ) : (
              SEX_LABEL[person.sex]
            )}
          </p>
          {!deceased && (
            <p>
              <span className="text-mute">หน่วยบริการหลักที่รับผิดชอบ: </span>
              <CurrentUnitText unit={person.responsibleUnit} />
            </p>
          )}
          <RegistrationStatusLines handle={handle} person={person} />
          <VitalStatusLines handle={handle} person={person} />
        </header>
        {/* What follows a death or its correction comes before anything else, on a phone too (#21). */}
        {deceased && person.canCorrectDeath && (
          <EndingEnrollments endings={person.endingEnrollments} />
        )}
        {person.movedOut && !deceased && (
          <MovedOutChecklist handle={handle} movedOut={person.movedOut} />
        )}
        {/* Nothing is restored to someone who is not Active (#22). */}
        {person.deathCorrection && active && (
          <RestoreChecklist handle={handle} checklist={person.deathCorrection.checklist} />
        )}
      </div>

      <div className="space-y-3 empty:hidden lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <OpenItems items={person.openItems} />
        <ToComplete sections={person.toComplete} />
      </div>

      <div className="space-y-3 lg:col-start-1">
        <Section title="ตัวตน" state={person.sections.identity}>
          <NameParts person={person} />
          <p className="tabular-nums">
            <BirthText dateOfBirth={person.dateOfBirth} />{' '}
            <FactStamp recorded={person.recorded.identity} />
          </p>
          {person.recordedAge && (
            <p className="tabular-nums">
              อายุที่บันทึก {person.recordedAge.years} ปี เมื่อ {thaiDate(person.recordedAge.asOf)} จาก
              {RECORDED_AGE_SOURCE_LABEL[person.recordedAge.source]}
            </p>
          )}
          {person.nationalId ? (
            <p>
              <span className="text-mute">เลขประจำตัวประชาชน: </span>
              {NUMBER_STILL_TO_COMPLETE.has(person.nationalId.reason) ? (
                <DataQualityTag>
                  {NO_NATIONAL_ID_REASON_LABEL[person.nationalId.reason]}
                </DataQualityTag>
              ) : (
                NO_NATIONAL_ID_REASON_LABEL[person.nationalId.reason]
              )}{' '}
              <FactStamp recorded={person.recorded.nationalId} />
            </p>
          ) : (
            <Missing>เลขประจำตัวประชาชนยังไม่บันทึก</Missing>
          )}
          <ContactNumbers handle={handle} person={person} />
          <History label="ประวัติเบอร์ติดต่อ" count={endedOwnNumbers.length}>
            {endedOwnNumbers.map((entry, index) => (
              <PastPeriod key={index} {...entry}>
                {contactNumberText(entry.number)}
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
                {active && (
                  <Link to={`/person/relocation#${handle}`} className={smallLinkClass}>
                    ย้ายที่พักอาศัย
                  </Link>
                )}
                <Link to={`/person/dwelling-correction#${handle}`} className={smallLinkClass}>
                  แก้ไขข้อมูลหลังคาเรือน
                </Link>
              </span>
            )
          }
        >
          {person.dwelling ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {addressText(person.dwelling)} <FactStamp recorded={person.recorded.dwelling} />
              </span>
              <LocationText location={person.dwelling.location} />
              <ReviewFlags reviews={person.dwelling.dataQualityReviews} />
            </p>
          ) : deceased ? (
            <p className="text-mute">ไม่มีที่อยู่ปัจจุบัน สิ้นสุดเมื่อเสียชีวิต</p>
          ) : !active ? (
            <p className="text-mute">ไม่มีที่อยู่ปัจจุบัน</p>
          ) : (
            <Missing>ที่อยู่ยังไม่บันทึก</Missing>
          )}
          {person.dwelling && (
            <p className="text-sm text-mute tabular-nums">
              อยู่ที่นี่ตั้งแต่ {thaiDate(person.dwelling.residenceFrom)}{' '}
              <FactStamp recorded={person.recorded.residence} />
            </p>
          )}
          <ResidenceHistory history={person.residenceHistory} />
        </Section>
        <CareNetworkSection handle={handle} person={person} />
        <Section
          title="สุขภาพ"
          state={person.sections.health}
          action={
            active && (
              <Link to={`/person/adl-assessment#${handle}`} className={smallLinkClass}>
                บันทึกการประเมิน ADL ใหม่
              </Link>
            )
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
                  person.recorded.health && `บันทึก ${stampText(person.recorded.health)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </>
          ) : person.adl.state === 'unknown' ? (
            <p>
              <DataQualityTag>ไม่ทราบผลประเมิน ADL</DataQualityTag>{' '}
              <FactStamp recorded={person.recorded.health} />
            </p>
          ) : (
            <DataQualityTag>ยังไม่ได้ประเมิน ADL</DataQualityTag>
          )}
          <AdlHistory handle={handle} history={person.adlHistory} />
          <DeviceDependency handle={handle} person={person} />
        </Section>
        <MembershipsSection person={person} />
        <ResponsibleUnitsSection handle={handle} person={person} />
        {moduleSections.map(({ key, section }) => (
          <Fragment key={key}>{section({ handle })}</Fragment>
        ))}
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
        <HistoryEntry
          key={`correction-${index}`}
          what={`ก่อนแก้ไข: ${addressText(entry.before)}`}
          when={`· แก้ไข ${stampText(entry.recorded)}`}
        />
      ))}
    </History>
  );
}

/** What the page still asks for, named in the data-quality language (DESIGN.md: violet, dotted). */
function ToComplete({ sections }: { sections: readonly string[] }) {
  if (sections.length === 0) return null;
  return (
    <section
      aria-labelledby="to-complete-title"
      className="rounded-xl border border-dq-line bg-card p-4"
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

/**
 * The Person Name in its three parts (#110). One not known is said in plain words, never as a
 * gap to fill; a name recorded before it had parts is shown whole, for nothing splits it.
 */
function NameParts({ person: { fullName, nameParts } }: { person: PersonView }) {
  if (!nameParts) {
    return (
      <p>
        <span className="text-mute">ชื่อ-สกุลตามที่บันทึก: </span>
        {fullName}
      </p>
    );
  }
  const { nameTitle, givenName, familyName } = nameParts;
  const parts = [
    [NAME_PART_LABEL.nameTitle, nameTitle && NAME_TITLE_TEXT[nameTitle]],
    [NAME_PART_LABEL.givenName, givenName],
    [NAME_PART_LABEL.familyName, familyName],
  ] as const;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1">
      {parts.map(([label, value]) => (
        <Fragment key={label}>
          <span className="break-words">
            <span className="text-mute">{label}: </span>
            {value ?? <span className="text-mute">ไม่ได้ระบุ</span>}
          </span>{' '}
        </Fragment>
      ))}
    </p>
  );
}

/** The Date of Birth as recorded: a full date, a Buddhist Era year only, or unknown. */
function BirthText({ dateOfBirth }: { dateOfBirth: PersonView['dateOfBirth'] }) {
  if (dateOfBirth.precision === 'date') return <>วันเกิด {thaiDate(dateOfBirth.date)}</>;
  if (dateOfBirth.precision === 'year') return <>ปีเกิด พ.ศ. {beYearOf(dateOfBirth.year)}</>;
  return <DataQualityTag>ไม่ทราบวันเกิด</DataQualityTag>;
}
