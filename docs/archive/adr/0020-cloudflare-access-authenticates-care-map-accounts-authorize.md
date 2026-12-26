---
status: accepted
---

# Cloudflare Access proves who the caller is; Care Map's own accounts decide what they may do

**Amended by ADR-0041 (2026-12-10):** an administrator may raise their own privileges; every such change is recorded in the Audit Log. The text below records the original decision.

The legacy system uses Google Sign-In with accounts provisioned by typing emails into a spreadsheet, and keeps its session token in the URL and localStorage. The ThaiPHC Portal puts Cloudflare Access in front and verifies its JWT, but has no user table, so anyone who passes Access can do everything. The starter template has no authentication. For V1, under the working target of ADR-0012, Cloudflare Access is the authentication gateway with Google Sign-In as the main method, and Care Map keeps its own `User Accounts`. Passing Access yields only a `Verified Identity`; a caller with no approved account is refused.

## Considered Options

- **Application-managed OIDC with Google and our own sessions:** Not chosen for V1 because it means writing and maintaining session, CSRF and recovery code ourselves. Node.js + OIDC remains the fallback direction and is not built in V1.
- **The Ministry of Public Health's staff identity service:** Not evaluated; how a district office obtains it was not established.

## Consequences

Authentication

- MFA is required for every user, above all those who can reach health data or administer the system. Email one-time PIN is a fallback only after a security review and must not become a way round MFA.
- The Worker verifies the JWT signature, issuer, audience and expiry on every protected request, failing closed.
- Access through `workers.dev`, preview URLs or any other route that sidesteps the Access policy is prevented.
- No password authentication and no session token of our own is built unless it proves necessary. No authentication token is stored in localStorage or in a URL query string.
- State-changing operations are protected against CSRF even behind Cloudflare Access.

Accounts and authorization

- A `User Account` has a permanent `User ID`. An `External Identity` is separate from the account, so the identity provider can change. Email is not the primary key, and a matching email alone never links an identity to an account.
- There is no public self-registration that grants access. Accounts are approved and permissions assigned explicitly.
- `User Account Status` and authorization are checked on every request (ADR-0009); suspending an account or revoking a permission takes effect on the next request.
- Accounts, organisations, roles and permissions are managed through screens with an audit trail. Accounts are never shared, and an administrator cannot raise their own privileges at will.

Platform independence

- Cloudflare Access sits behind the authentication adapter. Domain and application layers receive only a `Verified Identity` that is not tied to Cloudflare.
- Development and automated tests use a test authentication adapter that cannot be enabled in any remote environment.

Operations

- The number of users is checked against the Access seats available, including seats used by other systems in the same Zero Trust organisation. The free tier is the target; no paid service is switched on automatically.
- Staging and production have separate Access applications and audiences.
- Onboarding, offboarding, identity recovery and session policy are defined.
- The staff data Cloudflare processes for sign-in is added to the legal and privacy review.
- Authentication integration tests cover an invalid token, a wrong audience, an expired token, an unknown user, a user whose account is suspended and an Access bypass.
- The public dashboard is decided in ADR-0021.
