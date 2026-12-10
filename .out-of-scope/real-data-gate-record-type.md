# A type for the record of a Real-Data Gate approval

`REAL_DATA_GATE` declares each approval ADR-0034 requires before real data, as
`approval=record` pairs (ADR-0039). The approval half is typed
(`RealDataGateApproval`), so a misspelt or unknown approval is refused when the
Worker starts. The record half (the reference to the document that holds the
approval) stays a plain `string`, and we decided not to give it a type of its own.

## Why this is out of scope

The record is read in exactly one place: the configuration check that decides
whether each named approval points at a record at all. It is not parsed, compared,
stored or passed on; the platform never needs to know what a record reference
looks like, only that one was given. A dedicated type would have no rule to
carry, so it would be a name for `string` rather than a concept, which is the
Speculative Generality our reviews ask us to avoid.

This should be revisited only if the platform starts to _do_ something with the
record: check its format, look it up, show it on a screen, or carry it into the
Audit Log. Then the type earns its place, with the rule it enforces.

## Prior requests

- 9GotStory/care-map#68: "Decide whether a Real-Data Gate approval's record needs its own type"
