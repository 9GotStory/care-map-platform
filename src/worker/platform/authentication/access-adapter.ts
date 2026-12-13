import type { AuthenticationAdapter, AuthenticationResult } from './verified-identity';

/** The header Cloudflare Access adds to every request it lets through. */
export const ACCESS_TOKEN_HEADER = 'Cf-Access-Jwt-Assertion';

/** Supplies the team's current signing keys (Access publishes them at /cdn-cgi/access/certs). */
export type AccessKeySource = (teamDomain: string) => Promise<JsonWebKey[]>;

export interface AccessAdapterOptions {
  teamDomain: string;
  audience: string;
  keys: AccessKeySource;
  now: () => number;
}

interface Claims {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  exp?: unknown;
  nbf?: unknown;
  iat?: unknown;
  email?: unknown;
}

const UNAUTHENTICATED: AuthenticationResult = { failure: 'unauthenticated' };

/**
 * Verifies the Access token's signature, issuer, audience and expiry on every
 * request, failing closed (ADR-0020, BEH-024). It yields only a Verified Identity.
 */
export function accessAuthenticationAdapter(options: AccessAdapterOptions): AuthenticationAdapter {
  const issuer = `https://${options.teamDomain}`;
  return {
    async authenticate(request) {
      const token = request.headers.get(ACCESS_TOKEN_HEADER);
      if (!token) return UNAUTHENTICATED;
      try {
        const parts = token.split('.');
        if (parts.length !== 3) return UNAUTHENTICATED;
        const [encodedHeader, encodedClaims, encodedSignature] = parts as [string, string, string];
        const header = decodeJson(encodedHeader) as { alg?: unknown; kid?: unknown };
        if (header.alg !== 'RS256' || typeof header.kid !== 'string') return UNAUTHENTICATED;

        const jwk = (await options.keys(options.teamDomain)).find(
          (candidate) => (candidate as { kid?: string }).kid === header.kid,
        );
        if (!jwk) return UNAUTHENTICATED;
        const key = await crypto.subtle.importKey(
          'jwk',
          jwk,
          { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
          false,
          ['verify'],
        );
        const valid = await crypto.subtle.verify(
          'RSASSA-PKCS1-v1_5',
          key,
          decodeBase64url(encodedSignature),
          new TextEncoder().encode(`${encodedHeader}.${encodedClaims}`),
        );
        if (!valid) return UNAUTHENTICATED;

        const claims = decodeJson(encodedClaims) as Claims;
        if (claims.iss !== issuer) return UNAUTHENTICATED;
        const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
        if (!audiences.includes(options.audience)) return UNAUTHENTICATED;
        if (typeof claims.sub !== 'string' || claims.sub === '') return UNAUTHENTICATED;
        if (typeof claims.exp !== 'number') return UNAUTHENTICATED;
        const nowSeconds = options.now() / 1000;
        if (typeof claims.nbf === 'number' && claims.nbf > nowSeconds) return UNAUTHENTICATED;
        if (claims.exp <= nowSeconds) return { failure: 'session-expired' };

        return {
          identity: {
            issuer,
            subject: claims.sub,
            ...(typeof claims.email === 'string' && claims.email !== ''
              ? { email: claims.email }
              : {}),
            // A sign-in keeps its issue time for as long as it lasts: that is its session.
            ...(typeof claims.iat === 'number'
              ? { signedInAt: claims.iat * 1000, sessionId: `iat:${claims.iat}` }
              : {}),
          },
        };
      } catch {
        return UNAUTHENTICATED;
      }
    },
  };
}

/** Fetches the team's signing keys from Cloudflare Access. */
export const fetchAccessKeys: AccessKeySource = async (teamDomain) => {
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Access certificates returned ${response.status}`);
  const body = (await response.json()) as { keys?: JsonWebKey[] };
  if (!Array.isArray(body.keys)) throw new Error('Access certificates hold no keys');
  return body.keys;
};

function decodeBase64url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJson(value: string): unknown {
  return JSON.parse(new TextDecoder().decode(decodeBase64url(value)));
}
