import type { VerifiedIdentity } from '../authentication/verified-identity';

// No 0/O or 1/I, so the reference can be read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * A short code the not-approved page shows, which a System Administrator enters
 * to link this identity to a User Account. Derived, not stored; an email never links.
 */
export async function signInReference(
  identity: Pick<VerifiedIdentity, 'issuer' | 'subject'>,
): Promise<string> {
  const data = new TextEncoder().encode(`${identity.issuer}\n${identity.subject}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const chars = Array.from(digest.slice(0, 8), (byte) => ALPHABET[byte % ALPHABET.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}
