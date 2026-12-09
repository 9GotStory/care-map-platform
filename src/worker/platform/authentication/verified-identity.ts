/** Who the identity provider says the caller is. Not tied to Cloudflare (ADR-0020). */
export interface VerifiedIdentity {
  issuer: string;
  subject: string;
}

export type AuthenticationResult =
  { identity: VerifiedIdentity } | { failure: 'unauthenticated' | 'session-expired' };

export interface AuthenticationAdapter {
  authenticate(request: Request): Promise<AuthenticationResult>;
}
