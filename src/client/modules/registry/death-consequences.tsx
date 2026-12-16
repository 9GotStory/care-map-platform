import type { ReactNode } from 'react';
import { addressLine } from './address-line';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import type { DeathConsequences } from './people-queries';

/** Everything a confirmed death ends, told before it is confirmed (#1 story 112; ADR-0008). */
export function DeathConsequencesList({ consequences }: { consequences: DeathConsequences }) {
  const { memberships, residence, responsibleUnit, supportingUnits, endsYourAccess } = consequences;
  return (
    <section
      aria-labelledby="death-ends"
      className="space-y-2 rounded-xl border border-line bg-card p-4"
    >
      <h2 id="death-ends" className="text-title font-bold">
        เมื่อยืนยันแล้ว สิ่งเหล่านี้จะสิ้นสุด
      </h2>
      <dl className="divide-y divide-rule">
        {memberships.length > 0 && (
          <Ends what="กลุ่มเปราะบาง">
            {memberships.map((group) => DEPENDENCY_LEVEL_LABEL[group]).join(', ')}
          </Ends>
        )}
        {residence && <Ends what="ที่อยู่อาศัย">{addressLine(residence)}</Ends>}
        {responsibleUnit.kind === 'unit' && (
          <Ends what="หน่วยบริการหลักที่รับผิดชอบ">{responsibleUnit.name}</Ends>
        )}
        {supportingUnits.length > 0 && (
          <Ends what="หน่วยบริการร่วมดูแล">{supportingUnits.map(({ name }) => name).join(', ')}</Ends>
        )}
        <Ends what="การติดตามในโมดูลอื่น">ทุกรายการที่ยังเปิดอยู่</Ends>
      </dl>
      <p className="text-sm text-pretty">
        ประวัติทั้งหมดยังอยู่
        {endsYourAccess && ' หลังจากนี้หน่วยของคุณจะเปิดหน้าบุคคลนี้ไม่ได้ เปิดได้เฉพาะ สสอ.'}
      </p>
    </section>
  );
}

function Ends({ what, children }: { what: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <dt className="text-sm text-mute">{what}</dt>
      <dd className="break-words tabular-nums">{children}</dd>
    </div>
  );
}
