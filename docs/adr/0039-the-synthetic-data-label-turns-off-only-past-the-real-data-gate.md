---
status: accepted
---

# The Synthetic Data label turns off only in production past the Real-Data Gate

The Synthetic Data label ("ข้อมูลสมมติ") tells everyone who sees a screen that the people on it are invented (ADR-0018, DESIGN.md). The first build read `SYNTHETIC_DATA_LABEL` and hid the label whenever it said `off`, in any environment. So a single setting could hide the label in local or staging, where only `Synthetic Data` is allowed (ADR-0028), and in a production that had passed none of the approvals ADR-0034 requires before real data. On 2026-12-09 the Product Owner decided that only a production deployment past the `Real-Data Gate` may turn the label off. This was the third decision of the review fix plan, after ADR-0037 and ADR-0038. On 2026-12-10 the Product Owner settled how a deployment declares that it has passed the gate.

## Decision

- **The label is on unless all of these hold:**
  - `APP_ENV` is `production`;
  - `SYNTHETIC_DATA_LABEL` is exactly `off`;
  - `REAL_DATA_GATE` declares the `Real-Data Gate`.
- **Local and staging refuse `off`.** Setting `SYNTHETIC_DATA_LABEL=off` anywhere but production is a configuration problem. The Worker refuses to serve (`CONFIGURATION_ERROR`, 503) rather than quietly ignoring the setting, so the mistake is seen.
- **Production refuses `off` without a complete declaration.** `off` with `REAL_DATA_GATE` missing, incomplete or contradictory is a configuration problem too, and is refused the same way.
- **Anything else shows the label (fail closed).** `on`, a missing value, and any value other than exactly `off` (`OFF` and `false` included) show the label.
- **The declaration.** `REAL_DATA_GATE` names each approval ADR-0034 requires before real data, by the record that holds it:

  ```text
  legal-and-privacy=<record>; production-readiness=<record>
  ```

  - `legal-and-privacy` names the `Legal and Privacy Approval`. Today that is met by the Product Owner's risk acceptance, ADR-0035.
  - `production-readiness` names the `Production Readiness Sign-off`. It has no record yet.
  - Each entry is exactly `approval=record`; an entry with no approval or with a second `=` is refused.
  - Each approval must be named exactly once. A record that is empty or a `REPLACE_WITH_*` placeholder does not count. A name that is not one of these two approvals is refused, so a misspelt or invented approval can never stand in for one (ADR-0034: "No one of these stands in for another").
- **The Operator declares the gate.** The Worker cannot see the approvals themselves; they are records kept by people. `REAL_DATA_GATE` is the Operator's statement that the named records exist and are approved. It is set at the production deployment, which the Operator approves and carries out (ADR-0028), and is checked as part of that `Release`'s approval. An AI agent never sets it.
- **The contract does not change.** `/api/me` and the `NOT_APPROVED` details carry `syntheticDataLabel` as before. The screens keep the label in view whenever the account cannot be loaded, a refused configuration included.

## Considered Options

- **Two separate variables, one per approval:** Not chosen. One declaration keeps the approvals together, and adding an approval later needs no new binding.
- **Approval records in D1, read by the Worker:** Not chosen. It adds a migration, a read on every request and a seeding procedure, and the records would still be entered by the Operator.
- **Keep serving with the label on when `off` is not allowed:** Not chosen. The Operator might never notice that the gate was not met.

## Consequences

- `wrangler.jsonc` keeps `SYNTHETIC_DATA_LABEL` at `on` in every environment and sets no `REAL_DATA_GATE`. Production stays a placeholder until the Operator provisions it (ADR-0028).
- Approvals specific to what is being done, such as a module's activation (ADR-0015) or the public dashboard's publication (ADR-0021), keep their own gates. Turning the label off does not grant them.
- Rule BEH-071 covers this decision.
