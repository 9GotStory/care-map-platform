---
status: accepted
---

# One System Administrator grants alone, their own account included

ADR-0038 made the `System Administrator` role and the `Audit Viewer` permission set "guarded grants" that wait for a second System Administrator, and it never waived the rule, "not even when only one System Administrator exists". ADR-0009 and ADR-0020 also kept a System Administrator from raising their own privileges, and the first build refused any change to one's own account (`SELF_CHANGE_REFUSED`). On 2026-12-10, in triage of 9GotStory/care-map#73, the Product Owner stated that สำนักงานสาธารณสุขอำเภอสอง has one person in this role who does all of it. With these rules, that person could never complete a guarded grant in the application, nor give their own account the `module_activation_approver` permission set (#10). The Product Owner accepted the risk of a stolen account: every sign-in already passes Cloudflare Access (ADR-0020).

## Decision

- **Grants take effect at once.** A change of access, a reactivation or the linking of a sign-in applies when the System Administrator saves it, the `System Administrator` role and the `Audit Viewer` permission set included. Like every change, it is recorded in the Audit Log with its actor and reason (ADR-0029). There is no `Grant Request`.
- **A System Administrator may change their own account.** This includes roles that reach health data, the `Audit Viewer` permission set and the `module_activation_approver` permission set. The change is recorded in the Audit Log like any other.
- **`module_activation_approver` is granted from account management** by a System Administrator, like any other permission set. Activation keeps one approver: a second one is not required (#73).
- **The last System Administrator cannot be lost.** A change is refused (`LAST_SYSTEM_ADMINISTRATOR`, 409, audited) when it would leave no approved account holding the `System Administrator` role. This covers removing the role, suspending the account and closing it.
- **Revisit when there are two.** When the office has two or more System Administrators, the Product Owner reconsiders requiring a second person for guarded grants.

## What this replaces

- **ADR-0038** is superseded. Its Grant Request routes and screen are removed. The `platform_grant_request` table is kept and dropped by a later migration (expand and contract).
- **ADR-0009** is amended. "A System Administrator has no access to health data by default" still holds. The clause "and cannot grant it to themselves without approval" no longer does.
- **ADR-0020** is amended. "An administrator cannot raise their own privileges at will" no longer holds. Every change to one's own privileges is recorded in the Audit Log.
- **ADR-0029** stands. The `Audit Viewer` permission set is still separate from the `System Administrator` role: it does not come with the role and must be granted, even if only by the same person.

## Considered Options

- **Keep the second approver and grant through the Operator's seed:** Not chosen. It works, but it leaves the only System Administrator unable to do their job in the application.
- **Let a System Administrator grant themselves everything except health-data roles:** Not chosen. The Product Owner does all of the work, health data included.
- **No guard on the last System Administrator:** Not chosen. One mistaken click would lock the office out until the Operator reseeds an account.

## Consequences

- The account screens lose the Grant Request panel and its messages. A guarded grant saves like any other change.
- Rule BEH-070 is superseded and BEH-004 narrows. BEH-073 covers this decision.
- The risk of one person holding every power is accepted. The Audit Log is the control: it is append-only, fails closed (ADR-0029), and records reading the log too.
