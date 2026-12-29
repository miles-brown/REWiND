-- Migration: 20260904200000_reconcile_bio_tables_and_verification_cleanup.sql
-- Description:
--   1. Reconciles biographical extension table columns (person_education, person_career,
--      person_awards, person_works) and event_topics FK/default for BOTH freshly migrated
--      databases (created from 20260904010000) and live production schema.
--   2. Resets unchecked event_sources.verification_eligible = true on non-verified events
--      (provisional, unverified, disputed, retracted) when no qualifying 2xx non-empty
--      verified-http-fetch exists.
--   3. Clears stale correction_reason metadata on active Shimon Peres 2012/2014 companion milestones.
--   4. Drops prefix-redundant idx_person_roles_person_id (covered by idx_person_roles_identity).

-- 1. Reconcile biographical extension tables (strictly additive & idempotent)
ALTER TABLE public.person_education
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS start_date text,
  ADD COLUMN IF NOT EXISTS end_date text,
  ADD COLUMN IF NOT EXISTS qualification text,
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS honours text,
  ADD COLUMN IF NOT EXISTS completed_status text DEFAULT 'completed';

ALTER TABLE public.person_career
  ADD COLUMN IF NOT EXISTS organisation_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS position_title text DEFAULT '',
  ADD COLUMN IF NOT EXISTS occupation_category text,
  ADD COLUMN IF NOT EXISTS start_date text,
  ADD COLUMN IF NOT EXISTS end_date text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS appointment_method text,
  ADD COLUMN IF NOT EXISTS predecessor text,
  ADD COLUMN IF NOT EXISTS successor text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS is_current boolean DEFAULT false;

ALTER TABLE public.person_awards
  ADD COLUMN IF NOT EXISTS awarding_body text DEFAULT '',
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS award_year integer,
  ADD COLUMN IF NOT EXISTS result text DEFAULT 'winner',
  ADD COLUMN IF NOT EXISTS citation_reason text;

ALTER TABLE public.person_works
  ADD COLUMN IF NOT EXISTS work_title text DEFAULT '',
  ADD COLUMN IF NOT EXISTS work_type text DEFAULT 'publication',
  ADD COLUMN IF NOT EXISTS release_date text,
  ADD COLUMN IF NOT EXISTS publisher_or_venue text,
  ADD COLUMN IF NOT EXISTS significance_note text;

-- 1b. Guarded legacy-column backfill & canonical NOT NULL/DEFAULT convergence
DO $$
BEGIN
  -- person_education legacy -> canonical backfill
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_education' AND column_name = 'field_of_study'
  ) THEN
    EXECUTE 'UPDATE public.person_education SET subject = COALESCE(subject, field_of_study) WHERE subject IS NULL AND field_of_study IS NOT NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_education' AND column_name = 'start_year'
  ) THEN
    EXECUTE 'UPDATE public.person_education SET start_date = COALESCE(start_date, start_year) WHERE start_date IS NULL AND start_year IS NOT NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_education' AND column_name = 'end_year'
  ) THEN
    EXECUTE 'UPDATE public.person_education SET end_date = COALESCE(end_date, end_year) WHERE end_date IS NULL AND end_year IS NOT NULL';
  END IF;

  UPDATE public.person_education SET completed_status = 'completed' WHERE completed_status IS NULL;
  ALTER TABLE public.person_education
    ALTER COLUMN completed_status SET DEFAULT 'completed',
    ALTER COLUMN completed_status SET NOT NULL;

  -- person_career legacy -> canonical backfill & relax NOT NULL on legacy role_title
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_career' AND column_name = 'role_title'
  ) THEN
    EXECUTE 'UPDATE public.person_career SET position_title = role_title WHERE (position_title IS NULL OR position_title = '''') AND role_title IS NOT NULL';
    EXECUTE 'ALTER TABLE public.person_career ALTER COLUMN role_title DROP NOT NULL';
  END IF;

  UPDATE public.person_career SET organisation_name = '' WHERE organisation_name IS NULL;
  UPDATE public.person_career SET position_title = '' WHERE position_title IS NULL;
  ALTER TABLE public.person_career
    ALTER COLUMN organisation_name SET DEFAULT '',
    ALTER COLUMN organisation_name SET NOT NULL,
    ALTER COLUMN position_title SET DEFAULT '',
    ALTER COLUMN position_title SET NOT NULL;

  -- person_awards legacy -> canonical backfill
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_awards' AND column_name = 'citation'
  ) THEN
    EXECUTE 'UPDATE public.person_awards SET citation_reason = COALESCE(citation_reason, citation) WHERE citation_reason IS NULL AND citation IS NOT NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_awards' AND column_name = 'year_received'
  ) THEN
    EXECUTE 'UPDATE public.person_awards SET award_year = substring(trim(year_received) FROM ''^\d{4}$'')::integer WHERE award_year IS NULL AND year_received IS NOT NULL AND trim(year_received) ~ ''^\d{4}$''';
  END IF;

  UPDATE public.person_awards SET awarding_body = '' WHERE awarding_body IS NULL;
  UPDATE public.person_awards SET result = 'winner' WHERE result IS NULL;
  ALTER TABLE public.person_awards
    ALTER COLUMN awarding_body SET DEFAULT '',
    ALTER COLUMN awarding_body SET NOT NULL,
    ALTER COLUMN result SET DEFAULT 'winner',
    ALTER COLUMN result SET NOT NULL;

  -- person_works legacy -> canonical backfill & relax NOT NULL on legacy title
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_works' AND column_name = 'title'
  ) THEN
    EXECUTE 'UPDATE public.person_works SET work_title = title WHERE (work_title IS NULL OR work_title = '''') AND title IS NOT NULL';
    EXECUTE 'ALTER TABLE public.person_works ALTER COLUMN title DROP NOT NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_works' AND column_name = 'publication_year'
  ) THEN
    EXECUTE 'UPDATE public.person_works SET release_date = COALESCE(release_date, publication_year) WHERE release_date IS NULL AND publication_year IS NOT NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'person_works' AND column_name = 'publisher'
  ) THEN
    EXECUTE 'UPDATE public.person_works SET publisher_or_venue = COALESCE(publisher_or_venue, publisher) WHERE publisher_or_venue IS NULL AND publisher IS NOT NULL';
  END IF;

  UPDATE public.person_works SET work_title = '' WHERE work_title IS NULL;
  UPDATE public.person_works SET work_type = 'publication' WHERE work_type IS NULL;
  ALTER TABLE public.person_works
    ALTER COLUMN work_title SET DEFAULT '',
    ALTER COLUMN work_title SET NOT NULL,
    ALTER COLUMN work_type SET DEFAULT 'publication',
    ALTER COLUMN work_type SET NOT NULL;

  -- event_topics default & FK to public.topics(id)
  ALTER TABLE public.event_topics
    ALTER COLUMN relationship_type SET DEFAULT 'primary-topic';

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.event_topics'::regclass
      AND c.confrelid = 'public.topics'::regclass
      AND c.contype = 'f'
      AND a.attname = 'topic_id'
  ) THEN
    ALTER TABLE public.event_topics
      ADD CONSTRAINT event_topics_topic_id_fkey
      FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 2. Reset unchecked verification_eligible links across all non-verified event statuses
--    unless backed by a real 2xx (excluding 204/205) non-empty verified-http-fetch
UPDATE public.event_sources es
SET verification_eligible = false
FROM public.events e
WHERE es.event_id = e.id
  AND e.verification_status IN ('provisional', 'unverified', 'disputed', 'retracted')
  AND es.verification_eligible = true
  AND NOT EXISTS (
    SELECT 1
    FROM public.source_fetches sf
    WHERE sf.source_id = es.source_id
      AND sf.fetch_provenance = 'verified-http-fetch'
      AND sf.http_status >= 200
      AND sf.http_status < 300
      AND sf.http_status NOT IN (204, 205)
      AND sf.sha256 <> 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );

-- 3. Clear stale correction_reason on active repaired Shimon Peres companion milestones
UPDATE public.person_milestones
SET correction_reason = NULL
WHERE record_status = 'active'
  AND correction_reason IS NOT NULL
  AND title IN (
    'Awarded US Presidential Medal of Freedom',
    'Awarded US Congressional Gold Medal'
  );

-- 4. Drop prefix-redundant index covered by idx_person_roles_identity
DROP INDEX IF EXISTS public.idx_person_roles_person_id;
