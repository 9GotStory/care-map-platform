import type { VerifiedIdentity } from '../authentication/verified-identity';

/** A Pending Sign-in binds for this many days from its last sign-in (ADR-0037). */
export const PENDING_SIGN_IN_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;

/** Keeps a sign-in that has no User Account, so a System Administrator can bind it by its reference. */
export async function rememberPendingSignIn(
  db: D1Database,
  identity: VerifiedIdentity,
  reference: string,
  now: number,
): Promise<void> {
  await db.batch([
    db
      .prepare('DELETE FROM platform_pending_sign_in WHERE last_seen_at < ?')
      .bind(new Date(now - PENDING_SIGN_IN_DAYS * DAY).toISOString()),
    db
      .prepare(
        `INSERT INTO platform_pending_sign_in (issuer, subject, sign_in_reference, email, last_seen_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (issuer, subject) DO UPDATE
           SET email = excluded.email, last_seen_at = excluded.last_seen_at`,
      )
      .bind(
        identity.issuer,
        identity.subject,
        reference,
        identity.email ?? null,
        new Date(now).toISOString(),
      ),
  ]);
}

export interface PendingSignIn {
  issuer: string;
  subject: string;
  email: string | null;
}

export type PendingLookup =
  | { pending: PendingSignIn }
  | {
      problem:
        | 'REFERENCE_NOT_FOUND'
        | 'REFERENCE_AMBIGUOUS'
        | 'IDENTITY_ALREADY_BOUND'
        | 'EMAIL_NOT_AVAILABLE'
        | 'EMAIL_MISMATCH';
    };

/**
 * Finds the recent sign-in behind a reference and cross-checks the email the
 * System Administrator was given. An email match alone never binds: the reference
 * must match first.
 */
export async function findPendingSignIn(
  db: D1Database,
  reference: string,
  email: string,
  now: number,
): Promise<PendingLookup> {
  const { results } = await db
    .prepare(
      `SELECT p.issuer, p.subject, p.email,
              EXISTS (SELECT 1 FROM platform_external_identity i
                       WHERE i.issuer = p.issuer AND i.subject = p.subject) AS bound
         FROM platform_pending_sign_in p
        WHERE p.sign_in_reference = ? AND p.last_seen_at >= ?`,
    )
    .bind(reference, new Date(now - PENDING_SIGN_IN_DAYS * DAY).toISOString())
    .all<PendingSignIn & { bound: number }>();
  if (results.length === 0) return { problem: 'REFERENCE_NOT_FOUND' };
  if (results.length > 1) return { problem: 'REFERENCE_AMBIGUOUS' };
  const [found] = results as [PendingSignIn & { bound: number }];
  if (found.bound) return { problem: 'IDENTITY_ALREADY_BOUND' };
  // Without the provider's email there is nothing to cross-check, so nothing binds.
  if (found.email === null) return { problem: 'EMAIL_NOT_AVAILABLE' };
  if (found.email.toLowerCase() !== email.trim().toLowerCase()) {
    return { problem: 'EMAIL_MISMATCH' };
  }
  return { pending: { issuer: found.issuer, subject: found.subject, email: found.email } };
}
