-- Owner: Vulnerable Person Registry (ADR-0008; #22). Synthetic Data only until the Real-Data
-- Gate (ADR-0018, ADR-0034).
--
-- Held by the database, as for a death (migration 0023): nothing that places a Person in the
-- registry begins while their Registration Status is not Active, however close together the two
-- are saved. A Person being registered has no status yet, so theirs begin freely.
--
-- Expand only (ADR-0028): no row written before this migration changes.

CREATE TRIGGER registry_residence_only_while_active BEFORE INSERT ON registry_residence_version
WHEN (SELECT status FROM registry_registration_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) <> 'active'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a person who is not active'); END;
CREATE TRIGGER registry_membership_only_while_active
BEFORE INSERT ON registry_vulnerability_membership_version
WHEN NEW.state = 'member'
 AND (SELECT status FROM registry_registration_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) <> 'active'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a person who is not active'); END;
CREATE TRIGGER registry_care_responsibility_only_while_active
BEFORE INSERT ON registry_care_responsibility_version
WHEN NEW.primary_service_unit_id IS NOT NULL
 AND (SELECT status FROM registry_registration_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) <> 'active'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a person who is not active'); END;
CREATE TRIGGER registry_supporting_care_unit_only_while_active
BEFORE INSERT ON registry_supporting_care_unit
WHEN (SELECT status FROM registry_registration_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) <> 'active'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a person who is not active'); END;
CREATE TRIGGER registry_membership_request_only_while_active
BEFORE INSERT ON registry_membership_request
WHEN (SELECT status FROM registry_registration_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) <> 'active'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a person who is not active'); END;
