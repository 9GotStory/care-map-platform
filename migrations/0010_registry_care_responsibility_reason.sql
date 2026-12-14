-- Owner: Vulnerable Person Registry (ADR-0007; Spec #4, #53). Why a Primary
-- Responsible Unit was assigned: every District Health Office decision states a
-- reason, kept with the version it wrote (Spec #4 story 10). Synthetic Data only
-- until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): a nullable column, so every version written before this
-- migration (a registration states no reason) stays valid.
ALTER TABLE registry_care_responsibility_version ADD COLUMN reason TEXT;
