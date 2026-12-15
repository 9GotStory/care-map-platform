-- Owner: Vulnerable Person Registry (Spec #4, Records the registry keeps; #55). The
-- Work Items the District Health Office decides, and each one's decision.
-- Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): the items of migration 0009 are copied here and read from
-- here on. Their old table stays, no longer written to; contracting it comes later.

-- An item says that a person has something to examine, and on what. Its type is
-- declared, with its version, by the Module that owns it (ADR-0015), so no list of
-- types is fixed here. Raising one corrects nothing and chooses no value as true.
CREATE TABLE registry_work_item (
  item_id TEXT PRIMARY KEY,
  queue TEXT NOT NULL CHECK (queue IN
    ('data_quality_review', 'registration_review', 'possible_duplicate')),
  item_type TEXT NOT NULL,
  item_type_version INTEGER NOT NULL CHECK (item_type_version >= 1),
  owner_module_id TEXT NOT NULL,
  subject_kind TEXT NOT NULL CHECK (subject_kind IN ('person', 'dwelling')),
  subject_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN
    ('migration', 'import_batch', 'automatic_check', 'unit_report', 'registration')),
  -- What it was raised on: an array of {reference, sourceRecord}. A reference is the
  -- owner's own and is never read by anyone else; a Source Record is named where one exists.
  evidence TEXT NOT NULL CHECK (json_valid(evidence) AND json_type(evidence) = 'array'),
  -- The values it questions, as the owner writes them: once they are confirmed as they
  -- stand, they are not questioned again (story 44).
  values_key TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opened_by TEXT NOT NULL
);

CREATE INDEX registry_work_item_subject ON registry_work_item (subject_kind, subject_id);

-- The decision that resolved an item, at most one (story 18), always with its reason. An
-- outcome other than "confirmed" was carried out by a named operation, recorded by its
-- action and what it was performed on.
CREATE TABLE registry_work_item_resolution (
  item_id TEXT PRIMARY KEY REFERENCES registry_work_item (item_id),
  outcome TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  operation_action TEXT,
  operation_reference TEXT,
  -- The values that were confirmed, which may have changed since the item was raised.
  values_key TEXT,
  decided_at TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  CHECK ((outcome = 'confirmed') = (operation_action IS NULL)),
  CHECK ((outcome = 'confirmed') = (values_key IS NOT NULL)),
  CHECK ((operation_action IS NULL) = (operation_reference IS NULL))
);

-- Append-only: an item and its decision are never edited or removed.
CREATE TRIGGER registry_work_item_no_update BEFORE UPDATE ON registry_work_item
BEGIN SELECT RAISE(ABORT, 'registry work items are append-only'); END;
CREATE TRIGGER registry_work_item_no_delete BEFORE DELETE ON registry_work_item
BEGIN SELECT RAISE(ABORT, 'registry work items are append-only'); END;
CREATE TRIGGER registry_work_item_resolution_no_update
BEFORE UPDATE ON registry_work_item_resolution
BEGIN SELECT RAISE(ABORT, 'registry work item resolutions are append-only'); END;
CREATE TRIGGER registry_work_item_resolution_no_delete
BEFORE DELETE ON registry_work_item_resolution
BEGIN SELECT RAISE(ABORT, 'registry work item resolutions are append-only'); END;

-- The items raised so far, none of them decided. The check used to raise one at every
-- correction that still did not match; now at most one is open, so the one opened first
-- is kept, and the others stay in the old table. Positions in a values key are in
-- millionths of a degree, as village-check.ts writes them.
INSERT INTO registry_work_item (item_id, queue, item_type, item_type_version, owner_module_id,
  subject_kind, subject_id, origin, evidence, values_key, opened_at, opened_by)
SELECT q.item_id, 'data_quality_review', q.item_type, q.item_type_version, 'registry',
       q.subject_kind, q.subject_id, 'automatic_check',
       json_array(json_object('reference', json(q.evidence), 'sourceRecord', NULL)),
       a.village_code || '|' || CAST(ROUND(a.latitude * 1000000) AS INTEGER)
         || '|' || CAST(ROUND(a.longitude * 1000000) AS INTEGER),
       q.opened_at, q.opened_by
  FROM registry_data_quality_review_item q
  JOIN registry_dwelling_address_version a
    ON a.dwelling_id = q.subject_id AND a.version = json_extract(q.evidence, '$.addressVersion')
 WHERE NOT EXISTS (
   SELECT 1 FROM registry_data_quality_review_item earlier
    WHERE earlier.item_type = q.item_type AND earlier.subject_kind = q.subject_kind
      AND earlier.subject_id = q.subject_id
      AND (earlier.opened_at, earlier.item_id) < (q.opened_at, q.item_id));

-- Who lives at a Dwelling is asked for every item about one.
CREATE INDEX registry_residence_version_dwelling ON registry_residence_version (dwelling_id);
