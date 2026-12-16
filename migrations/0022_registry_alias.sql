-- Owner: Vulnerable Person Registry (ADR-0004, ADR-0006; #113). Where a merged-away Person ID
-- or Dwelling ID leads: to the ID chosen to stand. Every fact keeps the ID it was recorded
-- under. Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).

-- An alias leads straight to the ID that stands, never to another alias. When the ID an alias
-- leads to is itself merged away, the alias gets its next version, from that later merge; the
-- latest version is in force. `subject_kind` says what both IDs name, as for a Work Item, so no
-- foreign key fits. merge_id names the merge that made it, whose own record comes with #61 and #63.
CREATE TABLE registry_alias (
  subject_kind TEXT NOT NULL CHECK (subject_kind IN ('person', 'dwelling')),
  alias_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  standing_id TEXT NOT NULL,
  merge_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (subject_kind, alias_id, version),
  CHECK (alias_id <> standing_id)
);

-- Which aliases lead to an ID is asked as often as where one leads.
CREATE INDEX registry_alias_standing ON registry_alias (subject_kind, standing_id);

-- One step, held by the database: an alias never leads to another alias, and an ID that
-- aliases still lead to is not merged away until they lead to the one that stands after it.
CREATE TRIGGER registry_alias_one_step BEFORE INSERT ON registry_alias
WHEN EXISTS (SELECT 1 FROM registry_alias l
              WHERE l.subject_kind = NEW.subject_kind AND l.alias_id = NEW.standing_id)
  OR EXISTS (SELECT 1 FROM registry_alias l
              WHERE l.subject_kind = NEW.subject_kind AND l.standing_id = NEW.alias_id
                AND l.version = (SELECT MAX(version) FROM registry_alias
                                  WHERE subject_kind = l.subject_kind AND alias_id = l.alias_id))
BEGIN SELECT RAISE(ABORT, 'a registry alias never leads to another alias'); END;

-- Append-only: nothing ends an alias yet. Undoing a merge (#62) and disposing of an alias
-- (ADR-0011) bring their own migrations.
CREATE TRIGGER registry_alias_no_update BEFORE UPDATE ON registry_alias
BEGIN SELECT RAISE(ABORT, 'registry aliases are append-only'); END;
CREATE TRIGGER registry_alias_no_delete BEFORE DELETE ON registry_alias
BEGIN SELECT RAISE(ABORT, 'registry aliases are append-only'); END;
