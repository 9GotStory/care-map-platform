-- Owner: Vulnerable Person Registry (Spec #4, Transfer Request; #59). What became of a Transfer
-- request, kept apart from the request itself (migration 0014). Synthetic Data only until the
-- Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): a request with no outcome here is pending, as every one was before.

-- Decided by the District Health Office, withdrawn by the unit that asked, or cancelled because
-- nothing was left to transfer. A request has one outcome, for good; only a cancellation, which
-- nobody decides, states its cause in place of a reason.
CREATE TABLE registry_transfer_outcome (
  request_id TEXT PRIMARY KEY REFERENCES registry_transfer_request (request_id),
  outcome TEXT NOT NULL CHECK (outcome IN ('approved', 'rejected', 'withdrawn', 'cancelled')),
  reason TEXT CHECK (length(trim(reason)) > 0),
  cancelled_because TEXT CHECK (cancelled_because IN ('deceased', 'registered_in_error')),
  decided_at TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  CHECK ((outcome = 'cancelled') = (cancelled_because IS NOT NULL)),
  CHECK ((outcome = 'cancelled') = (reason IS NULL))
);

CREATE TRIGGER registry_transfer_outcome_no_update BEFORE UPDATE ON registry_transfer_outcome
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
-- Held to a Data Disposition as every row about a Person is (migration 0035).
CREATE TRIGGER registry_transfer_outcome_no_delete BEFORE DELETE ON registry_transfer_outcome
WHEN NOT EXISTS (SELECT 1 FROM registry_disposition_record r
                   JOIN registry_transfer_request t ON t.person_id = r.person_id
                  WHERE t.request_id = OLD.request_id)
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_transfer_outcome_not_in_disposition BEFORE INSERT ON registry_transfer_outcome
WHEN EXISTS (SELECT 1 FROM registry_disposition_approval a
               JOIN registry_transfer_request t ON t.person_id = a.person_id
              WHERE t.request_id = NEW.request_id)
BEGIN SELECT RAISE(ABORT, 'nothing is recorded about a person whose data disposition has started'); END;

-- At most one pending request for a Person (GLOSSARY: Transfer), however close together two are
-- made, and none for a Person nothing can begin for (migrations 0023 and 0027).
CREATE TRIGGER registry_transfer_request_one_pending BEFORE INSERT ON registry_transfer_request
WHEN EXISTS (SELECT 1 FROM registry_transfer_request t
              WHERE t.person_id = NEW.person_id
                AND NOT EXISTS (SELECT 1 FROM registry_transfer_outcome d
                                 WHERE d.request_id = t.request_id))
BEGIN SELECT RAISE(ABORT, 'a transfer request of this person is pending'); END;
CREATE TRIGGER registry_transfer_request_not_after_death BEFORE INSERT ON registry_transfer_request
WHEN (SELECT status FROM registry_vital_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) = 'deceased'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a deceased person'); END;
CREATE TRIGGER registry_transfer_request_only_while_active BEFORE INSERT ON registry_transfer_request
WHEN (SELECT status FROM registry_registration_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) <> 'active'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a person who is not active'); END;
-- Asked for by, and from, the unit responsible at that very moment.
CREATE TRIGGER registry_transfer_request_from_unit_in_effect BEFORE INSERT ON registry_transfer_request
WHEN NEW.current_service_unit_id IS NOT
     (SELECT primary_service_unit_id FROM registry_care_responsibility_version
       WHERE person_id = NEW.person_id ORDER BY version DESC LIMIT 1)
BEGIN SELECT RAISE(ABORT, 'a transfer is requested from the unit responsible'); END;

-- No Transfer passes a pending request by: that one is decided first. An approval records its
-- outcome before the unit it gives.
CREATE TRIGGER registry_care_responsibility_not_past_pending_transfer
BEFORE INSERT ON registry_care_responsibility_version
WHEN NEW.source = 'transfer'
 AND EXISTS (SELECT 1 FROM registry_transfer_request t
              WHERE t.person_id = NEW.person_id
                AND NOT EXISTS (SELECT 1 FROM registry_transfer_outcome d
                                 WHERE d.request_id = t.request_id))
BEGIN SELECT RAISE(ABORT, 'a transfer request of this person is pending'); END;
