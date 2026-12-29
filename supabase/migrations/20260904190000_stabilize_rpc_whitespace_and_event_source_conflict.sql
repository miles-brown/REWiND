-- Migration: 20260904190000_stabilize_rpc_whitespace_and_event_source_conflict.sql
-- Description:
--   1. Adds nullable event_sources.verification_rejection_reason to persist explicit merge identity conflicts
--      so subsequent rechecks can upgrade unchecked evidence without overriding rejected room/date mismatches.
--   2. Replaces public.archive_delegation_placeholder with POSIX [[:space:]] normalization matching JavaScript .trim()
--      while preserving SECURITY DEFINER search_path hardening and service_role-only EXECUTE grants.
--   3. Idempotently ensures and validates the 2012 Shimon Peres Presidential Medal of Freedom companion milestone
--      on environments that applied an earlier revision or pre-existing conflicting 2012 row.

-- 1. Persist explicit verification rejection reasons on event_sources
ALTER TABLE public.event_sources
  ADD COLUMN IF NOT EXISTS verification_rejection_reason text;

-- 2. Align public.archive_delegation_placeholder whitespace normalization with JS .trim()
CREATE OR REPLACE FUNCTION public.archive_delegation_placeholder(
  p_id TEXT,
  p_expected_primary_role TEXT DEFAULT NULL,
  p_expected_summary TEXT DEFAULT NULL,
  p_expected_updated_at TIMESTAMPTZ DEFAULT NULL,
  p_classification TEXT DEFAULT 'delegation',
  p_primary_role TEXT DEFAULT 'Official Delegation',
  p_notability_basis TEXT DEFAULT 'diplomatic-delegation-composite',
  p_publication_status TEXT DEFAULT 'archived',
  p_summary TEXT DEFAULT NULL,
  p_updated_at TIMESTAMPTZ DEFAULT pg_catalog.now()
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev RECORD;
BEGIN
  UPDATE public.people AS p
  SET
    classification = p_classification,
    primary_role = p_primary_role,
    notability_basis = p_notability_basis,
    publication_status = p_publication_status,
    summary = p_summary,
    updated_at = p_updated_at
  FROM (
    SELECT id, classification, primary_role, notability_basis, publication_status, summary, updated_at
    FROM public.people
    WHERE id = p_id
    FOR UPDATE
  ) AS prev
  WHERE p.id = prev.id
    AND (
      (p_expected_primary_role IS NULL AND p.primary_role IS NULL)
      OR p.primary_role = p_expected_primary_role
    )
    AND (
      (p_expected_summary IS NULL AND p.summary IS NULL)
      OR p.summary = p_expected_summary
    )
    AND (
      (p_expected_updated_at IS NULL AND p.updated_at IS NULL)
      OR p.updated_at = p_expected_updated_at
    )
    AND p.birth_date IS NULL
    AND p.wikidata_id IS NULL
    AND (
      LOWER(pg_catalog.regexp_replace(COALESCE(p.canonical_name, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g')) LIKE '%delegation'
      OR LOWER(pg_catalog.regexp_replace(COALESCE(p.canonical_name, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g')) LIKE '%delegation (%'
      OR LOWER(pg_catalog.regexp_replace(COALESCE(p.canonical_name, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g')) LIKE 'delegation of%'
      OR LOWER(pg_catalog.regexp_replace(COALESCE(p.slug, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g')) LIKE '%-delegation'
    )
    AND (
      (
        p.classification IN ('delegation', 'entity')
        AND (
          p.primary_role IS NULL
          OR pg_catalog.regexp_replace(p.primary_role, '^[[:space:]]+|[[:space:]]+$', '', 'g') = ''
          OR pg_catalog.regexp_replace(p.primary_role, '^[[:space:]]+|[[:space:]]+$', '', 'g') IN ('Delegation', 'Official Delegation', 'Event Participant')
        )
      )
      OR (
        p.classification IS NULL
        AND pg_catalog.regexp_replace(COALESCE(p.primary_role, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g') IN ('Delegation', 'Official Delegation')
      )
    )
  RETURNING
    prev.id,
    prev.classification,
    prev.primary_role,
    prev.notability_basis,
    prev.publication_status,
    prev.summary,
    prev.updated_at
  INTO v_prev;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.audit_log (event_id, candidate_id, action, rule_id, details)
  VALUES (
    NULL,
    NULL,
    'archived-placeholder',
    'delegation-placeholder-archival',
    pg_catalog.jsonb_build_object(
      'table', 'people',
      'person_id', v_prev.id,
      'previous_classification', v_prev.classification,
      'previous_primary_role', v_prev.primary_role,
      'previous_notability_basis', v_prev.notability_basis,
      'previous_publication_status', v_prev.publication_status,
      'previous_summary', v_prev.summary,
      'previous_updated_at', v_prev.updated_at,
      'new_classification', p_classification,
      'new_primary_role', p_primary_role,
      'new_publication_status', p_publication_status
    )::text
  );

  RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.archive_delegation_placeholder(
  TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.archive_delegation_placeholder(
  TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ
) TO service_role;

-- 3. Ensure and validate the 2012 Shimon Peres Presidential Medal of Freedom companion milestone
DO $$
DECLARE
  v_peres_id text;
  v_existing_2012 record;
BEGIN
  SELECT id INTO v_peres_id
  FROM public.people
  WHERE slug = 'shimon-peres' OR id IN ('shimon-peres', 'p-peres')
  ORDER BY CASE WHEN id = 'p-peres' THEN 0 WHEN id = 'shimon-peres' THEN 1 ELSE 2 END
  LIMIT 1;

  IF v_peres_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.person_milestones (
    person_id,
    title,
    category,
    date,
    year,
    description,
    metric_or_stat,
    record_status
  )
  VALUES (
    v_peres_id,
    'Awarded US Presidential Medal of Freedom',
    'honor',
    '2012-06-13',
    2012,
    'Presented with the Presidential Medal of Freedom by President Barack Obama at the White House in recognition of six decades of statesmanship.',
    'Presidential Medal of Freedom',
    'active'
  )
  ON CONFLICT (person_id, title, year) DO NOTHING;

  FOR v_existing_2012 IN
    SELECT id, date, record_status
    FROM public.person_milestones
    WHERE person_id = v_peres_id
      AND title = 'Awarded US Presidential Medal of Freedom'
      AND year = 2012
      AND (date IS DISTINCT FROM '2012-06-13' OR record_status <> 'active')
    FOR UPDATE
  LOOP
    UPDATE public.person_milestones
    SET
      date = '2012-06-13',
      record_status = 'active',
      superseded_by_id = NULL,
      superseded_at = NULL
    WHERE id = v_existing_2012.id;

    INSERT INTO public.audit_log (event_id, candidate_id, action, rule_id, details)
    VALUES (
      NULL,
      NULL,
      'repaired-companion',
      'milestone-supersede-peres-2014',
      jsonb_build_object(
        'table', 'person_milestones',
        'person_id', v_peres_id,
        'milestone_id', v_existing_2012.id,
        'previous_date', v_existing_2012.date,
        'previous_record_status', v_existing_2012.record_status,
        'corrected_date', '2012-06-13',
        'corrected_record_status', 'active'
      )::text
    );
  END LOOP;
END
$$;
