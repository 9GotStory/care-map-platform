import { useId, useState } from 'react';
import { DatedAction } from '@/components/shell/dated-action';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { failureCode } from '@/lib/failure-code';
import { thaiDate, thaiDateOfInstant } from '@/lib/thai-date';
import { SHARED_FORM, tooEarly } from './dated-form';
import type { AfterForm } from './use-monitoring-forms';
import {
  issueEquipment,
  returnEquipment,
  type Equipment,
  type IssuedItem,
} from './monitoring-queries';
import { ISSUE_REFUSAL, RETURN_REFUSAL } from './pm25-labels';

/** Said before saving, as nothing puts a mistaken record right yet. */
const KEPT_AS_SAVED = 'บันทึกแล้วแก้ไขไม่ได้';

/** Records that one item was issued to the house they live in now (Spec #3 story 71). */
export function IssueAction({
  handle,
  kinds,
  dwelling,
  enrolledAt,
  after,
}: {
  handle: string;
  kinds: Equipment['kinds'];
  dwelling: Extract<Equipment['issuing'], { open: true }>['dwelling'];
  /** When their enrolment began: nothing is issued before it. */
  enrolledAt: string;
  after: AfterForm;
}) {
  const id = useId();
  const [picked, setPicked] = useState('');
  // Made as the form opens, so that pressing save twice on one form records one item.
  const [record, setRecord] = useState('');
  const chosen = kinds.find(({ code }) => code === picked);
  const { onOpen, ...rest } = after(
    'issue',
    ISSUE_REFUSAL,
    (date: string, { label }: { label: string }) => ({
      what: `บันทึกให้ยืม${label}แล้ว`,
      when: `ตั้งแต่วันที่ ${thaiDate(date)}`,
    }),
  );
  return (
    <DatedAction
      {...SHARED_FORM}
      {...rest}
      whenNotSaved={(failure) =>
        failureCode(failure) === 'RECORD_ID_TAKEN'
          ? 'ดูรายการในส่วนนี้ ถ้าจะให้ยืมอีกเครื่อง ยกเลิกแล้วเปิดฟอร์มใหม่'
          : undefined
      }
      label="บันทึกให้ยืมอุปกรณ์…"
      dateLabel="ให้ยืมตั้งแต่วันที่"
      confirmLabel="บันทึกให้ยืม"
      explanation={`ให้บ้านเลขที่ ${dwelling.houseNumber} ${dwelling.villageName} ม.${dwelling.villageNumber} · ${KEPT_AS_SAVED}`}
      value={chosen ?? null}
      dateProblem={(date) => tooEarly(date, enrolledAt, 'วันที่เริ่มติดตาม')}
      onOpen={() => {
        // With one kind there is nothing to choose.
        setPicked(kinds.length === 1 ? (kinds[0]?.code ?? '') : '');
        setRecord(crypto.randomUUID());
        onOpen();
      }}
      fields={(tried) => (
        <Field
          id={`${id}-kind`}
          label="อุปกรณ์"
          error={tried && !chosen ? 'ยังไม่ได้เลือกอุปกรณ์' : undefined}
        >
          {(control) => (
            <select
              {...control}
              value={picked}
              onChange={(event) => setPicked(event.target.value)}
              className={`${controlClass} ${invalidControl}`}
            >
              {kinds.length !== 1 && <option value="">เลือกอุปกรณ์</option>}
              {kinds.map(({ code, label }) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      save={(effectiveDate, { code }) =>
        issueEquipment(handle, { record, kind: code, dwelling: dwelling.handle, effectiveDate })
      }
    />
  );
}

/** Records that this item came back, whatever has become of the Person since (Spec #3 story 71). */
export function ReturnAction({
  handle,
  item,
  after,
}: {
  handle: string;
  item: IssuedItem;
  after: AfterForm;
}) {
  return (
    <DatedAction
      {...SHARED_FORM}
      {...after(`return ${item.mark}`, RETURN_REFUSAL, (date: string) => ({
        what: `บันทึกรับคืน${item.label}แล้ว`,
        when: `เมื่อวันที่ ${thaiDate(date)}`,
      }))}
      label="บันทึกรับคืน…"
      about={`${item.label} ที่ให้ยืม ${thaiDateOfInstant(item.issued.effectiveAt)}`}
      dateLabel="รับคืนเมื่อวันที่"
      confirmLabel="บันทึกรับคืน"
      explanation={KEPT_AS_SAVED}
      dateProblem={(date) => tooEarly(date, item.issued.effectiveAt, 'วันที่ให้ยืม')}
      save={(effectiveDate) => returnEquipment(handle, { equipment: item.handle, effectiveDate })}
    />
  );
}
