-- Default closed, additive. No policy/enrollment rows, timer, subscriptions, customer charges or secrets.
-- Monetary admission protects the app's provider budget, not the customer's internal balance.
CREATE TABLE public.daily_script_canary_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  price_approved_until timestamptz NOT NULL,
  max_user_microusd integer NOT NULL CHECK (max_user_microusd BETWEEN 2510000 AND 5020000),
  max_total_microusd integer NOT NULL CHECK (max_total_microusd BETWEEN 2510000 AND 10040000),
  CHECK (max_user_microusd<=max_total_microusd)
);

CREATE TABLE public.daily_script_canary_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL
);

-- No account/job cascade: deleting either must not restore this UTC day's spending capacity.
-- Only a SHA-256 of the opaque auth subject is stored; never content, URL, key, or model output.
CREATE TABLE public.daily_script_spend_reservations (
  job_id uuid PRIMARY KEY,
  subject_digest bytea NOT NULL CHECK (octet_length(subject_digest)=32),
  reserved_at timestamptz NOT NULL,
  reserved_microusd integer NOT NULL CHECK (reserved_microusd=2510000)
);
CREATE INDEX daily_script_spend_by_day ON public.daily_script_spend_reservations(reserved_at);
ALTER TABLE public.daily_script_canary_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_script_canary_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_script_spend_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_script_canary_policy, public.daily_script_canary_users,
  public.daily_script_spend_reservations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.daily_script_canary_policy, public.daily_script_canary_users,
  public.daily_script_spend_reservations TO service_role;

CREATE FUNCTION public.daily_script_canary_contains(p_user_id uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_script_canary_users
    WHERE user_id=p_user_id AND enabled AND expires_at>statement_timestamp() FOR SHARE
  )
$$;
REVOKE ALL ON FUNCTION public.daily_script_canary_contains(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.get_daily_script_canary_access(p_user_id uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_script_canary_policy c
      JOIN public.daily_script_worker_policy w USING (singleton)
    WHERE c.singleton AND c.enabled AND w.enabled
      AND c.price_approved_until>statement_timestamp()
      AND c.price_approved_until<=statement_timestamp()+interval '7 days'
      AND public.daily_script_canary_contains(p_user_id)
  )
$$;

CREATE FUNCTION public.reserve_daily_script_canary_job(p_id uuid,p_token uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamptz;
  v_utc timestamptz;
  v_policy public.daily_script_canary_policy%ROWTYPE;
  v_user uuid;
  v_subject bytea;
  v_total bigint;
  v_personal bigint;
  v_result text;
  -- Full 1M-token context at long-context input ceiling + up to 1750 output
  -- at the long-context ceiling, rounded up. Never refund a reservation.
  v_cost constant integer := 2510000;
BEGIN
  SELECT * INTO v_policy FROM public.daily_script_canary_policy WHERE singleton FOR UPDATE;
  v_now := clock_timestamp();
  v_utc := date_trunc('day', v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  IF v_policy.enabled IS DISTINCT FROM true OR v_policy.price_approved_until<=v_now
    OR v_policy.price_approved_until>v_now+interval '7 days'
  THEN RETURN 'disabled'; END IF;
  SELECT user_id INTO v_user FROM public.daily_script_jobs WHERE id=p_id
    AND lease_token=p_token AND state='leased' AND lease_until>v_now;
  IF NOT FOUND OR NOT public.daily_script_canary_contains(v_user) THEN RETURN 'stale'; END IF;
  v_subject := sha256(convert_to(v_user::text,'UTF8'));
  SELECT coalesce(sum(reserved_microusd),0),
    coalesce(sum(reserved_microusd) FILTER (WHERE subject_digest=v_subject),0)
    INTO v_total,v_personal
    FROM public.daily_script_spend_reservations
    WHERE reserved_at>=v_utc AND reserved_at<v_utc+interval '24 hours';
  IF v_total+v_cost>v_policy.max_total_microusd OR v_personal+v_cost>v_policy.max_user_microusd
  THEN RETURN 'limit'; END IF;

  -- Existing count caps, lease, exact local day/revision, opt-in and unique batch
  -- are acquired atomically together with this reservation. Lost ACK never dispatches.
  v_result := public.begin_daily_script_job(p_id,p_token);
  IF v_result<>'begun' THEN RETURN v_result; END IF;
  INSERT INTO public.daily_script_spend_reservations(job_id,subject_digest,reserved_at,reserved_microusd)
    VALUES(p_id,v_subject,v_now,v_cost);
  RETURN 'begun';
END $$;

CREATE FUNCTION public.finish_daily_script_canary_job(p_id uuid,p_token uuid,p_scripts jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_policy public.daily_script_canary_policy%ROWTYPE;
  v_user uuid;
BEGIN
  SELECT * INTO v_policy FROM public.daily_script_canary_policy WHERE singleton FOR SHARE;
  IF v_policy.enabled IS DISTINCT FROM true OR v_policy.price_approved_until<=statement_timestamp()
    OR v_policy.price_approved_until>statement_timestamp()+interval '7 days'
  THEN RETURN 'disabled'; END IF;
  SELECT j.user_id INTO v_user FROM public.daily_script_jobs j
    JOIN public.daily_script_spend_reservations s ON s.job_id=j.id
    WHERE j.id=p_id AND j.lease_token=p_token;
  IF NOT FOUND OR NOT public.daily_script_canary_contains(v_user) THEN RETURN 'stale'; END IF;
  RETURN public.finish_daily_script_job(p_id,p_token,p_scripts);
END $$;

REVOKE ALL ON FUNCTION public.get_daily_script_canary_access(uuid),
  public.reserve_daily_script_canary_job(uuid,uuid),public.finish_daily_script_canary_job(uuid,uuid,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_daily_script_canary_access(uuid),
  public.reserve_daily_script_canary_job(uuid,uuid),public.finish_daily_script_canary_job(uuid,uuid,jsonb)
  TO service_role;

-- The metered wrapper is now the sole way for the service role to start/deliver.
REVOKE EXECUTE ON FUNCTION public.claim_daily_script_jobs(), public.begin_daily_script_job(uuid,uuid),
  public.finish_daily_script_job(uuid,uuid,jsonb) FROM service_role;
REVOKE INSERT, UPDATE(scripts) ON public.daily_script_batches FROM service_role;

-- Filter by the deployment allowlist before assigning scarce worker leases.
CREATE FUNCTION public.claim_daily_script_canary_jobs() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_policy public.daily_script_worker_policy%ROWTYPE;
  v_canary public.daily_script_canary_policy%ROWTYPE;
  v_candidate record;
  v_job public.daily_script_jobs%ROWTYPE;
  v_jobs jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_canary FROM public.daily_script_canary_policy WHERE singleton FOR SHARE;
  IF v_canary.enabled IS DISTINCT FROM true OR v_canary.price_approved_until<=v_now
    OR v_canary.price_approved_until>v_now+interval '7 days'
  THEN RETURN NULL; END IF;
  SELECT * INTO v_policy FROM public.daily_script_worker_policy WHERE singleton FOR UPDATE;
  IF v_policy.enabled IS DISTINCT FROM true THEN RETURN NULL; END IF;
  FOR v_candidate IN
    SELECT s.*, (v_now AT TIME ZONE z.name)::date AS local_day
    FROM public.daily_script_settings s JOIN pg_timezone_names z ON z.name=s.time_zone
    JOIN public.daily_script_canary_users c ON c.user_id=s.user_id AND c.enabled AND c.expires_at>v_now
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

REVOKE ALL ON FUNCTION public.claim_daily_script_canary_jobs() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_daily_script_canary_jobs() TO service_role;
