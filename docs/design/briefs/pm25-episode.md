# Brief: PM2.5 Episode

Confirmed by the Product Owner on 2026-12-08 through `/impeccable shape`. Workflow level only: no visual direction, which belongs to the new `DESIGN.md` and the Product Owner's visual sign-off (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`; where this brief and an ADR differ, the ADR governs.

**Mode:** Operate.

## 1. Job and audience

| User | Job |
|---|---|
| `District Health Office Staff` | Watch the readings for each subdistrict, confirm or dismiss an episode the system proposes, adjust its area, coordinate measures, close the episode and review it. |
| `Service Unit Staff` | Follow up, at their own judgement, the people under `Individual Monitoring` their unit is responsible for, and record `Protection Actions` in their unit's area. |

## 2. Outcome

- **Ordinary times:** the district office knows the reading for each subdistrict and how old it is. Missing data is never shown as good air.
- **During an episode:** each unit sees which of its monitored people live in the episode area, when each was last followed up, and the outcome.
- **After closing:** a summary in two sets of figures that are never combined (ADR-0024):
  - the results of `Individual Monitoring`;
  - the `Protection Actions` taken.

## 3. Structural thesis (not visual)

- **The episode is the container,** as the `Flood Event` is. The difference is that the system proposes it and a person confirms it.
- **The readings for Song's eight subdistricts form the ordinary-times watch view.** Every reading states:
  - its source;
  - what kind of data it is (satellite-derived);
  - its averaging period;
  - the time of the data.
- **Follow-up has no due list,** as the Product Owner chose. The list shows each person's last follow-up and its outcome to support staff judgement, but there is no "overdue" state.

## 4. Sequence

1. **Watch.** Readings by subdistrict, with `Stale` and `Unavailable` states.
   - Until the criteria are approved (OI-26), the system proposes no episode and says that no criteria exist yet.
   - A mock data provider is used until OI-20 clears.
2. **The system proposes an episode** when readings exceed an approved level. A proposal enrols nobody, contacts nobody and grants no access.
3. **Confirm or dismiss (`Event Coordinator`).**
   - Confirm with a set of subdistricts, or dismiss with a reason.
   - The area can be adjusted later, with the history kept.
4. **Follow up (service unit).**
   - The list holds the unit's people under Individual Monitoring whose `Residence` is in the episode's subdistricts.
   - Each person shows their medical device dependency, contact, last follow-up and last outcome.
   - Each `Monitoring Record` captures:
     - the channel, phone or home visit;
     - whether the person was reached or unreachable;
     - the advice given and any measures provided;
     - `Warning-sign Screening`, only as far as the criteria require;
     - any referral, whose outcome can be recorded later.
5. **Protection Action.** Recorded by subdistrict: what was done, when, by whom and with what quantity of supplies. No person is named.
6. **Close (Event Coordinator).**
   - The system may suggest closing when readings fall, but a person closes the episode.
   - Once closed, it is read-only except for a correction with a reason, as for a Flood Event.
7. **Review.**
   - Duration and the subdistricts involved.
   - Peak readings, and the periods with no data.
   - Individual Monitoring: how many people were followed up at least once, how many were unreachable, and how many were referred.
   - Protection Actions are reported separately.

## 5. States and ranges

**Data ranges**
- Eight subdistricts.
- The number of people under Individual Monitoring depends on the criteria; probably tens.
- An episode may last from days to weeks, and may recur several times in one smoke season.

**States to keep visibly distinct**
- Reading: current, `Stale` (with its time), `Unavailable`, or no approved criteria.
- Episode: proposed, confirmed, dismissed or closed.
- Person: not yet followed up in this episode, followed up, unreachable, or referred with the outcome pending.

**Empty area.** When no one under Individual Monitoring lives in the area, say so, and say that `Area-based Protection` still applies.

**Saving, audit and permissions** follow the same rules as the Flood Event and Person Registration briefs: a failed save is stated plainly, the save fails if the audit event cannot be written (ADR-0029), and people outside the user's permissions do not appear.

## 6. Interaction intent

- **Phone:** recording one follow-up is quick, with typing only where it is needed.
- **District office desktop:** readings by subdistrict over time, episode status, and progress by unit.
- **Distinct appearance:** reading level, episode status and follow-up status look different from one another, and colour is never the only signal (ADR-0027).

## 7. Anti-goals

- No diagnosis and no treatment record.
- Nobody is enrolled or notified automatically.
- Individual Monitoring and Area-based Protection figures are never combined.
- No `0` and no "good air" when data is missing.
- No blending of several sources into one figure.

## 8. Decisions and open questions

### Decided through `/grill-with-docs` (Product Owner, 2026-12-08)

| # | Decision |
|---|---|
| 2 | A reading is `Stale` when it is older than twice the source's normal update interval. The number is set after the connectivity spike (OI-34). |
| 3 | Only an `Event Coordinator` confirms, dismisses and closes an episode. |
| 4 | The starting list of `Protection Action` types, each with its unit: alert through health volunteers (villages), masks handed out (pieces), clean-air rooms opened (rooms), and announcements over village loudspeakers (times). It is a declared list that the Product Owner may extend. |
| 5 | Any Service Unit may record a Protection Action for any subdistrict in the `Geographic Scope`, and the recording unit is kept. |
| 7 | A referral destination is chosen from the Service Units and hospitals in master data, or "other" with a description. Its outcome is recorded later in the same history. |
| 8 | Follow-up frequency is not a criterion. The health officer may supply guidance text that the follow-up view shows; the system never computes or enforces it (OI-26). |
| 9 | Equipment issued to a house, such as an air purifier, is PM2.5 module data that refers to the `Dwelling`, with the dates issued and returned. It is not a field of the registry's Dwelling. |
| 10 | A PM2.5 Episode may be open alongside a Flood Event. Every page shows a strip listing each open event and episode (`docs/design/information-architecture.md`). |
| 11 | Air4Thai is not used in V1, inside or outside the system, and the application does not refer to it. The only source shown is GISTDA open data (ADR-0025). |
| 12 | Units are told of a confirmed episode outside the system, with only the episode's name and area. Every record made in the field carries an `Effective Time` beside the time it was entered. |

### Still open

Nobody building from this brief may settle these by assumption.

| # | Question | Owner |
|---|---|---|
| 1 | Episode start and end rules: level, duration and how an episode ends (OI-26, OI-21). | Health officer, Phrae provincial health office |
| 6 | The Warning-sign Screening items (OI-26). | Health officer |

**Binding constraints:**
- PM2.5 module: ADR-0024 and ADR-0025.
- Authorization: ADR-0009.
- Audit log: ADR-0029.
- Outside services: ADR-0031.
- `Synthetic Data` only in every design and test artifact: ADR-0018.
- One shared set of components and tokens across modules: ADR-0027.
