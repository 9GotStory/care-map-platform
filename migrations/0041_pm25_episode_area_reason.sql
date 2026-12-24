-- Owner: PM2.5 (ADR-0014, ADR-0025; #48). Why an episode's area was changed, kept with each
-- change. No Person is named. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). The first version is the area chosen at confirmation, and has no
-- reason of its own.
ALTER TABLE pm25_episode_area_version ADD COLUMN reason TEXT
  CHECK (reason IS NULL OR length(trim(reason)) > 0);

CREATE TRIGGER pm25_episode_area_version_reasoned BEFORE INSERT ON pm25_episode_area_version
WHEN NEW.version > 1 AND NEW.reason IS NULL
BEGIN SELECT RAISE(ABORT, 'a change of a PM2.5 Episode area needs a reason'); END;
