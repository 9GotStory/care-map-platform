/**
 * Where things stand on a map, with nothing of what they are. Positions are taken to the
 * world of Web Mercator, one unit wide, which every basemap provider also draws in.
 */

export interface Position {
  latitude: number;
  longitude: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** A part of the world. */
export interface Extent {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What is on screen: the middle of it, and how many pixels the whole world would be wide. */
export interface View extends Point {
  scale: number;
}

/** About 4 pixels a metre: two Dwellings nearer than this are at one position. */
export const CLOSEST_SCALE = 1.5e8;
/** A map that opens on one Dwelling still shows the few kilometres around it. */
const OPENING_SCALE = 3e6;
const PADDING = 56;

export function worldOf({ latitude, longitude }: Position): Point {
  const sine = Math.sin((latitude * Math.PI) / 180);
  return {
    x: (longitude + 180) / 360,
    y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI),
  };
}

/** The smallest part of the world that holds all of these; null when there are none. */
export function extentOf(points: readonly Point[]): Extent | null {
  if (points.length === 0) return null;
  const extent = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const { x, y } of points) {
    extent.left = Math.min(extent.left, x);
    extent.top = Math.min(extent.top, y);
    extent.right = Math.max(extent.right, x);
    extent.bottom = Math.max(extent.bottom, y);
  }
  return extent;
}

export const cornersOf = ({ left, top, right, bottom }: Extent): Point[] => [
  { x: left, y: top },
  { x: right, y: bottom },
];

/** The view that shows all of it with room at the edges, and no closer than `closest`. */
export function fitting(
  { left, top, right, bottom }: Extent,
  { width, height }: Size,
  closest = OPENING_SCALE,
): View {
  const room = (length: number) => Math.max(length - 2 * PADDING, 1);
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    // Of no width or no height, it fits at any scale.
    scale: Math.min(room(width) / (right - left), room(height) / (bottom - top), closest),
  };
}

export const onScreen = (view: View, { width, height }: Size, { x, y }: Point): Point => ({
  x: (x - view.x) * view.scale + width / 2,
  y: (y - view.y) * view.scale + height / 2,
});

export const isWithin = (
  { width, height }: Size,
  { x, y }: Point,
  margin: Point = { x: 0, y: 0 },
) => x >= margin.x && x <= width - margin.x && y >= margin.y && y <= height - margin.y;
