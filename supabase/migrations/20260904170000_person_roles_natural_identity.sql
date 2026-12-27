-- Enforce a shared natural identity on public.person_roles across db:sync and enrichment SQL
-- so neither writer ever repurposes an occupied role ID, drops organisation attribution, or duplicates an identical tenure.
DO $$
DECLARE
  v_dup record;
  v_locked record;
  v_prior_rows jsonb;
  v_conflict record;
  v_base_suffix text;
  v_candidate_title text;
  v_suffix_idx integer;
BEGIN
  FOR v_dup IN
    SELECT
      person_id,
      title,
      COALESCE(start_date, '') AS norm_start_date
    FROM public.person_roles
    GROUP BY person_id, title, COALESCE(start_date, '')
    HAVING COUNT(*) > 1
  LOOP
    -- Lock all rows in the duplicate natural-key group before inspecting attribution or deleting
    PERFORM 1
    FROM public.person_roles
    WHERE person_id = v_dup.person_id
      AND title = v_dup.title
      AND COALESCE(start_date, '') = v_dup.norm_start_date
    FOR UPDATE;

    SELECT
      COUNT(*) AS row_count,
      MIN(id) AS keep_id,
      MAX(end_date) AS merged_end_date,
      BOOL_OR(is_current) AS merged_is_current,
      COUNT(DISTINCT organisation_id) FILTER (WHERE organisation_id IS NOT NULL) AS distinct_org_count,
      MAX(organisation_id) AS sole_org_id,
      jsonb_agg(id ORDER BY id) AS all_ids
    INTO v_locked
    FROM public.person_roles
    WHERE person_id = v_dup.person_id
      AND title = v_dup.title
      AND COALESCE(start_date, '') = v_dup.norm_start_date;

    IF v_locked.row_count <= 1 THEN
      CONTINUE;
    END IF;

    IF v_locked.distinct_org_count <= 1 THEN
      -- Snapshot full pre-consolidation rows so any conflicting non-null end_date/is_current values remain recoverable
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', id,
          'person_id', person_id,
          'title', title,
          'organisation_id', organisation_id,
          'start_date', start_date,
          'end_date', end_date,
          'is_current', is_current
        )
        ORDER BY id
      )
      INTO v_prior_rows
      FROM public.person_roles
      WHERE person_id = v_dup.person_id
        AND title = v_dup.title
        AND COALESCE(start_date, '') = v_dup.norm_start_date;

      UPDATE public.person_roles
      SET
        organisation_id = COALESCE(organisation_id, v_locked.sole_org_id),
        end_date = COALESCE(end_date, v_locked.merged_end_date),
        is_current = CASE
          WHEN COALESCE(end_date, v_locked.merged_end_date) IS NOT NULL THEN FALSE
          ELSE COALESCE(is_current, false) OR COALESCE(v_locked.merged_is_current, false)
        END
      WHERE id = v_locked.keep_id;

      INSERT INTO public.audit_log (event_id, candidate_id, action, rule_id, details)
      VALUES (
        NULL,
        NULL,
        'deduplicated',
        'person-roles-natural-identity',
        jsonb_build_object(
          'table', 'person_roles',
          'person_id', v_dup.person_id,
          'title', v_dup.title,
          'start_date', NULLIF(v_dup.norm_start_date, ''),
          'kept_id', v_locked.keep_id,
          'preserved_organisation_id', v_locked.sole_org_id,
          'consolidated_ids', v_locked.all_ids,
          'consolidated_rows', v_prior_rows
        )::text
      );

      DELETE FROM public.person_roles
      WHERE person_id = v_dup.person_id
        AND title = v_dup.title
        AND COALESCE(start_date, '') = v_dup.norm_start_date
        AND id <> v_locked.keep_id;
    ELSE
      -- Conflicting non-null organisations: preserve every association by allocating a unique disambiguated title
      FOR v_conflict IN
        SELECT id, organisation_id, title
        FROM public.person_roles
        WHERE person_id = v_dup.person_id
          AND title = v_dup.title
          AND COALESCE(start_date, '') = v_dup.norm_start_date
          AND id <> v_locked.keep_id
        ORDER BY id
      LOOP
        IF v_conflict.organisation_id IS NOT NULL THEN
          v_base_suffix := v_conflict.organisation_id || ' role-' || v_conflict.id::text;
        ELSE
          v_base_suffix := 'role-' || v_conflict.id::text;
        END IF;

        v_candidate_title := v_conflict.title || ' [' || v_base_suffix || ']';
        v_suffix_idx := 2;
        WHILE EXISTS (
          SELECT 1
          FROM public.person_roles
          WHERE person_id = v_dup.person_id
            AND title = v_candidate_title
            AND COALESCE(start_date, '') = v_dup.norm_start_date
            AND id <> v_conflict.id
        ) LOOP
          v_candidate_title := v_conflict.title || ' [' || v_base_suffix || '-' || v_suffix_idx::text || ']';
          v_suffix_idx := v_suffix_idx + 1;
        END LOOP;

        UPDATE public.person_roles
        SET title = v_candidate_title
        WHERE id = v_conflict.id;

        INSERT INTO public.audit_log (event_id, candidate_id, action, rule_id, details)
        VALUES (
          NULL,
          NULL,
          'disambiguated-conflict',
          'person-roles-natural-identity',
          jsonb_build_object(
            'table', 'person_roles',
            'role_id', v_conflict.id,
            'person_id', v_dup.person_id,
            'original_title', v_conflict.title,
            'disambiguated_title', v_candidate_title,
            'organisation_id', v_conflict.organisation_id,
            'reason', 'Conflicting non-null organisation_id values in duplicate natural-key group; preserved both records.'
          )::text
        );
      END LOOP;
    END IF;
  END LOOP;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_person_roles_identity
  ON public.person_roles (person_id, title, COALESCE(start_date, ''));
