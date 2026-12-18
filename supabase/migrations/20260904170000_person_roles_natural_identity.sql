-- Enforce a shared natural identity on public.person_roles across db:sync and enrichment SQL
-- so neither writer ever repurposes an occupied role ID or duplicates an identical tenure.
DO $$
DECLARE
  v_dup record;
BEGIN
  FOR v_dup IN
    SELECT
      person_id,
      title,
      COALESCE(start_date, '') AS norm_start_date,
      MIN(id) AS keep_id,
      MAX(end_date) AS merged_end_date,
      BOOL_OR(is_current) AS merged_is_current
    FROM public.person_roles
    GROUP BY person_id, title, COALESCE(start_date, '')
    HAVING COUNT(*) > 1
  LOOP
    UPDATE public.person_roles
    SET
      end_date = COALESCE(end_date, v_dup.merged_end_date),
      is_current = COALESCE(is_current, false) OR COALESCE(v_dup.merged_is_current, false)
    WHERE id = v_dup.keep_id;

    DELETE FROM public.person_roles
    WHERE person_id = v_dup.person_id
      AND title = v_dup.title
      AND COALESCE(start_date, '') = v_dup.norm_start_date
      AND id <> v_dup.keep_id;
  END LOOP;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_person_roles_identity
  ON public.person_roles (person_id, title, COALESCE(start_date, ''));
