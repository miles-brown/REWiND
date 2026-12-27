-- Supersede the legacy combined 2014 Shimon Peres honor milestone with the separated
-- 2014 Congressional Gold Medal record while preserving both the superseded row and
-- an explicit correction-history trail (never deleting milestone records).

ALTER TABLE public.person_milestones
  ADD COLUMN IF NOT EXISTS record_status text NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'person_milestones_record_status_check'
      AND conrelid = 'public.person_milestones'::regclass
  ) THEN
    ALTER TABLE public.person_milestones
      ADD CONSTRAINT person_milestones_record_status_check
      CHECK (record_status IN ('active', 'superseded'));
  END IF;
END
$$;

ALTER TABLE public.person_milestones
  ADD COLUMN IF NOT EXISTS superseded_by_id integer REFERENCES public.person_milestones(id);

ALTER TABLE public.person_milestones
  ADD COLUMN IF NOT EXISTS superseded_at timestamptz;

ALTER TABLE public.person_milestones
  ADD COLUMN IF NOT EXISTS correction_reason text;

DROP POLICY IF EXISTS "Allow public read on person_milestones" ON public.person_milestones;
CREATE POLICY "Allow public read on person_milestones"
  ON public.person_milestones FOR SELECT
  TO anon, authenticated
  USING (
    person_milestones.record_status = 'active'
    AND EXISTS (
      SELECT 1 FROM public.people p
      WHERE p.id = person_milestones.person_id
        AND p.publication_status = 'published'
    )
  );

DO $$
DECLARE
  v_peres_id text;
  v_corrected_id integer;
  v_existing_2012 record;
  v_superseded record;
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
    'Awarded US Congressional Gold Medal',
    'honor',
    '2014-06-26',
    2014,
    'Conferred the Congressional Gold Medal by the United States Congress, becoming one of the few global leaders to receive both the Nobel Peace Prize and the highest civilian honors of the United States.',
    'Congressional Gold Medal',
    'active'
  )
  ON CONFLICT (person_id, title, year) DO UPDATE SET
    category = EXCLUDED.category,
    date = EXCLUDED.date,
    description = EXCLUDED.description,
    metric_or_stat = EXCLUDED.metric_or_stat,
    record_status = 'active'
  RETURNING id INTO v_corrected_id;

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

  FOR v_superseded IN
    UPDATE public.person_milestones pm
    SET
      record_status = 'superseded',
      superseded_by_id = v_corrected_id,
      superseded_at = COALESCE(pm.superseded_at, NOW()),
      correction_reason = 'Superseded combined 2014 honor claim: Presidential Medal of Freedom was awarded on 2012-06-13; US Congressional Gold Medal was awarded on 2014-06-26.'
    WHERE pm.person_id = v_peres_id
      AND pm.year = 2014
      AND pm.title = 'Awarded US Congressional Gold Medal and Presidential Medal of Freedom'
      AND pm.record_status = 'active'
    RETURNING pm.id, pm.title, pm.date, pm.year
  LOOP
    INSERT INTO public.audit_log (event_id, candidate_id, action, rule_id, details)
    VALUES (
      NULL,
      NULL,
      'superseded',
      'milestone-supersede-peres-2014',
      jsonb_build_object(
        'table', 'person_milestones',
        'person_id', v_peres_id,
        'superseded_id', v_superseded.id,
        'superseded_title', v_superseded.title,
        'superseded_date', v_superseded.date,
        'superseded_year', v_superseded.year,
        'superseded_by_id', v_corrected_id,
        'superseded_by_title', 'Awarded US Congressional Gold Medal',
        'superseded_by_date', '2014-06-26',
        'split_companion_title', 'Awarded US Presidential Medal of Freedom',
        'split_companion_year', 2012
      )::text
    );
  END LOOP;
END
$$;
