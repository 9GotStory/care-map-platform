---
status: accepted
---

# Authorization is deny-by-default, has four dimensions, and is separate from where a user works

**Amended by ADR-0041 (2026-12-10):** a System Administrator still has no access to health data by default, but may now grant it to themselves; the change is recorded in the Audit Log. The text below records the original decision.

**Amended by ADR-0044 (2026-12-25):** a unit's reach comes from the source: the people of its unit, the people of its Service Area, and the Persons it supports. The text below records the original decision.

The legacy Care Map has three roles (`viewer`, `supervisor`, `admin`) whose names do not match what they allow: a `viewer` can edit, an `admin` sees every health record, and anyone whose unit code is `00588` has full access whatever their role. Listing every patient is not audited at all. In the replatformed system authentication, authorization and `Care Responsibility` are three separate things. Authorization combines roles with attribute-based rules, denies by default, and defines every `Permission` along four dimensions: action, `Organization Scope`, `Module Scope` and `Field-level Access`. One central authorization service decides for the registry and every `Module`; a module may add permissions of its own without changing the registry.

V1 has three kinds of user only: `Service Unit Staff`, `District Health Office Staff` and `System Administrator`. Health volunteers, caregivers and outside agencies have no accounts.

## Considered Options

- **Keep roles tied to the unit a user belongs to:** Rejected because it grants access by workplace instead of by duty, which is how the `00588` exception arose.
- **Let each module implement its own access checks:** Rejected because the same person's data would be protected differently in each module, and cross-module tests would have nothing common to assert against.
- **Give outside responders accounts:** Rejected for V1; they receive a purpose-limited `Handoff Export` instead.

## Consequences

- A user may hold several roles and permissions according to assigned duties.
- A `Primary Responsible Unit` reaches data according to duty and need, not every field automatically. A `Supporting Care Unit` reaches only what its scope of responsibility and granted permissions cover.
- `District Health Office Staff` need district-level permission granted explicitly. The unit code `00588` is never an authorization exception.
- A `System Administrator` has no access to health data by default and cannot grant it to themselves without approval.
- `Emergency Access` is break-glass: limited by event, area, data, actions and duration, with a reason and after-the-fact review. It does not include exporting or editing everything.
- A `Handoff Export` is limited by purpose, recipient and mission, with an audit trail and measures against leakage.
- Authorization is checked on the server for every request, including list, detail, search, map, dashboard and export.
- The audit log is written on the server, records both granted and denied access as policy requires, and holds no health data or identifiers it does not need (ADR-0029 tightens this to none at all).
- Revoking a permission takes effect on the next access; it does not wait for a session to expire.
- Automated authorization tests cover access across service units, across modules, privilege escalation and direct API access.
- Decided separately: identity provider (ADR-0020), encryption and masking (ADR-0022), legal basis (ADR-0010), data retention (ADR-0011) and the audit log itself (ADR-0029).
