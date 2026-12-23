-- Owner: Platform Layer. Becoming Activated names each review by kind (ADR-0040; #75).

-- One reference for each review ADR-0015 requires of a change to Activated: references
-- only, never personal data. A suspension or a Retirement cites none, so all three are
-- NULL there, as they are on every row written before this migration, whose references
-- were a plain list in review_references and name no kind.
--
-- Additive (expand): review_references stays, and is still written, so a Worker deployed
-- before this migration reads and writes the history as it did. Dropping it is a later
-- migration of its own (contract), once no deployed Worker reads it.
ALTER TABLE platform_module_status_change ADD COLUMN purpose_and_legal_basis_review_reference TEXT;
ALTER TABLE platform_module_status_change ADD COLUMN security_review_reference TEXT;
ALTER TABLE platform_module_status_change ADD COLUMN migration_verification_reference TEXT;
