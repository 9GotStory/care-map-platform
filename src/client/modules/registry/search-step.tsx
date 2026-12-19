import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { focusField } from '@/components/shell/focus-field';
import { controlClass, focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { Field, invalidControl, Part } from '@/components/shell/form-fields';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { saveOutcomeOf } from '@/lib/failure-code';
import { VillageFields } from './dwelling-picker';
import { FoundPeople } from './found-people';
import { SEARCH_REFUSAL } from './people-labels';
import type {
  FoundPerson,
  PeopleFound,
  RegistrationOptions,
  usePeopleSearch,
} from './people-queries';
import { searchOf, type SearchDraft, type SearchField } from './search-draft';

const searchId = (field: string) => `search-${field}`;

/**
 * Looking for the Person before registering one (#14; #1 story 71): by name, birth year
 * or village. Only after an answer can the form be opened, with what was looked for.
 */
export function SearchStep({
  draft,
  search,
  options,
  showsUnit,
  formBegun,
  formUnsaved,
  actionFor,
  primaryButton,
  onChange,
  onRegister,
  onReturn,
}: {
  draft: SearchDraft;
  search: ReturnType<typeof usePeopleSearch>;
  options: RegistrationOptions;
  showsUnit: boolean;
  /** The form was opened before, so there is something to go back to. */
  formBegun: boolean;
  /** Saving the form was tried and did not succeed, which nobody on this step would see. */
  formUnsaved: boolean;
  /** What can be done about someone found, besides opening their page. */
  actionFor?: (person: FoundPerson) => ReactNode;
  /** The look of its primary action, in the cover colour of the Module whose page it is on. */
  primaryButton: string;
  onChange: (change: Partial<SearchDraft>) => void;
  onRegister: (searched: SearchDraft) => void;
  onReturn: () => void;
}) {
  const [problem, setProblem] = useState<{ field: SearchField; message: string }>();
  const errorOf = (field: SearchField) => (problem?.field === field ? problem.message : undefined);

  // Back from the form with no answer to show, the keyboard starts where the search does.
  const startsAtName = formBegun && !search.data;
  const startAtName = useRef(startsAtName);
  useEffect(() => {
    if (startAtName.current) focusField(searchId('name'));
  }, []);

  const change = (changed: Partial<SearchDraft>) => {
    onChange(changed);
    // An answer to something else is no reason to register: it goes as the question does.
    if (!search.isIdle) search.reset();
  };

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
    search.mutate(checked);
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
                onChange={(event) => change({ name: event.target.value })}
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
                onChange={(event) => change({ birthYear: event.target.value })}
              />
            )}
          </Field>
          <VillageFields
            idPrefix="search"
            subdistrictCode={draft.subdistrictCode}
            villageCode={draft.villageCode}
            options={options}
            error={errorOf('villageCode')}
            onChange={change}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SaveButton
              label="ค้นหา"
              busyLabel="กำลังค้นหา…"
              saving={search.isPending}
              className={`${primaryButton} max-sm:w-full`}
            />
            {formBegun && (
              <button type="button" onClick={onReturn} className={smallLinkClass}>
                กลับไปที่แบบฟอร์มที่กรอกไว้
              </button>
            )}
          </div>
          <p role="status" className="text-sm font-semibold empty:hidden">
            {formUnsaved && 'แบบฟอร์มที่กรอกไว้ยังไม่ได้บันทึก'}
          </p>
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
          byBirthYear={search.data.query.birthYear !== undefined}
          showsUnit={showsUnit}
          actionFor={actionFor}
          primaryButton={primaryButton}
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
  byBirthYear,
  showsUnit,
  actionFor,
  primaryButton,
  onRegister,
}: {
  found: PeopleFound;
  byBirthYear: boolean;
  showsUnit: boolean;
  actionFor?: (person: FoundPerson) => ReactNode;
  primaryButton: string;
  onRegister: () => void;
}) {
  const { people, hasMore } = found;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    // On a phone the answer begins below the search: bring it up, not just its heading.
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, []);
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
      {byBirthYear && people.some((person) => person.age === null) && (
        <p className="text-sm text-pretty text-mute">รวมคนที่ไม่ทราบปีเกิดด้วย</p>
      )}
      {!nobody && <FoundPeople people={people} showsUnit={showsUnit} inNewTab action={actionFor} />}
      <button
        type="button"
        onClick={onRegister}
        className={`${nobody ? primaryButton : secondaryButtonClass} max-sm:w-full`}
      >
        {nobody ? 'ลงทะเบียนคนใหม่' : 'ไม่ใช่คนเหล่านี้ ลงทะเบียนคนใหม่'}
      </button>
    </section>
  );
}
