import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { focusRing, linkClass } from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
import { RereadButton } from '@/components/shell/page-read-state';
import { selectedMarkClass } from '@/components/shell/selection-mark';
import type { PageRead } from '@/lib/use-page-read';
import type { Basemap, BasemapSource } from './basemap';
import { markersOf, SELECTED_NAME, type Marker, type Placed } from './placement';
import { useMapView } from './use-map-view';
import {
  isWithin,
  onScreen,
  worldOf,
  type Point,
  type Position,
  type Size,
  type View,
} from './viewport';

/** The panel's own size in DESIGN.md, until the page has laid it out. */
const PANEL: Size = { width: 286, height: 352 };
/** How far an arrow key moves the map: the other way than what is on it. */
const ARROWS: Partial<Record<string, Point>> = {
  ArrowLeft: { x: 80, y: 0 },
  ArrowRight: { x: -80, y: 0 },
  ArrowUp: { x: 0, y: 80 },
  ArrowDown: { x: 0, y: -80 },
};
const countFormat = new Intl.NumberFormat('th-TH');

/** One place on the map, and the pin that stands on it. */
export interface MapPlace {
  key: string;
  position: Position;
  pin: ReactNode;
  /** How much of the map the pin takes, in pixels. */
  room: Size;
}

export interface Selected {
  /** Tells one person from another, in one place or not. */
  who: string;
  placeKey: string;
  /** As the list has it; the map itself names nobody. */
  name: string | undefined;
}

interface Contents {
  places: readonly MapPlace[];
  /** How many Dwellings the list holds, placed or not. */
  dwellings: number;
  /** Who is selected: their place is brought into view, clear of the others. */
  selected: Selected | undefined;
  /** What stands under the map. */
  children?: ReactNode;
}

/**
 * The map beside a list (DESIGN.md, Map Companion): the basemap, and above it our own layer of
 * places. When it cannot be shown it says so, and the list goes on working (story 65).
 */
export function CompanionMap({
  ref,
  basemap: { read, basemap },
  ...contents
}: Contents & {
  /** Takes the keyboard where whatever held it is gone. */
  ref: RefObject<HTMLElement | null>;
  basemap: BasemapSource;
}) {
  // Shown again at last, the way to try again is gone, and with it what had the keyboard.
  const triedAgain = useRef(false);
  const ready = basemap !== undefined;
  useEffect(() => {
    if (!ready || !triedAgain.current) return;
    triedAgain.current = false;
    if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  }, [ready, ref]);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="แผนที่"
      className={`scroll-my-4 overflow-hidden rounded-xl border border-line bg-card ${focusRing}`}
    >
      {basemap ? (
        <ReadyMap {...contents} basemap={basemap} />
      ) : read.status === 'loading' && read.retrying ? (
        <>
          <Header title="แผนที่" />
          <p className="p-3.5 text-mute">{LOADING}</p>
        </>
      ) : (
        // It failed, or with no signal it is not even being read.
        <Unavailable
          read={read}
          onRetry={() => {
            triedAgain.current = true;
            read.retry();
          }}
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
  selected,
  children,
}: Contents & { basemap: Basemap }) {
  const { ground, size } = useGroundSize();
  const placed = places.map((place) => ({ ...place, at: worldOf(place.position) }));
  const holdsSelected = ({ places: grouped }: { places: readonly MapPlace[] }) =>
    grouped.some(({ key }) => key === selected?.placeKey);
  // The pin is in the middle of its room, so its name below takes as much again above.
  const withName = placed.map((place) =>
    place.key === selected?.placeKey
      ? {
          ...place,
          room: {
            width: Math.max(place.room.width, SELECTED_NAME.width),
            height: place.room.height + 2 * SELECTED_NAME.height,
          },
        }
      : place,
  );
  const followed = placed.find(({ key }) => key === selected?.placeKey);
  const { view, zoomIn, zoomOut, isClosest, isWidest, isCloser, zoomTo, showAll, drag } =
    useMapView({
      covers: basemap.extent,
      places: placed.map(({ at }) => at),
      selected: selected && followed && { who: selected.who, at: followed.at },
      isCrowded: (scale) =>
        markersOf(withName, scale).some(
          (marker) => marker.kind === 'group' && holdsSelected(marker),
        ),
      size,
    });
  const outOfSight = placed.filter(({ at }) => !isWithin(size, onScreen(view, size, at))).length;
  // What a pressed group parted into, said for as long as the map stays where that took it.
  const [parted, setParted] = useState<View>();
  const dragging = useRef<{ pointer: number; from: View; x: number; y: number }>(null);
  const letGo = () => (dragging.current = null);
  // Where whatever was pressed is gone, the keyboard goes on from the map itself, before its pins.
  const takeKeyboard = () => ground.current?.focus({ preventScroll: true });
  // Kept apart by the room that following them keeps clear, their name's included.
  const markers = markersOf(withName, view.scale);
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
        role="group"
        aria-label="เลื่อนแผนที่ด้วยปุ่มลูกศร"
        tabIndex={0}
        onKeyDown={(event) => {
          const by = ARROWS[event.key];
          if (!by || event.target !== event.currentTarget) return;
          event.preventDefault();
          drag(view, by);
        }}
        // Until it is brought closer, a finger on it scrolls the page.
        className={`relative h-[352px] cursor-grab overflow-hidden bg-soft select-none active:cursor-grabbing focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-flood ${isCloser ? 'touch-none' : ''}`}
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest('button')) return;
          // A second finger is no drag: the map stays where it is.
          if (dragging.current) return letGo();
          dragging.current = {
            pointer: event.pointerId,
            from: view,
            x: event.clientX,
            y: event.clientY,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={({ pointerId, clientX, clientY }) => {
          const start = dragging.current;
          if (start?.pointer === pointerId)
            drag(start.from, { x: clientX - start.x, y: clientY - start.y });
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
      >
        {basemap.draw(view, size)}
        {markers.map((marker) => {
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
                      setParted(zoomTo(grouped.map(({ at }) => at)));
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
              <Spot key={place.key} {...at} above={place.key === selected?.placeKey}>
                {place.pin}
                {place.key === selected?.placeKey && selected.name !== undefined && (
                  <SelectedName>{selected.name}</SelectedName>
                )}
              </Spot>
            )
          );
        })}
      </div>
      {/* Heard as it changes; the line itself is there only while something is out of sight. */}
      <div role="status">
        {parted === view && <p className="sr-only">{shownText(markers, view, size)}</p>}
        {outOfSight > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line py-1 pr-2 pl-3.5 text-sm text-mute tabular-nums">
            <p>อีก {countFormat.format(outOfSight)} หลังอยู่นอกกรอบ</p>
            <button
              type="button"
              onClick={() => {
                showAll();
                takeKeyboard();
              }}
              className={`${linkClass} min-h-11 px-1.5 sm:min-h-[30px]`}
            >
              ดูทั้งหมด
            </button>
          </div>
        )}
      </div>
      {children}
    </>
  );
}

/** What is in sight, for whoever cannot see it: "แสดง 1 หลัง และ 2 กลุ่ม". */
function shownText(markers: readonly Marker<Placed>[], view: View, size: Size): string {
  const inSight = markers.filter(({ at }) => isWithin(size, onScreen(view, size, at)));
  const pins = inSight.filter(({ kind }) => kind === 'pin').length;
  const groups = inSight.length - pins;
  return `แสดง ${[
    pins > 0 && `${countFormat.format(pins)} หลัง`,
    groups > 0 && `${countFormat.format(groups)} กลุ่ม`,
  ]
    .filter(Boolean)
    .join(' และ ')}`;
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

/** The name under the selected pin (DESIGN.md, The One Selection Mark Rule). */
const SelectedName = ({ children }: { children: string }) => (
  <p className="pointer-events-none absolute top-full left-1/2 mt-1.5 w-max max-w-44 -translate-x-1/2 rounded-[4px] border border-module bg-card px-2 py-0.5 text-center text-label font-semibold break-words text-ink">
    {children}
  </p>
);

/** Said plainly, with the way to try again; the list beside it is untouched. */
function Unavailable({ read, onRetry }: { read: PageRead; onRetry: () => void }) {
  return (
    <>
      <Header title="แผนที่" />
      <div className="space-y-3 p-3.5">
        <div role="status" className="space-y-0.5">
          <p className="font-semibold">แสดงแผนที่ไม่ได้ตอนนี้</p>
          <p className="text-sm">รายชื่อยังใช้งานได้ตามปกติ</p>
        </div>
        <RereadButton reading={read.retrying} readAgain={onRetry} className="w-full">
          ลองอีกครั้ง
        </RereadButton>
      </div>
    </>
  );
}
