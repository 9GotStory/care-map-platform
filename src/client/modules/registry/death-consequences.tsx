import { FactRow, FactRows } from './facts-list';
import type { DeathConsequences } from './people-queries';

/** Everything a confirmed death ends, told before it is confirmed (#1 story 112; ADR-0008). */
export function DeathConsequencesList({ consequences }: { consequences: DeathConsequences }) {
  const { cancelsTransfers } = consequences;
  return (
    <section
      aria-labelledby="death-ends"
      className="space-y-2 rounded-xl border border-line bg-card p-4"
    >
      <h2 id="death-ends" className="text-title font-bold">
        เมื่อยืนยันแล้ว สิ่งเหล่านี้จะสิ้นสุด
      </h2>
      <dl className="divide-y divide-rule">
        <FactRows facts={consequences} />
        {cancelsTransfers.length > 0 && (
          <FactRow what="คำขอที่รอ สสอ. ตัดสิน">
            คำขอโอนไป {cancelsTransfers.map(({ name }) => name).join(', ')} จะถูกยกเลิก
            และไม่กลับมาแม้แก้การบันทึกภายหลัง
          </FactRow>
        )}
        <FactRow what="การติดตามในโมดูลอื่น">ทุกรายการที่ยังเปิดอยู่</FactRow>
      </dl>
      <p className="text-sm text-pretty">
        ประวัติทั้งหมดยังอยู่
        {consequences.endsYourAccess && ' หลังจากนี้หน่วยของคุณจะเปิดหน้าบุคคลนี้ไม่ได้ เปิดได้เฉพาะ สสอ.'}
      </p>
    </section>
  );
}
