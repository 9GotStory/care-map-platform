import { useEffect, useState } from 'react';

/** The one word for a read under way, everywhere in the app (PO, #26). */
export const LOADING = 'กำลังโหลด…';

/** Bar widths for the rows, fixed so the placeholder never shifts between renders. */
const ROWS = [
  ['w-2/5', 'w-1/5'],
  ['w-1/4', 'w-1/4'],
  ['w-1/2', 'w-1/6'],
] as const;

/** A read that answers within this time shows no placeholder at all, so nothing flickers. */
const DELAY_MS = 300;

function useShownAfterDelay() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return shown;
}

/**
 * Hairline grey with DESIGN.md's smallest corner: a fully round shape is kept for round
 * things, and the bar stays visible on a cell's hover wash.
 */
const barClass = 'rounded-[3px] bg-line';

/**
 * What a page shows while its content is read (a list, a form, or the account check):
 * blank ruled rows, still, with no shimmer, like a page of the booklet not yet written. Screen readers hear "กำลังโหลด…" from a live region
 * that is on the page from the start.
 */
export function LoadingPlaceholder() {
  const shown = useShownAfterDelay();
  return (
    <div role="status">
      {shown && (
        <>
          <span className="sr-only">{LOADING}</span>
          <div
            aria-hidden="true"
            className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card"
          >
            {ROWS.map(([first, second], row) => (
              <div key={row} className="flex items-center gap-8 px-4 py-4">
                <span className={`h-2.5 ${barClass} ${first}`} />
                <span className={`h-2.5 ${barClass} ${second}`} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** A Figure still being read: a still bar of a Figure's size, after the same delay as a list. */
export function FigurePlaceholder() {
  const shown = useShownAfterDelay();
  return shown ? (
    <>
      {/* Read after the cell's label, which is a block of its own. */}
      <span className="sr-only">{LOADING}</span>
      <span aria-hidden="true" className={`block h-4 w-14 ${barClass}`} />
    </>
  ) : null;
}
