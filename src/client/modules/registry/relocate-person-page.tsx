import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { DateFields, ErrorSummary, Part } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { thaiCalendarDateAt, thaiDate } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import type { Relocation } from '@shared/schemas/person';
import { CannotOpen } from './cannot-open';
import { DwellingPicker } from './dwelling-picker';
import { RELOCATION_REFUSAL } from './people-labels';
import {
  DWELLINGS_KEY,
  PEOPLE_KEY,
  personQueryOptions,
  registrationOptionsQueryOptions,
  relocatePerson,
  type PersonView,
  type RegistrationOptions,
} from './people-queries';
import {
  emptyRelocation,
  RELOCATION_FIELD_LABEL,
  relocationOf,
  type RelocationDraft,
  type RelocationField,
} from './relocation-draft';
import { whyClosed } from './record-state';
import { savedState } from './saved-state';

const fieldId = (field: RelocationField) => `relocate-${field}`;

/**
 * A Relocation (#17; GLOSSARY): the Person moved to another Dwelling, which ends
 * one Residence and begins the next from the day they moved. The Dwellings do not
 * change, and neither does the Primary Responsible Unit: a Relocation never
 * performs a Transfer (ADR-0007). The handle travels in the fragment, as on the
 * person page.
 */
export function RelocatePersonPage() {
  useDocumentTitle('ย้ายที่พักอาศัย');
  const location = useLocation();
  const handle = location.hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const options = useQuery(registrationOptionsQueryOptions);
  const personRead = usePageRead(person);
  const optionsRead = usePageRead(options);
  const code = failureCode(personRead.failure);

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN') {
    return (
      <CannotOpen
        title="เปิดหน้านี้ไม่ได้"
        reason="การย้ายที่พักอาศัยเริ่มได้จากหน้าบุคคลของคนในความรับผิดชอบของคุณเท่านั้น"
      />
    );
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>ย้ายที่พักอาศัย</h1>
        <p className="text-sm text-pretty text-mute">
          ใช้เมื่อคนนี้ย้ายไปอยู่บ้านหลังอื่นจริง ไม่ใช่เมื่อที่อยู่เดิมบันทึกผิด
        </p>
      </div>
      {personRead.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={personRead} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : whyClosed(person.data) ? (
        <p>{whyClosed(person.data)}</p>
      ) : optionsRead.status !== 'ready' || options.data === undefined ? (
        <PageReadState read={optionsRead} title="โหลดแบบฟอร์มย้ายที่พักอาศัยไม่สำเร็จ" />
      ) : (
        <RelocationForm handle={handle} person={person.data} options={options.data} />
      )}
    </section>
  );
}

function RelocationForm({
  handle,
  person,
  options,
}: {
  handle: string;
  person: PersonView;
  options: RegistrationOptions;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<RelocationDraft>(() => emptyRelocation(Date.now()));
  // Today as the form opened: a move is never dated after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const relocate = useMutation({
    mutationFn: (relocation: Relocation) => relocatePerson(handle, relocation),
    onSuccess: async () => {
      // What was read before the move no longer says where the Person lives.
      await queryClient.invalidateQueries({ queryKey: personQueryOptions(handle).queryKey });
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      await queryClient.invalidateQueries({ queryKey: DWELLINGS_KEY });
      // Replace the form in history, so going back never offers the same move again.
      void navigate(`/person#${handle}`, {
        replace: true,
        state: savedState({ kind: 'relocated' }),
      });
    },
  });
  const checked = relocationOf(draft, {
    today,
    residenceFrom: person.dwelling?.residenceFrom,
    lastResidenceTo: person.dwelling ? undefined : person.residenceHistory.earlier[0]?.to,
  });
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: RelocationField) =>
    problems.find((item) => item.field === field)?.message;

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    relocate.reset();
    if ('problems' in checked) {
      setAttempts((count) => count + 1);
      return;
    }
    relocate.mutate(checked.relocation);
  };

  const from = person.dwelling;
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <section
        aria-labelledby="relocate-from"
        className="space-y-1.5 rounded-xl border border-line bg-card p-4"
      >
        <h2 id="relocate-from" className="text-title font-bold">
          ย้ายออกจาก
        </h2>
        <p className="font-semibold">{person.fullName}</p>
        {from ? (
          <>
            <p>
              {from.houseNumber} {from.village.name} ม.{from.village.villageNumber} ต.
              {from.subdistrict.name}
            </p>
            <p className="text-sm text-mute tabular-nums">
              อยู่ที่นี่ตั้งแต่ {thaiDate(from.residenceFrom)} · คนอื่นที่อยู่บ้านนี้ยังอยู่ที่เดิม
            </p>
          </>
        ) : (
          <p className="text-mute">ที่อยู่ยังไม่บันทึก</p>
        )}
      </section>

      <Part title="ย้ายไปที่">
        <DwellingPicker
          idPrefix="relocate"
          draft={draft}
          options={options}
          onChange={(change) => setDraft((current) => ({ ...current, ...change }))}
          errorOf={errorOf}
        />
        <DateFields
          id={fieldId('movedOn')}
          legend={RELOCATION_FIELD_LABEL.movedOn}
          value={draft.movedOn}
          error={errorOf('movedOn')}
          onChange={(movedOn) => setDraft((current) => ({ ...current, movedOn }))}
        />
      </Part>

      <p className="font-semibold text-pretty">
        {person.responsibleUnit.kind === 'unit'
          ? `หลังย้าย หน่วยบริการหลักที่รับผิดชอบยังเป็น ${person.responsibleUnit.name}`
          : 'หลังย้าย ยังไม่มีหน่วยบริการหลักที่รับผิดชอบเช่นเดิม'}
      </p>
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          problems={problems}
          labels={RELOCATION_FIELD_LABEL}
          idOf={fieldId}
        />
      )}
      {relocate.isError && <SaveFailure failure={relocate.error} reasons={RELOCATION_REFUSAL} />}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="บันทึกการย้าย"
          saving={relocate.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
        <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      </div>
    </form>
  );
}
