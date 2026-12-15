import { useId, useState } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { contactNumberText } from '@/lib/contact-number';
import { thaiDate } from '@/lib/thai-date';
import { contactNumberSchema, type AddContactNumber } from '@shared/schemas/contact-number';
import { DatedAction } from './dated-action';
import { CONTACT_NUMBER_REFUSAL } from './people-labels';
import { addContactNumber, endContactNumber, type PersonView } from './people-queries';
import { FactStamp, Missing } from './person-section';
import type { Recorded } from './stamp-text';

type Owner = AddContactNumber['owner'];
interface ShownNumber {
  handle: string;
  number: string;
  from: string;
  recorded: Recorded;
}

const NOT_A_NUMBER = CONTACT_NUMBER_REFUSAL.VALIDATION_ERROR ?? '';

/**
 * The Person's own contact numbers, with their identity (#16; #1 story 109). Absent
 * for a reader without Field-level Access to contact numbers (ADR-0009).
 */
export function ContactNumbers({ handle, person }: { handle: string; person: PersonView }) {
  const numbers = person.contactNumbers;
  if (numbers === null) return null;
  return (
    <div className="space-y-1">
      {numbers.length === 0 ? (
        <Missing>เบอร์ติดต่อยังไม่บันทึก</Missing>
      ) : (
        <NumberLine handle={handle} label="เบอร์ติดต่อ" numbers={numbers} />
      )}
      <div className="flex flex-wrap gap-x-4">
        <AddNumber handle={handle} owner={{ kind: 'person' }} of={person.fullName} />
      </div>
    </div>
  );
}

/**
 * The numbers to call, each with the way to end it beside it once it is no longer in
 * use; nothing for a reader without Field-level Access to contact numbers.
 */
export function NumberLine({
  handle,
  label,
  numbers,
}: {
  handle: string;
  label: string;
  numbers: ShownNumber[] | null;
}) {
  if (numbers === null || numbers.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 tabular-nums">
      <span className="text-sm text-mute">{label}</span>{' '}
      {numbers.map((entry) => (
        <span key={entry.handle} className="contents">
          <span className="text-ink">{contactNumberText(entry.number)}</span>
          <span className="text-sm text-mute">
            ตั้งแต่ {thaiDate(entry.from)} <FactStamp recorded={entry.recorded} />
          </span>
          <DatedAction
            handle={handle}
            label="เลิกใช้…"
            about={`เบอร์ ${contactNumberText(entry.number)}`}
            dateLabel="ใช้ถึงวันที่"
            confirmLabel="ยืนยันเลิกใช้เบอร์"
            reasons={CONTACT_NUMBER_REFUSAL}
            save={(effectiveDate) => endContactNumber(handle, entry.handle, { effectiveDate })}
          />
        </span>
      ))}
    </div>
  );
}

/** Adds a number, as typed with spaces or dashes, once it reads as a Thai phone number. */
export function AddNumber({
  handle,
  owner,
  of,
}: {
  handle: string;
  owner: Owner;
  /** Whose number it is, by name. */
  of: string;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const parsed = contactNumberSchema.safeParse(typed);
  return (
    <DatedAction
      handle={handle}
      label="เพิ่มเบอร์"
      about={of}
      dateLabel="ใช้ตั้งแต่วันที่"
      confirmLabel="บันทึกเบอร์"
      reasons={CONTACT_NUMBER_REFUSAL}
      value={parsed.success ? parsed.data : null}
      onClose={() => setTyped('')}
      fields={(tried) => (
        <Field
          id={`${id}-number`}
          label="เบอร์โทรศัพท์"
          narrow
          error={tried && !parsed.success ? NOT_A_NUMBER : undefined}
        >
          {(control) => (
            <input
              {...control}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className={`${controlClass} ${invalidControl} w-48 tabular-nums`}
            />
          )}
        </Field>
      )}
      save={(effectiveDate, number) => addContactNumber(handle, { owner, number, effectiveDate })}
    />
  );
}
