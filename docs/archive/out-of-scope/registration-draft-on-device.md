# A registration draft kept on the device

The registration form is never saved as a draft in the browser. This rules out
localStorage, sessionStorage and IndexedDB, and Spec #1 already rules out a
draft on the server. If staff leave the form with unsaved changes, the form
warns them (9GotStory/care-map#108). If the tab is closed or ended anyway, what
they typed is lost.

## Why this is out of scope

A half-filled registration is personal data, and part of it is health data:

- a Person's name, sex and Date of Birth;
- why they have no national ID number;
- their house and village;
- their ADL score.

Kept in the browser, it would sit at rest on a phone that staff often share in
the field. It would be outside every control the registry relies on:

- Organization Scope, which is checked on the server for each request;
- the Audit Log, which records who read what;
- the retention the Processing Declaration will set;
- disposition.

Anyone who picks up the phone next could read it, and nothing would record that
they did. Signing out would not clear it unless every exit path remembered to,
and a phone that is lost or reset keeps it.

The cost of losing a form is a few minutes of retyping on a doorstep. The cost
of a leaked draft is a vulnerable Person's health data outside the system. A
warning before leaving covers the common accident, which is leaving the page by
mistake.

Reconsider only with an ADR on personal data at rest on devices that settles
encryption, expiry, clearing on sign-out and the PDPA view, together with the
Purpose and Legal Basis Review (OI-08, OI-09).

## Prior requests

- 9GotStory/care-map#108: "Warn before leaving the registration form with
  unsaved changes" (the draft-on-device option raised in its discussion)
