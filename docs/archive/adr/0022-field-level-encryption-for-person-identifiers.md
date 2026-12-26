---
status: accepted
---

# Person Identifiers are encrypted field by field, searched by blind index, and revealed only on purpose

**Amended by ADR-0044 (2026-12-25):** the unique constraint cannot cover a national ID that the source states twice. The text below records the original decision.

The legacy system stores the national ID as plain text, sends it with every list row and writes it into the audit log. The ThaiPHC Portal stores it as plain text with an index on it. The starter template's documentation suggests exporting the production database to `backup.sql` inside the repository. ADR-0006 requires a national ID to be unique and used for exact matching on import, so it must be searchable by equality. In V1, as a mandatory security baseline, every `Person Identifier` is encrypted at field level before it is stored in D1, using AES-256-GCM, and is found and de-duplicated through a blind index computed with HMAC-SHA-256. We chose the national ID for field-level encryption because it does the most harm if leaked and is never needed for filtering or mapping, so encrypting it costs no capability.

**Limit that must be stated plainly to the legal reviewer.** This protects against leaks from dumps, backups, exports and direct database access. It does **not** make the data inaccessible to Cloudflare: the keys are Worker secrets, which Cloudflare holds. Worker secrets are not customer-controlled external key management. Field-level encryption is never, by itself, evidence that Cloudflare cannot access the data or that cross-border transfer requirements are met, and it does not make data anonymous. `Legal and Privacy Approval` (ADR-0010, ADR-0012) remains a mandatory gate.

## Considered Options

- **Plain text protected only by access control, as the Portal does:** Rejected because any dump, backup or export then contains every national ID.
- **An unkeyed SHA-256 hash for lookup:** Rejected; the space of 13-digit IDs is small enough to reverse without a secret key.
- **Field-level encryption of names, addresses, coordinates and health data too:** Deferred. Those fields are needed for querying; whether to extend encryption is decided by the DPIA and a threat model.

## Consequences

Encryption and storage

- A nonce is never reused under the same key. No cryptographic algorithm is invented here.
- Each identifier type and issuer has a canonical format, applied before the blind index is computed.
- A database unique constraint on the blind index prevents duplicates and races.
- The cryptographic service sits behind a port and adapter (ADR-0012).

Key management

- The encryption key and the blind-index key are separate, and keys are strictly separate between development, staging and production.
- A key version is stored with the data. Rotation must not break search, duplicate checking or import while it is under way.
- Procedures exist for key recovery, backup, revocation and response to compromise. Recovery copies are held securely and apart from database backups.
- Keys are never kept in git, D1, source code, logs or CI artifacts.
- If a key is missing, wrong or unreachable, the system fails closed. It never falls back to storing plain text.

Access

- Lists, maps and dashboards carry no `Person Identifier`. A detail view shows a `Masked Identifier` by default.
- `Identifier Reveal` and `Identifier Search` are permissions separate from viewing a person. A reveal needs a stated reason and a server-side audit entry. Search is exact match only, rate limited and within the user's authorization scope.
- An identifier is never sent in a URL query string or kept in persistent browser storage. A reveal response is not cached and the full value is not left on screen longer than needed.
- The audit log holds neither the plain identifier nor its blind index.

Export and backup

- A `Handoff Export` has no `Person Identifier` by default. Exporting full identifiers needs its own purpose, legal basis, permission and approval.
- Database backups hold identifiers only in encrypted form, and the whole backup is still protected because it contains names, addresses, coordinates and other health data.
- No production backup is stored inside the repository, contrary to the template's example.

Synthetic data and verification

- A random 13-digit number that passes the check digit is not automatically safe synthetic data; it may belong to a real person. A synthetic identifier namespace, or a set of test identifiers confirmed to be suitable, is used.
- Test-only validation rules cannot be enabled in production.
- Automated tests cover encryption, tampering detection, exact-match search, duplicate prevention, key rotation, key recovery, unauthorised reveal and plain-text leakage.
