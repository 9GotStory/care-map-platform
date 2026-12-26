---
status: proposed
---

# Care Map runs its own Google sign-in and sessions, in place of Cloudflare Access

**Proposed, and not to be accepted before the questions under "Before this is accepted" are answered. Until then ADR-0020 is in force and nothing is built on this. If accepted it amends ADR-0011, ADR-0020, ADR-0037 and ADR-0041, and it asks for the risk acceptance of ADR-0035 to be extended.**

ADR-0020 put Cloudflare Access in front of Care Map, with Google as the sign-in method, and kept the free tier as the target, with the number of users "checked against the Access seats available". It set aside a sign-in of our own because that "means writing and maintaining session, CSRF and recovery code ourselves". The free tier allows 50 users. On 2026-12-25 the Product Owner expected the district's accounts to pass that number and decided that Care Map signs staff in with Google itself.

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-25, and **(proposed)** where it is the drafter's way of carrying that decision out. A proposed point is not in force until the Product Owner accepts it.

Signing in

- **(PO)** Staff sign in with Google through a sign-in that Care Map runs, with a client ID and secret of its own. No other system of the office shares them.
- **(PO)** Anyone with a Google account may try. Nobody gets in until a `System Administrator` approves the account and links the sign-in by its `Sign-in Reference` (ADR-0037). The link is to the `External Identity` Google issues, never to an email address alone.
- **(PO)** Two-step verification stays required for every user. Care Map refuses a sign-in that Google reports was made without it. **(proposed)** It also refuses one for which Google reports nothing.
- **(proposed)** Care Map checks what Google returns before it trusts it: the signature, the issuer, that the answer was made for Care Map, that it has not expired, and that it answers the request Care Map itself began. An email address counts only when Google states it is verified.
- **(proposed)** Care Map asks Google to send its answer in the body of a request and not in a URL, so that rule BEH-051 stands as it is. After a sign-in the user is sent only to a page of Care Map.

Sessions

- **(PO)** A session ends after one hour without use, and no later than twelve hours after the sign-in.
- **(proposed)** Each sign-in starts a new session. The browser holds it in a cookie that scripts cannot read, that is sent only to the one address it was set for, over HTTPS, and never with a request another site starts. Care Map stores only a hash of it.
- **(proposed)** A session that has ended is removed automatically. This is one more exception to ADR-0011, which lets nothing be disposed of until a person approves; ADR-0037 made the first.
- **(proposed)** A sign-in and a sign-out of a `User Account`, and a refusal of an identity linked to one, each leave an `Audit Log` entry (ADR-0029). A refusal of an identity with no account leaves only the `Pending Sign-in`, as ADR-0037 has it.

The development bypass

- **(PO)** The test authentication adapter is the only way to act as a user without signing in, and it serves development on the developer's own machine. Automated tests keep using it, as they do today. No deployed environment has it.
- **(PO)** The deployed build does not contain the adapter at all. Today it is in every build and is held back by a setting, with Cloudflare Access as the second barrier; that barrier goes.

What is open to the internet

- **(proposed)** One layer of protection goes with the gateway. Behind Access no request from a stranger reached the Worker; now every one does.
- **(proposed)** Pages and static files are served before any sign-in, and they hold no data.
- **(proposed)** The routes that start and finish a sign-in are reachable without a session. They are named on a short list of their own, which a rule holds to exactly those routes. They are not the public routes of ADR-0021, which only return published statistics; rule BEH-029 is untouched. Every other route refuses a caller with no session, failing closed.
- **(proposed)** `workers.dev` and preview addresses stay switched off. Either would be a second way in that the rules for the one address do not cover, and a preview address would run another version of Care Map against the same data.
- **(proposed)** A request that fails before Google has answered writes nothing. A `Pending Sign-in` may now belong to anyone, not only staff; it is still deleted after seven days.
- **(proposed)** The machine that starts each step of a Source Update (ADR-0044) is not a user, and how it proves itself is open (OI-73). It presents a secret of its own, has no session, can do nothing but start a step, and its route is on the same short list.

The risk of a stolen administrator account

- **(PO)** ADR-0041 accepted that risk because "every sign-in already passes Cloudflare Access". The acceptance is given again on the ground of Google's two-step verification, and only if the trial shows that Google reports it.

## What this would replace

In ADR-0020:

- "Cloudflare Access is the authentication gateway": Care Map's own sign-in takes its place. Google stays the sign-in method.
- "The Worker verifies the JWT signature, issuer, audience and expiry on every protected request": it checks the session on every protected request, and Google's answer once, at sign-in.
- "No password authentication and no session token of our own is built unless it proves necessary": a session of our own is now built. There is still no password.
- "Email one-time PIN is a fallback only after a security review": there is no such fallback.
- "Access through `workers.dev`, preview URLs or any other route that sidesteps the Access policy is prevented": kept for those two kinds of address. Rule BEH-026 would read: the application cannot be reached at a `workers.dev` or preview address.
- "The number of users is checked against the Access seats available": this falls away.
- "Staging and production have separate Access applications and audiences": each environment has its own Google client, and Google returns a sign-in only to the addresses registered for it.
- "The staff data Cloudflare processes for sign-in": Google processes it, as it already did behind Access.
- Its list of authentication tests, which ends with "an Access bypass": the list under "Consequences" replaces it.

Everything else in ADR-0020 stands as ADR-0041 left it: the `User Account` apart from the `External Identity`, no self-registration that grants access, status and authorization checked on every request, no token in localStorage or in a URL, protection against CSRF, and the adapter that hands the rest of Care Map only a `Verified Identity`.

In the others:

- ADR-0011: sessions join the data removed without review.
- ADR-0037: a Pending Sign-in is no longer only "staff personal data"; it may be anyone's. Its seven days and its deletion do not change.
- ADR-0041: the ground of its risk acceptance changes, as above.
- ADR-0035: its risk acceptance names "staff data processed by Cloudflare Access" (OI-10). **(proposed)** It would have to be given again for sign-in data that Google processes, some of it of people who are not staff.

## Considered Options

- **Keep Cloudflare Access and pay for seats:** Not chosen. The free tier stays the target (ADR-0030), and past 50 users every seat is paid for.
- **Keep Cloudflare Access in front and add our own sign-in behind it:** Not possible on the free tier, for the same reason.
- **Link an account by its email address:** Rejected by the Product Owner. An address can be reused or mistyped; ADR-0020's rule stays.
- **The Ministry of Public Health's staff identity service:** Still not evaluated, as in ADR-0020.

## Consequences

- Care Map writes and maintains the code ADR-0020 avoided. Its tests cover: a request with no session; a session that is invalid or expired; an answer made for another application; an answer to a request Care Map did not begin; an unknown user; a suspended account; a sign-in without two-step verification; a route missing from, or added to, the short list; and a build that contains the test adapter.
- The build that is deployed differs from the build the tests ran against, by the adapter. How a `Release` is then shown to be what was verified is part of OI-38.
- Signing out of Care Map does not sign the browser out of Google. On a computer several staff share, the next person could sign in again as the last. The account procedures cover it (OI-45).
- Google's domains enter the `External Service Registry` (ADR-0031, rules DEC-019 and BEH-055).
- Each session check reads the database, and keeping the idle limit writes to it, within the free tier's daily limits on rows and on requests (ADR-0030, OI-41).
- The first `System Administrator` is still seeded by the Operator, now by the identity Google issues.
- The Google client secret and the update machine's secret join the key procedures: who holds the Google project, rotation, and what happens when one leaks (OI-43, which today names encryption keys only).
- Rules: BEH-024 and BEH-026 are reworded; DEC-012, DEC-025, BEH-025, BEH-027, BEH-028, BEH-029 and BEH-051 stand; new rules cover the refusal without two-step verification, the two session limits, the short list of routes, and a build without the test adapter. Open items: OI-19 falls away; OI-43 and OI-45 are reworded.
- GLOSSARY.md gains `Session`; `Pending Sign-in`, `Verified Identity`, which lists "session" as a word to avoid, and `External Identity` are reworded.
- `docs/architecture/overview.md`, `docs/legacy/feature-parity-checklist.md` and the decision index follow.

## Before this is accepted

Each of these is an open item, OI-69 to OI-72, closed by a dated note under `docs/research/`. The Operator makes the trials with test Google accounts and a test client; no data of Care Map is involved.

1. **Does Google report two-step verification to Care Map?** Google's developer documentation for OpenID Connect, read on 2026-12-25, lists a claim that names how the user signed in and describes it as given only when it is asked for and available. The trial covers a fresh sign-in with two-step verification, a sign-in on a device Google remembers, a sign-in that reuses a Google session already open in the browser, a sign-in with a passkey, and an account with two-step verification off. If any of these cannot be told apart, Care Map cannot refuse a sign-in made without it; the requirement, and with it the risk acceptance of ADR-0041, returns to the Product Owner, and this ADR is not accepted as written.
2. **Will Google send its answer in the body of a request?** If it sends it only in a URL, the code it carries is a credential in a URL, and the platform's own log keeps the URL of every request (ADR-0029, OI-46). Rule BEH-051 would then need an exception and a way to keep that one URL out of the log.
3. **What must be done for anyone to be able to try?** A Google client that has not been published admits only the accounts listed for it.
4. **How are requests from strangers limited before they cost anything?** The free tier allows 100,000 requests a day, and a refused request still counts. The limit, what it is keyed on and where it is applied are not decided here.
