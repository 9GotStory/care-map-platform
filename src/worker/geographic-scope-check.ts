import { subdistrictCodesHeld } from './modules/registry/public-contract';
import type { GeographicScope } from './platform/configuration';
import { isInDistrict } from './platform/geography/subdistrict-boundaries';

/**
 * What is wrong with the Geographic Scope against the data the deployment holds, or nothing
 * (ADR-0043, BEH-058): one deployment serves one district for the life of its data, so a
 * subdistrict of another means it is misconfigured. Wired here in the composition root, whatever
 * the registry's Module Activation Status, since the data is held all the same.
 */
export async function geographicScopeProblem(
  db: D1Database,
  { district }: GeographicScope,
): Promise<string | undefined> {
  const outside = (await subdistrictCodesHeld(db)).filter((code) => !isInDistrict(code, district));
  if (outside.length === 0) return undefined;
  return `GEOGRAPHIC_SCOPE_DISTRICT is ${district}, but registry master data holds subdistricts of other districts: ${outside.join(', ')}`;
}

/**
 * The same check for the requests of one isolate: once the scope fits, master data is not asked
 * again, since the scope is fixed for the isolate and the application adds no subdistrict outside
 * it. A mismatch is never remembered, so every refused request is checked, and logged, afresh.
 */
export function geographicScopeCheck(): typeof geographicScopeProblem {
  const fitting = new Set<string>();
  return async (db, scope) => {
    if (fitting.has(scope.district)) return undefined;
    const problem = await geographicScopeProblem(db, scope);
    if (problem === undefined) fitting.add(scope.district);
    return problem;
  };
}
