import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';

const countFormat = new Intl.NumberFormat('th-TH');

const PENDING = (
  <>
    <span aria-hidden="true">…</span>
    <span className="sr-only">กำลังโหลด</span>
  </>
);

// On a phone the last cell takes the whole row rather than leave a gap beside it.
const evenCells = 'max-sm:[&>li:last-child:nth-child(odd)]:col-span-2';
const leadingCells =
  'max-sm:[&>li:first-child]:col-span-2 max-sm:[&>li:last-child:nth-child(even)]:col-span-2';

/** DESIGN.md's Count Group: a strip of counted things, two columns on a phone. */
export function CountGroup({
  label,
  missing = false,
  leading = false,
  children,
}: {
  label: string;
  /** Counts of what is not known stand in a group of their own, outlined in violet (The Third Language Rule). */
  missing?: boolean;
  /** Its first cell takes a row of its own on a phone. */
  leading?: boolean;
  children: ReactNode;
}) {
  return (
    <ul
      aria-label={label}
      className={`grid grid-cols-2 overflow-hidden rounded-xl border bg-card tabular-nums sm:flex sm:w-fit sm:max-w-full sm:flex-wrap ${leading ? leadingCells : evenCells} ${missing ? 'border-dq-line' : 'border-line'}`}
    >
      {children}
    </ul>
  );
}

/** One cell of a Count Group: what is counted, over its figure. */
export function CountCell({
  count,
  unit = 'คน',
  total = false,
  opens,
  children,
}: {
  /** None yet while it is being read: the figure before it is never shown for it. */
  count: number | null;
  /** What the figure counts. */
  unit?: string;
  total?: boolean;
  /** The list behind the figure: the whole cell leads there. */
  opens?: { to: To; onClick: () => void };
  children: ReactNode;
}) {
  const padding = 'px-[18px] pt-[9px] pb-2.5 max-sm:px-3.5';
  const cell = (
    <>
      <span className="flex items-center gap-1.5 text-(length:--text-secondary) font-semibold whitespace-nowrap text-mute">
        {children}
      </span>{' '}
      <span
        className={`text-figure-phone font-bold sm:text-figure ${opens ? 'text-flood underline decoration-2 underline-offset-4' : ''}`}
      >
        {count === null ? PENDING : countFormat.format(count)}
      </span>{' '}
      <span className="text-(length:--text-secondary) font-medium text-mute">{unit}</span>
    </>
  );
  return (
    <li
      // Each draws its own top and left line; the group clips those along its edge.
      className={`-mt-px -ml-px border-t border-l border-line ${opens ? '' : padding} ${total ? 'bg-soft' : ''}`}
    >
      {opens ? (
        // The outline is drawn inside the cell: the group clips whatever falls outside it.
        <Link
          {...opens}
          className={`block h-full hover:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-flood ${padding}`}
        >
          {cell}
        </Link>
      ) : (
        cell
      )}
    </li>
  );
}
