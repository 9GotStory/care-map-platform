import type { AuthenticationAdapter, VerifiedIdentity } from './verified-identity';

/** Header carrying `issuer|subject` or `issuer|subject|email` in local runs and tests. Never honoured remotely (BEH-027). */
export const TEST_IDENTITY_HEADER = 'X-Test-Identity';

export function parseIdentity(value: string | null | undefined): VerifiedIdentity | undefined {
  const [issuer, subject, email, ...rest] = (value ?? '').split('|');
  if (!issuer || !subject || email === '' || rest.length > 0) return undefined;
  return email === undefined ? { issuer, subject } : { issuer, subject, email };
}

export function testAuthenticationAdapter(
  defaultIdentity: VerifiedIdentity | undefined,
  now: () => number,
): AuthenticationAdapter {
  return {
    async authenticate(request) {
      const identity = parseIdentity(request.headers.get(TEST_IDENTITY_HEADER)) ?? defaultIdentity;
      // Each test request counts as a fresh sign-in.
      return identity
        ? { identity: { ...identity, signedInAt: now() } }
        : { failure: 'unauthenticated' };
    },
  };
}
