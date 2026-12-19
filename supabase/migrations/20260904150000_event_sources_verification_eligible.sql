-- Persist whether an event-source association is eligible to certify event verification.
-- Legacy / unchecked links default to false until a trusted writer or reviewed backfill establishes the association.
ALTER TABLE public.event_sources
  ADD COLUMN IF NOT EXISTS verification_eligible boolean NOT NULL DEFAULT false;

-- If an earlier draft of this migration ran with DEFAULT true, reset the column default
-- and mark unchecked legacy rows false unless explicitly established by a trusted writer.
ALTER TABLE public.event_sources
  ALTER COLUMN verification_eligible SET DEFAULT false;
