# What D1 itself enforces on the Audit Log

Spike note for OI-33, written with the Audit Log's table (`migrations/0001_user_account_and_audit_log.sql`, `9GotStory/care-map#354`) on **2026-12-26**. Every statement below was run against the Local D1 Runtime, not against a remote database.

## What the database refuses

Three triggers on `audit_log` refuse, with an error, any statement that would change or remove an entry:

| Statement | Result |
|---|---|
| `UPDATE`, `UPDATE OR REPLACE` | Refused |
| `DELETE` | Refused |
| `INSERT OR REPLACE` over an existing entry | Refused. SQLite removes the old row without firing a `DELETE` trigger, so this needs a trigger of its own |
| `INSERT ... ON CONFLICT DO UPDATE` over an existing entry | Refused |
| `DELETE` of a User Account that has an entry | Refused by the foreign key |

So no mistake in the Worker's ordinary SQL can change an entry. The tests of the Audit Log hold the first three.

## What it does not stop

D1 has one level of access: whoever can run SQL on the database can run any SQL. There is no user who may only insert.

- Dropping a trigger, and then changing or removing entries. Dropping or renaming the whole table.
- Inserting an entry that is false, or that carries an earlier time.
- Replacing a User Account (`INSERT OR REPLACE`), which leaves its entries under the same number with another name. The Worker never does this.
- Restoring the database to an earlier moment with Time Travel, or deleting it. Entries after that moment are gone.

Those who can do it are the Operator, anyone holding an API token with write access to D1, and any deployed code, a migration included.

## What follows

- For the Worker and its bugs, the triggers are enough. Against someone with access to the database they are a hindrance and not a protection.
- A chain of hashes inside the same table would not change that by itself: whoever can rewrite the table can compute the chain again. It shows tampering only when its latest value is regularly kept somewhere the same person cannot write.
- Whether that is wanted, and where such a copy would be kept, is decided before real data: the Product Owner put it off on 2026-12-26. Nothing is built for it. It stays open in OI-33.
- Removing entries at the end of a retention period (OI-12) needs a migration that lifts the `DELETE` trigger, or a rule the trigger itself allows. It cannot be done by accident.
