import { secondaryButtonClass } from './form-controls';
import { LOADING } from './loading-placeholder';

/** The way between a list's pages; nothing when there is only one. */
export function Pager({
  page,
  pages,
  hasMore,
  turning = false,
  turnTo,
}: {
  page: number;
  /** How many there are, when the server counts them. */
  pages?: number;
  hasMore: boolean;
  /** Said here, beside the finger that asked, while the next page is read. */
  turning?: boolean;
  turnTo: (page: number) => void;
}) {
  if (page === 1 && !hasMore) return null;
  // Not `disabled` while it reads: that would take the focus of whoever pressed it.
  const button = (label: string, to: number, possible: boolean) => (
    <button
      type="button"
      className={`${secondaryButtonClass} aria-disabled:cursor-not-allowed aria-disabled:text-mute aria-disabled:hover:bg-card`}
      disabled={!possible}
      aria-disabled={turning}
      onClick={turning ? undefined : () => turnTo(to)}
    >
      {label}
    </button>
  );
  return (
    <nav aria-label="หน้ารายชื่อ" className="flex items-center justify-end gap-3">
      <span className="text-sm text-mute tabular-nums">
        {turning ? LOADING : `หน้า ${page}${pages === undefined ? '' : ` / ${pages}`}`}
      </span>
      {button('หน้าก่อน', page - 1, page > 1)}
      {button('หน้าถัดไป', page + 1, hasMore)}
    </nav>
  );
}
