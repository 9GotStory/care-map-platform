---
status: accepted
---

# A changed Processing Declaration stops a Module until it is approved, and pending parts do not block activation

ADR-0015 ties a Module's approval to a version of its `Processing Declaration` and says that "a significant change of purpose or data scope needs a new review". It also says that becoming `Activated` requires the `Purpose and Legal Basis Review`, a security review, migration verification and approval by an authorised person. The first build (9GotStory/care-map#10) checked the version only when an approver changed the status. A deploy that changed the declaration left the Module `Activated` under a version nobody had approved. It accepted any free-text review references, and the activation of a declaration whose legal basis was still awaiting review was neither refused nor recorded as a decision. On 2026-12-10 the Product Owner settled these in triage of 9GotStory/care-map#76 and #75.

## Decision

- **Every change to a declaration is a new version, and every new version needs approval.** The developer does not judge whether a change is significant; the approver does, and cites reviews to match.
- **A Module running under an older version is `Awaiting Re-approval`.** This applies when the Module is `Activated` and the version it declares differs from the one its latest status change approved. It is a condition, not a fifth `Module Activation Status`. Statuses change only by approval; this condition comes from a deploy, so the platform records no status change of its own.
- **While it is `Awaiting Re-approval`, the Module does no normal work.**
  - The server refuses its user paths with `MODULE_AWAITING_REAPPROVAL` (403), recorded in the Audit Log like every refusal.
  - `/api/me` does not count it among the Activated Modules, so its navigation and screens are absent.
  - Its normal scheduled jobs stop.
  - Its `Lifecycle Obligations` continue: `Lifecycle Commands` still reach it, as they reach a `Suspended` Module (ADR-0013).
- **The new version is approved as `Activated` → `Activated`.** This change is allowed only when the requested version is the one the Module now declares and differs from the last approved version. It is recorded in the status history like any other change.
- **Activation names each review by kind.** Becoming `Activated`, whether first, again or under a new version, requires exactly one reference for each of: the `Purpose and Legal Basis Review`, the security review and the migration verification. The approver's own approval is the fourth requirement. References from an earlier approval may be cited again when the approver judges they still hold, but the screen never fills them in.
- **Suspension needs only a reason.** It stops the use of data rather than extending it. So does a Retirement, for the same reason (Product Owner, 2026-12-23, in the build of 9GotStory/care-map#75). Neither accepts review references.
- **Parts of a declaration awaiting review do not block activation.** The approver sees them on the Modules screen and decides. Before real personal data, the `Real-Data Gate` (ADR-0034, ADR-0039) already requires the `Legal and Privacy Approval` for the whole Deployment, so a second legal gate per Module is not added.

## Considered Options

- **Suspend the Module automatically when its declaration changes:** Not chosen. It would write a status change nobody approved.
- **Only flag the change on the Modules screen:** Not chosen. The Module would keep using data under a declaration nobody had approved.
- **A fifth status, such as "Awaiting Re-approval":** Not chosen. It would change every reader of the status and the history's constraints for a state no one approves into.
- **Re-approval by suspending and activating again:** Not chosen. The history would record a suspension that was never decided.
- **Refuse activation while any part of the declaration awaits review:** Not chosen. The registry's legal basis and retention are open items (OI-08, OI-09, OI-12), so no Module could be activated even with Synthetic Data. Refusing only past the Real-Data Gate was weighed and also not chosen, because the gate already covers the legal side for the Deployment.
- **Free-text references, one or more:** Not chosen. They do not show which of ADR-0015's reviews were done.

## Consequences

- The activation gate compares the declared version with the last approved one on every path, and fails closed when it cannot tell.
- A status change carries three named references instead of a list. The stored history keeps each reference with its kind.
- The Modules screen says when a Module is `Awaiting Re-approval` and offers to approve the new version or suspend.
- Rule BEH-072 covers this decision.
