-- Owner: Vulnerable Person Registry (ADR-0011, ADR-0014; #25). A Person's Data Disposition: its
-- review, the approval that starts it, and its Disposition Record. Nothing is due until OI-12 sets
-- a retention period. Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): no row written before this migration changes.
--
-- The Person is named by ID and without a key: these rows outlive the Person's own, and say no
-- more about them than which policy applied and how many records of each kind there were. A Person
-- ID here is still personal data (GLOSSARY: Disposition Record).

-- A review states what was found due, and on what: the data's state it was given for. A later one
-- replaces it, and one whose data has changed since allows no approval.
CREATE TABLE registry_disposition_review (
  disposition_id TEXT NOT NULL PRIMARY KEY,
  person_id TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('permanent_deletion')),
  held TEXT NOT NULL CHECK (json_valid(held)),
  module_holdings TEXT NOT NULL CHECK (json_valid(module_holdings)),
  reviewed_at TEXT NOT NULL,
  reviewed_by TEXT NOT NULL
);
CREATE INDEX registry_disposition_review_person ON registry_disposition_review (person_id);

-- The approval starts the disposition, once for a Person and for good.
CREATE TABLE registry_disposition_approval (
  disposition_id TEXT NOT NULL PRIMARY KEY REFERENCES registry_disposition_review (disposition_id),
  person_id TEXT NOT NULL UNIQUE,
  approved_at TEXT NOT NULL,
  approved_by TEXT NOT NULL
);

-- The Disposition Record: what was disposed of, by which Modules, and when it was complete.
CREATE TABLE registry_disposition_record (
  disposition_id TEXT NOT NULL PRIMARY KEY REFERENCES registry_disposition_approval (disposition_id),
  person_id TEXT NOT NULL UNIQUE,
  disposed TEXT NOT NULL CHECK (json_valid(disposed)),
  confirmations TEXT NOT NULL CHECK (json_valid(confirmations)),
  completed_at TEXT NOT NULL
);

-- Reviewed by one person and approved by another, held by the database.
CREATE TRIGGER registry_disposition_approval_by_another BEFORE INSERT ON registry_disposition_approval
WHEN EXISTS (SELECT 1 FROM registry_disposition_review
              WHERE disposition_id = NEW.disposition_id AND reviewed_by = NEW.approved_by)
BEGIN SELECT RAISE(ABORT, 'a data disposition is approved by someone other than its reviewer'); END;

-- Append-only, each of them.
CREATE TRIGGER registry_disposition_review_no_update BEFORE UPDATE ON registry_disposition_review
BEGIN SELECT RAISE(ABORT, 'a data disposition is never rewritten'); END;
CREATE TRIGGER registry_disposition_review_no_delete BEFORE DELETE ON registry_disposition_review
BEGIN SELECT RAISE(ABORT, 'a data disposition is never removed'); END;
CREATE TRIGGER registry_disposition_approval_no_update BEFORE UPDATE ON registry_disposition_approval
BEGIN SELECT RAISE(ABORT, 'a data disposition is never rewritten'); END;
CREATE TRIGGER registry_disposition_approval_no_delete BEFORE DELETE ON registry_disposition_approval
BEGIN SELECT RAISE(ABORT, 'a data disposition is never removed'); END;
CREATE TRIGGER registry_disposition_record_no_update BEFORE UPDATE ON registry_disposition_record
BEGIN SELECT RAISE(ABORT, 'a data disposition is never rewritten'); END;
CREATE TRIGGER registry_disposition_record_no_delete BEFORE DELETE ON registry_disposition_record
BEGIN SELECT RAISE(ABORT, 'a data disposition is never removed'); END;

-- Once approved, nothing more is recorded about the Person, whoever writes it and however close
-- together the two are saved (BEH-016). The rows are the same ones the final step deletes.
CREATE TRIGGER registry_person_not_in_disposition BEFORE INSERT ON registry_person
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_person_identity_version_not_in_disposition BEFORE INSERT ON registry_person_identity_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_recorded_age_version_not_in_disposition BEFORE INSERT ON registry_recorded_age_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_national_id_answer_version_not_in_disposition BEFORE INSERT ON registry_national_id_answer_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_residence_version_not_in_disposition BEFORE INSERT ON registry_residence_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_residence_end_not_in_disposition BEFORE INSERT ON registry_residence_end
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_adl_assessment_not_in_disposition BEFORE INSERT ON registry_adl_assessment
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_vulnerability_membership_version_not_in_disposition BEFORE INSERT ON registry_vulnerability_membership_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_care_responsibility_version_not_in_disposition BEFORE INSERT ON registry_care_responsibility_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_registration_status_version_not_in_disposition BEFORE INSERT ON registry_registration_status_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_vital_status_version_not_in_disposition BEFORE INSERT ON registry_vital_status_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_none_fact_version_not_in_disposition BEFORE INSERT ON registry_none_fact_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_primary_caregiver_version_not_in_disposition BEFORE INSERT ON registry_primary_caregiver_version
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_device_dependency_not_in_disposition BEFORE INSERT ON registry_device_dependency
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_contact_number_not_in_disposition BEFORE INSERT ON registry_contact_number
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_transfer_request_not_in_disposition BEFORE INSERT ON registry_transfer_request
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_supporting_care_unit_not_in_disposition BEFORE INSERT ON registry_supporting_care_unit
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_temporary_reason_not_in_disposition BEFORE INSERT ON registry_temporary_reason
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_temporary_reason_end_not_in_disposition BEFORE INSERT ON registry_temporary_reason_end
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_membership_request_not_in_disposition BEFORE INSERT ON registry_membership_request
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = NEW.person_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_care_network_member_not_in_disposition BEFORE INSERT ON registry_care_network_member
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id IN (NEW.person_id, NEW.linked_person_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_adl_assessment_error_not_in_disposition BEFORE INSERT ON registry_adl_assessment_error
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = (SELECT person_id FROM registry_adl_assessment WHERE assessment_id = NEW.assessment_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_care_network_member_end_not_in_disposition BEFORE INSERT ON registry_care_network_member_end
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = (SELECT person_id FROM registry_care_network_member WHERE member_id = NEW.member_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_device_dependency_end_not_in_disposition BEFORE INSERT ON registry_device_dependency_end
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = (SELECT person_id FROM registry_device_dependency WHERE entry_id = NEW.entry_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_contact_number_end_not_in_disposition BEFORE INSERT ON registry_contact_number_end
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = (SELECT person_id FROM registry_contact_number WHERE number_id = NEW.number_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_supporting_care_unit_end_not_in_disposition BEFORE INSERT ON registry_supporting_care_unit_end
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id = (SELECT person_id FROM registry_supporting_care_unit WHERE entry_id = NEW.entry_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_work_item_not_in_disposition BEFORE INSERT ON registry_work_item
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE NEW.subject_kind = 'person'
              AND person_id IN (NEW.subject_id, json_extract(NEW.evidence, '$[0].reference.personId')))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_work_item_resolution_not_in_disposition BEFORE INSERT ON registry_work_item_resolution
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE person_id IN (
              SELECT subject_id FROM registry_work_item
               WHERE item_id = NEW.item_id AND subject_kind = 'person'
              UNION SELECT json_extract(evidence, '$[0].reference.personId') FROM registry_work_item
               WHERE item_id = NEW.item_id AND subject_kind = 'person'))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_not_same_mark_not_in_disposition BEFORE INSERT ON registry_not_same_mark
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE NEW.subject_kind = 'person'
              AND person_id IN (NEW.first_id, NEW.second_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
CREATE TRIGGER registry_alias_not_in_disposition BEFORE INSERT ON registry_alias
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval WHERE NEW.subject_kind = 'person'
              AND person_id IN (NEW.alias_id, NEW.standing_id))
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;
-- Still append-only, but for the final step: a row about a Person is deleted only in the change
-- that writes their Disposition Record, or after it.
DROP TRIGGER registry_person_no_delete;
CREATE TRIGGER registry_person_no_delete BEFORE DELETE ON registry_person
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_person_identity_version_no_delete;
CREATE TRIGGER registry_person_identity_version_no_delete BEFORE DELETE ON registry_person_identity_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_recorded_age_version_no_delete;
CREATE TRIGGER registry_recorded_age_version_no_delete BEFORE DELETE ON registry_recorded_age_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_national_id_answer_version_no_delete;
CREATE TRIGGER registry_national_id_answer_version_no_delete BEFORE DELETE ON registry_national_id_answer_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_residence_version_no_delete;
CREATE TRIGGER registry_residence_version_no_delete BEFORE DELETE ON registry_residence_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_residence_end_no_delete;
CREATE TRIGGER registry_residence_end_no_delete BEFORE DELETE ON registry_residence_end
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_adl_assessment_no_delete;
CREATE TRIGGER registry_adl_assessment_no_delete BEFORE DELETE ON registry_adl_assessment
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_vulnerability_membership_version_no_delete;
CREATE TRIGGER registry_vulnerability_membership_version_no_delete BEFORE DELETE ON registry_vulnerability_membership_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_care_responsibility_version_no_delete;
CREATE TRIGGER registry_care_responsibility_version_no_delete BEFORE DELETE ON registry_care_responsibility_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_registration_status_version_no_delete;
CREATE TRIGGER registry_registration_status_version_no_delete BEFORE DELETE ON registry_registration_status_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_vital_status_version_no_delete;
CREATE TRIGGER registry_vital_status_version_no_delete BEFORE DELETE ON registry_vital_status_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_none_fact_version_no_delete;
CREATE TRIGGER registry_none_fact_version_no_delete BEFORE DELETE ON registry_none_fact_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_primary_caregiver_version_no_delete;
CREATE TRIGGER registry_primary_caregiver_version_no_delete BEFORE DELETE ON registry_primary_caregiver_version
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_device_dependency_no_delete;
CREATE TRIGGER registry_device_dependency_no_delete BEFORE DELETE ON registry_device_dependency
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_contact_number_no_delete;
CREATE TRIGGER registry_contact_number_no_delete BEFORE DELETE ON registry_contact_number
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_transfer_request_no_delete;
CREATE TRIGGER registry_transfer_request_no_delete BEFORE DELETE ON registry_transfer_request
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_supporting_care_unit_no_delete;
CREATE TRIGGER registry_supporting_care_unit_no_delete BEFORE DELETE ON registry_supporting_care_unit
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_temporary_reason_no_delete;
CREATE TRIGGER registry_temporary_reason_no_delete BEFORE DELETE ON registry_temporary_reason
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_temporary_reason_end_no_delete;
CREATE TRIGGER registry_temporary_reason_end_no_delete BEFORE DELETE ON registry_temporary_reason_end
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_membership_request_no_delete;
CREATE TRIGGER registry_membership_request_no_delete BEFORE DELETE ON registry_membership_request
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_care_network_member_no_delete;
CREATE TRIGGER registry_care_network_member_no_delete BEFORE DELETE ON registry_care_network_member
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_adl_assessment_error_no_delete;
CREATE TRIGGER registry_adl_assessment_error_no_delete BEFORE DELETE ON registry_adl_assessment_error
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = (SELECT person_id FROM registry_adl_assessment WHERE assessment_id = OLD.assessment_id))
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_care_network_member_end_no_delete;
CREATE TRIGGER registry_care_network_member_end_no_delete BEFORE DELETE ON registry_care_network_member_end
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = (SELECT person_id FROM registry_care_network_member WHERE member_id = OLD.member_id))
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_device_dependency_end_no_delete;
CREATE TRIGGER registry_device_dependency_end_no_delete BEFORE DELETE ON registry_device_dependency_end
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = (SELECT person_id FROM registry_device_dependency WHERE entry_id = OLD.entry_id))
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_contact_number_end_no_delete;
CREATE TRIGGER registry_contact_number_end_no_delete BEFORE DELETE ON registry_contact_number_end
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = (SELECT person_id FROM registry_contact_number WHERE number_id = OLD.number_id))
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_supporting_care_unit_end_no_delete;
CREATE TRIGGER registry_supporting_care_unit_end_no_delete BEFORE DELETE ON registry_supporting_care_unit_end
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id = (SELECT person_id FROM registry_supporting_care_unit WHERE entry_id = OLD.entry_id))
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
DROP TRIGGER registry_work_item_no_delete;
CREATE TRIGGER registry_work_item_no_delete BEFORE DELETE ON registry_work_item
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE OLD.subject_kind = 'person'
              AND person_id IN (OLD.subject_id, json_extract(OLD.evidence, '$[0].reference.personId')))
BEGIN SELECT RAISE(ABORT, 'registry work items are append-only'); END;
DROP TRIGGER registry_work_item_resolution_no_delete;
CREATE TRIGGER registry_work_item_resolution_no_delete BEFORE DELETE ON registry_work_item_resolution
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE person_id IN (
              SELECT subject_id FROM registry_work_item
               WHERE item_id = OLD.item_id AND subject_kind = 'person'
              UNION SELECT json_extract(evidence, '$[0].reference.personId') FROM registry_work_item
               WHERE item_id = OLD.item_id AND subject_kind = 'person'))
BEGIN SELECT RAISE(ABORT, 'registry work item resolutions are append-only'); END;
DROP TRIGGER registry_not_same_mark_no_delete;
CREATE TRIGGER registry_not_same_mark_no_delete BEFORE DELETE ON registry_not_same_mark
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record WHERE OLD.subject_kind = 'person'
              AND person_id IN (OLD.first_id, OLD.second_id))
BEGIN SELECT RAISE(ABORT, 'registry not-the-same marks are append-only'); END;
