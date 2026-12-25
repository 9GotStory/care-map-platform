import { useId, useState } from 'react';
import { subheadingClass } from '@/components/shell/page-style';
import { SavedNotice } from '@/components/shell/saved-notice';
import { thaiDate, thaiDateOfInstant } from '@/lib/thai-date';
import { PendingTransfer } from './open-items';
import { History, HistoryEntry } from '@/components/shell/history';
import { PastPeriod } from './person-history';
import type { PersonView } from './people-queries';
import { Section } from './person-section';
import { useRecordClosed } from './record-state';
import { stampText } from './stamp-text';
import { TransferAction } from './transfer-action';
import { WithdrawTransfer } from './transfer-withdrawal';
import { CurrentUnitText, ResponsibleUnitText } from './responsible-unit-text';

type CareEntry = PersonView['careHistory'][number];

/**
 * The Primary Responsible Unit, since when, by whom and why. The page says it once (#112): at
 * its head, or for a Deceased Person, whose head leaves it out, in the section below.
 */
export function PrimaryUnitLines({ person }: { person: PersonView }) {
  const [current] = person.careHistory;
  return (
    <div>
      <p>
        <span className="text-mute">หน่วยบริการหลักที่รับผิดชอบ: </span>
        <CurrentUnitText unit={person.responsibleUnit} />
      </p>{' '}
      {current && (
        <p className="text-sm text-pretty break-words text-mute tabular-nums">
          ตั้งแต่ {thaiDateOfInstant(current.from)}
          {assignedText(current)}
        </p>
      )}
    </div>
  );
}

/**
 * Who is responsible for the Person (#1 story 96) beside the Primary Responsible Unit: a
 * Transfer that waits, the Supporting Care Units, and who was before. A supporting unit is only
 * shown: it opens no access and cannot be added here yet (OI-52).
 */
export function ResponsibleUnitsSection({
  handle,
  person,
}: {
  handle: string;
  person: PersonView;
}) {
  const supportingId = useId();
  const closed = useRecordClosed();
  const before = person.careHistory.slice(1);
  const supporting = person.supportingUnits;
  const waiting = person.openItems.find((item) => item.kind === 'transfer_request');
  // Which request was withdrawn here, by when it was made: said even if the page could not be
  // read again since, and no longer once another one waits.
  const [withdrawn, setWithdrawn] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState(0);
  const pending = waiting?.opened.at === withdrawn ? undefined : waiting;
  if (pending && withdrawn !== null) setWithdrawn(null);
  return (
    <Section name="responsible_units" title="หน่วยรับผิดชอบ" state={person.sections.responsible_units}>
      {closed && <PrimaryUnitLines person={person} />}
      {pending && <PendingTransfer to={pending.receivingUnit.name} />}
      {withdrawn !== null && (
        <SavedNotice>
          <strong>ถอนคำขอโอนแล้ว</strong>
        </SavedNotice>
      )}
      {/* Begun again once a request is withdrawn: that it was sent is no longer news. */}
      <TransferAction key={withdrawals} handle={handle} person={person} />
      {pending?.withdrawal && (
        <WithdrawTransfer
          request={pending.withdrawal}
          onWithdrawn={() => {
            setWithdrawn(pending.opened.at);
            setWithdrawals((before) => before + 1);
          }}
        />
      )}
      <div className="space-y-1 pt-3">
        <h3 id={supportingId} className={subheadingClass}>
          หน่วยบริการร่วมดูแล
        </h3>
        {supporting.current.length === 0 ? (
          // Not counted towards completeness: a plain statement of what is recorded, never violet.
          <p className="text-sm text-mute">ไม่มีหน่วยบริการร่วมดูแลที่บันทึกไว้</p>
        ) : (
          <ul aria-labelledby={supportingId} className="divide-y divide-rule">
            {supporting.current.map((unit) => (
              <li key={unit.serviceUnitId} className="py-2 tabular-nums">
                <span className="font-semibold">{unit.name}</span>{' '}
                <span className="text-sm text-mute">
                  ตั้งแต่ {thaiDate(unit.from)} · บันทึก {stampText(unit.recorded)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <History label="ประวัติหน่วยรับผิดชอบ" count={before.length + supporting.earlier.length}>
        {before.map((entry, index) => (
          <HistoryEntry
            key={`primary-${index}`}
            what={<ResponsibleUnitText unit={entry.responsibleUnit} />}
            when={`${thaiDateOfInstant(entry.from)}${entry.to ? ` – ${thaiDateOfInstant(entry.to)}` : ''}${assignedText(entry)}`}
          />
        ))}
        {supporting.earlier.map((unit, index) => (
          <PastPeriod
            key={`supporting-${index}`}
            from={unit.from}
            to={unit.to}
            recorded={unit.ended}
          >
            ร่วมดูแล: {unit.name}
          </PastPeriod>
        ))}
      </History>
    </Section>
  );
}

/** Who made the unit responsible and why; a registration states no reason. */
const assignedText = (entry: CareEntry) =>
  [
    entry.recordedBy && ` · กำหนดโดย ${entry.recordedBy}`,
    entry.reason && ` · เหตุผล: ${entry.reason}`,
  ]
    .filter(Boolean)
    .join('');
