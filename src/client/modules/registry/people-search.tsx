import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { focusField } from '@/components/shell/focus-field';
import {
  controlClass,
  focusRing,
  registryPrimaryButtonClass,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import { Field, invalidControl, Part } from '@/components/shell/form-fields';
import { SaveButton } from '@/components/shell/save-button';
import { saveOutcomeOf } from '@/lib/failure-code';
import { VillageFields } from './dwelling-picker';
import { FoundPeople } from './found-people';
import { searchPeople, type PeopleFound, type RegistrationOptions } from './people-queries';
import { searchOf, type SearchDraft, type SearchField } from './search-draft';

const searchId = (field: string) => `search-${field}`;

const SEARCH_REFUSAL = {
  VALIDATION_ERROR: 'ข้อมูลที่ใช้ค้นไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ค้นหาคนในความดูแล',
};

/**
 * Looking for the Person before registering one (#14; #1 story 71): by name, birth year
 * or village. Only after an answer can the form be opened, with what was looked for.
 */
export function PeopleSearch({
  draft,
  options,
  showsUnit,
  onChange,
  onRegister,
}: {
  draft: SearchDraft;
  options: RegistrationOptions;
  showsUnit: boolean;
  onChange: (change: Partial<SearchDraft>) => void;
  onRegister: (searched: SearchDraft) => void;
}) {
  const [problem, setProblem] = useState<{ field: SearchField; message: string }>();
  const search = useMutation({
    mutationFn: async (searched: SearchDraft & { query: Parameters<typeof searchPeople>[0] }) => ({
      searched,
      found: await searchPeople(searched.query),
    }),
  });
  const errorOf = (field: SearchField) => (problem?.field === field ? problem.message : undefined);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (search.isPending) return;
    const checked = searchOf(draft);
    if ('problem' in checked) {
      setProblem(checked.problem);
      focusField(searchId(checked.problem.field));
      return;
    }
    setProblem(undefined);
    search.mutate({ ...draft, query: checked.query });
  };

  return (
    <>
      <form noValidate onSubmit={onSubmit}>
        <Part title="ค้นหาก่อนลงทะเบียน">
          <p className="text-sm text-pretty text-mute">
            เผื่อคนนี้อยู่ในทะเบียนแล้ว ใส่เท่าที่รู้ อย่างใดอย่างหนึ่งก็ค้นได้
          </p>
          <Field id={searchId('name')} label="ชื่อ-สกุล" error={errorOf('name')}>
            {(control) => (
              <input
                {...control}
                autoComplete="off"
                className={`${controlClass} ${invalidControl}`}
                value={draft.name}
                onChange={(event) => onChange({ name: event.target.value })}
              />
            )}
          </Field>
          <Field id={searchId('birthYear')} label="ปีเกิด (พ.ศ.)" error={errorOf('birthYear')} narrow>
            {(control) => (
              <input
                {...control}
                inputMode="numeric"
                maxLength={4}
                className={`${controlClass} ${invalidControl} w-28 tabular-nums`}
                value={draft.birthYear}
                onChange={(event) => onChange({ birthYear: event.target.value })}
              />
            )}
          </Field>
          <VillageFields
            idPrefix="search"
            subdistrictCode={draft.subdistrictCode}
            villageCode={draft.villageCode}
            options={options}
            onChange={onChange}
          />
          <SaveButton
            label="ค้นหา"
            busyLabel="กำลังค้นหา…"
            saving={search.isPending}
            className={`${registryPrimaryButtonClass} max-sm:w-full`}
          />
        </Part>
      </form>
      {search.isError && (
        <FailureMessage
          tone="ink"
          what="ค้นหาไม่สำเร็จ"
          details={[searchFailure(search.error), 'สิ่งที่กรอกยังอยู่ กดค้นหาอีกครั้งได้']}
        />
      )}
      {search.data && (
        <SearchResults
          // Each answer is told on its own, also when it finds the same people.
          key={search.submittedAt}
          found={search.data.found}
          showsUnit={showsUnit}
          onRegister={() => onRegister(search.data.searched)}
        />
      )}
    </>
  );
}

/** Why a search gave nothing: a refusal's reason, or that no answer came. */
function searchFailure(error: unknown): string {
  const outcome = saveOutcomeOf(error, SEARCH_REFUSAL);
  return outcome.saved === 'no' ? outcome.reason : 'ไม่ได้รับคำตอบจากระบบ';
}

function SearchResults({
  found,
  showsUnit,
  onRegister,
}: {
  found: PeopleFound;
  showsUnit: boolean;
  onRegister: () => void;
}) {
  const { people, hasMore } = found;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const nobody = people.length === 0;
  return (
    <section
      aria-labelledby="search-results"
      className="space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <h2
        id="search-results"
        ref={heading}
        tabIndex={-1}
        className={`scroll-my-6 rounded-[4px] text-title font-bold ${focusRing}`}
      >
        {nobody
          ? 'ไม่พบคนที่ใกล้เคียงในความดูแล'
          : `พบ ${people.length}${hasMore ? ' คนแรก' : ' คน'}ที่ใกล้เคียง`}
      </h2>
      {hasMore && <p className="text-sm text-pretty text-mute">ยังมีอีก ใส่ข้อมูลเพิ่มเพื่อค้นให้แคบลง</p>}
      {!nobody && <FoundPeople people={people} showsUnit={showsUnit} />}
      <button
        type="button"
        onClick={onRegister}
        className={`${nobody ? registryPrimaryButtonClass : secondaryButtonClass} max-sm:w-full`}
      >
        {nobody ? 'ลงทะเบียนคนใหม่' : 'ไม่ใช่คนเหล่านี้ ลงทะเบียนคนใหม่'}
      </button>
    </section>
  );
}
