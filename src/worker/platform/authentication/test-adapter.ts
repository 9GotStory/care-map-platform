import type { AuthenticationAdapter, VerifiedIdentity } from './verified-identity';

/** Header carrying `issuer|subject` in local runs and tests. Never honoured remotely (BEH-027). */
export const TEST_IDENTITY_HEADER = 'X-Test-Identity';

export function parseIdentity(value: string | null | undefined): VerifiedIdentity | undefined {
  const [issuer, subject, ...rest] = (value ?? '').split('|');
  if (!issuer || !subject || rest.length > 0) return undefined;
  return { issuer, subject };
}

export function testAuthenticationAdapter(
  defaultIdentity?: VerifiedIdentity,
): AuthenticationAdapter {
  return {
    async authenticate(request) {
      const identity = parseIdentity(request.headers.get(TEST_IDENTITY_HEADER)) ?? defaultIdentity;
      return identity ? { identity } : { failure: 'unauthenticated' };
    },
  };
}
