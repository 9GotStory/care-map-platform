import { focusRing } from './form-controls';
import type { ListColumn } from './people-list';

/** The heading of a column the list can go by: a desktop job, pressed again for the other way (DESIGN.md). */
export function SortHeading({
  label,
  sorted,
  onSort,
}: {
  label: string;
  /** Which way the list goes by it now, if it does. */
  sorted: ListColumn['sorted'];
  onSort: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onSort}
        className={`-mx-1 inline-flex h-[38px] items-center gap-1 rounded-[4px] px-1 font-semibold hover:text-ink max-lg:hidden ${sorted ? 'text-ink' : ''} ${focusRing}`}
      >
        {label}
        <SortGlyph sorted={sorted} />
      </button>
      {/* Out of sight on a phone, where it names the column and holds nothing to press. */}
      <span className="lg:hidden">{label}</span>
    </>
  );
}

/** Two arrows, the one the list goes by in full strength. */
const SortGlyph = ({ sorted }: { sorted: ListColumn['sorted'] }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 16 16"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4.8 6.2 8 3l3.2 3.2" className={sorted === 'ascending' ? '' : 'opacity-40'} />
    <path d="M4.8 9.8 8 13l3.2-3.2" className={sorted === 'descending' ? '' : 'opacity-40'} />
  </svg>
);
