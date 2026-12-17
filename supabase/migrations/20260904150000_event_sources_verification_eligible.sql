-- Persist whether an event-source association is eligible to certify event verification
ALTER TABLE public.event_sources
  ADD COLUMN IF NOT EXISTS verification_eligible boolean NOT NULL DEFAULT true;
