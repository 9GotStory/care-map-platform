import type { ReactNode } from 'react';
import { SavedNotice } from '@/components/shell/saved-notice';
import { thaiDate } from '@/lib/thai-date';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import type { PersonView } from './people-queries';
import { ResponsibleUnitText } from './responsible-unit-text';
import type { Saved } from './saved-state';

export function SavedMessage({ saved, person }: { saved: Saved; person: PersonView }) {
  const { title, more } = messageOf(saved, person);
  return (
    <SavedNotice>
      <strong>{title}</strong>
      {more && <span className="text-sm tabular-nums">{more}</span>}
    </SavedNotice>
  );
}

function messageOf(saved: Saved, person: PersonView): { title: string; more?: ReactNode } {
  switch (saved.kind) {
    case 'registered':
      return { title: 'ลงทะเบียนแล้ว', more: 'เพิ่มข้อมูลส่วนที่เหลือได้จากหน้านี้' };
    case 'relocated':
      return {
        title: 'ย้ายที่พักอาศัยแล้ว',
        more:
          person.responsibleUnit.kind === 'unit' ? (
            `หน่วยบริการหลักที่รับผิดชอบยังเป็น ${person.responsibleUnit.name} ถ้าหน่วยอื่นควรดูแลต่อ ให้ขอโอนความรับผิดชอบผ่าน สสอ.`
          ) : (
            <>
              <ResponsibleUnitText unit={person.responsibleUnit} /> สสอ. เป็นผู้กำหนดหน่วย
            </>
          ),
      };
    case 'dwellingCorrected':
      return {
        title: 'แก้ไขข้อมูลหลังคาเรือนแล้ว',
        more: `มีผลกับทุกคนที่อยู่บ้านหลังนี้ ${saved.residents} คน`,
      };
    case 'assessed':
      return {
        title: 'บันทึกการประเมิน ADL แล้ว',
        more:
          person.adl.state === 'assessed'
            ? `ระดับภาวะพึ่งพิงตอนนี้: ${DEPENDENCY_LEVEL_LABEL[person.adl.level]}${person.adl.provisional ? ' (เกณฑ์ชั่วคราว)' : ''} ตามการประเมินวันที่ ${thaiDate(person.adl.carriedOutOn)}`
            : 'ยังไม่มีผลการประเมินที่ใช้ได้',
      };
    case 'caregiverAdded':
      return { title: 'เพิ่มผู้ดูแลแล้ว' };
    case 'deathReported':
      return { title: 'บันทึกข่าวแล้ว', more: 'ยังไม่มีอะไรสิ้นสุด จนกว่าจะยืนยันการเสียชีวิต' };
    case 'deathConfirmed':
      return { title: 'ยืนยันการเสียชีวิตแล้ว' };
    case 'deathCorrected':
      return { title: 'แก้ไขแล้ว สถานะการมีชีวิตเป็น “มีชีวิต”' };
    case 'movedOut':
      return {
        title: 'บันทึกการย้ายออกแล้ว',
        more: person.movedOut?.checklist.length ? 'ตรวจรายการที่ควรสิ้นสุดในหน้านี้ทีละรายการ' : undefined,
      };
    case 'returnedToActive':
      return {
        title: 'กลับเข้าทะเบียนแล้ว',
        more: 'การติดตามที่ปิดไปแล้วไม่เปิดใหม่เอง ถ้ายังต้องติดตาม ให้เริ่มใหม่ในโมดูลนั้น',
      };
    case 'careEnded':
      return { title: 'สิ้นสุดหน่วยที่รับผิดชอบแล้ว' };
    case 'setInactive':
      return { title: 'ตั้งเป็นไม่ใช้งานแล้ว', more: 'กลับเข้าทะเบียนได้เมื่อมีเหตุผลอีกครั้ง' };
    case 'markedInError':
      return { title: 'ทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาดแล้ว' };
    case 'errorReversed':
      return { title: 'ยกเลิกการทำเครื่องหมายแล้ว' };
  }
}
