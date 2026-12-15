import { useState } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { wiring } from '@/components/shell/field-wiring';
import { smallLinkClass } from '@/components/shell/page-style';
import { isWhole } from './declare-draft';
import type { AreaSubdistrict } from './flood-queries';

const checkboxClass =
  'size-5 shrink-0 accent-flood focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood disabled:cursor-not-allowed';

/** The area of a Flood Event: whole subdistricts, or villages one by one, from master data. */
export function AreaPicker({
  id,
  subdistricts,
  chosen,
  error,
  onChange,
}: {
  id: string;
  subdistricts: readonly AreaSubdistrict[];
  chosen: ReadonlySet<string>;
  error?: string;
  onChange: (chosen: ReadonlySet<string>) => void;
}) {
  const { control, message } = wiring(id, error);
  const choose = (codes: readonly string[], on: boolean) => {
    const next = new Set(chosen);
    for (const code of codes) {
      if (on) next.add(code);
      else next.delete(code);
    }
    onChange(next);
  };
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="space-y-1">
      <legend className="mb-1 text-sm text-mute">พื้นที่</legend>
      {subdistricts.length === 0 ? (
        <NotRecorded>ยังไม่มีตำบลในข้อมูลหลัก</NotRecorded>
      ) : (
        <ul
          className={`divide-y divide-rule rounded-lg border bg-card ${error ? 'border-[1.5px] border-crit' : 'border-ctl'}`}
        >
          {subdistricts.map((subdistrict) => (
            <SubdistrictChoice
              key={subdistrict.code}
              subdistrict={subdistrict}
              chosen={chosen}
              choose={choose}
            />
          ))}
        </ul>
      )}
      {message}
    </fieldset>
  );
}

function SubdistrictChoice({
  subdistrict,
  chosen,
  choose,
}: {
  subdistrict: AreaSubdistrict;
  chosen: ReadonlySet<string>;
  choose: (codes: readonly string[], on: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const { code, name, villages } = subdistrict;
  const codes = villages.map((village) => village.code);
  const count = codes.filter((village) => chosen.has(village)).length;
  const whole = isWhole(subdistrict, chosen);
  // Some of its villages, and not all: neither ticked nor clear.
  const partly = count > 0 && !whole;
  const listId = `area-${code}`;
  return (
    <li className="px-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <label className="flex min-h-11 items-center gap-2.5 has-disabled:text-mute">
          <input
            type="checkbox"
            checked={whole}
            disabled={villages.length === 0}
            ref={(box) => {
              if (box) box.indeterminate = partly;
            }}
            onChange={(event) => choose(codes, event.target.checked)}
            className={checkboxClass}
          />
          <span>
            <b className="font-semibold">ต.{name}</b> ทั้งตำบล
          </span>
        </label>
        {villages.length === 0 ? (
          <span className="text-sm">
            <NotRecorded>ยังไม่บันทึกหมู่บ้าน</NotRecorded>
          </span>
        ) : (
          <span
            className={`flex items-center gap-x-3 text-sm text-mute tabular-nums ${partly ? 'max-sm:pl-[30px]' : ''}`}
          >
            {/* On a phone the total stays out, so a subdistrict untouched is one line. */}
            <span className={partly ? undefined : 'max-sm:sr-only'}>
              {count === 0 ? `${villages.length} หมู่บ้าน` : `เลือก ${count}/${villages.length} หมู่บ้าน`}
            </span>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              onClick={() => setOpen(!open)}
              className={smallLinkClass}
            >
              {open ? 'ซ่อนรายหมู่บ้าน' : 'เลือกรายหมู่บ้าน'} <span className="sr-only">ต.{name}</span>
            </button>
          </span>
        )}
      </div>
      {open && (
        <ul
          id={listId}
          aria-label={`หมู่บ้านใน ต.${name}`}
          className="grid gap-x-4 pb-2 pl-[30px] sm:grid-cols-2"
        >
          {villages.map((village) => (
            <li key={village.code}>
              <label className="flex min-h-11 items-center gap-2.5 sm:min-h-9">
                <input
                  type="checkbox"
                  checked={chosen.has(village.code)}
                  onChange={(event) => choose([village.code], event.target.checked)}
                  className={checkboxClass}
                />
                <span className="tabular-nums">
                  ม.{village.villageNumber} {village.name}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
