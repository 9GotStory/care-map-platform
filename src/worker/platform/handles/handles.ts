/**
 * Session-bound handles (#1, ADR-0029; Product Owner 2026-12-09): what a page
 * address and an API request carry instead of a Person ID or Dwelling ID.
 *
 * A handle is the ID sealed with AES-GCM under the deployment's handle secret,
 * with a random nonce, so the same Person gets a different handle each time.
 * The session and the kind of thing are bound in as associated data: a handle
 * resolves only in the session that was given it and only as its own kind, and
 * nothing is stored, so it is gone when the session ends.
 *
 * A mark (#32) is the other way round: the same for one thing all session long, so that a
 * page can tell it is the same one across reads, and it resolves to nothing at all.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MARK_BYTES = 16;

/** The kinds of thing a handle stands for. */
export type HandleKind =
  | 'person'
  | 'dwelling'
  | 'adl-assessment'
  | 'care-network-member'
  | 'device-dependency'
  | 'contact-number'
  | 'monitoring-enrollment'
  | 'monitoring-record'
  | 'issued-equipment'
  | 'work-item'
  | 'possible-duplicates'
  | 'transfer-request';

export class Handles {
  #key: Promise<CryptoKey> | undefined;
  #markKey: Promise<CryptoKey> | undefined;

  constructor(
    private readonly secret: string,
    /** Who is signed in, and in which session; a handle is bound to exactly this. */
    private readonly session: string,
  ) {}

  /** A new opaque handle for this ID, usable only in this session. */
  async issue(kind: HandleKind, id: string): Promise<string> {
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: this.boundTo(kind) },
      await this.key(),
      encoder.encode(id),
    );
    const bytes = new Uint8Array(NONCE_BYTES + sealed.byteLength);
    bytes.set(nonce);
    bytes.set(new Uint8Array(sealed), NONCE_BYTES);
    return toBase64Url(bytes);
  }

  /** The ID behind a handle, or nothing for a handle of another session, kind or making. */
  async resolve(kind: HandleKind, handle: string): Promise<string | undefined> {
    const bytes = fromBase64Url(handle);
    if (!bytes || bytes.length <= NONCE_BYTES + TAG_BYTES) return undefined;
    try {
      const opened = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, NONCE_BYTES), additionalData: this.boundTo(kind) },
        await this.key(),
        bytes.slice(NONCE_BYTES),
      );
      return decoder.decode(opened);
    } catch {
      return undefined;
    }
  }

  /** What tells this ID from the others for as long as the session lasts; nothing takes it back to the ID. */
  async mark(kind: HandleKind, id: string): Promise<string> {
    const bound = encoder.encode(`${kind}\n${this.session}\n${id}`);
    const signature = await crypto.subtle.sign('HMAC', await this.markKey(), bound);
    return toBase64Url(new Uint8Array(signature, 0, MARK_BYTES));
  }

  private boundTo(kind: HandleKind): Uint8Array<ArrayBuffer> {
    return Uint8Array.from(encoder.encode(`${kind}\n${this.session}`));
  }

  private key(): Promise<CryptoKey> {
    this.#key ??= crypto.subtle
      .digest('SHA-256', encoder.encode(this.secret))
      .then((digest) =>
        crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']),
      );
    return this.#key;
  }

  /** Apart from the key handles are sealed with: one key never does two jobs. */
  private markKey(): Promise<CryptoKey> {
    this.#markKey ??= crypto.subtle.importKey(
      'raw',
      encoder.encode(`mark\n${this.secret}`),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    return this.#markKey;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]{1,512}$/.test(text)) return undefined;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}
