import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import type { DwellingCorrection } from '@shared/schemas/person';
import { CannotOpen } from './cannot-open';
import { CorrectionForm } from './correction-form';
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
import { savedState } from './saved-state';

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
        <PersonsCorrection
          personHandle={handle}
          dwellingHandle={dwellingHandle}
          dwelling={dwelling.data}
          options={options.data}
        />
      )}
    </section>
  );
}

/** The correction as the person page starts it, back to that page once saved. */
function PersonsCorrection({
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
        state: savedState({
          kind: 'dwellingCorrected',
          residents: dwelling.residents.length + dwelling.othersCount,
        }),
      });
    },
  });
  return (
    <CorrectionForm
      dwelling={dwelling}
      options={options}
      saving={correct.isPending}
      failure={
        correct.isError && (
          <SaveFailure failure={correct.error} reasons={DWELLING_CORRECTION_REFUSAL} />
        )
      }
      clearFailure={correct.reset}
      onSubmit={(correction) => correct.mutate(correction)}
      cancel={
        <Link to={`/person#${personHandle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      }
    />
  );
}
