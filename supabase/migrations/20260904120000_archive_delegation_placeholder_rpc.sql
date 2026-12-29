-- Migration: 20260904120000_archive_delegation_placeholder_rpc.sql
-- Description: Atomic optimistic archival update RPC for delegation placeholder records.
-- Evaluates expected summary, role, and revision token via request body to prevent URL overflow.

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

