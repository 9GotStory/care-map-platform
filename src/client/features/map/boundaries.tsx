import { onScreen, type Point, type Size, type View } from './viewport';

/** One subdistrict, in the world the map draws in. */
export interface Outline {
  code: string;
  name: string | null;
  rings: Point[][];
}

/** The outlines and names of the subdistricts: nothing here can be pressed (Spec #2 story 64). */
export function Boundaries({
  outlines,
  view,
  size,
}: {
  outlines: readonly Outline[];
  view: View;
  size: Size;
}) {
  const drawn = outlines.map(({ code, name, rings }) => ({
    code,
    name,
    rings: rings.map((ring) => ring.map((point) => onScreen(view, size, point))),
  }));
  return (
    <svg aria-hidden="true" width={size.width} height={size.height} className="absolute inset-0">
      {drawn.map(({ code, rings }) => (
        <path
          key={code}
          d={rings.map((ring) => `M${ring.map(({ x, y }) => `${x} ${y}`).join('L')}Z`).join('')}
          fillRule="evenodd"
          className="fill-card stroke-map-boundary"
        />
      ))}
      {drawn.map(({ code, name, rings }) => {
        const at = name === null ? undefined : labelPoint(rings, size, widthOf(`ต.${name}`));
        return (
          at && (
            <text
              key={code}
              x={at.x}
              y={at.y}
              textAnchor="middle"
              className="fill-mute text-label font-semibold"
            >
              ต.{name}
            </text>
          )
        );
      })}
    </svg>
  );
}

const LINES = 9;
/** The room a name takes: its letters, without the marks above and below them. */
const widthOf = (name: string) => name.replace(/\p{M}/gu, '').length * 8 + 8;

/**
 * Where a subdistrict's name goes: the middle of its widest stretch on screen, so that it is
 * never written over a neighbour. Nowhere when none is wide enough for it.
 */
function labelPoint(
  rings: readonly Point[][],
  { width, height }: Size,
  room: number,
): Point | undefined {
  let widest: { at: Point; length: number } | undefined;
  for (let line = 1; line <= LINES; line += 1) {
    const y = (height * line) / (LINES + 1);
    const crossings = rings
      .flatMap((ring) =>
        ring.flatMap((from, index) => {
          const to = ring[(index + 1) % ring.length]!;
          if (from.y > y === to.y > y) return [];
          return [from.x + ((y - from.y) / (to.y - from.y)) * (to.x - from.x)];
        }),
      )
      .sort((a, b) => a - b);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const left = Math.max(crossings[index]!, 0);
      const right = Math.min(crossings[index + 1]!, width);
      const length = right - left;
      if (length >= room && length > (widest?.length ?? 0)) {
        widest = { at: { x: (left + right) / 2, y }, length };
      }
    }
  }
  return widest?.at;
}
