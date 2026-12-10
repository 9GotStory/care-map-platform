---
status: superseded
---

# Guarded grants need a second System Administrator

**Superseded by ADR-0041 (2026-12-10):** the office has one System Administrator, so grants take effect at once and there is no Grant Request. The text below records the original decision.

ADR-0009 says a System Administrator cannot give themselves access to health data without approval. ADR-0029 makes reading the Audit Log a separate permission that does not come with administering. In the first build (9GotStory/care-map#8) one System Administrator could still make anyone else a System Administrator or an `Audit Viewer` alone. Two administrators acting together could then reach whatever the other could grant, and one could read the record of what they had done. The review of #6 to #8 raised this, and on 2026-12-09 the Product Owner decided that these grants need a second person. On 2026-12-10 the Product Owner settled the details below.

## Decision

- **Guarded grants** are the `system_administrator` role and the `audit_viewer` permission set.
- **A Grant Request.** Any of these becomes a `Grant Request` and changes nothing yet:
  - a change of access that gives an account a guarded grant it does not hold;
  - reactivating a suspended account that holds a guarded grant;
  - linking a further sign-in to an account that holds a guarded grant.

  Each of these would put a guarded grant in someone's hands, so none of them can get around the rule.
- **Another System Administrator decides.**
  - Any System Administrator other than the one who asked may approve. Approval makes the change, closes the request and writes its audit entry in one atomic batch (ADR-0029).
  - The one who asked can never approve; the server refuses it (`SECOND_APPROVER_REQUIRED`).
  - Any System Administrator, the one who asked included, may reject. A rejection changes nothing.
  - Nobody decides a request about their own account.
  - A decision names the request it decides. A request withdrawn and replaced while the page was open is not decided in its place.
  - The page shows what the request would do. A request to link a sign-in shows that sign-in's reference and the email it was checked against.
- **A decision is final.** The database refuses to decide a request twice, and aborts the whole batch that tries. So when an approval and a rejection race, only one takes effect. The other is told the request is already decided (`REQUEST_DECIDED`).
- **A request that has gone stale cannot be approved** (`REQUEST_STALE`). It is stale when any of these has happened since it was made:
  - the account's status, roles, permission sets or linked sign-ins have changed (a status update that changes nothing does not count);
  - the one who asked is no longer an approved System Administrator;
  - the sign-in it would link has been linked elsewhere.

  It can only be rejected, and then asked again. Every change to an account moves its version on, through database triggers. The approving batch itself checks the version and the requester's standing, so nothing can land between the check and the change.
- **The account is not frozen.** While a request waits, changes that give no guarded grant take effect at once, the removal of a guarded grant included (ADR-0020). Suspension is always possible. Such a change makes the waiting request stale. An account has one waiting request at a time (`REQUEST_PENDING`), and the database holds to this when two requests race.
- **Creating an account** with a guarded grant is refused (`GRANT_NEEDS_APPROVAL`). The account is created first, and the grant is then requested.
- **The first System Administrators** are set by the Operator outside the application: a seed applied under the Operator's approval (ADR-0034). The application never waives the rule, not even when only one System Administrator exists.
- The Audit Log records the request, the approval and the rejection, each with its actor and reason.

## Considered Options

- **Grant on creation, with the guarded part waiting:** Not chosen. One path for every guarded grant is simpler to audit.
- **Let a lone System Administrator approve their own request:** Not chosen. It would leave a hole in the rule exactly where it matters most.
- **Reactivation, or linking a sign-in, without approval:** Not chosen. Either would hand a guarded grant to someone without a second person.
- **Freeze the account while a request waits:** Not chosen. It would hold up removing a grant, which must take effect at once.
- **Refuse in-app linking to such accounts, leaving it to the Operator:** Not chosen. A System Administrator's new phone would then need the Operator.

## Consequences

- A district needs at least two System Administrators to give or restore a guarded grant. Before then, the Operator sets the first ones up.
- Requests do not expire. A waiting request stays until someone decides it.
- A request to link a sign-in keeps a copy of that sign-in only while it waits. Deciding it drops the copy, as ADR-0037 asks for unapproved sign-ins. Because requests do not expire, a request nobody decides keeps that copy beyond seven days.
- The account list marks an account whose request waits. Its page shows what was asked, by whom, when and why.
- Rule BEH-070 covers this decision.
