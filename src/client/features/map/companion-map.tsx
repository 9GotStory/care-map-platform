import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
import { selectedMarkClass } from '@/components/shell/selection-mark';
import type { Basemap, BasemapSource } from './basemap';
import { markersOf, SELECTED_NAME } from './placement';
import { useMapView } from './use-map-view';
import { isWithin, onScreen, worldOf, type Position, type Size, type View } from './viewport';

/** The panel's own size in DESIGN.md, until the page has laid it out. */
const PANEL: Size = { width: 286, height: 352 };
const countFormat = new Intl.NumberFormat('th-TH');

/** One place on the map, and the pin that stands on it. */
export interface MapPlace {
  key: string;
  position: Position;
  pin: ReactNode;
  /** How much of the map the pin takes, in pixels. */
  room: Size;
}

interface Contents {
  places: readonly MapPlace[];
  /** How many Dwellings the list holds, placed or not. */
  dwellings: number;
  /** The place that is selected: brought into view, clear of the others. */
  selectedKey: string | undefined;
  /** What stands under the map. */
  children?: ReactNode;
}

/**
 * The map beside a list (DESIGN.md, Map Companion): the basemap, and above it our own layer of
 * places. When it cannot be shown it says so, and the list goes on working (story 65).
 */
export function CompanionMap({
  ref,
  basemap: { state, retry },
  ...contents
}: Contents & {
  /** Takes the keyboard where whatever held it is gone. */
  ref: RefObject<HTMLElement | null>;
  basemap: BasemapSource;
}) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="แผนที่"
      className={`scroll-my-4 overflow-hidden rounded-xl border border-line bg-card ${focusRing}`}
    >
      {state.status === 'unavailable' && <Unavailable retry={retry} />}
      {state.status === 'loading' && (
        <>
          <Header title="แผนที่" />
          <p className="p-3.5 text-mute">{LOADING}</p>
        </>
      )}
      {state.status === 'ready' && (
        <ReadyMap
          {...contents}
          basemap={state.basemap}
          takeKeyboard={() => ref.current?.focus({ preventScroll: true })}
        />
      )}
    </section>
  );
}

function Header({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center gap-1.5 border-b border-line bg-soft py-1 pr-2 pl-3.5">
      <p className="mr-auto text-label font-semibold text-mute tabular-nums">{title}</p>
      {children}
    </div>
  );
}

function ReadyMap({
  basemap,
  places,
  dwellings,
  selectedKey,
  children,
  takeKeyboard,
}: Contents & { basemap: Basemap; takeKeyboard: () => void }) {
  const { ground, size } = useGroundSize();
  const placed = places.map((place) => ({ ...place, at: worldOf(place.position) }));
  const holdsSelected = ({ places: grouped }: { places: readonly MapPlace[] }) =>
    grouped.some(({ key }) => key === selectedKey);
  // The pin is in the middle of its room, so its name below takes as much again above.
  const withName = placed.map((place) =>
    place.key === selectedKey
      ? {
          ...place,
          room: {
            width: Math.max(place.room.width, SELECTED_NAME.width),
            height: place.room.height + 2 * SELECTED_NAME.height,
          },
        }
      : place,
  );
  const { view, zoomIn, zoomOut, isClosest, isWidest, zoomTo, drag } = useMapView({
    covers: basemap.extent,
    places: placed.map(({ at }) => at),
    selected: placed.find(({ key }) => key === selectedKey),
    isCrowded: (scale) =>
      markersOf(withName, scale).some((marker) => marker.kind === 'group' && holdsSelected(marker)),
    size,
  });
  const dragging = useRef<{ from: View; x: number; y: number }>(null);
  return (
    <>
      <Header
        title={`แผนที่ · ${countFormat.format(places.length)} จาก ${countFormat.format(dwellings)} หลัง`}
      >
        <ZoomButton label="ขยายแผนที่" sign="+" atLimit={isClosest} onPress={zoomIn} />
        <ZoomButton label="ย่อแผนที่" sign="−" atLimit={isWidest} onPress={zoomOut} />
      </Header>
      <div
        ref={ground}
        // At its widest there is nowhere to drag it, so a finger on it scrolls the page.
        className={`relative h-[352px] cursor-grab overflow-hidden bg-soft select-none active:cursor-grabbing ${isWidest ? '' : 'touch-none'}`}
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest('button')) return;
          dragging.current = { from: view, x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={({ clientX, clientY }) => {
          const start = dragging.current;
          if (start) drag(start.from, { x: clientX - start.x, y: clientY - start.y });
        }}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
      >
        {basemap.draw(view, size)}
        {markersOf(placed, view.scale).map((marker) => {
          const spot = onScreen(view, size, marker.at);
          if (marker.kind === 'group') {
            const { places: grouped } = marker;
            const chosen = holdsSelected(marker);
            return (
              isWithin(size, spot) && (
                <Spot key={`group ${grouped[0]!.key}`} {...spot}>
                  <button
                    type="button"
                    aria-label={`${countFormat.format(grouped.length)} หลัง${chosen ? ' รวมคนที่เลือก' : ''} ขยายเพื่อดูแต่ละหลัง`}
                    onClick={() => {
                      zoomTo(grouped.map(({ at }) => at));
                      // The group is gone, and what was pressed with it.
                      takeKeyboard();
                    }}
                    className={`relative h-[30px] rounded-lg border-[1.5px] px-2.5 text-label font-semibold whitespace-nowrap tabular-nums max-sm:before:absolute max-sm:before:-inset-y-2 max-sm:before:inset-x-0 ${chosen ? selectedMarkClass : 'border-ink bg-card text-ink hover:bg-soft'} ${focusRing}`}
                  >
                    {countFormat.format(grouped.length)} หลัง
                  </button>
                </Spot>
              )
            );
          }
          const { place, aside } = marker;
          const at = { x: spot.x + aside.x, y: spot.y + aside.y };
          return (
            // Out of sight, it is out of the keyboard's way too.
            isWithin(size, at) && (
              <Spot key={place.key} {...at} above={place.key === selectedKey}>
                {place.pin}
              </Spot>
            )
          );
        })}
      </div>
      {children}
    </>
  );
}

function Spot({
  x,
  y,
  above = false,
  children,
}: {
  x: number;
  y: number;
  above?: boolean;
  children: ReactNode;
}) {
  return (
    <div style={{ left: x, top: y }} className={`absolute -translate-1/2 ${above ? 'z-10' : ''}`}>
      {children}
    </div>
  );
}

/** At its limit it stays where it is and says so, rather than letting go of the keyboard. */
function ZoomButton({
  label,
  sign,
  atLimit,
  onPress,
}: {
  label: string;
  sign: string;
  atLimit: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={atLimit}
      onClick={() => {
        if (!atLimit) onPress();
      }}
      className={`size-11 rounded-lg border border-ctl bg-card text-title font-bold text-ink hover:bg-soft aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:text-faint sm:size-[30px] ${focusRing}`}
    >
      <span aria-hidden="true">{sign}</span>
    </button>
  );
}

/** The size the page gives the map. */
function useGroundSize() {
  const ground = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(PANEL);
  useEffect(() => {
    if (!ground.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width = 0, height = 0 } = entry?.contentRect ?? {};
      // While the list stands in its place, it has no size.
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(ground.current);
    return () => observer.disconnect();
  }, []);
  return { ground, size };
}

/** Said plainly, with the way to try again; the list beside it is untouched. */
function Unavailable({ retry }: { retry: () => void }) {
  return (
    <>
      <Header title="แผนที่" />
      <div className="space-y-3 p-3.5">
        <div role="status" className="space-y-0.5">
          <p className="font-semibold">แสดงแผนที่ไม่ได้ตอนนี้</p>
          <p className="text-sm">รายชื่อยังใช้งานได้ตามปกติ</p>
        </div>
        <button type="button" className={`${secondaryButtonClass} w-full`} onClick={retry}>
          ลองอีกครั้ง
        </button>
      </div>
    </>
  );
}
