import type { ReactNode } from 'react';
import type { ErrorCode } from '@shared/schemas/error-code';
import { failureCode, givenFor } from '@/lib/failure-code';
import type { PageRead } from '@/lib/use-page-read';
import { secondaryButtonClass } from './form-controls';
import { LOADING, LoadingPlaceholder } from './loading-placeholder';

/**
 * "ลองใหม่", or what else asks to read again, or the loading word while that runs (#120).
 * Both words share one cell, so the action keeps the width of the wider and nothing
 * around it reflows.
 */
export function RetryLabel({
  retrying,
  children = 'ลองใหม่',
}: {
  retrying: boolean;
  children?: ReactNode;
}) {
  return (
    <span className="grid">
      <span aria-hidden={retrying} className={`[grid-area:1/1] ${retrying ? 'invisible' : ''}`}>
        {children}
      </span>
      <span aria-hidden={!retrying} className={`[grid-area:1/1] ${retrying ? '' : 'invisible'}`}>
        {LOADING}
      </span>
    </span>
  );
}

/**
 * Asks to read again. While it reads it cannot be sent twice, yet keeps the focus of the
 * user who pressed it, so it is not `disabled`.
 */
export function RereadButton({
  reading,
  readAgain,
  className = '',
  children,
}: {
  reading: boolean;
  readAgain: () => void;
  className?: string;
  /** What it says; "ลองใหม่" unless given. */
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={reading ? undefined : readAgain}
      aria-disabled={reading}
      aria-busy={reading}
      className={`${secondaryButtonClass} inline-flex items-center justify-center aria-disabled:cursor-not-allowed aria-disabled:text-mute aria-disabled:hover:bg-card ${className}`}
    >
      <RetryLabel retrying={reading}>{children}</RetryLabel>
    </button>
  );
}

const NOT_SHOWN = 'ข้อมูลบนหน้านี้ยังไม่ได้แสดง';
const AUDIT_UNAVAILABLE = 'ระบบบันทึกการตรวจสอบไม่พร้อม จึงไม่ได้แสดงข้อมูลใด ๆ';

/**
 * A read that failed: a message (DESIGN.md's 8px control corner) with an ink outline on
 * white, never red, which DESIGN.md keeps for a save that did not happen. The retry keeps the focus of the user who pressed it.
 */
export function LoadFailure({
  title,
  reason,
  read,
}: {
  title: string;
  reason: string;
  read: Pick<PageRead, 'retry' | 'retrying'>;
}) {
  return (
    <div
      role="alert"
      className="flex max-w-xl flex-wrap items-center gap-x-4 gap-y-3 rounded-[8px] border-[1.5px] border-ink bg-card p-4 text-ink"
    >
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-title font-bold">{title}</p>
        <p>{reason}</p>
      </div>
      <RereadButton reading={read.retrying} readAgain={read.retry} className="max-sm:w-full" />
    </div>
  );
}

/** A plain notice for a read the server refused for good, where trying again cannot help. */
function Refusal({ children }: { children: ReactNode }) {
  return <p className="max-w-xl rounded-xl border border-line bg-card p-6">{children}</p>;
}

/**
 * What a page shows in place of its content until that content is read: the still
 * placeholder, then, if the read fails, a banner that says what could not be read and
 * offers to try again. Nothing once the content is ready.
 */
export function PageReadState({
  read,
  title,
  notShown = NOT_SHOWN,
  refusals = {},
}: {
  read: PageRead;
  /** What could not be read, as the banner's first line ("โหลด…ไม่สำเร็จ"). */
  title: string;
  /** What that leaves unseen, where it is not the whole page. */
  notShown?: string;
  /** Failures that trying again cannot mend, each with its own notice. */
  refusals?: Partial<Record<ErrorCode, ReactNode>>;
}) {
  if (read.status === 'loading') return <LoadingPlaceholder />;
  if (read.status === 'ready') return null;
  const refusal = givenFor(read.failure, refusals);
  if (refusal !== undefined) return <Refusal>{refusal}</Refusal>;
  return (
    <LoadFailure
      title={title}
      reason={failureCode(read.failure) === 'AUDIT_UNAVAILABLE' ? AUDIT_UNAVAILABLE : notShown}
      read={read}
    />
  );
}
