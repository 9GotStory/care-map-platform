import type { ReactNode } from 'react';
import {
  secondaryButtonClass,
  segmentClass,
  segmentedClass,
  type ModuleCover,
} from '@/components/shell/form-controls';
import type { MapSelection } from './use-map-selection';

/** The List / Map toggle (DESIGN.md, Layout). */
const SIDE_LABEL = { list: 'รายการ', map: 'แผนที่' };

/**
 * A list with its map beside it where both fit, and one of them at a time where they do not
 * (DESIGN.md, Layout). Whoever is chosen, in either, is marked in the Module's cover colour.
 */
export function ListBesideMap({
  cover,
  selection: { side: shown, showSide, toMap },
  map,
  children,
}: {
  cover: ModuleCover;
  selection: MapSelection;
  /** Nothing while there is nothing to put on one: the list then stands alone. */
  map: ReactNode;
  /** The list. */
  children: ReactNode;
}) {
  if (!map) return children;
  return (
    <div className={`space-y-4 ${cover.chosen}`}>
      <div role="group" aria-label="แสดงเป็น" className={`${segmentedClass} beside:hidden`}>
        {(['list', 'map'] as const).map((side) => (
          <button
            key={side}
            type="button"
            aria-pressed={shown === side}
            onClick={() => showSide(side)}
            className={`${segmentClass} aria-pressed:bg-module`}
          >
            {SIDE_LABEL[side]}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 beside:grid-cols-[minmax(0,1fr)_288px]">
        <div className={`space-y-4 ${shown === 'list' ? '' : 'max-beside:hidden'}`}>
          {/* The list is long: the keyboard need not go through it to the map. */}
          <button
            type="button"
            onClick={toMap}
            className={`${secondaryButtonClass} sr-only focus-visible:not-sr-only max-beside:hidden`}
          >
            ข้ามไปแผนที่
          </button>
          {children}
        </div>
        <div className={`beside:sticky beside:top-4 ${shown === 'map' ? '' : 'max-beside:hidden'}`}>
          {map}
        </div>
      </div>
    </div>
  );
}
