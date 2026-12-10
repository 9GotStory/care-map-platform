---
status: accepted
---

# Guarded grants need a second System Administrator

ADR-0009 says a System Administrator cannot give themselves access to health data without approval. ADR-0029 makes reading the Audit Log a separate permission that does not come with administering. In the first build (9GotStory/care-map#8) one System Administrator could still make anyone else a System Administrator or an `Audit Viewer` alone. Two administrators acting together could then reach whatever the other could grant, and one could read the record of what they had done. The review of #6 to #8 raised this, and on 2026-12-09 the Product Owner decided that these grants need a second person. On 2026-12-10 the Product Owner settled the details below.

## Decision

- **The guarded grants** are the `system_administrator` role and the `audit_viewer` permission set.
- **A Grant Request.** A change that gives an account a guarded grant it does not hold becomes a `Grant Request`, and changes nothing yet. So does reactivating a suspended account that holds a guarded grant, so that suspending and reactivating cannot get around the rule.
- **Another System Administrator decides.**
  - Any System Administrator other than the one who asked may approve. Approval makes the change, closes the request and writes its audit entry in one atomic batch (ADR-0029).
  - The one who asked can never approve; the server refuses it (`SECOND_APPROVER_REQUIRED`).
  - Any System Administrator, the one who asked included, may reject. A rejection changes nothing.
  - Nobody decides a request about their own account.
- **One request at a time.** While a request waits, the account's access cannot be changed, and it cannot be reactivated (`REQUEST_PENDING`). Suspension stays possible at any time.
- **Creating an account** with a guarded grant is refused (`GRANT_NEEDS_APPROVAL`). The account is created first, and the grant is then requested.
- **Taking a guarded grant away** needs no second person, and takes effect on the next request (ADR-0020).
- **The first System Administrators** are set by the Operator outside the application: a seed applied under the Operator's approval (ADR-0034). The application never waives the rule, not even when only one System Administrator exists.
- The Audit Log records the request, the approval and the rejection, each with its actor and reason.

## Considered Options

- **Grant on creation, with the guarded part waiting:** Not chosen. One path for every guarded grant is simpler to audit.
- **Let a lone System Administrator approve their own request:** Not chosen. It would leave a hole in the rule exactly where it matters most.
- **Reactivation without approval:** Not chosen. Suspend, then reactivate, would restore a grant without a second person.

## Consequences

- A district needs at least two System Administrators to give or restore a guarded grant. Before then, the Operator sets the first ones up.
- Requests do not expire. A waiting request stays until someone decides it.
- The account list marks an account whose request waits, and its page shows what was asked, by whom, when and why.
