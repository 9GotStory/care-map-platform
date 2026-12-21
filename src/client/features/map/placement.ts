import { CLOSEST_SCALE, type Point, type Size } from './viewport';

/** A place with a pin of this size, in the world. */
export interface Placed {
  key: string;
  at: Point;
  room: Size;
}

/** What is drawn at one spot: one place's pin, or how many places are too close to tell apart. */
export type Marker<P extends Placed> =
  | { kind: 'pin'; place: P; at: Point; /** In pixels from there. */ aside: Point }
  | { kind: 'group'; places: P[]; at: Point };

/** The room the name under the selected pin takes, at the most: `SelectedName` is drawn no larger. */
export const SELECTED_NAME: Size = { width: 176, height: 32 };

/** The least room a marker takes, so that a group's own fits where its first pin stood. */
const LEAST: Size = { width: 72, height: 44 };

const roomOf = ({ room }: Placed): Size => ({
  width: Math.max(room.width, LEAST.width),
  height: Math.max(room.height, LEAST.height),
});

/**
 * Pins that would cover each other stand together as one group, at the first of them. As close
 * as the map goes, a group can be parted no further by zooming, so its pins are set side by side.
 */
export function markersOf<P extends Placed>(places: readonly P[], scale: number): Marker<P>[] {
  const closest = scale >= CLOSEST_SCALE;
  const clusters: P[][] = [];
  for (const place of places) {
    const room = roomOf(place);
    const cluster = clusters.find(([first]) => {
      const other = roomOf(first!);
      return (
        Math.abs(first!.at.x - place.at.x) * scale < (room.width + other.width) / 2 &&
        Math.abs(first!.at.y - place.at.y) * scale < (room.height + other.height) / 2
      );
    });
    if (cluster) cluster.push(place);
    else clusters.push([place]);
  }
  return clusters.flatMap((cluster): Marker<P>[] => {
    const at = cluster[0]!.at;
    if (cluster.length > 1 && !closest) return [{ kind: 'group', places: cluster, at }];
    const columns = Math.ceil(Math.sqrt(cluster.length));
    const rows = Math.ceil(cluster.length / columns);
    const width = Math.max(...cluster.map((place) => roomOf(place).width));
    const height = Math.max(...cluster.map((place) => roomOf(place).height));
    return cluster.map((place, index) => ({
      kind: 'pin',
      place,
      at,
      aside: {
        x: ((index % columns) - (columns - 1) / 2) * width,
        y: (Math.floor(index / columns) - (rows - 1) / 2) * height,
      },
    }));
  });
}
