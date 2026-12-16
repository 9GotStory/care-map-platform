/**
 * The Persons someone was shown before confirming, as an opaque token: a digest of their
 * Person IDs. What was confirmed for one set of people is never saved for another, even
 * of the same size, and no Person ID reaches the browser.
 */
export async function seenToken(personIds: readonly string[]): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode([...personIds].sort().join('\n')),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
