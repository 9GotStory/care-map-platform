---
status: accepted
---

# Architecture rules are automated, tested both ways, and gate every merge and deployment

Several of ADR-0009 to ADR-0015 demand automated enforcement, but the starter template only separates client, worker and shared code with one ESLint rule (switched off for `src/client/lib/api.ts`), and its staging deployment runs on every push to `main` without running `pnpm verify` or waiting for CI. Here an architecture fitness function is an automated check that fails `pnpm verify` and CI. There are three kinds: Dependency (what may import what), Declaration (what manifests, SQL and migrations may state) and Behaviour (integration tests of what the system must and must not do). Every rule has a rule ID, a description, an ADR reference and an automated test, and is listed in the Architecture Rule Catalog (`docs/architecture/rule-catalog.md`).

## Considered Options

- **Rely on review and convention:** Rejected; that is how the ThaiPHC Portal acquired a dependency cycle nobody policed.
- **Allow inline suppression with a comment:** Rejected because boundaries erode one suppressed line at a time.
- **Introduce rules gradually with a grace period:** Rejected because this is new code; rules apply from the architecture foundation onward and grow with each ADR implemented.

## Consequences

Rules

- Every rule has a positive test (valid code passes) and a negative test (a deliberate violation is caught).
- If a checker malfunctions, cannot run or cannot read its configuration, the verification gate fails closed.

Exceptions

- No inline suppression of architecture rules. An exception lives in a central exception registry with rule ID, scope, owner, reason, ADR reference and review date.
- Exceptions need approval. An agent may not add one to make CI pass.
- An exception that has expired or no longer matches the code fails the gate.
- The template's `api.ts` exemption is examined before it enters the registry; it is not approved automatically.
- Changes to architecture rules, the exception registry and CI quality gates are reviewed by the responsible person.

Gates

- `pnpm verify` is the canonical verification command locally and in CI, and includes architecture verification.
- GitHub branch protection or rulesets require the status checks and prevent bypass, as far as the GitHub plan in use allows. Nothing merges to `main` with a mandatory gate failing.
- **Known limitation (checked 2026-12-08, see ADR-0028):** this is a private repository on GitHub Free, where branch protection and rulesets are unavailable, so the merge gate above is not technically enforced today. It rests on a pull-request workflow, `pnpm verify` before push, and CI; the deployment gate is the one that is enforced. Mandatory merge protection must be resolved before production readiness sign-off.
- Staging and production deploy only a commit whose own verification passed. No remote database migration is applied before the mandatory gates pass.
- Production additionally requires deployment approval, migration safety and `Legal and Privacy Approval`.
- A failed verification or deployment preflight stops the workflow at once.

Extensibility

- A minimal example module (ADR-0015) and an automated test prove that a module can be added without changing the registry's internal code or schema, covering registration, activation, suspension, event handling and data disposition, and that existing modules' contracts and behaviour are unharmed.

Tooling

- Start from the ESLint, TypeScript and Vitest already in the template. A technical spike chooses a dependency-analysis tool that really supports the current versions.
- The accuracy of SQL ownership checks is examined and the limits of static analysis are written down.
- No tool is added that duplicates another without reason.
- The duration of the verification gate is measured to avoid needless burden, but strictness is never reduced to make it faster.
