---
status: accepted
---

# Three isolated environments, with the deployment gate as the one gate GitHub can enforce today

ADR-0016 says nothing merges with a mandatory gate failing, "as far as the GitHub plan in use allows". Checked on 2026-12-08: this is a private repository on a free personal account, and GitHub refuses branch protection and rulesets for it ("Upgrade to GitHub Pro or make this repository public to enable this feature"). The starter template enforces its "Verification Gate" and "Secret Scan" checks only because it is public. Making this repository public is not an option while its history is under privacy review (ADR-0018). The repository stays private and on GitHub Free during development, and an upgrade to GitHub Pro is not approved in this round.

**Known limitation.** Merge protection cannot be enforced technically on this repository today. Until that changes, the protections are a pull-request workflow, `pnpm verify` before every push, CI on every pull request and push concerning `replatform`, and the deployment gate below, which is the only one that is technically enforced. Mandatory merge protection must be resolved before production readiness sign-off.

## Environments

| Environment | Worker | Database | Data |
|---|---|---|---|
| Local | Local Worker | Local D1 | `Synthetic Data` only |
| Staging | Remote Worker | D1 for staging only | `Synthetic Data` only |
| Production | Remote Worker | D1 for production only | Real data, only after approval |

Configuration, database, secrets and authentication are separate for each environment. Production resources are not provisioned until `Legal and Privacy Approval`; production configuration stays a placeholder, so the deployment preflight refuses a production deploy.

## Considered Options

- **Upgrade to GitHub Pro now:** Not approved in this round; it conflicts with the rule against switching on paid services, and it is not needed while there is no production.
- **Make the repository public to get free branch protection:** Rejected (ADR-0018).
- **Deploy production automatically from a tag, as the template does:** Rejected.

## Consequences

Deployment

- Staging deploys only through CI, and only after the verification gate and the secret scan have passed for the same commit.
- `Release` is defined as in `songhealth/GLOSSARY.md`: one version made for production, identified by its version, the commit it was built from and the digest of its build, which the `Operator` approves before deployment. "One version, one build" is the principle we keep: what was verified is what is deployed. How a release is promoted from staging to production on Workers is studied at implementation.
- Production deployment is approved and carried out by the `Operator`, with operator-controlled credentials and a checked release approval. There is no automatic production deployment from a push or a tag.
- An AI agent never deploys and never runs remote D1 operations.
- The legacy system's deployment workflow is not changed.

CI/CD security

- GitHub Actions are pinned by full commit SHA.
- Workflow permissions and the Cloudflare API token are least-privilege. The real scope of a token is checked; separate environment names are not a security boundary.
- While on GitHub Free, repository secrets hold staging credentials only. No production credential enters repository CI.
- Changes to CI/CD quality gates are reviewed.
- CI/CD resource consumption is watched, and no paid service is switched on automatically.
