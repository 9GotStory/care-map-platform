/** The header every Care Map client request carries; a cross-site form or image cannot set it. */
export const CARE_MAP_REQUEST_HEADER = 'X-Care-Map-Request';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * A request through a `workers.dev` or preview address has not passed the
 * district's access policy (ADR-0020, BEH-026).
 */
export function bypassesAccessPolicy(url: URL): boolean {
  return url.hostname === 'workers.dev' || url.hostname.endsWith('.workers.dev');
}

/**
 * State-changing requests must come from Care Map's own origin and carry the
 * Care Map request header (ADR-0020, BEH-028).
 */
export function failsCsrfCheck(request: Request, url: URL): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  return (
    request.headers.get('Origin') !== url.origin ||
    request.headers.get(CARE_MAP_REQUEST_HEADER) !== '1'
  );
}
