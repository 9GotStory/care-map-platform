import { useState } from 'react';
import { SELECTED_NAME } from './placement';
import {
  CLOSEST_SCALE,
  cornersOf,
  extentOf,
  fitting,
  isWithin,
  onScreen,
  type Extent,
  type Point,
  type Size,
  type View,
} from './viewport';

const WHOLE_WORLD: Extent = { left: 0, top: 0, right: 1, bottom: 1 };
const ZOOM_STEP = 2;
/** How near the edge the selected place may stand before the map moves to it: its name needs room. */
const EDGE: Point = { x: SELECTED_NAME.width / 2 + 4, y: 48 };

/** What part of the world is on screen: it opens on every place, and goes from there as it is moved. */
export function useMapView({
  covers,
  places,
  selected,
  isCrowded,
  size,
}: {
  /** What the basemap covers. */
  covers: Extent | null;
  places: readonly Point[];
  /** Whom the map follows, and where they are. */
  selected: { who: string; at: Point } | undefined;
  /** Whether the selected place is lost in a group at this scale, or its name covers another. */
  isCrowded: (scale: number) => boolean;
  size: Size;
}) {
  const ofPlaces = extentOf(places);
  const opening = fitting(ofPlaces ?? covers ?? WHOLE_WORLD, size);
  const everything = extentOf([...places, ...(covers ? cornersOf(covers) : [])]) ?? WHOLE_WORLD;
  const fitted = fitting(everything, size);
  const widest = fitted.scale < opening.scale ? fitted : opening;

  const [moved, setMoved] = useState<View>();
  const view = moved ?? opening;
  const moveTo = ({ x, y, scale }: View): View => {
    const next =
      scale <= widest.scale
        ? widest
        : {
            // Never past what there is to see.
            x: Math.min(Math.max(x, everything.left), everything.right),
            y: Math.min(Math.max(y, everything.top), everything.bottom),
            scale: Math.min(scale, CLOSEST_SCALE),
          };
    setMoved(next);
    return next;
  };

  // Once chosen, a place out of sight or crowded comes to the middle, as close as parts it from the rest.
  const [followed, setFollowed] = useState<string>();
  if (selected?.who !== followed) {
    setFollowed(selected?.who);
    if (selected) {
      let { scale } = view;
      while (scale < CLOSEST_SCALE && isCrowded(scale)) scale *= ZOOM_STEP;
      if (scale > view.scale || !isWithin(size, onScreen(view, size, selected.at), EDGE)) {
        setMoved({ ...selected.at, scale: Math.min(scale, CLOSEST_SCALE) });
      }
    }
  }

  const zoomBy = (factor: number) => {
    const scale = Math.min(view.scale * factor, CLOSEST_SCALE);
    // Around the selected place while it is in sight, so that it stays there.
    const around =
      selected && isWithin(size, onScreen(view, size, selected.at)) ? selected.at : view;
    const kept = view.scale / scale;
    moveTo({
      x: around.x + (view.x - around.x) * kept,
      y: around.y + (view.y - around.y) * kept,
      scale,
    });
  };
  return {
    view,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    isClosest: view.scale >= CLOSEST_SCALE,
    isWidest: view.scale <= widest.scale,
    /** Closer than it opened. */
    isCloser: view.scale > opening.scale,
    /** Back to where it opened, on every place. */
    showAll: () => setMoved(undefined),
    /** As close as still shows all of these, and always closer than now: the view it takes. */
    zoomTo: (points: readonly Point[]): View | undefined => {
      const extent = extentOf(points);
      if (!extent) return undefined;
      const close = fitting(extent, size, CLOSEST_SCALE);
      return moveTo({ ...close, scale: Math.max(close.scale, view.scale * ZOOM_STEP) });
    },
    /** By this many pixels from where it was. */
    drag: (from: View, { x, y }: Point) =>
      moveTo({ x: from.x - x / from.scale, y: from.y - y / from.scale, scale: from.scale }),
  };
}
