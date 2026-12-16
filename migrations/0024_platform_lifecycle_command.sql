-- Owner: Platform Layer. Lifecycle Commands (ADR-0013; #21) travel the outbox: a command is an
-- event of the platform's own, with a delivery to each Module that must carry it out.
--
-- Expand only (ADR-0028): a nullable column. How a delivered command ended: carried out, or
-- withdrawn because what it was sent for no longer stood, as when a death was corrected before
-- the Module acted. Null for a Domain Event, and for a command still to be carried out.
ALTER TABLE platform_outbox_delivery ADD COLUMN outcome TEXT
  CHECK (outcome IN ('carried_out', 'withdrawn'));

-- Which Modules have yet to act on a Person is asked each time their page is opened.
CREATE INDEX platform_outbox_event_aggregate
  ON platform_outbox_event (event_type, aggregate_id, aggregate_version);
