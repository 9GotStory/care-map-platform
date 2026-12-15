import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { controlClass, registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { ErrorSummary, Field, invalidControl, Part } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import type { DwellingCorrection } from '@shared/schemas/person';
import { CannotOpen } from './cannot-open';
import {
  changesOf,
  CORRECTION_FIELD_LABEL,
  correctionOf,
  type CorrectionDraft,
  type CorrectionField,
} from './correction-draft';
import { addressLine } from './address-line';
import { DeviceLocation } from './device-location';
import { VillageFields } from './dwelling-picker';
import { LocationText } from '@/components/shell/location-text';
import { DWELLING_CORRECTION_REFUSAL } from './people-labels';
import {
  correctDwelling,
  dwellingQueryOptions,
  DWELLINGS_KEY,
  PEOPLE_KEY,
  PERSON_KEY,
  personQueryOptions,
  registrationOptionsQueryOptions,
  type DwellingView,
  type RegistrationOptions,
} from './people-queries';

const fieldId = (field: CorrectionField) => `correct-${field}`;

/**
 * A Dwelling Correction (#17; #1 story 105; ADR-0004): the record of one house was
 * wrong, so it is put right for everyone living there. Everyone it affects is
 * shown first, and the save says how many. A move is a Relocation, never this.
 * The person page's handle travels in the fragment; the Dwelling is reached
 * through the Person.
 */
export function CorrectDwellingPage() {
  useDocumentTitle('แก้ไขข้อมูลหลังคาเรือน');
  const location = useLocation();
  const handle = location.hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const dwellingHandle = person.data?.dwelling?.handle ?? '';
  const dwelling = useQuery({
    ...dwellingQueryOptions(dwellingHandle),
    enabled: dwellingHandle !== '',
  });
  const options = useQuery(registrationOptionsQueryOptions);
  const personRead = usePageRead(person);
  const dwellingRead = usePageRead(dwelling);
  const optionsRead = usePageRead(options);
  const code = failureCode(personRead.failure ?? dwellingRead.failure);

  if (
    handle === '' ||
    (person.data && !person.data.dwelling) ||
    code === 'PERSON_NOT_FOUND' ||
    code === 'DWELLING_NOT_FOUND' ||
    code === 'FORBIDDEN'
  ) {
    return (
      <CannotOpen
        title="เปิดหน้านี้ไม่ได้"
        reason="การแก้ไขข้อมูลหลังคาเรือนเริ่มได้จากหน้าบุคคลของคนที่อยู่บ้านหลังนั้นเท่านั้น"
      />
    );
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>แก้ไขข้อมูลหลังคาเรือน</h1>
        <p className="text-sm text-pretty text-mute">
          ใช้เมื่อข้อมูลบ้านหลังนี้บันทึกผิด การแก้มีผลกับทุกคนที่อยู่บ้านหลังนี้ ถ้าคนย้ายไปอยู่บ้านอื่น ให้ใช้ “ย้ายที่พักอาศัย” แทน
        </p>
      </div>
      {personRead.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={personRead} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : dwellingRead.status !== 'ready' || dwelling.data === undefined ? (
        <PageReadState read={dwellingRead} title="โหลดข้อมูลบ้านหลังนี้ไม่สำเร็จ" />
      ) : optionsRead.status !== 'ready' || options.data === undefined ? (
        <PageReadState read={optionsRead} title="โหลดแบบฟอร์มแก้ไขไม่สำเร็จ" />
      ) : (
        <CorrectionForm
          personHandle={handle}
          dwellingHandle={dwellingHandle}
          dwelling={dwelling.data}
          options={options.data}
        />
      )}
    </section>
  );
}

function CorrectionForm({
  personHandle,
  dwellingHandle,
  dwelling,
  options,
}: {
  personHandle: string;
  dwellingHandle: string;
  dwelling: DwellingView;
  options: RegistrationOptions;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CorrectionDraft>({
    subdistrictCode: dwelling.subdistrict.code,
    villageCode: dwelling.village.code,
    houseNumber: dwelling.houseNumber,
    deviceLocation: null,
    removeLocation: false,
  });
  const [attempts, setAttempts] = useState(0);
  /** Bumped when a save is pressed with nothing to change, so the summary of changes takes the focus. */
  const [unchangedSaves, setUnchangedSaves] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const changesRef = useRef<HTMLElement>(null);
  const changes = changesOf(draft, dwelling, options);
  const affected = dwelling.residents.length + dwelling.othersCount;
  const correct = useMutation({
    mutationFn: (correction: DwellingCorrection) => correctDwelling(dwellingHandle, correction),
    onSuccess: async () => {
      // What was read before the correction no longer says where these people live.
      await queryClient.invalidateQueries({ queryKey: PERSON_KEY });
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      await queryClient.invalidateQueries({ queryKey: DWELLINGS_KEY });
      // Replace the form in history, so going back never offers the same correction again.
      void navigate(`/person#${personHandle}`, {
        replace: true,
        state: { correctedFor: affected },
      });
    },
  });
  const checked = correctionOf(draft, dwelling.residentsSeen);
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: CorrectionField) =>
    problems.find((item) => item.field === field)?.message;

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  useEffect(() => {
    if (unchangedSaves > 0) changesRef.current?.focus();
  }, [unchangedSaves]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    correct.reset();
    if ('problems' in checked) {
      setAttempts((count) => count + 1);
      return;
    }
    // Nothing to put right: said beside the save, and nothing is sent.
    if (changes.length === 0) {
      setUnchangedSaves((count) => count + 1);
      return;
    }
    correct.mutate(checked.correction);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <section
        aria-labelledby="correct-living"
        className="space-y-1.5 rounded-xl border border-line bg-card p-4"
      >
        <h2 id="correct-living" className="text-title font-bold tabular-nums">
          คนที่อยู่บ้านหลังนี้ {affected} คน
        </h2>
        <ul className="space-y-0.5">
          {dwelling.residents.map((name, index) => (
            // Two residents may share a name; the order is the server's, stable for the page.
            <li key={index}>{name}</li>
          ))}
        </ul>
        {dwelling.othersCount > 0 && (
          <p className="text-sm text-mute tabular-nums">
            และอีก {dwelling.othersCount} คนในความรับผิดชอบของหน่วยอื่น
          </p>
        )}
        <p className="border-t border-line pt-2 text-sm text-pretty">
          ที่บันทึกไว้ตอนนี้: {addressLine(dwelling)}
        </p>
      </section>

      <Part title="แก้เป็น">
        <VillageFields
          idPrefix="correct"
          subdistrictCode={draft.subdistrictCode}
          villageCode={draft.villageCode}
          options={options}
          error={errorOf('villageCode')}
          onChange={(place) => setDraft((current) => ({ ...current, ...place }))}
        />
        <Field
          id={fieldId('houseNumber')}
          label={CORRECTION_FIELD_LABEL.houseNumber}
          error={errorOf('houseNumber')}
          narrow
        >
          {(control) => (
            <input
              {...control}
              className={`${controlClass} ${invalidControl} w-32 tabular-nums`}
              value={draft.houseNumber}
              onChange={(event) =>
                setDraft((current) => ({ ...current, houseNumber: event.target.value }))
              }
            />
          )}
        </Field>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-mute">พิกัดที่บันทึกไว้:</span>
          <LocationText location={dwelling.location} />
        </p>
        {dwelling.location.state !== 'none' && draft.deviceLocation === null && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm sm:min-h-0">
            <input
              type="checkbox"
              checked={draft.removeLocation}
              onChange={(event) =>
                setDraft((current) => ({ ...current, removeLocation: event.target.checked }))
              }
              className="size-4 shrink-0 accent-registry"
            />
            พิกัดที่บันทึกไว้ผิด ลบออก
          </label>
        )}
        <DeviceLocation
          value={draft.deviceLocation}
          // A new location replaces the recorded one, so it is no longer removed.
          onChange={(deviceLocation) =>
            setDraft((current) => ({ ...current, deviceLocation, removeLocation: false }))
          }
          legend="พิกัดใหม่ (ไม่บังคับ)"
          without={
            dwelling.location.state === 'none' || draft.removeLocation
              ? 'ไม่มีพิกัดก็บันทึกได้'
              : 'ไม่กดก็ใช้พิกัดที่บันทึกไว้'
          }
        />
      </Part>

      <section
        ref={changesRef}
        tabIndex={-1}
        aria-labelledby="correct-changes"
        className="space-y-1 rounded-xl border border-line bg-card p-4 scroll-mt-4 focus:outline-2 focus:outline-offset-2 focus:outline-flood"
      >
        <h2 id="correct-changes" className="text-title font-bold">
          สิ่งที่จะเปลี่ยน
        </h2>
        {changes.length > 0 ? (
          <ul className="space-y-0.5 tabular-nums">
            {changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-pretty text-mute">
            ยังไม่ได้แก้อะไร ข้อมูลยังเหมือนที่บันทึกไว้ แก้ช่องที่ผิดก่อนบันทึก
          </p>
        )}
      </section>
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          problems={problems}
          labels={CORRECTION_FIELD_LABEL}
          idOf={fieldId}
        />
      )}
      {correct.isError && (
        <SaveFailure failure={correct.error} reasons={DWELLING_CORRECTION_REFUSAL} />
      )}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label={`บันทึกการแก้ไขสำหรับ ${affected} คน`}
          saving={correct.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
        <Link to={`/person#${personHandle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      </div>
    </form>
  );
}
