import { addPersonPath, floodEventPath } from '@shared/modules/flood';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { primaryButtonClass } from '@/components/shell/form-controls';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { openEventsQueryOptions } from '@/features/open-events/queries';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { EmergencyRegistration, type FoundPerson } from '../registry/public-screens';
import { AddFoundPerson } from './add-found-person';
import { ADD_PAGE_REFUSAL, ADD_REFUSAL } from './flood-labels';
import {
  addedPersonKey,
  enrolInEmergency,
  enrollmentFormQueryOptions,
  eventListKey,
  registerFound,
  type AddedPerson,
} from './flood-queries';

/** Adding a Person found during a Flood Event to its list (#34; Spec #2 stories 67–73). */
export function AddPersonPage() {
  useDocumentTitle('เพิ่มคนที่พบ');
  const { eventId = '' } = useParams();
  const form = useQuery(enrollmentFormQueryOptions(eventId));
  const read = usePageRead(form);
  return (
    <section className="max-w-2xl space-y-5 [--color-module:var(--color-flood)]">
      <div className="space-y-1">
        <Link to={floodEventPath(eventId)} className={`${smallLinkClass} break-words`}>
          ‹ {form.data?.event.name ?? 'เหตุการณ์น้ำท่วม'}
        </Link>
        <h1 className={pageTitleClass}>เพิ่มคนที่พบ</h1>
      </div>
      {read.status === 'ready' && form.data ? (
        <AddPerson key={eventId} eventId={eventId} villageCodes={form.data.villageCodes} />
      ) : (
        <PageReadState read={read} title="โหลดแบบฟอร์มเพิ่มคนไม่สำเร็จ" refusals={ADD_PAGE_REFUSAL} />
      )}
    </section>
  );
}

/** The registry's own search and form; whoever is the one found is added from its answers. */
function AddPerson({
  eventId,
  villageCodes,
}: {
  eventId: string;
  villageCodes: readonly string[];
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const onAdded = (person: AddedPerson) => {
    queryClient.setQueryData<AddedPerson>(addedPersonKey(eventId), person);
    // The event may hold this unit's first person now, which makes its list the unit's home.
    void queryClient.invalidateQueries({ queryKey: eventListKey(eventId) });
    void queryClient.invalidateQueries({ queryKey: openEventsQueryOptions.queryKey });
    // Replace the page in history, so going back never offers the same person again.
    void navigate(floodEventPath(eventId), { replace: true });
  };
  const enrol = useMutation({
    mutationFn: ({ handle }: FoundPerson) => enrolInEmergency(eventId, handle),
    onSuccess: (_answer, { handle, fullName }) => onAdded({ handle, fullName }),
  });
  return (
    <EmergencyRegistration
      path={addPersonPath(eventId)}
      cancelTo={floodEventPath(eventId)}
      villageCodes={villageCodes}
      register={(registration) => registerFound(eventId, registration)}
      onRegistered={onAdded}
      reasons={ADD_REFUSAL}
      saveLabel="ลงทะเบียนและเพิ่มเข้ารายชื่อ"
      primaryButton={primaryButtonClass}
      actionFor={(person) => <AddFoundPerson person={person} enrol={enrol} />}
    />
  );
}
