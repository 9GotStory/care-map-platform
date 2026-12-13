import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { thaiDate } from '@/lib/thai-date';
import type { PersonPage } from './people-queries';

type Age = PersonPage['age'];

/**
 * An age as the registry worked it out. Unknown is never blank (DESIGN.md
 * data-quality language). On a person page it also says where the age came from:
 * a year of birth gives only an approximate age, and a Recorded Age is shown as
 * stated, with its date, never aged forward (GLOSSARY: Recorded Age).
 */
export function AgeText({ age, explained = false }: { age: Age; explained?: boolean }) {
  if (age === null) return <DataQualityTag>ไม่ทราบอายุ</DataQualityTag>;
  if (!explained) return <>{age.years} ปี</>;
  if (age.basis === 'year') return <>ประมาณ {age.years} ปี (จากปีเกิด)</>;
  if (age.basis === 'recorded') {
    return (
      <>
        {age.years} ปี เมื่อ {thaiDate(age.asOf)} (อายุที่บันทึก)
      </>
    );
  }
  return <>{age.years} ปี</>;
}
