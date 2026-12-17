-- Staged scheduler; no policy row, cron, provider or payment wiring.
ALTER TABLE public.daily_script_settings
  ADD COLUMN revision bigint NOT NULL DEFAULT 0,
  ADD COLUMN selected_topics text[] NOT NULL DEFAULT '{}' CHECK (
    cardinality(selected_topics) <= 3 AND array_position(selected_topics,NULL) IS NULL
      AND length(array_to_string(selected_topics,'')) <= 240
  ),
  ADD COLUMN source_mode text NOT NULL DEFAULT 'memory' CHECK (source_mode IN ('memory','memory_plus_news'));
CREATE FUNCTION public.daily_script_setting_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.enabled, OLD.daily_count, OLD.time_zone, OLD.lang, OLD.selected_topics, OLD.source_mode)
      IS DISTINCT FROM (NEW.enabled, NEW.daily_count, NEW.time_zone, NEW.lang, NEW.selected_topics, NEW.source_mode) THEN
    NEW.revision := OLD.revision + 1;
  ELSE
    NEW.revision := OLD.revision;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER daily_script_setting_revision BEFORE UPDATE ON public.daily_script_settings
  FOR EACH ROW EXECUTE FUNCTION public.daily_script_setting_revision();
REVOKE ALL ON FUNCTION public.daily_script_setting_revision() FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.daily_script_worker_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  local_start_hour integer NOT NULL CHECK (local_start_hour BETWEEN 0 AND 23),
  local_end_hour integer NOT NULL CHECK (local_end_hour BETWEEN 1 AND 24),
  max_claims integer NOT NULL CHECK (max_claims BETWEEN 1 AND 5),
  lease_seconds integer NOT NULL CHECK (lease_seconds BETWEEN 30 AND 600),
  max_batch_scripts integer NOT NULL CHECK (max_batch_scripts BETWEEN 1 AND 3),
  max_jobs_per_utc_day integer NOT NULL CHECK (max_jobs_per_utc_day BETWEEN 1 AND 1000),
  max_scripts_per_user_utc_day integer NOT NULL CHECK (max_scripts_per_user_utc_day BETWEEN 1 AND 20),
  CHECK (local_start_hour < local_end_hour AND max_batch_scripts <= max_scripts_per_user_utc_day)
);

CREATE TABLE public.daily_script_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_key text NOT NULL,
  local_day date NOT NULL,
  daily_count integer NOT NULL CHECK (daily_count BETWEEN 1 AND 3),
  time_zone text NOT NULL,
  lang text NOT NULL,
  selected_topics text[] NOT NULL,
  source_mode text NOT NULL CHECK (source_mode = 'memory'),
  settings_revision bigint NOT NULL,
  state text NOT NULL DEFAULT 'leased' CHECK (state IN ('leased','started','ready','skipped','needs_review')),
  lease_token uuid NOT NULL,
  lease_until timestamptz NOT NULL,
  started_at timestamptz,
  batch_id uuid UNIQUE REFERENCES public.daily_script_batches(id) ON DELETE SET NULL,
  UNIQUE (user_id,account_key,local_day),
  CHECK (state NOT IN ('started','ready','needs_review') OR started_at IS NOT NULL)
);
CREATE INDEX daily_script_jobs_budget ON public.daily_script_jobs(started_at) WHERE started_at IS NOT NULL;
ALTER TABLE public.daily_script_worker_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_script_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_script_worker_policy, public.daily_script_jobs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.daily_script_worker_policy, public.daily_script_jobs TO service_role;

-- Serialize admission and quotas on one policy row. Only a lease that has
-- definitely never called the provider can be reclaimed when it expires.
CREATE FUNCTION public.claim_daily_script_jobs() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_policy public.daily_script_worker_policy%ROWTYPE;
  v_candidate record;
  v_job public.daily_script_jobs%ROWTYPE;
  v_jobs jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_policy FROM public.daily_script_worker_policy WHERE singleton FOR UPDATE;
  IF v_policy.enabled IS DISTINCT FROM true THEN RETURN NULL; END IF;
  FOR v_candidate IN
    SELECT s.*, (v_now AT TIME ZONE z.name)::date AS local_day
    FROM public.daily_script_settings s JOIN pg_timezone_names z ON z.name=s.time_zone
    LEFT JOIN public.daily_script_jobs j ON j.user_id=s.user_id AND j.account_key=s.account_key
      AND j.local_day=(v_now AT TIME ZONE z.name)::date
    WHERE s.enabled AND s.source_mode='memory' AND s.daily_count <= v_policy.max_batch_scripts
      AND extract(hour FROM (v_now AT TIME ZONE z.name)) >= v_policy.local_start_hour
      AND extract(hour FROM (v_now AT TIME ZONE z.name)) < v_policy.local_end_hour
      AND (j.id IS NULL OR (j.state='leased' AND j.started_at IS NULL AND j.lease_until<=v_now))
      AND NOT EXISTS (SELECT 1 FROM public.daily_script_batches b
        WHERE b.user_id=s.user_id AND b.account_key=s.account_key
          AND b.local_day=(v_now AT TIME ZONE z.name)::date)
    ORDER BY j.lease_until NULLS FIRST, s.user_id,s.account_key LIMIT v_policy.max_claims
  LOOP
    INSERT INTO public.daily_script_jobs AS target
      (user_id,account_key,local_day,daily_count,time_zone,lang,selected_topics,source_mode,settings_revision,lease_token,lease_until)
    VALUES (v_candidate.user_id,v_candidate.account_key,v_candidate.local_day,v_candidate.daily_count,
      v_candidate.time_zone,v_candidate.lang,v_candidate.selected_topics,v_candidate.source_mode,v_candidate.revision,gen_random_uuid(),
      v_now+make_interval(secs=>v_policy.lease_seconds))
    ON CONFLICT (user_id,account_key,local_day) DO UPDATE SET
      daily_count=EXCLUDED.daily_count,time_zone=EXCLUDED.time_zone,lang=EXCLUDED.lang,
      selected_topics=EXCLUDED.selected_topics,source_mode=EXCLUDED.source_mode,
      settings_revision=EXCLUDED.settings_revision,lease_token=EXCLUDED.lease_token,lease_until=EXCLUDED.lease_until
    WHERE target.state='leased' AND target.started_at IS NULL AND target.lease_until<=v_now
    RETURNING * INTO v_job;
    IF FOUND THEN v_jobs := v_jobs || jsonb_build_array(to_jsonb(v_job)); END IF;
  END LOOP;
  RETURN v_jobs;
END $$;

CREATE FUNCTION public.daily_script_job_opted_in(p_job public.daily_script_jobs) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_script_settings s WHERE s.user_id=p_job.user_id AND s.account_key=p_job.account_key
      AND s.enabled AND s.revision=p_job.settings_revision AND s.daily_count=p_job.daily_count
      AND s.time_zone=p_job.time_zone AND s.lang=p_job.lang
      AND s.selected_topics=p_job.selected_topics AND s.source_mode=p_job.source_mode FOR SHARE
  )
$$;
REVOKE ALL ON FUNCTION public.daily_script_job_opted_in(public.daily_script_jobs)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.begin_daily_script_job(p_id uuid,p_token uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_utc timestamptz := date_trunc('day', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_policy public.daily_script_worker_policy%ROWTYPE;
  v_job public.daily_script_jobs%ROWTYPE;
  v_local timestamp;
  v_jobs integer;
  v_user_scripts integer;
  v_batch uuid;
BEGIN
  SELECT * INTO v_policy FROM public.daily_script_worker_policy WHERE singleton FOR UPDATE;
  IF v_policy.enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  SELECT * INTO v_job FROM public.daily_script_jobs WHERE id=p_id AND lease_token=p_token FOR UPDATE;
  IF NOT FOUND OR v_job.state<>'leased' OR v_job.lease_until<=v_now THEN RETURN 'stale'; END IF;
  IF NOT public.daily_script_job_opted_in(v_job) THEN RETURN 'stale'; END IF;
  v_local := v_now AT TIME ZONE v_job.time_zone;
  IF v_job.local_day<>v_local::date OR extract(hour FROM v_local)<v_policy.local_start_hour
    OR extract(hour FROM v_local)>=v_policy.local_end_hour OR v_job.daily_count>v_policy.max_batch_scripts
  THEN RETURN 'stale'; END IF;
  SELECT count(*)::integer, coalesce(sum(daily_count) FILTER (WHERE user_id=v_job.user_id),0)::integer
    INTO v_jobs,v_user_scripts FROM public.daily_script_jobs WHERE started_at>=v_utc AND started_at<v_utc+interval '24 hours';
  IF v_jobs>=v_policy.max_jobs_per_utc_day OR v_user_scripts+v_job.daily_count>v_policy.max_scripts_per_user_utc_day
  THEN RETURN 'limit'; END IF;

  -- Unique against the existing manual/staged path as well, before any spend.
  INSERT INTO public.daily_script_batches(user_id,account_key,local_day,daily_count,time_zone,lang)
    VALUES(v_job.user_id,v_job.account_key,v_job.local_day,v_job.daily_count,v_job.time_zone,v_job.lang)
    ON CONFLICT(user_id,account_key,local_day) DO NOTHING RETURNING id INTO v_batch;
  IF NOT FOUND THEN RETURN 'duplicate'; END IF;
  UPDATE public.daily_script_jobs SET state='started',started_at=v_now,batch_id=v_batch WHERE id=p_id;
  RETURN 'begun';
END $$;

CREATE FUNCTION public.finish_daily_script_job(p_id uuid,p_token uuid,p_scripts jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_policy public.daily_script_worker_policy%ROWTYPE;
  v_job public.daily_script_jobs%ROWTYPE;
BEGIN
  SELECT * INTO v_policy FROM public.daily_script_worker_policy WHERE singleton FOR SHARE;
  IF v_policy.enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  SELECT * INTO v_job FROM public.daily_script_jobs WHERE id=p_id AND lease_token=p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  IF v_job.state='ready' THEN RETURN 'duplicate'; END IF;
  IF v_job.state<>'started' OR NOT public.daily_script_job_opted_in(v_job)
    OR v_job.local_day<>(statement_timestamp() AT TIME ZONE v_job.time_zone)::date THEN RETURN 'stale'; END IF;
  IF jsonb_typeof(p_scripts) IS DISTINCT FROM 'array' OR jsonb_array_length(p_scripts)<>v_job.daily_count
  THEN RETURN 'invalid'; END IF;
  UPDATE public.daily_script_batches SET scripts=p_scripts
    WHERE id=v_job.batch_id AND user_id=v_job.user_id AND account_key=v_job.account_key
      AND local_day=v_job.local_day AND scripts IS NULL;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  UPDATE public.daily_script_jobs SET state='ready' WHERE id=p_id;
  RETURN 'ready';
END $$;

CREATE FUNCTION public.hold_daily_script_job(p_id uuid,p_token uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_state text;
BEGIN
  -- Simplifies operator review even after disable. No spend or content write.
  UPDATE public.daily_script_jobs SET state=CASE WHEN state='started' THEN 'needs_review' ELSE 'skipped' END
    WHERE id=p_id AND lease_token=p_token AND state IN ('leased','started') RETURNING state INTO v_state;
  RETURN coalesce(v_state,'stale');
END $$;

REVOKE ALL ON FUNCTION public.claim_daily_script_jobs(), public.begin_daily_script_job(uuid,uuid),
  public.finish_daily_script_job(uuid,uuid,jsonb), public.hold_daily_script_job(uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_daily_script_jobs(), public.begin_daily_script_job(uuid,uuid),
  public.finish_daily_script_job(uuid,uuid,jsonb), public.hold_daily_script_job(uuid,uuid)
  TO service_role;
