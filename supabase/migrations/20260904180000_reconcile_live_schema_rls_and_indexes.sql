-- Migration: 20260904180000_reconcile_live_schema_rls_and_indexes.sql
-- Description: Reconciles live Supabase schema defaults, function search_path hardening,
-- unchecked verification_eligible links on provisional events, child-table RLS publication gating,
-- duplicate index cleanup, and covering FK indexes for REWiND public tables.
-- Streets-Past tables are explicitly untouched.

-- 1. Harden trigger function search_path (Supabase Security Advisor 0011)
CREATE OR REPLACE FUNCTION public.verify_published_event_sources()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'events' THEN
    IF NEW.publication_status = 'published' THEN
      IF NOT EXISTS (SELECT 1 FROM public.event_sources WHERE event_id = NEW.id) THEN
        RAISE EXCEPTION 'Forensic Integrity Violation: Published event % must have at least one valid source link in event_sources (AGENTS.md rigor contract)', NEW.id;
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'event_sources' THEN
    IF EXISTS (
      SELECT 1 FROM public.events
      WHERE id = OLD.event_id AND publication_status = 'published'
    ) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.event_sources
        WHERE event_id = OLD.event_id
      ) THEN
        RAISE EXCEPTION 'Forensic Integrity Violation: Published event % must have at least one valid source link in event_sources (AGENTS.md rigor contract)', OLD.event_id;
      END IF;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

-- 2. Reconcile fail-closed defaults on claims, event_topics, and event_person_location_sources
ALTER TABLE public.claims
  ALTER COLUMN claim_status SET DEFAULT 'PROVISIONAL',
  ALTER COLUMN epistemic_class SET DEFAULT 'unknown';

ALTER TABLE public.event_topics
  ALTER COLUMN relationship_type SET DEFAULT 'primary-topic';

ALTER TABLE public.event_person_location_sources
  ADD COLUMN IF NOT EXISTS confidence text NOT NULL DEFAULT 'limited';

-- 3. Repair unchecked event_sources.verification_eligible flags on provisional events
-- that lack a real verified-http-fetch record in public.source_fetches.
UPDATE public.event_sources es
SET verification_eligible = false
FROM public.events e
WHERE e.id = es.event_id
  AND e.verification_status = 'provisional'
  AND es.verification_eligible = true
  AND NOT EXISTS (
    SELECT 1
    FROM public.source_fetches sf
    WHERE sf.source_id = es.source_id
      AND sf.fetch_provenance = 'verified-http-fetch'
  );

-- 4. Tighten child-table RLS SELECT policies on REWiND public tables to gate on parent publication_status = 'published'
DROP POLICY IF EXISTS "Allow public read on person_aliases" ON public.person_aliases;
CREATE POLICY "Allow public read on person_aliases"
  ON public.person_aliases FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.people p
      WHERE p.id = person_aliases.person_id
        AND p.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on person_roles" ON public.person_roles;
CREATE POLICY "Allow public read on person_roles"
  ON public.person_roles FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.people p
      WHERE p.id = person_roles.person_id
        AND p.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on event_sources" ON public.event_sources;
CREATE POLICY "Allow public read on event_sources"
  ON public.event_sources FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_sources.event_id
        AND e.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on event_titles" ON public.event_titles;
CREATE POLICY "Allow public read on event_titles"
  ON public.event_titles FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_titles.event_id
        AND e.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on event_topics" ON public.event_topics;
CREATE POLICY "Allow public read on event_topics"
  ON public.event_topics FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_topics.event_id
        AND e.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on event_organisations" ON public.event_organisations;
CREATE POLICY "Allow public read on event_organisations"
  ON public.event_organisations FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_organisations.event_id
        AND e.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on event_broadcasts" ON public.event_broadcasts;
CREATE POLICY "Allow public read on event_broadcasts"
  ON public.event_broadcasts FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_broadcasts.event_id
        AND e.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on event_location_sequences" ON public.event_location_sequences;
CREATE POLICY "Allow public read on event_location_sequences"
  ON public.event_location_sequences FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_location_sequences.event_id
        AND e.publication_status = 'published'
    )
  );

DROP POLICY IF EXISTS "Allow public read on media_assets" ON public.media_assets;
CREATE POLICY "Allow public read on media_assets"
  ON public.media_assets FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = media_assets.event_id
        AND e.publication_status = 'published'
    )
  );

-- 5. Remove duplicate index on public.people (Supabase Performance Advisor 0009)
DROP INDEX IF EXISTS public.idx_people_pub_status;

-- 6. Add covering indexes on core unindexed REWiND foreign keys
CREATE INDEX IF NOT EXISTS idx_person_roles_person_id ON public.person_roles (person_id);
CREATE INDEX IF NOT EXISTS idx_source_fetches_source_id ON public.source_fetches (source_id);
CREATE INDEX IF NOT EXISTS idx_review_decisions_candidate_id ON public.review_decisions (candidate_id);
CREATE INDEX IF NOT EXISTS idx_candidate_events_duplicate_match_id ON public.candidate_events (duplicate_match_id);
CREATE INDEX IF NOT EXISTS idx_place_aliases_place_id ON public.place_aliases (place_id);
CREATE INDEX IF NOT EXISTS idx_venue_areas_venue_id ON public.venue_areas (venue_id);
CREATE INDEX IF NOT EXISTS idx_event_person_locations_venue_id ON public.event_person_locations (venue_id);
CREATE INDEX IF NOT EXISTS idx_event_person_locations_place_id ON public.event_person_locations (place_id);
CREATE INDEX IF NOT EXISTS idx_claims_source_id ON public.claims (source_id);
CREATE INDEX IF NOT EXISTS idx_quotes_source_id ON public.quotes (source_id);
