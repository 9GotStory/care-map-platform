/**
 * The subdistrict boundaries of the Geographic Scope (#17, ADR-0031, ADR-0032):
 * stated in the deployment configuration, never in code, and self-hosted. A
 * village is checked against them; they never decide one (GLOSSARY: Dwelling).
 */

/** A position as GeoJSON orders it: longitude, then latitude, in degrees. */
export type Position = readonly [longitude: number, latitude: number];

/** GeoJSON MultiPolygon coordinates: polygons, each an outer ring then any holes. */
export type MultiPolygon = readonly (readonly (readonly Position[])[])[];

/** Each subdistrict of the Geographic Scope by its six-digit code, with its area. */
export type SubdistrictBoundaries = Readonly<Record<string, MultiPolygon>>;

/** Whether a subdistrict is of this district, as the codes themselves say. */
export const isInDistrict = (subdistrictCode: string, district: string): boolean =>
  subdistrictCode.startsWith(district);

/**
 * Reads SUBDISTRICT_BOUNDARIES: a JSON object from each subdistrict code of the
 * district to its MultiPolygon coordinates. Anything else is a problem, never a default.
 */
export function readSubdistrictBoundaries(
  value: unknown,
  district: string,
): { subdistrictBoundaries: SubdistrictBoundaries } | { problem: string } {
  const problem = (why: string) => ({ problem: `SUBDISTRICT_BOUNDARIES ${why}` });
  let parsed: unknown = value;
  if (typeof value === 'string') {
    if (value.trim() === '' || value.trim().startsWith('REPLACE_WITH_')) {
      return problem('must be set');
    }
    try {
      parsed = JSON.parse(value);
    } catch {
      return problem('is not JSON');
    }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return problem('must be set, as an object of subdistrict codes');
  }
  const entries = Object.entries(parsed);
  if (entries.length === 0) return problem('names no subdistrict');
  for (const [code, area] of entries) {
    if (!/^\d{6}$/.test(code) || !isInDistrict(code, district)) {
      return problem(`names ${code}, which is not a subdistrict of district ${district}`);
    }
    if (!isMultiPolygon(area)) {
      return problem(`holds no closed rings of longitude and latitude for ${code}`);
    }
  }
  return { subdistrictBoundaries: parsed as SubdistrictBoundaries };
}

function isPosition(value: unknown): value is Position {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [longitude, latitude] = value as unknown[];
  return (
    typeof longitude === 'number' &&
    typeof latitude === 'number' &&
    Math.abs(longitude) <= 180 &&
    Math.abs(latitude) <= 90
  );
}

/** A closed ring: at least four positions, the last the same as the first. */
function isRing(value: unknown): value is Position[] {
  if (!Array.isArray(value) || value.length < 4 || !value.every(isPosition)) return false;
  const first = value[0] as Position;
  const last = value[value.length - 1] as Position;
  return first[0] === last[0] && first[1] === last[1];
}

function isMultiPolygon(value: unknown): value is MultiPolygon {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((polygon) => Array.isArray(polygon) && polygon.length > 0 && polygon.every(isRing))
  );
}

/**
 * The subdistrict whose boundary holds this position, or none when it falls in no
 * configured boundary. A position on a shared edge may be answered by either one.
 */
export function subdistrictAt(
  boundaries: SubdistrictBoundaries,
  position: Position,
): string | undefined {
  return Object.keys(boundaries).find((code) =>
    (boundaries[code] ?? []).some(
      ([outer, ...holes]) =>
        outer !== undefined &&
        inRing(outer, position) &&
        !holes.some((hole) => inRing(hole, position)),
    ),
  );
}

/** Whether a position lies inside a closed ring, by counting the edges a ray crosses. */
function inRing(ring: readonly Position[], [x, y]: Position): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as Position;
    const [xj, yj] = ring[j] as Position;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
