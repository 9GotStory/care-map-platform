import type { ReactNode } from 'react';
import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { LocationText } from '@/components/shell/location-text';
import { contactNumberText } from '@/lib/contact-number';
import { CAREGIVER_ROLE_LABEL, MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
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
import { NothingRecorded, NumbersOf, Quiet, RecordedOn } from './fact-parts';
import { Missing } from './person-section';
import { ResponsibleUnitText } from './responsible-unit-text';
import { VitalStatusText } from './vital-status-text';

/** One fact of one record. */
interface Fact {
  /** What is compared with the other record's: never a date it was recorded on; null when not known. */
  value: string | null;
  shown: ReactNode;
}

/** How the two records stand on one fact: they disagree, only one holds it, or neither is so. */
export type Difference = 'different' | 'one_sided' | null;

interface ComparedFact {
  label: string;
  facts: readonly [Fact, Fact];
  difference: Difference;
}

/** Several values as one, whatever order each record keeps them in; none of them is not known. */
const together = (values: readonly string[]) =>
  values.length === 0 ? null : [...values].sort().join('\n');

const each = (entries: readonly { key: string; shown: ReactNode }[]) => (
  <ul className="space-y-1">
    {entries.map(({ key, shown }) => (
      <li key={key}>{shown}</li>
    ))}
  </ul>
);

function birth({ dateOfBirth, recorded }: PersonView): Fact {
  const text =
    dateOfBirth.precision === 'date'
      ? thaiDate(dateOfBirth.date)
      : dateOfBirth.precision === 'year'
        ? `ปี พ.ศ. ${beYearOf(dateOfBirth.year)}`
        : null;
  return {
    value: text,
    shown: (
      <>
        {text ?? <DataQualityTag>ไม่ทราบวันเกิด</DataQualityTag>}
        <RecordedOn recorded={recorded.identity} />
      </>
    ),
  };
}

function nationalId({ nationalId: answer, recorded }: PersonView): Fact {
  if (!answer) return { value: null, shown: <Missing>ยังไม่บันทึก</Missing> };
  const label = NO_NATIONAL_ID_REASON_LABEL[answer.reason];
  const toComplete = NUMBER_STILL_TO_COMPLETE.has(answer.reason);
  return {
    value: toComplete ? null : label,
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
    value: together(contactNumbers.map(({ number }) => number)),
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

function address({ dwelling, recorded }: PersonView): Fact {
  if (!dwelling) return { value: null, shown: <Missing>ยังไม่บันทึก</Missing> };
  return {
    value: addressLine(dwelling),
    shown: (
      <>
        {addressLine(dwelling)}
        <RecordedOn recorded={recorded.dwelling} />
        <Quiet>อยู่ที่นี่ตั้งแต่ {thaiDate(dwelling.residenceFrom)}</Quiet>
      </>
    ),
  };
}

function location({ dwelling }: PersonView): Fact {
  const at = dwelling?.location ?? { state: 'none' as const, accuracyMeters: null };
  // The positions are not read here, so two located houses are never said to differ.
  return {
    value: at.state === 'none' ? null : 'located',
    shown: <LocationText location={at} />,
  };
}

function earlierAddresses({ residenceHistory: { earlier } }: PersonView): Fact | null {
  if (earlier.length === 0) return null;
  return {
    value: together(earlier.map((entry) => addressLine(entry.address))),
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
    value: together(members.map(({ name, role }) => `${name} ${role ?? ''}`)),
    shown: each(
      members.map((member) => ({
        key: member.handle,
        shown: (
          <>
            {member.name}
            {member.role && ` · ${CAREGIVER_ROLE_LABEL[member.role]}`}
            {member.primary && ' · ผู้ดูแลหลัก'}
            <RecordedOn recorded={member.recorded} />
            <NumbersOf contactNumbers={member.contactNumbers} />
          </>
        ),
      })),
    ),
  };
}

const volunteers = ({ healthVolunteers }: PersonView): Fact => ({
  value: together(healthVolunteers.map(({ name }) => name)),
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
              <NumbersOf contactNumbers={member.contactNumbers} />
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
        <DataQualityTag>
          {result.state === 'unknown' ? 'ไม่ทราบผลประเมิน ADL' : 'ยังไม่ได้ประเมิน ADL'}
        </DataQualityTag>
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
    value: together(relied.entries.map(({ device }) => device)),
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
    value: together(current.map(({ vulnerabilityGroup }) => vulnerabilityGroup)),
    shown: each(
      current.map(({ vulnerabilityGroup, since }) => ({
        key: vulnerabilityGroup,
        shown: (
          <>
            {DEPENDENCY_LEVEL_LABEL[vulnerabilityGroup]}
            <Quiet>ตั้งแต่ {thaiDate(since)}</Quiet>
          </>
        ),
      })),
    ),
  };
}

const supportingUnits = ({ supportingUnits: { current } }: PersonView): Fact => ({
  value: together(current.map(({ serviceUnitId }) => serviceUnitId)),
  shown:
    current.length === 0 ? (
      <NothingRecorded />
    ) : (
      each(current.map(({ serviceUnitId, name }) => ({ key: serviceUnitId, shown: name })))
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
      [
        'อายุ',
        ({ age, recordedAge }) => ({
          value: age && String(age.years),
          shown: <AgeText age={age} source={recordedAge?.source} explained />,
        }),
      ],
      ['เลขประจำตัวประชาชน', nationalId],
      ['เบอร์ติดต่อ', ownNumbers],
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
      ['พิกัด', location],
      ['ที่อยู่ก่อนหน้า', earlierAddresses],
    ],
  },
  {
    title: 'เครือข่ายผู้ดูแล',
    facts: [
      ['ผู้ดูแล', caregivers],
      ['อสม.', volunteers],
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
        ({ responsibleUnit }) => ({
          value: responsibleUnit.kind === 'unit' ? responsibleUnit.serviceUnitId : null,
          shown: <ResponsibleUnitText unit={responsibleUnit} />,
        }),
      ],
      ['หน่วยร่วมดูแล', supportingUnits],
    ],
  },
];

const NOTHING: Fact = { value: null, shown: <NothingRecorded /> };

/**
 * A value one record lacks does not contradict the other's, so it is never said to differ:
 * it is said to be held by one of them only.
 */
function differenceOf(a: Fact, b: Fact): Difference {
  if (a.value === b.value) return null;
  return a.value === null || b.value === null ? 'one_sided' : 'different';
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
