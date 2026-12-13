import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { thaiDate } from '@/lib/thai-date';
import type { RecordedAgeSource } from '@shared/schemas/person';
import { RECORDED_AGE_SOURCE_LABEL } from './people-labels';
import type { PersonView } from './people-queries';

/**
 * An age as the registry worked it out, never shown as more certain than it is.
 * Unknown is a data-quality tag, never blank. A year of birth gives only an
 * approximate age, and a Recorded Age is shown as stated, with its date, never
 * aged forward (GLOSSARY: Recorded Age). On a person page it also says where the
 * age came from and who stated it.
 */
export function AgeText({
  age,
  source,
  explained = false,
}: {
  age: PersonView['age'];
  source?: RecordedAgeSource;
  explained?: boolean;
}) {
  if (age === null) return <DataQualityTag>ไม่ทราบอายุ</DataQualityTag>;
  if (age.basis === 'year') {
    return <>{explained ? `ประมาณ ${age.years} ปี (จากปีเกิด)` : `ประมาณ ${age.years} ปี`}</>;
  }
  if (age.basis === 'recorded') {
    const statedBy = source ? ` จาก${RECORDED_AGE_SOURCE_LABEL[source]}` : '';
    return (
      <>
        {explained
          ? `${age.years} ปี เมื่อ ${thaiDate(age.asOf)} (อายุที่บันทึก${statedBy})`
          : `${age.years} ปี เมื่อ ${thaiDate(age.asOf)}`}
      </>
    );
  }
  return <>{age.years} ปี</>;
}
