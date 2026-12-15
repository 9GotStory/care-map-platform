import { RECORDED_AGE_SOURCE_LABEL } from '@/lib/person-labels';
import { thaiDate } from '@/lib/thai-date';
import type { RecordedAgeSource } from '@shared/schemas/person';
import { DataQualityTag } from './data-quality-tag';

/** An age as the server works it out, and what it rests on; null when neither is known. */
export type AgeView =
  | { years: number; basis: 'date' | 'year' }
  | { years: number; basis: 'recorded'; asOf: string }
  | null;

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
  age: AgeView;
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
