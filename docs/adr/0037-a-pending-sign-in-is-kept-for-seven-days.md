---
status: accepted
---

# A Pending Sign-in is kept for seven days

Under ADR-0020 someone who passes Cloudflare Access without an approved `User Account` is refused, and the page shows their `Sign-in Reference`. A System Administrator creates or links the account by that reference, cross-checked against the email the person gives (9GotStory/care-map#8). To make that binding possible, the platform keeps a `Pending Sign-in`: the identity provider's issuer and subject, the email it sent, and when the person last signed in. That is staff personal data, held about someone the platform has not yet accepted. The first build kept it for 30 days. The review of #6 to #8 found the period had been chosen without a decision, and on 2026-12-09 the Product Owner set it at seven days.

## Decision

- A `Pending Sign-in` binds only while its last sign-in is at most **seven days** old. A reference older than that is refused as not found (`REFERENCE_NOT_FOUND`), and the screen says the reference lasts seven days.
- The clock starts at the person's **last sign-in**. Signing in again restarts it. The reference is derived from the identity and does not change, so a lapsed reference works again after one more sign-in.
- Pending Sign-ins older than seven days are deleted the next time anyone without an account signs in. No scheduled job is needed for this.
- This sets the period for this one data category only, as ADR-0011 requires. It does not settle OI-12 for any other category.

## Considered Options

- **Keep 30 days:** Not chosen. Binding is done while the person is on the phone to the office, or within days of it, so a month of staff data buys nothing. A lapse costs one more sign-in.
- **Keep it only for the day:** Not chosen. A sign-in on a Friday or before a public holiday would lapse before the office could act on it.

## Consequences

- A System Administrator who is told a reference more than a week later asks the person to sign in again first. The refusal message says so.
- `PENDING_SIGN_IN_DAYS` in the Worker is the single place the period is set, and the account-management integration tests cover the seventh day and the moment after it.
