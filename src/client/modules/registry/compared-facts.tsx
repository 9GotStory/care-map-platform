import type { ReactNode } from 'react';
import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { LocationText } from '@/components/shell/location-text';
import { contactNumberText } from '@/lib/contact-number';
import {
  CAREGIVER_ROLE_LABEL,
  MEDICAL_DEVICE_LABEL,
  RECORDED_AGE_SOURCE_LABEL,
} from '@/lib/person-labels';
import { beYearOf, thaiDate } from '@/lib/thai-date';
import { addressLine } from './address-line';
import {
  DEPENDENCY_LEVEL_LABEL,
  NO_NATIONAL_ID_REASON_LABEL,
  NUMBER_STILL_TO_COMPLETE,
  REGISTRATION_STATUS_LABEL,
  SEX_LABEL,
} from './people-labels';
import type { PersonView } from './people-queries';
import { NothingRecorded, Quiet, RecordedOn } from './fact-parts';
import { Missing } from './person-section';
import { ResponsibleUnitText } from './responsible-unit-text';
import { stampText } from './stamp-text';
import { VitalStatusText } from './vital-status-text';

/** The days someone may have been born on, as far as a record says: first and last, YYYY-MM-DD. */
interface Born {
  from: string;
  to: string;
}

/** One fact of one record. */
interface Fact {
  /**
   * What is compared with the other record's, never the date it was recorded on: one value,
   * several in any order, or the days a birth may fall on. Null when the record does not say.
   */
  value: string | readonly string[] | Born | null;
  shown: ReactNode;
}

/**
 * How the two records stand on one fact: they disagree, they share some of several values,
 * or only one of them says; null where nothing tells them apart.
 */
export type Difference = 'different' | 'partly' | 'one_sided' | null;

interface ComparedFact {
  label: string;
  facts: readonly [Fact, Fact];
  difference: Difference;
}

/** Several values; none of them says nothing. */
const several = (values: readonly string[]) => (values.length === 0 ? null : values);

const each = (entries: readonly { key: string; shown: ReactNode }[]) => (
  <ul className="space-y-1">
    {entries.map(({ key, shown }) => (
      <li key={key}>{shown}</li>
    ))}
  </ul>
);

function bornOf(dateOfBirth: PersonView['dateOfBirth']): Born | null {
  if (dateOfBirth.precision === 'date') return { from: dateOfBirth.date, to: dateOfBirth.date };
  if (dateOfBirth.precision === 'unknown') return null;
  return { from: `${dateOfBirth.year}-01-01`, to: `${dateOfBirth.year}-12-31` };
}

function birth({ dateOfBirth, recorded }: PersonView): Fact {
  return {
    value: bornOf(dateOfBirth),
    shown: (
      <>
        {dateOfBirth.precision === 'date' ? (
          thaiDate(dateOfBirth.date)
        ) : dateOfBirth.precision === 'year' ? (
          `ปี พ.ศ. ${beYearOf(dateOfBirth.year)}`
        ) : (
          <DataQualityTag>ไม่ทราบวันเกิด</DataQualityTag>
        )}
        <RecordedOn recorded={recorded.identity} />
      </>
    ),
  };
}

/** An age stated years ago is not the age now, so ages are compared by when each was born. */
function ageFact({ age, recordedAge, dateOfBirth }: PersonView): Fact {
  const stated = recordedAge && {
    from: `${Number(recordedAge.asOf.slice(0, 4)) - recordedAge.years - 1}${recordedAge.asOf.slice(4)}`,
    to: `${Number(recordedAge.asOf.slice(0, 4)) - recordedAge.years}${recordedAge.asOf.slice(4)}`,
  };
  return {
    value: bornOf(dateOfBirth) ?? stated,
    shown: (
      <>
        <AgeText age={age} source={recordedAge?.source} explained />
        {/* Stated beside a birth date, it is still the record's own. */}
        {recordedAge && age?.basis !== 'recorded' && (
          <Quiet>
            อายุที่บันทึก {recordedAge.years} ปี เมื่อ {thaiDate(recordedAge.asOf)} จาก
            {RECORDED_AGE_SOURCE_LABEL[recordedAge.source]}
          </Quiet>
        )}
      </>
    ),
  };
}

function nationalId({ nationalId: answer, recorded }: PersonView): Fact {
  if (!answer) return { value: null, shown: <Missing>ยังไม่บันทึก</Missing> };
  const label = NO_NATIONAL_ID_REASON_LABEL[answer.reason];
  const toComplete = NUMBER_STILL_TO_COMPLETE.has(answer.reason);
  return {
    // Only "not yet known" says nothing: a number waiting to be entered is there.
    value: answer.reason === 'not_yet_known' ? null : label,
    shown: (
      <>
        {toComplete ? <DataQualityTag>{label}</DataQualityTag> : label}
        <RecordedOn recorded={recorded.nationalId} />
      </>
    ),
  };
}

function ownNumbers({ contactNumbers }: PersonView): Fact | null {
  // Absent for a reader without Field-level Access to contact numbers (ADR-0009).
  if (contactNumbers === null) return null;
  return {
    value: several(contactNumbers.map(({ number }) => number)),
    shown:
      contactNumbers.length === 0 ? (
        <Missing>ยังไม่บันทึก</Missing>
      ) : (
        each(
          contactNumbers.map((entry) => ({
            key: entry.handle,
            shown: (
              <>
                {contactNumberText(entry.number)}
                <RecordedOn recorded={entry.recorded} />
              </>
            ),
          })),
        )
      ),
  };
}

function endedNumbers({ contactNumberHistory }: PersonView): Fact | null {
  const own = (contactNumberHistory ?? []).filter(({ memberName }) => memberName === null);
  if (own.length === 0) return null;
  return {
    value: several(own.map(({ number }) => number)),
    shown: each(
      own.map(({ number, from, to }, index) => ({
        key: String(index),
        shown: (
          <>
            {contactNumberText(number)}
            <Quiet>
              {thaiDate(from)} – {thaiDate(to)}
            </Quiet>
          </>
        ),
      })),
    ),
  };
}

function address({ dwelling, recorded }: PersonView): Fact {
  if (!dwelling) return { value: null, shown: <Missing>ยังไม่บันทึก</Missing> };
  return {
    value: addressLine(dwelling),
    shown: (
      <>
        {addressLine(dwelling)}
        <RecordedOn recorded={recorded.dwelling} />
        <Quiet>
          อยู่ที่นี่ตั้งแต่ {thaiDate(dwelling.residenceFrom)}
          {recorded.residence && ` · บันทึก ${stampText(recorded.residence)}`}
        </Quiet>
      </>
    ),
  };
}

function location({ dwelling }: PersonView): Fact {
  const at = dwelling?.location ?? { state: 'none' as const, accuracyMeters: null };
  // The positions are not read here, so two located houses are never said to differ or agree.
  return {
    value: at.state === 'none' ? null : 'located',
    shown: <LocationText location={at} />,
  };
}

function earlierAddresses({ residenceHistory: { earlier } }: PersonView): Fact | null {
  if (earlier.length === 0) return null;
  return {
    value: several(earlier.map((entry) => addressLine(entry.address))),
    shown: each(
      earlier.map((entry, index) => ({
        key: String(index),
        shown: (
          <>
            {addressLine(entry.address)}
            <Quiet>
              {thaiDate(entry.from)} – {thaiDate(entry.to)}
            </Quiet>
          </>
        ),
      })),
    ),
  };
}

type Member = PersonView['caregivers'][number] | PersonView['healthVolunteers'][number];

/** The numbers of those around the Person, apart from who they are: one may agree where the other does not. */
function numbersOf(members: readonly Member[]): Fact | null {
  const all = members.flatMap(({ name, contactNumbers }) =>
    (contactNumbers ?? []).map((entry) => ({ ...entry, name })),
  );
  if (all.length === 0) return null;
  return {
    value: several(all.map(({ number }) => number)),
    shown: each(
      all.map(({ handle, number, name, recorded }) => ({
        key: handle,
        shown: (
          <>
            {contactNumberText(number)} · {name}
            <RecordedOn recorded={recorded} />
          </>
        ),
      })),
    ),
  };
}

function caregivers({ caregiver, caregivers: members }: PersonView): Fact {
  if (caregiver.state === 'not_recorded') {
    return { value: null, shown: <Missing>ยังไม่บันทึก</Missing> };
  }
  if (caregiver.state === 'no_caregiver') {
    return {
      value: 'none',
      shown: (
        <>
          ไม่มีผู้ดูแล
          <RecordedOn recorded={caregiver.recorded} />
        </>
      ),
    };
  }
  return {
    value: several(
      members.map(({ name, role, primary }) => [name, role, primary && 'primary'].join('|')),
    ),
    shown: each(
      members.map((member) => ({
        key: member.handle,
        shown: (
          <>
            {member.name}
            {member.role && ` · ${CAREGIVER_ROLE_LABEL[member.role]}`}
            {member.primary && ' · ผู้ดูแลหลัก'}
            <RecordedOn recorded={member.recorded} />
          </>
        ),
      })),
    ),
  };
}

const volunteers = ({ healthVolunteers }: PersonView): Fact => ({
  value: several(healthVolunteers.map(({ name }) => name)),
  shown:
    healthVolunteers.length === 0 ? (
      <NothingRecorded />
    ) : (
      each(
        healthVolunteers.map((member) => ({
          key: member.handle,
          shown: (
            <>
              {member.name}
              <RecordedOn recorded={member.recorded} />
            </>
          ),
        })),
      )
    ),
});

function adl({ adl: result, recorded }: PersonView): Fact {
  if (result.state !== 'assessed') {
    return {
      value: null,
      shown: (
        <>
          <DataQualityTag>
            {result.state === 'unknown' ? 'ไม่ทราบผลประเมิน ADL' : 'ยังไม่ได้ประเมิน ADL'}
          </DataQualityTag>
          <RecordedOn recorded={recorded.health} />
        </>
      ),
    };
  }
  const text = `${DEPENDENCY_LEVEL_LABEL[result.level]} ${result.totalScore}/20`;
  return {
    value: text,
    shown: (
      <>
        {text}
        <RecordedOn recorded={recorded.health} />
        <Quiet>
          ประเมินเมื่อ {thaiDate(result.carriedOutOn)}
          {/* Never taken for an endorsed result (#1 story 102). */}
          {result.provisional && ' · เกณฑ์ชั่วคราว'}
        </Quiet>
      </>
    ),
  };
}

function devices({ devices: relied }: PersonView): Fact {
  if (relied.state === 'not_recorded') {
    return { value: null, shown: <Missing>ยังไม่บันทึก</Missing> };
  }
  if (relied.state === 'none') {
    return {
      value: 'none',
      shown: (
        <>
          ไม่พึ่งพาอุปกรณ์การแพทย์ <RecordedOn recorded={relied.recorded} />
        </>
      ),
    };
  }
  return {
    value: several(relied.entries.map(({ device }) => device)),
    shown: each(
      relied.entries.map((entry) => ({
        key: entry.handle,
        shown: (
          <>
            {MEDICAL_DEVICE_LABEL[entry.device]}
            <RecordedOn recorded={entry.recorded} />
          </>
        ),
      })),
    ),
  };
}

function memberships({ memberships: { current }, sections }: PersonView): Fact {
  // Bed-bound and Home-bound follow the ADL result: without one, "none" would be a guess.
  if (!sections.memberships.parts.every(({ state }) => state === 'recorded')) {
    return { value: null, shown: <Missing>ยังบอกไม่ได้ จนกว่าจะมีผลประเมิน ADL</Missing> };
  }
  if (current.length === 0) return { value: 'none', shown: 'ไม่มีกลุ่มเปราะบางที่มีผลอยู่' };
  return {
    value: several(current.map(({ vulnerabilityGroup }) => vulnerabilityGroup)),
    shown: each(
      current.map(({ vulnerabilityGroup, since, recorded }) => ({
        key: vulnerabilityGroup,
        shown: (
          <>
            {DEPENDENCY_LEVEL_LABEL[vulnerabilityGroup]}
            <Quiet>ตั้งแต่ {thaiDate(since)}</Quiet>
            <RecordedOn recorded={recorded} />
          </>
        ),
      })),
    ),
  };
}

const supportingUnits = ({ supportingUnits: { current } }: PersonView): Fact => ({
  value: several(current.map(({ serviceUnitId }) => serviceUnitId)),
  shown:
    current.length === 0 ? (
      <NothingRecorded />
    ) : (
      each(
        current.map(({ serviceUnitId, name, from, recorded }) => ({
          key: serviceUnitId,
          shown: (
            <>
              {name}
              <Quiet>ตั้งแต่ {thaiDate(from)}</Quiet>
              <RecordedOn recorded={recorded} />
            </>
          ),
        })),
      )
    ),
});

/**
 * Every fact two records are compared on, in the sections of the person page and their
 * order (Spec #4 story 57). A fact neither record has anything to say of is left out only
 * where the person page leaves it out too.
 */
const SECTIONS: readonly {
  title: string;
  facts: readonly [label: string, of: (person: PersonView) => Fact | null][];
}[] = [
  {
    title: 'ตัวตน',
    facts: [
      ['ชื่อ', ({ fullName }) => ({ value: fullName, shown: fullName })],
      [
        'เพศ',
        ({ sex }) =>
          sex === 'unknown'
            ? { value: null, shown: <DataQualityTag>ไม่ทราบเพศ</DataQualityTag> }
            : { value: sex, shown: SEX_LABEL[sex] },
      ],
      ['วันเกิด', birth],
      ['อายุ', ageFact],
      ['เลขประจำตัวประชาชน', nationalId],
      ['เบอร์ติดต่อ', ownNumbers],
      ['เบอร์ที่เลิกใช้', endedNumbers],
      [
        'สถานะการขึ้นทะเบียน',
        ({ registrationStatus }) => ({
          value: registrationStatus,
          shown: REGISTRATION_STATUS_LABEL[registrationStatus],
        }),
      ],
      [
        'สถานะการมีชีวิต',
        ({ vitalStatus }) => ({
          value: vitalStatus === 'unknown' ? null : vitalStatus,
          shown: <VitalStatusText status={vitalStatus} />,
        }),
      ],
    ],
  },
  {
    title: 'ที่อยู่อาศัย',
    facts: [
      ['ที่อยู่ปัจจุบัน', address],
      ['พิกัด (ไม่ได้เทียบตำแหน่ง)', location],
      ['ที่อยู่ก่อนหน้า', earlierAddresses],
    ],
  },
  {
    title: 'เครือข่ายผู้ดูแล',
    facts: [
      ['ผู้ดูแล', caregivers],
      ['เบอร์ของผู้ดูแล', ({ caregivers: members }) => numbersOf(members)],
      ['อสม.', volunteers],
      ['เบอร์ของ อสม.', ({ healthVolunteers }) => numbersOf(healthVolunteers)],
    ],
  },
  {
    title: 'สุขภาพ',
    facts: [
      ['ผลประเมิน ADL', adl],
      ['อุปกรณ์การแพทย์', devices],
    ],
  },
  { title: 'กลุ่มเปราะบาง', facts: [['กลุ่มที่มีผลอยู่', memberships]] },
  {
    title: 'หน่วยรับผิดชอบ',
    facts: [
      [
        'หน่วยบริการหลัก',
        ({ responsibleUnit, recorded }) => ({
          // Unassigned is a recorded state of its own, never a gap (ADR-0007).
          value: responsibleUnit.kind === 'unit' ? responsibleUnit.serviceUnitId : 'unassigned',
          shown: (
            <>
              <ResponsibleUnitText unit={responsibleUnit} />
              <RecordedOn recorded={recorded.responsibleUnit} />
            </>
          ),
        }),
      ],
      ['หน่วยร่วมดูแล', supportingUnits],
    ],
  },
];

const NOTHING: Fact = { value: null, shown: <NothingRecorded /> };

const isSeveral = (value: Fact['value']): value is readonly string[] => Array.isArray(value);
const isBorn = (value: Fact['value']): value is Born =>
  typeof value === 'object' && value !== null && !isSeveral(value);

/**
 * What is said of two values. One that a record lacks does not contradict the other's, nor
 * does a year of birth a full date in it, and several that share one are not simply
 * different: each of these may be what shows the two to be one Person.
 */
function differenceOf({ value: a }: Fact, { value: b }: Fact): Difference {
  if (a === null || b === null) return a === b ? null : 'one_sided';
  if (isBorn(a) && isBorn(b)) return a.from <= b.to && b.from <= a.to ? null : 'different';
  if (isSeveral(a) && isSeveral(b)) {
    const shared = a.filter((one) => b.includes(one));
    if (shared.length === a.length && shared.length === b.length) return null;
    return shared.length > 0 ? 'partly' : 'different';
  }
  return a === b ? null : 'different';
}

export const comparedSections = (first: PersonView, second: PersonView) =>
  SECTIONS.map(({ title, facts }) => ({
    title,
    facts: facts.flatMap(([label, of]): ComparedFact[] => {
      const [a, b] = [of(first), of(second)];
      if (a === null && b === null) return [];
      const pair = [a ?? NOTHING, b ?? NOTHING] as const;
      return [{ label, facts: pair, difference: differenceOf(...pair) }];
    }),
  }));
