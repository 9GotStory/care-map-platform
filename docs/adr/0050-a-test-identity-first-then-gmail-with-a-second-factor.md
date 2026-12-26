---
status: accepted
---

# Care Map is built behind a test identity first, and staff then sign in with Gmail and a second factor

**Amends ADR-0049.**

ADR-0049 put a Google sign-in first in step 2 and left its details to that step. When the step began, on 2026-12-26, the Product Owner asked for Gmail with two-step verification, a way back in for someone who loses their phone, and to go on with a test identity for now. Nobody but a developer uses Care Map before the `Real-Data Gate`, and everything after sign-in depends only on which `User Account` is asking, not on how the person proved who they are. So the accounts and the Audit Log come first, and the real sign-in follows as work of its own (`9GotStory/care-map#357`, `9GotStory/care-map#358`).

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-26, and **(proposed)** where it is the drafter's and is asked again when the work on it begins.

### Now, in step 2

- **(PO)** Until the real sign-in is built, the only way in is the `Test Identity`: a page that offers made-up accounts to choose from. It exists on a developer's machine and in automated tests.
- **(PO)** No deployed build contains it, and an automated check holds that. A deployed Care Map therefore lets nobody in until the real sign-in exists.
- **(PO)** Someone whose e-mail address was not entered and someone whose account is closed see the same page: this address has no account that can be used, and whom to ask.
- **(PO)** A closed account that is refused at sign-in is recorded in the `Audit Log`: which account, and when. An address that was never entered still leaves nothing.

### Before anyone uses Care Map

- **(PO)** Staff sign in with Gmail and a `Second Factor`.
- **(PO)** A System Administrator can reset someone's Second Factor. The person signs in with Gmail again and must set up a new one before they reach anything. The reset is in the Audit Log.
- **(proposed)** Care Map asks for the Second Factor itself, a six-digit code from an app on the person's phone, for every account.
- **(proposed)** The library is Better Auth, with a session that ends after one hour without use and twelve hours at most, a device that can be remembered for 30 days, and no backup codes. An account is tied to the identity Google issues at its first sign-in.
- The first System Administrator, set in the deployment's configuration, comes with this work: before it there is nobody to let in.

### The address, and the Ministry's sign-in

- **(PO)** When Care Map is deployed it uses its `workers.dev` address for now. This does not permit a deployment: ADR-0049 stands.
- **(PO)** The Ministry of Public Health's own sign-in is not used for now. It needs a letter to the Ministry's ICT, and whether it accepts a `workers.dev` address is not known. Nothing is built for it ahead of time.

## Considered Options

- **Rely on Google's own two-step verification:** Not proposed. Google tells an application about it only once the application is published, verified and set to ask, and its documents say the answer may be missing even then. Refusing everyone Google says nothing about could lock staff out during an incident; letting them in would leave the rule unenforced.
- **Send the code by SMS or e-mail:** Not proposed. SMS costs money for each message, and e-mail goes to the same Gmail account the code is meant to back up.
- **Build the Google sign-in first, as ADR-0049 had it:** Not chosen. The data and the map would wait for it, and nothing uses it before the Real-Data Gate.
- **A domain of the office's own from the start:** The drafter's recommendation, since Cloudflare recommends one for anything in production. The Product Owner chose `workers.dev` for now; it is looked at again before real data (OI-84).

## Consequences

- Better Auth's second factor does not apply to people who sign in through Google: its documents and its code (version 1.7.32) say so. Care Map has to write that join itself, and tests must show that it cannot be stepped around. The library also ties a second Google account with the same address to an existing user by itself, which must be stopped.
- The library writes its own tables, which would be an exception to raw SQL only (template ADR-0002). The exception is decided with the library.
- On a `workers.dev` address there is no zone of the office's own on which to set Cloudflare's rate limiting rule. Requests from strangers are limited only inside Care Map, where each one already counts against the free tier's 100,000 a day (OI-72).
- Someone who steals a Gmail account before its owner first signs in could set up the Second Factor in their place. New staff should sign in as soon as their account is entered.
- If the last System Administrator loses their phone, only the `Operator` can help. There should be two.
