---
status: accepted
---

# A Pending Sign-in is kept for seven days, then deleted without review

**Amends ADR-0011** for one data category: it sets a retention number before `Legal and Privacy Approval`, and it disposes of that data without a person approving each disposal.

Under ADR-0020 someone who passes Cloudflare Access without an approved `User Account` is refused, and the page shows their `Sign-in Reference`. A System Administrator creates or links the account by that reference, cross-checked against the email the person gives (9GotStory/care-map#8). To make that binding possible, the platform keeps a `Pending Sign-in`: the identity provider's issuer and subject, the email it sent, and when the person last signed in. That is staff personal data, held about someone the platform has not yet accepted. It holds no `Person` data.

The first build kept it for 30 days and deleted it automatically. The review of #6 to #8 found the period had been chosen without a decision, and that automatic deletion went against ADR-0011. On 2026-12-09 the Product Owner set the period at seven days, and on 2026-12-10 decided that the automatic deletion stands as an exception to ADR-0011.

## Decision

The `Data Retention Policy` for Pending Sign-ins, version 1:

- **Retention Trigger:** the person's last sign-in. Each sign-in without an account restarts it. The reference is derived from the identity and does not change, so a lapsed reference works again after one more sign-in.
- **Period:** seven days. After it, the Pending Sign-in no longer binds, and the reference is refused as not found (`REFERENCE_NOT_FOUND`). The System Administrator's refusal message names the period.
- **Disposition:** `Permanent Deletion`, automatic and without review. It also happens at once when the sign-in is bound to an account.
- **Owner:** the Product Owner, on behalf of สสอ.สอง.

Under ADR-0035 the Product Owner decides this in place of the Legal/PDPA officer. This records one number for OI-12. Every other category still follows ADR-0011 in full.

## Why this exception

- The data is transient staff sign-in data, not health or registry data, and it exists only for a binding that happens within days.
- Nothing depends on it once it lapses: no statistics, no audit, no history. The Audit Log records each binding on its own.
- Approving each deletion would make a person review sign-ins they cannot act on. That would keep the data longer, against data minimisation.

## Considered Options

- **Keep 30 days:** Not chosen. Binding happens while the person is on the phone to the office, or within days of it, so a month of staff data buys nothing. A lapse costs one more sign-in.
- **Keep it only for the day:** Not chosen. A sign-in on a Friday or before a public holiday would lapse before the office could act on it.
- **Follow ADR-0011's reviewed disposition:** Not chosen. Lapsed rows would build up until that process is built, for no purpose.

## Consequences

- A System Administrator who is given a reference more than a week old asks the person to sign in again first. The refusal message says so.
- The period is set once, in `src/shared/schemas/accounts.ts`. The Worker and the refusal message both read it there. The account-management integration tests pin the seventh day and the moment after it.
- **Known gap:** lapsed rows are deleted the next time anyone without an account signs in. No scheduled job runs, so until then a lapsed row stays in D1, although it can no longer bind. A scheduled deletion is a follow-up.
- Migration `0003` still has a comment saying 30 days. An applied migration is not edited, so this ADR governs.
