/** Who the identity provider says the caller is. Not tied to Cloudflare (ADR-0020). */
export interface VerifiedIdentity {
  issuer: string;
  subject: string;
  /** The provider's email, used only to cross-check a binding; it never binds on its own. */
  email?: string;
  /** When the provider signed the person in, in milliseconds since the epoch. */
  signedInAt?: number;
}

export type AuthenticationResult =
  { identity: VerifiedIdentity } | { failure: 'unauthenticated' | 'session-expired' };

export interface AuthenticationAdapter {
  authenticate(request: Request): Promise<AuthenticationResult>;
}
