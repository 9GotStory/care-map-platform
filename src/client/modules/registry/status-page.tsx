import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { failureCode } from '@/lib/failure-code';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { CannotOpen } from './cannot-open';
import { personQueryOptions, type PersonView } from './people-queries';
import type { StatusOperation } from './status-labels';

/**
 * A page that changes a Person's Registration Status (#22), open only while one of its changes
 * is offered to this reader. The handle travels in the fragment, as on the person page.
 */
export function StatusPage({
  title,
  changes,
  refused,
  children,
}: {
  title: string;
  /** The changes the page makes. */
  changes: readonly StatusOperation[];
  /** Why the page does not open without any of them. */
  refused: string;
  children: (handle: string, person: PersonView) => ReactNode;
}) {
  useDocumentTitle(title);
  const handle = useLocation().hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const read = usePageRead(person);
  const code = failureCode(read.failure);
  const offered =
    person.data === undefined ||
    person.data.statusChangesOffered.some((change) => changes.includes(change));

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN' || !offered) {
    return <CannotOpen title="เปิดหน้านี้ไม่ได้" reason={refused} />;
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>{title}</h1>
        {person.data && <p className="font-semibold break-words">{person.data.fullName}</p>}
      </div>
      {read.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : (
        children(handle, person.data)
      )}
    </section>
  );
}

/** What to do about a change that may have been saved. */
export const LOOK_AT_STATUS = 'เปิดหน้าบุคคลเพื่อดูสถานะการขึ้นทะเบียนก่อนบันทึกอีกครั้ง';

/** The way out of a form beside its one action, stacked on a phone. */
export function StatusFormActions({
  handle,
  exit = 'ยกเลิก',
  children,
}: {
  handle: string;
  /** What the way out is called, where the action itself cancels something. */
  exit?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
      {children}
      <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
        {exit}
      </Link>
    </div>
  );
}
