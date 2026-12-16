-- Owner: Vulnerable Person Registry (Spec #4, Records the registry keeps; #60). The pairs
-- the District Health Office decided are not the same Person, or not the same Dwelling.
-- Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).

-- A pair is unordered and marked once: its two IDs are kept in order, whichever of the two
-- was registered first. Like a Work Item's subject, they name a Person or a Dwelling by
-- `subject_kind`, so no foreign key fits both. Every duplicate check consults it, so a marked pair is never raised again.
CREATE TABLE registry_not_same_mark (
  subject_kind TEXT NOT NULL CHECK (subject_kind IN ('person', 'dwelling')),
  first_id TEXT NOT NULL,
  second_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  decided_at TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  PRIMARY KEY (subject_kind, first_id, second_id),
  CHECK (first_id < second_id)
);

-- Append-only, as the decision that made it is.
CREATE TRIGGER registry_not_same_mark_no_update BEFORE UPDATE ON registry_not_same_mark
BEGIN SELECT RAISE(ABORT, 'registry not-the-same marks are append-only'); END;
CREATE TRIGGER registry_not_same_mark_no_delete BEFORE DELETE ON registry_not_same_mark
BEGIN SELECT RAISE(ABORT, 'registry not-the-same marks are append-only'); END;

-- A queue is read whole, and a pair is looked for by its two IDs before it is raised.
CREATE INDEX registry_work_item_queue ON registry_work_item (queue, values_key);
