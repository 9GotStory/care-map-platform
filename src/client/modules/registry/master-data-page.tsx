import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  controlClass,
  FailureAlert,
  linkClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import {
  SERVICE_UNIT_KINDS,
  serviceUnitKindSchema,
  type ServiceUnitKind,
} from '@shared/schemas/master-data';
import { masterDataFailureText, SERVICE_UNIT_KIND_LABEL } from './master-data-labels';
import {
  addServiceUnit,
  addSubdistrict,
  addVillage,
  correctServiceUnit,
  MasterDataRequestError,
  masterDataQueryOptions,
  renameSubdistrict,
  renameVillage,
  setServiceArea,
  type MasterData,
  type ServiceUnitView,
  type SubdistrictView,
} from './master-data-queries';

type Tab = 'areas' | 'units';

const TABS: readonly { tab: Tab; label: string }[] = [
  { tab: 'areas', label: 'พื้นที่' },
  { tab: 'units', label: 'หน่วยบริการ' },
];

/** Registry master data (#9): the Geographic Scope's subdistricts and villages, Service Units and Service Areas. */
export function MasterDataPage() {
  const masterData = useQuery(masterDataQueryOptions);
  const [tab, setTab] = useState<Tab>('areas');
  const code =
    masterData.error instanceof MasterDataRequestError ? masterData.error.code : undefined;
  /** The tabs follow the WAI-ARIA pattern: arrow keys, Home and End move between them. */
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((entry) => entry.tab === tab);
    const next = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    const target = next === undefined ? undefined : TABS[next];
    if (!target) return;
    event.preventDefault();
    setTab(target.tab);
    document.getElementById(`master-data-tab-${target.tab}`)?.focus();
  };

  return (
    <section className="space-y-6">
      <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">ข้อมูลหลัก</h1>

      {masterData.isPending && <p className="text-mute">กำลังโหลด…</p>}
      {masterData.isError &&
        (code === 'FORBIDDEN' ? (
          <p className="max-w-xl rounded-xl border border-line bg-card p-6">
            บัญชีนี้ไม่มีสิทธิ์จัดการข้อมูลหลัก
          </p>
        ) : (
          <FailureAlert>โหลดข้อมูลหลักไม่สำเร็จ ลองใหม่อีกครั้ง</FailureAlert>
        ))}
      {masterData.data && (
        <>
          <div role="tablist" aria-label="ข้อมูลหลัก" className="flex gap-2 border-b border-line">
            {TABS.map((entry) => (
              <button
                key={entry.tab}
                type="button"
                role="tab"
                id={`master-data-tab-${entry.tab}`}
                aria-selected={tab === entry.tab}
                aria-controls={`master-data-panel-${entry.tab}`}
                tabIndex={tab === entry.tab ? 0 : -1}
                onClick={() => setTab(entry.tab)}
                onKeyDown={onTabKey}
                className={`-mb-px min-h-11 border-b-2 px-3 text-control font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood sm:min-h-[38px] ${
                  tab === entry.tab
                    ? 'border-flood text-ink'
                    : 'border-transparent text-mute hover:text-ink'
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`master-data-panel-${tab}`}
            aria-labelledby={`master-data-tab-${tab}`}
          >
            {tab === 'areas' ? (
              <AreasPanel data={masterData.data} />
            ) : (
              <UnitsPanel data={masterData.data} />
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** A change to master data; once saved, master data is read again so the screen shows it. */
function useMasterDataChange<T>(change: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: masterDataQueryOptions.queryKey }),
  });
}

/** The code a refused or failed change came back with. */
function failureOf(error: Error | null): string {
  return masterDataFailureText(error instanceof MasterDataRequestError ? error.code : undefined);
}

/** A small form for one master data change, named so a screen reader can find it. */
function ChangeForm({
  name,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
  framed = true,
  titled = false,
  takesFocus = false,
  children,
}: {
  name: string;
  submitLabel: string;
  pending: boolean;
  error: Error | null;
  onSubmit: (form: FormData, element: HTMLFormElement) => void;
  /** Offered when the form opens in place of what it changes. */
  onCancel?: () => void;
  /** A form standing alone has a card's frame; one inside a card has none. */
  framed?: boolean;
  /** A form that edits one thing shows its name, so it is plain what is being changed. */
  titled?: boolean;
  /** A form opened in place of what it edits takes the keyboard: its title, or else its first field. */
  takesFocus?: boolean;
  children: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!takesFocus) return;
    formRef.current?.querySelector<HTMLElement>(titled ? 'h2' : 'input')?.focus();
  }, [takesFocus, titled]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget), event.currentTarget);
  };
  return (
    <form
      ref={formRef}
      aria-label={name}
      onSubmit={submit}
      className={`space-y-3 ${framed ? 'rounded-xl border border-line bg-card p-4' : ''}`}
    >
      {titled && (
        <h2 tabIndex={-1} className="text-lg font-semibold break-words focus:outline-none">
          {name}
        </h2>
      )}
      <div className="flex flex-wrap items-end gap-3">
        {children}
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={secondaryButtonClass}>
            ยกเลิก
          </button>
        )}
      </div>
      {error && <FailureAlert>{failureOf(error)}</FailureAlert>}
    </form>
  );
}

/** A labelled text field of a change form. */
function Field({
  label,
  name,
  ...input
}: { label: string; name: string } & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'inputMode' | 'pattern' | 'maxLength' | 'defaultValue' | 'className' | 'spellCheck'
>) {
  return (
    <label className="flex flex-col gap-1 text-sm text-mute">
      {label}
      <input
        name={name}
        required
        autoComplete="off"
        {...input}
        className={`${controlClass} ${input.className ?? ''}`}
      />
    </label>
  );
}

function AddSubdistrictForm() {
  const add = useMasterDataChange(addSubdistrict);
  return (
    <ChangeForm
      name="เพิ่มตำบล"
      submitLabel="เพิ่มตำบล"
      pending={add.isPending}
      error={add.error}
      onSubmit={(form, element) =>
        add.mutate(
          { code: textOf(form, 'code'), name: textOf(form, 'name') },
          { onSuccess: () => element.reset() },
        )
      }
    >
      <Field
        label="รหัสตำบล"
        name="code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        spellCheck={false}
        maxLength={6}
        className="w-28 tabular-nums"
      />
      <Field label="ชื่อตำบล" name="name" maxLength={100} />
    </ChangeForm>
  );
}

/** What a name is corrected through: the subject in words and the change to make. */
function Renamable({
  subject,
  current,
  rename,
  children,
}: {
  subject: string;
  current: string;
  rename: (name: string) => Promise<unknown>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const change = useMasterDataChange(rename);
  if (open) {
    return (
      <ChangeForm
        name={`แก้ชื่อ ${subject}`}
        submitLabel="บันทึกชื่อ"
        takesFocus
        pending={change.isPending}
        error={change.error}
        framed={false}
        onCancel={() => {
          change.reset();
          setOpen(false);
        }}
        onSubmit={(form) =>
          change.mutate(textOf(form, 'name'), { onSuccess: () => setOpen(false) })
        }
      >
        <Field label="ชื่อใหม่" name="name" maxLength={100} defaultValue={current} />
      </ChangeForm>
    );
  }
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      {children}
      <button
        type="button"
        aria-label={`แก้ชื่อ ${subject}`}
        onClick={() => setOpen(true)}
        className={`${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`}
      >
        แก้ชื่อ
      </button>
    </div>
  );
}

function AddVillageForm({ subdistrict }: { subdistrict: SubdistrictView }) {
  const add = useMasterDataChange(addVillage);
  return (
    <ChangeForm
      name={`เพิ่มหมู่บ้านใน${subdistrict.name}`}
      submitLabel="เพิ่มหมู่บ้าน"
      pending={add.isPending}
      error={add.error}
      framed={false}
      onSubmit={(form, element) =>
        add.mutate(
          {
            subdistrictCode: subdistrict.code,
            villageNumber: Number(form.get('villageNumber')),
            name: textOf(form, 'name'),
          },
          { onSuccess: () => element.reset() },
        )
      }
    >
      <Field
        label="หมู่ที่"
        name="villageNumber"
        inputMode="numeric"
        pattern="[0-9]{1,2}"
        maxLength={2}
        className="w-20 tabular-nums"
      />
      <Field label="ชื่อหมู่บ้าน" name="name" maxLength={100} />
    </ChangeForm>
  );
}

function SubdistrictCard({ subdistrict }: { subdistrict: SubdistrictView }) {
  return (
    <section
      aria-labelledby={`subdistrict-${subdistrict.code}`}
      className="space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <Renamable
        subject={subdistrict.name}
        current={subdistrict.name}
        rename={(name) => renameSubdistrict(subdistrict.code, name)}
      >
        <h2 id={`subdistrict-${subdistrict.code}`} className="text-lg font-semibold break-words">
          {subdistrict.name}{' '}
          <span translate="no" className="text-mute tabular-nums">
            ({subdistrict.code})
          </span>
        </h2>
      </Renamable>
      {subdistrict.villages.length === 0 ? (
        <p className="text-mute">ยังไม่มีหมู่บ้าน</p>
      ) : (
        <ul className="space-y-1 border-l-2 border-rule pl-3">
          {subdistrict.villages.map((village) => {
            const subject = `หมู่ ${village.villageNumber} ${village.name}`;
            return (
              <li key={village.code}>
                <Renamable
                  subject={subject}
                  current={village.name}
                  rename={(name) => renameVillage(village.code, name)}
                >
                  <span>{subject}</span>
                  <span translate="no" className="text-label text-mute tabular-nums">
                    {village.code}
                  </span>
                </Renamable>
              </li>
            );
          })}
        </ul>
      )}
      <AddVillageForm subdistrict={subdistrict} />
    </section>
  );
}

function AreasPanel({ data }: { data: MasterData }) {
  const { province, district } = data.geographicScope;
  return (
    <div className="space-y-4">
      <p className="text-mute">
        ขอบเขตพื้นที่: จังหวัดรหัส {province} อำเภอรหัส {district}
      </p>
      {data.subdistricts.length === 0 && <p className="text-mute">ยังไม่มีตำบลในข้อมูลหลัก</p>}
      {data.subdistricts.map((subdistrict) => (
        <SubdistrictCard key={subdistrict.code} subdistrict={subdistrict} />
      ))}
      <AddSubdistrictForm />
    </div>
  );
}

/** The kind of a Service Unit, chosen from the fixed list. */
function KindField({ defaultValue }: { defaultValue?: ServiceUnitKind }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-mute">
      ประเภท
      <select name="kind" required defaultValue={defaultValue ?? ''} className={controlClass}>
        <option value="" disabled>
          เลือกประเภท
        </option>
        {SERVICE_UNIT_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {SERVICE_UNIT_KIND_LABEL[kind]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A field's text as typed, trimmed. */
const textOf = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

/** The kind chosen; the select offers only the kinds, so anything else is a fault, not input. */
const kindOf = (form: FormData): ServiceUnitKind => serviceUnitKindSchema.parse(form.get('kind'));

function AddServiceUnitForm() {
  const add = useMasterDataChange(addServiceUnit);
  return (
    <ChangeForm
      name="เพิ่มหน่วยบริการ"
      submitLabel="เพิ่มหน่วยบริการ"
      pending={add.isPending}
      error={add.error}
      onSubmit={(form, element) =>
        add.mutate(
          {
            serviceUnitId: textOf(form, 'serviceUnitId'),
            name: textOf(form, 'name'),
            kind: kindOf(form),
          },
          { onSuccess: () => element.reset() },
        )
      }
    >
      <Field
        label="รหัสหน่วยบริการ"
        name="serviceUnitId"
        pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,49}"
        spellCheck={false}
        maxLength={50}
        className="w-36"
      />
      <Field label="ชื่อหน่วยบริการ" name="name" maxLength={100} />
      <KindField />
    </ChangeForm>
  );
}

function CorrectServiceUnitForm({ unit, onDone }: { unit: ServiceUnitView; onDone: () => void }) {
  const correct = useMasterDataChange((input: { name: string; kind: ServiceUnitKind }) =>
    correctServiceUnit(unit.serviceUnitId, input),
  );
  return (
    <ChangeForm
      name={`แก้ไข ${unit.name}`}
      submitLabel="บันทึก"
      titled
      takesFocus
      pending={correct.isPending}
      error={correct.error}
      onCancel={onDone}
      onSubmit={(form) =>
        correct.mutate({ name: textOf(form, 'name'), kind: kindOf(form) }, { onSuccess: onDone })
      }
    >
      <Field label="ชื่อหน่วยบริการ" name="name" maxLength={100} defaultValue={unit.name} />
      <KindField defaultValue={unit.kind} />
    </ChangeForm>
  );
}

/**
 * The villages a Service Unit normally covers, ticked from master data. A village
 * may be in several Service Areas or in none; nothing here treats either as a problem.
 */
function ServiceAreaForm({
  unit,
  subdistricts,
  onDone,
}: {
  unit: ServiceUnitView;
  subdistricts: MasterData['subdistricts'];
  onDone: () => void;
}) {
  const saveArea = useMasterDataChange((villageCodes: string[]) =>
    setServiceArea(unit.serviceUnitId, villageCodes),
  );
  const covered = new Set(unit.serviceArea);
  return (
    <ChangeForm
      name={`เขตรับผิดชอบของ ${unit.name}`}
      submitLabel="บันทึกเขตรับผิดชอบ"
      titled
      takesFocus
      pending={saveArea.isPending}
      error={saveArea.error}
      onCancel={onDone}
      onSubmit={(form) =>
        saveArea.mutate(form.getAll('villageCodes').map(String), { onSuccess: onDone })
      }
    >
      <div className="w-full space-y-3">
        {subdistricts.length === 0 && <p className="text-mute">ยังไม่มีหมู่บ้านในข้อมูลหลัก</p>}
        {subdistricts.map((subdistrict) => (
          <fieldset key={subdistrict.code} className="space-y-1">
            <legend className="font-semibold">{subdistrict.name}</legend>
            {subdistrict.villages.map((village) => (
              <label key={village.code} className="flex min-h-11 items-center gap-2 sm:min-h-0">
                <input
                  type="checkbox"
                  name="villageCodes"
                  value={village.code}
                  defaultChecked={covered.has(village.code)}
                  className="size-5 accent-flood"
                />
                <span className="tabular-nums">{`หมู่ ${village.villageNumber}`}</span> {village.name}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </ChangeForm>
  );
}

type UnitEdit = { unitId: string; what: 'details' | 'area' };

const actionClass = `${linkClass} inline-flex min-h-11 items-center sm:min-h-0`;

function UnitsPanel({ data }: { data: MasterData }) {
  const [edit, setEdit] = useState<UnitEdit | null>(null);
  const editing = edit && data.serviceUnits.find((unit) => unit.serviceUnitId === edit.unitId);
  const close = () => setEdit(null);
  return (
    <div className="space-y-4">
      {data.serviceUnits.length === 0 ? (
        <p className="text-mute">ยังไม่มีหน่วยบริการในข้อมูลหลัก</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-soft text-label font-semibold whitespace-nowrap text-mute">
              <tr>
                <th className="px-3 py-2">ชื่อ</th>
                <th className="px-3 py-2">ประเภท</th>
                <th className="px-3 py-2">เขตรับผิดชอบ</th>
              </tr>
            </thead>
            <tbody>
              {data.serviceUnits.map((unit) => (
                <tr key={unit.serviceUnitId} className="border-t border-rule align-top">
                  <td className="px-3 py-2">
                    <span className="block break-words">{unit.name}</span>
                    <span translate="no" className="block text-label text-mute">
                      {unit.serviceUnitId}
                    </span>
                    <button
                      type="button"
                      aria-label={`แก้ไข ${unit.name}`}
                      onClick={() => setEdit({ unitId: unit.serviceUnitId, what: 'details' })}
                      className={actionClass}
                    >
                      แก้ไข
                    </button>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {SERVICE_UNIT_KIND_LABEL[unit.kind]}
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex flex-wrap items-baseline gap-x-3">
                      {unit.serviceArea.length === 0 ? (
                        <span className="text-mute">ยังไม่กำหนด</span>
                      ) : (
                        <span className="tabular-nums">{`${unit.serviceArea.length} หมู่บ้าน`}</span>
                      )}
                      <button
                        type="button"
                        aria-label={`แก้เขตรับผิดชอบ ${unit.name}`}
                        onClick={() => setEdit({ unitId: unit.serviceUnitId, what: 'area' })}
                        className={actionClass}
                      >
                        แก้
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing &&
        (edit.what === 'details' ? (
          <CorrectServiceUnitForm key={editing.serviceUnitId} unit={editing} onDone={close} />
        ) : (
          <ServiceAreaForm
            key={editing.serviceUnitId}
            unit={editing}
            subdistricts={data.subdistricts}
            onDone={close}
          />
        ))}
      <AddServiceUnitForm />
    </div>
  );
}
