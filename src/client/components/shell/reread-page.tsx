import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { isRefused, type Refusals } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { usePageRead } from '@/lib/use-page-read';
import { LoadFailure, PageReadState } from './page-read-state';

/**
 * The content of a page that is read again while it is open. A role or the Module taken
 * away takes the content with it; a read again that merely failed keeps it, under a notice
 * that says when it was read (9GotStory/care-map#199).
 */
export function RereadPage<T>({
  query,
  title,
  notShown,
  refusals,
  outdated,
  children,
}: {
  query: UseQueryResult<T, Error>;
  /** What could not be read the first time ("โหลด…ไม่สำเร็จ"). */
  title: string;
  /** What that leaves unseen, where it is not the whole page. */
  notShown?: string;
  refusals: Refusals;
  /** What to make of content read at this time, once reading it again has failed. */
  outdated: (readAt: string) => string;
  children: (data: T) => ReactNode;
}) {
  const read = usePageRead(query);
  const refused = isRefused(query.error, refusals);
  if (read.status !== 'ready' || query.data === undefined || refused) {
    return (
      <PageReadState
        read={refused ? { ...read, status: 'failed' } : read}
        title={title}
        notShown={notShown}
        refusals={refusals}
      />
    );
  }
  const readAt = thaiDateTimeOfInstant(new Date(query.dataUpdatedAt).toISOString());
  return (
    <>
      {query.isRefetchError && (
        <LoadFailure title="อ่านข้อมูลใหม่ไม่สำเร็จ" reason={outdated(readAt)} read={read} />
      )}
      {children(query.data)}
    </>
  );
}
