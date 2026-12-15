-- Owner: PM2.5 (ADR-0014, ADR-0025; #41). Air Quality Readings as the one configured
-- provider supplied them. Environmental data about a place, never about a Person.
-- Synthetic Data only until the provider is approved (OI-20, OI-34).
--
-- Expand only (ADR-0028). A subdistrict is named by its code, held without a key to
-- the registry's tables.

-- One reading per source, subdistrict, averaging period and data time, so that a
-- reading retrieved twice is stored once. A missing value has no row: it is never
-- stored as nought. value is in micrograms per cubic metre.
CREATE TABLE pm25_air_quality_reading (
  source_id TEXT NOT NULL,
  subdistrict_code TEXT NOT NULL CHECK (length(subdistrict_code) = 6 AND subdistrict_code NOT GLOB '*[^0-9]*'),
  averaging_period TEXT NOT NULL CHECK (averaging_period IN ('1h', '24h')),
  data_time TEXT NOT NULL,
  value REAL NOT NULL CHECK (typeof(value) = 'real' AND value >= 0),
  nature TEXT NOT NULL CHECK (nature IN ('satellite_derived')),
  retrieved_at TEXT NOT NULL,
  PRIMARY KEY (source_id, subdistrict_code, averaging_period, data_time)
);

CREATE TRIGGER pm25_air_quality_reading_no_update BEFORE UPDATE ON pm25_air_quality_reading
BEGIN SELECT RAISE(ABORT, 'an Air Quality Reading is never overwritten'); END;

-- Each time readings were retrieved: the next one is due once the source's update
-- interval has passed.
CREATE TABLE pm25_retrieval (
  retrieval_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  started_at TEXT NOT NULL
);
CREATE INDEX pm25_retrieval_latest ON pm25_retrieval (source_id, started_at);

-- What a retrieval came to for each subdistrict: readings, or why there was no usable
-- value. It holds no figure and no personal data.
CREATE TABLE pm25_retrieval_outcome (
  retrieval_id TEXT NOT NULL REFERENCES pm25_retrieval (retrieval_id),
  subdistrict_code TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN (
    'retrieved', 'provider_failure', 'timeout', 'missing_from_response', 'absent_or_invalid'
  )),
  PRIMARY KEY (retrieval_id, subdistrict_code)
);
