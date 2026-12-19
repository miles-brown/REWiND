-- Enforce a shared natural identity on public.person_roles across db:sync and enrichment SQL
-- so neither writer ever repurposes an occupied role ID, drops organisation attribution, or duplicates an identical tenure.
DO $$
DECLARE
  v_dup record;
  v_conflict record;
BEGIN
  FOR v_dup IN
    SELECT
      person_id,
      title,
      COALESCE(start_date, '') AS norm_start_date,
      MIN(id) AS keep_id,
      MAX(end_date) AS merged_end_date,
      BOOL_OR(is_current) AS merged_is_current,
      COUNT(DISTINCT organisation_id) FILTER (WHERE organisation_id IS NOT NULL) AS distinct_org_count,
      MAX(organisation_id) AS sole_org_id,
      jsonb_agg(id ORDER BY id) AS all_ids
    FROM public.person_roles
    GROUP BY person_id, title, COALESCE(start_date, '')
    HAVING COUNT(*) > 1
  LOOP
    IF v_dup.distinct_org_count <= 1 THEN
      UPDATE public.person_roles
      SET
        organisation_id = COALESCE(organisation_id, v_dup.sole_org_id),
        end_date = COALESCE(end_date, v_dup.merged_end_date),
        is_current = COALESCE(is_current, false) OR COALESCE(v_dup.merged_is_current, false)
      WHERE id = v_dup.keep_id;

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
          'kept_id', v_dup.keep_id,
          'preserved_organisation_id', v_dup.sole_org_id,
          'consolidated_ids', v_dup.all_ids
        )::text
      );

      DELETE FROM public.person_roles
      WHERE person_id = v_dup.person_id
        AND title = v_dup.title
        AND COALESCE(start_date, '') = v_dup.norm_start_date
        AND id <> v_dup.keep_id;
    ELSE
      -- Conflicting non-null organisations: preserve every association by disambiguating secondary rows' titles
      FOR v_conflict IN
        SELECT id, organisation_id, title
        FROM public.person_roles
        WHERE person_id = v_dup.person_id
          AND title = v_dup.title
          AND COALESCE(start_date, '') = v_dup.norm_start_date
          AND id <> v_dup.keep_id
        ORDER BY id
      LOOP
        IF v_conflict.organisation_id IS NOT NULL THEN
          UPDATE public.person_roles
          SET title = v_conflict.title || ' [' || v_conflict.organisation_id || ']'
          WHERE id = v_conflict.id;
        ELSE
          UPDATE public.person_roles
          SET title = v_conflict.title || ' [role-' || v_conflict.id::text || ']'
          WHERE id = v_conflict.id;
        END IF;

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
