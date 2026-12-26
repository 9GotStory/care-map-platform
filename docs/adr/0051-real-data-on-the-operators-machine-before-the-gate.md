---
status: accepted
---

# Care Map reads the real sources on the Operator's machine before the Real-Data Gate, and an AI agent reads people's records only once the office has approved it in writing

**Amends ADR-0018, 0026, 0034, 0035, 0044 and 0049.**

Until now no real personal data was used before the `Real-Data Gate`, and no AI agent ever touched a record of a real person. The first ticket of step 3 (`9GotStory/care-map#361`) showed the cost: rules about what ThaiPHC says were written from reference code and never compared with ThaiPHC, and the screens that follow would be designed around invented people. On 2026-12-26 the Product Owner decided that the real data is looked at first and the screens are made from it, and that an AI agent may read the people's records as well.

These are two changes of very different risk. The first keeps the data inside the office. The second sends names, national IDs and health data of some 34,000 people to an AI provider outside it, and cannot be taken back. So they take effect at different times.

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-26, and **(proposed)** where it is the drafter's, put to the Product Owner in the pull request that adds this record and approved with it.

### Care Map reads the real sources on the Operator's machine, from the day this record is merged

- **(PO)** Care Map may read ThaiPHC and the Ministry's population system before the Real-Data Gate, so that screens are designed from what the sources really hold.
- **(proposed)** Only on the `Operator`'s own machine, in a folder apart from every checkout an AI agent works in, with its own local database. The Operator starts the update. The app answers that machine only.
- **(proposed)** The Operator types the sources' addresses and passwords into that folder's `.dev.vars`. They never pass through a chat, an AI agent, a file in git or a log.
- **(PO)** The Product Owner stated on 2026-12-26 that, as an officer of the Ministry of Public Health, they have been approved to access the data of both systems. That is the right to read it in their work. It does not say that it may be passed to an AI provider.

### What an AI agent works from meanwhile

- **(PO)** Totals and shares, and error messages without personal data.
- **(PO)** A profile of each field, made by a script the Operator runs: how many records fill it in; for a field with a fixed set of values, each value and its count; for a field that could tell who someone is, only its shapes, with every digit shown as 9, and its lengths, never a value. What a code means, the Operator says.
- **(PO)** ThaiPHC's lists of subdistricts, villages and `Service Units`, with the unit responsible for each village: they are not about a person.
- **(proposed)** A count under five is given as "fewer than five", and a value held by fewer than five people is put under "other".
- A row about one person is a record of that person with the name left out too: an age, a village and a Dependency Level can be enough to tell who it is.
- **(proposed)** The Operator looks over what the script made and hands it over. No agent opens the folder, its database, its screens or a screenshot of them.
- **(proposed)** The Operator deletes the folder's database when the design work it was made for is done.

### An AI agent reads people's records, only once OI-86 is closed

- **(PO)** An AI agent may read records of real people from the two sources, for the design and testing of Care Map.
- **(PO)** Not before the District Health Office has named the person responsible for PDPA (OI-07) and approved this in writing. The register then says that it was approved, by which position, on which day and where the paper is kept, and not a person's name.
- **(proposed)** The approval says which fields, for what purpose and until when; which AI provider and which kind of account; and what that provider does with what it is sent: how long it is kept, whether it trains on it and in which country it is held. The draft is in `docs/legal/ai-reading-approval-request.md`.
- **(proposed)** An agent reads the fewest fields the question needs. A national ID, a telephone number or a house number is read only when the question is about that field. Reading is all it does: it changes nothing at a source.

### What does not change

- This repository is public. No real personal data, real identifier, real endpoint URL or secret is in any file, test, fixture, commit, issue, pull request, log or screenshot in it, before the gate or after. Tests use `Synthetic Data` only.
- Nothing is deployed, and no real personal data is put on Cloudflare or any other service, before the Real-Data Gate (ADR-0034, ADR-0049).
- No deployed build holds the `Test Identity` or a way to start an update from a developer's machine.

## Considered Options

- **Totals only, counted by the Operator outside Care Map:** Recommended by the drafter, and already allowed by ADR-0044. Not chosen: the Product Owner wants the data itself on the screens.
- **Care Map reads the real sources and no AI agent ever sees a record:** Recommended by the drafter once the first was not chosen. It is the first part of this decision, and stands alone until OI-86 is closed.
- **Let an AI agent read the records at once:** Not taken. The risk acceptance of ADR-0035 covers hosting on Cloudflare and says nothing of an AI provider, and nobody is yet named as responsible for PDPA.

## Consequences

- The Product Owner extends the risk acceptance of ADR-0035 to the first part. It is not legal advice, and it does not cover the second part or a possible breach.
- Some 34,000 people's names, addresses, health data and plain national IDs will be in a file on one machine. Whoever can open that machine can read them. The `Test Identity` asks for no password there.
- ADR-0044 asks for the right to call the sources before anything connects. The Product Owner's statement above answers it for the Operator's machine; the rest of OI-68 stays open for a Deployment.
- A client for each real source has to be built. `9GotStory/care-map#361` put all reading of ThaiPHC in one place for this.
- `9GotStory/care-map#362` is designed after the first look at the real data, and the synthetic sources take their shapes and proportions from the profile.
- OI-61 to OI-65 can now be answered through Care Map as well as outside it.
