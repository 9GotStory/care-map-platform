# A second approver for Module activation

Activating a Module, activating it again or approving a new version of its
Processing Declaration takes one holder of the `module_activation_approver`
permission set. We decided not to require a second approver.

## Why this is out of scope

The office has one person who administers the platform and approves Modules
(ADR-0041). A two-person rule would make every activation impossible in the
application: there is nobody to be the second approver. The controls that remain
are the ones ADR-0015 and ADR-0040 already require. An approval names a review
reference for each kind of review, is tied to a Processing Declaration version,
and is recorded in the status history and the Audit Log. Before real personal
data, the Real-Data Gate's approvals apply to the whole Deployment.

Revisit this together with ADR-0041, when the office has two or more System
Administrators.

## Prior requests

- 9GotStory/care-map#73: "Decide whether Module activation needs a second approver"
