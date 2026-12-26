---
status: accepted
---

# The rebuild follows the starter template, carries over little, and is built in four steps

**Amends ADR-0048. Answers OI-80. Amended by ADR-0050: step 2 is built behind a test identity, and the Google sign-in, with a second factor, follows before anyone uses Care Map. Amended by ADR-0051: the rules carried over on real data before the Real-Data Gate, and on an AI agent and a record of a real person.**

**Step 1 carried out (2026-12-26, `9GotStory/care-map#353`):** the template is taken at `f6c5b6e`, and the earlier code is under the tag `before-rebuild`. The Product Owner accepted that ADR-0010, ADR-0030, ADR-0032, ADR-0035 and ADR-0043, which hold the legal basis, online-only use and the one district, stay in `docs/adr/` beside the records this one names. The template's own ADRs are in `docs/template/adr/`, because their numbers are also Care Map's. The Product Owner also accepted that day that a System Administrator reads the Audit Log, marked **(proposed)** until then.

ADR-0048 decided that everything built in this repository is removed and that Care Map starts again from the starter template, and left the plan of that rebuild open (OI-80). On 2026-12-26 the Product Owner said what was wrong with what had been built: it was cluttered, with code and features nobody used. The Product Owner asked for three things: follow the starter template, bring nothing that is not used, and draw the map with an existing library only. The questions that followed were answered the same day.

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-26, and **(proposed)** where it is the drafter's way of carrying that decision out.

### The rule of the rebuild

- **(PO)** Care Map uses the structure and the ways of the starter template as they are, and adds only what the `Incident Map` needs.
- **(PO)** Nothing enters the new code unless something uses it at that moment. No tool, rule, table or component is brought over in case it is needed.

### What comes over from this repository

- **(PO)** Carried over: `GLOSSARY.md`, `PRODUCT.md`, ADR-0046, ADR-0047, ADR-0048 and this record; the rules that protect people's data (`Synthetic Data` only, the `Real-Data Gate`, no AI agent on any record of a real person); the Split Repository Contract (issues in `9GotStory/care-map`, code here); and the PR Gate under `scripts/workflow/`, whole. The PR Gate imports nothing from the code that is removed.
- **(PO)** Not carried over: all the code, the 44 migrations, the architecture harness under `scripts/architecture/` and the rule catalog, `DESIGN.md` as it stands, and every other technical ADR. The documents move to `docs/archive/`; the code stays in the git history under a tag.
- **(PO)** `AGENTS.md`, `CODING_STANDARDS.md` and `docs/agent-workflow.md` are written again, short, starting from the template's own and adding only Care Map's rules.
- **(PO)** A new `DESIGN.md` is written when the map screen is designed. It takes from the earlier one what the new screens use: colour, type and the Sarabun font.
- **(proposed)** An automated rule is added one at a time, when there is code for it to check. The template's lint rules already keep the browser's code, the Worker's code and the shared code apart.

### Deployment

- **(PO)** The template's two deployment workflows stay as they are, switched off. They do nothing until the Product Owner sets the GitHub variable `ENABLE_CLOUDFLARE_DEPLOY`.
- **(PO)** An AI agent never deploys and never acts on a real Cloudflare resource. The template's `cf` command acts on the real account unless told otherwise, so every `cf` command an agent runs carries `--local`.

### Signing in

- **(PO)** Staff sign in with Google through a sign-in that Care Map runs itself. Cloudflare Access is not used: its free plan allows 50 users, and the district's accounts are expected to pass that number. This is the Product Owner's decision of 2026-12-25, which stands.
- **(PO)** The sign-in is built with an existing sign-in library. Care Map does not write its own session handling.
- **(PO)** On a developer's machine a test identity stands in for Google.
- **(proposed)** Which library is chosen when step 2 begins, against its documents. The points ADR-0045 marks as decided by the Product Owner (two-step verification, how long a session lasts, no test identity in a deployed build) are where step 2 starts from, and are confirmed then.

### Accounts and what they may do

- **(PO)** A `User Account` is `District Health Office Staff`, or `Service Unit Staff` of one `Service Unit`. Beside that it may be marked `System Administrator`. An account that is only a System Administrator sees nobody's data.
- **(PO)** A System Administrator enters a member of staff ahead of time: e-mail address, name, role and unit. Whoever signs in with that address gets in at once. A sign-in with an address that was not entered is refused, and nothing about it is kept.
- **(PO)** One System Administrator adds, changes and closes accounts alone. The first one is set in the deployment's configuration by the `Operator`.
- **(PO, 2026-12-26, `9GotStory/care-map#355`)** The last open System Administrator cannot be closed or lose the mark. A closed account can be opened again, since an e-mail address has one account.
- **(PO)** What a user may do comes from the role alone, as ADR-0048 states it. There are no permission sets, no temporary grants and no requests for access.
- **(proposed)** At the first sign-in the account is tied to the identity Google issues, and is recognised by it afterwards, so that an address that later passes to someone else does not open the account.

### The Audit Log

- **(PO)** One entry for one action: who, when, what, which area, village or person, and how many people were shown.
- **(PO)** Opening the list of an area is one entry. Opening one house or one person names that person.
- **(PO)** Recorded: every look at people's data, every printing, every adding, changing and removing (an `Added Person`, a house's location, a `Risk Area`, an `Evacuation Place`, an account), and every sign-in.
- **(PO)** An entry cannot be changed or removed. When the entry cannot be written, the data is not sent.
- **(PO)** A screen to read the Audit Log is the last piece of work, after printing.
- **(PO)** A System Administrator reads it.
- **(proposed)** The Audit Log names a person by reference and never holds a national ID.

### National IDs

- **(PO)** The national ID of a person, and of the `Health Volunteer` named for a person, is kept as the source states it, as a plain number in its table. It is not encrypted. The drafter recommended keeping it encrypted, as the office's `3doctor-dashboard` does; the Product Owner chose the plain number.
- **(PO)** No screen of the Incident Map shows a national ID (ADR-0048).
- **(proposed)** No answer of the server to the browser, no log and no Audit Log entry carries one.

The number itself has to be kept, and not only a value derived from it: the Ministry's population system gives one person's form when asked by national ID.

### The map

- **(PO)** The map is drawn with MapLibre GL JS. Care Map writes no map code of its own. The drafter recommended Leaflet with OpenStreetMap's tiles, which the office's other systems use; the Product Owner chose MapLibre for a more detailed use of the map.
- **(PO)** Care Map keeps no map data of its own beyond what staff draw and locate. There is no outline of a subdistrict or a village; a subdistrict and a village are chosen from a list, and the map moves to them.
- **(PO)** A throwaway prototype, which does not enter this repository, decides the background. It first tries a vector background kept inside Care Map: the district's file is about 3 MB and no outside service is contacted. If Thai labels cannot be read on it, the background is OpenStreetMap's tiles shown in MapLibre, with Longdo Map as a spare. The Product Owner sees and approves the prototype before the map screen is built.
- **(PO)** Shapes are drawn with Terra Draw. A shape drawn by hand is made by tapping its corners.
- **(PO)** A phone that cannot start the map still lets its user choose a village from the list and gives the counts and the list.
- **(proposed)** Whether a house lies inside an area is worked out on Care Map's server. Nothing about a person is sent to a provider of the background.

### The data

- **(PO, 2026-12-26, `9GotStory/care-map#361`)** Care Map reads the Ministry's two systems itself, as ADR-0044 decided, and does not take the copy `3doctor-dashboard` makes. The known cost is that two systems of one office read the same register (OI-79, OI-81).
- **(PO, 2026-12-26, `9GotStory/care-map#361`)** For now a `Source Update` is started only on a developer's machine and in automated tests, from a synthetic source, as the `Test Identity` is. The machine in Thailand that starts it every night, its credential and the custody of the source's passwords are decided and built when Care Map is to be connected to the real sources (OI-73). Nothing is built for them ahead of time.

### The order of work

- **(PO)** Step 1, the replacement: the last commit of the earlier code is tagged; one pull request puts the template in its place, removes the template's sample feature, and brings the carried documents.
- **(PO)** Step 2: sign-in, accounts with the roles above, and the Audit Log.
- **(PO)** Step 3: the data. New tables, and the copy of both sources made with synthetic sources.
- **(PO)** Step 4: the map screen, then drawing Risk Areas, Evacuation Places, locating houses, Added People, and printing.
- **(PO)** Sign-in comes before the map because nearly every question to the data depends on who asks. The prototype of the map runs beside the steps from the start, so that the Product Owner sees the map early.
- **(PO)** Tickets are cut for step 1 and step 2 only. The others are cut when their work arrives. The replacement is done in a session of its own, when the Product Owner instructs.
- **(PO)** When the tickets were cut, the same day, two things moved from step 2 to the first ticket of step 3, by the rule that nothing enters before something uses it: the accounts of Service Unit Staff, which name a Service Unit, a list that arrives with the copy of ThaiPHC; and the recording of a look at people's data, which has nothing to record before there are people. After step 2 an account is District Health Office Staff, a System Administrator, or both.

## What this changes

| ADR | What changes |
|---|---|
| 0048 | **Amended.** The plan it left open is this record. The national ID of an Added Person is kept as any other is, as a plain number, and not protected under ADR-0022. |
| 0045 | Stays proposed, and moves to `docs/archive/` at the replacement. Its direction, a Google sign-in that Care Map runs, is decided here; its details are taken up in step 2. |
| 0020 | Not carried over. Cloudflare Access is not used. |
| 0022 | Not carried over. National IDs are not encrypted, and none is shown, so nothing is masked or revealed. |
| 0009, 0037, 0038, 0041 | Not carried over. Rights come from the role; there is no pending sign-in and no grant to approve. |
| 0029 | Not carried over as written. What is kept of it: the Audit Log cannot be changed, holds no identifier, and data is refused when an entry cannot be written. |
| 0012 to 0016 | Not carried over. The code has the template's structure, with no modules, ports or outbox, and no architecture harness. |
| 0027 | Not carried over as written. A new `DESIGN.md` is written at step 4. |
| 0031 | Not carried over as written. What is kept of it: an outside service is contacted only when it is named and weighed, and the background of the map is the first such case. |
| 0036 | The Split Repository Contract stands. The rule of no deployment from this repository stands, with the template's workflows present and switched off. |

Until the replacement, the code as it stands is still governed by the ADRs above and `pnpm verify` holds as it does today.

## Considered Options

- **Keep the platform parts, or the architecture harness and its rules:** Not chosen. Half of the harness's rules describe a structure that goes, and the Product Owner asked that nothing unused comes over.
- **Remove the template's deployment workflows:** Not chosen. They are inert, and removing them would set this repository apart from the template it follows.
- **Cloudflare Access, as the template's recipe has it:** Not chosen, for the 50 users of its free plan. It asks far less code, and is the choice to return to if the accounts stay under that number.
- **Build the map screen before sign-in:** Not chosen. Every route written before it would be opened again to add who may see what.
- **Keep only a keyed fingerprint of a national ID:** The drafter's first recommendation, withdrawn: the source is asked for a person's form by the number itself.
- **Keep the national ID encrypted:** The drafter's recommendation. The Product Owner chose the plain number.
- **Leaflet with OpenStreetMap's tiles:** The drafter's recommendation, for its small size, phones without a graphics processor and Thai labels in the tiles. The Product Owner chose MapLibre GL JS.
- **One Audit Log entry for each person shown in a list:** Not chosen. A list of 300 people would write 300 entries each time it is opened.

## Consequences

- Whoever can open the database or a copy of it reads the national IDs of some 34,000 people beside their names and addresses. This is a risk the Product Owner accepted. It is looked at again at Legal and Privacy Approval, before the Real-Data Gate.
- With no gateway in front, every request from a stranger reaches Care Map. How such requests are limited is decided in step 2 (OI-72).
- Asked who looked at one person's data, the Audit Log answers with who opened the list of the area that person is in, and with who opened that person or their house.
- MapLibre GL JS needs a browser with WebGL2. On a phone without it there is no map, only the list.
- Terra Draw's own documents say that drawing a circle or a rectangle by touch is not yet comfortable. Risk Areas are drawn at the office, on a desktop; a `Temporary Area` drawn on a phone may be awkward.
- Whether Thai labels can be read on a vector background is not known until the prototype. If they cannot, the map depends on an outside service that promises no availability, and that service learns the address of the staff member's connection and the part of the map being looked at.
- No other system of the office uses MapLibre; Care Map is the first.
- The glossary's terms for sign-in, accounts and identifiers are rewritten with this record. The terms of the modules are removed at the replacement, with the code they describe.

## Left for the step that needs it

- Step 2: the sign-in library; the Product Owner's points in ADR-0045; how requests from strangers are limited (OI-72); what must be done for any Google account to be able to try (OI-71).
- Step 3: the tables; how a `Source Update` is started and what runs on a schedule (OI-73, OI-67, OI-79), answered in part under **The data**; whether Care Map reads the Ministry's population system itself (OI-81) is answered there.
- Step 4: the new `DESIGN.md`; the background of the map, by the prototype (OI-35).
