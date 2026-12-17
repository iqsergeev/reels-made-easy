-- Separate, off gate: no legacy render function/trigger is changed.
ALTER TABLE public.billing_v2_switch ADD COLUMN trial_enabled boolean NOT NULL DEFAULT false;

-- Preserve settled consumption independently of deletion from the render tables.
CREATE TABLE public.billing_v2_trial_jobs (
  batch_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.billing_v2_accounts(user_id) ON DELETE CASCADE,
  asset_ids uuid[] NOT NULL CHECK (cardinality(asset_ids) BETWEEN 1 AND 5),
  source_paths text[] NOT NULL CHECK (cardinality(source_paths) = cardinality(asset_ids)),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved', 'settled', 'released'))
);
CREATE INDEX billing_v2_trial_jobs_owner ON public.billing_v2_trial_jobs (user_id);
CREATE TABLE public.billing_v2_trial_outputs (
  batch_id uuid NOT NULL REFERENCES public.billing_v2_trial_jobs(batch_id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 5),
  output_id uuid NOT NULL UNIQUE,
  PRIMARY KEY (batch_id, sequence)
);
ALTER TABLE public.billing_v2_trial_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_trial_outputs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_v2_trial_jobs, public.billing_v2_trial_outputs
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.billing_v2_trial_jobs, public.billing_v2_trial_outputs TO service_role;

CREATE FUNCTION public.reserve_billing_v2_trial_reels(
  p_user_id uuid, p_batch_id uuid, p_verified_upload_asset_ids uuid[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_batch public.reel_batches%ROWTYPE;
  v_job public.billing_v2_trial_jobs%ROWTYPE;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_ids uuid[];
  v_paths text[];
  v_used integer;
  v_now_ms bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  SELECT trial_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_user_id IS NULL OR p_batch_id IS NULL THEN RETURN 'not_found'; END IF;
  -- Same account lock for admission, completion, cancellation, and payment.
  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_user_id
      AND (subscription_status <> 'demo' OR lava_contract_id IS NOT NULL
        OR subscription_expires_at IS NOT NULL OR lava_event_at IS NOT NULL)
  ) THEN RETURN 'legacy'; END IF;
  IF v_account.user_id IS NULL THEN RETURN 'not_enrolled'; END IF;
  SELECT * INTO v_batch FROM public.reel_batches WHERE id = p_batch_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_batch.kind <> 'standard' OR v_batch.template_id IS NOT NULL THEN RETURN 'ineligible'; END IF;
  IF v_account.plan <> 'free' AND v_now_ms >= v_account.period_start_ms AND v_now_ms < v_account.period_end_ms
  THEN RETURN 'unlimited'; END IF;

  SELECT * INTO v_job FROM public.billing_v2_trial_jobs WHERE batch_id = p_batch_id;
  IF FOUND AND v_job.user_id <> p_user_id THEN RETURN 'not_found'; END IF;
  IF v_job.state IN ('settled', 'released') THEN RETURN 'conflict'; END IF;
  IF v_batch.status <> 'queued' AND NOT (v_batch.status = 'processing' AND v_job.state IS NOT DISTINCT FROM 'reserved')
  THEN RETURN 'conflict'; END IF;
  IF v_batch.source_count NOT BETWEEN 1 AND 5 THEN RETURN 'limit'; END IF;

  -- Match the authenticated worker's sequence order. Approval comes from a
  -- server-side uploader, NOT from the browser, path prefix or MIME alone.
  SELECT array_agg(a.id ORDER BY a.created_at, a.id),
    array_agg(a.object_path ORDER BY a.created_at, a.id)
    INTO v_ids, v_paths FROM public.reel_batch_assets a WHERE a.batch_id = p_batch_id;
  IF cardinality(v_ids) IS DISTINCT FROM v_batch.source_count
    OR cardinality(p_verified_upload_asset_ids) IS DISTINCT FROM v_batch.source_count
    OR NOT (v_ids <@ p_verified_upload_asset_ids)
    OR EXISTS (
      SELECT 1 FROM public.reel_batch_assets a WHERE a.batch_id = p_batch_id
      AND (a.content_type NOT LIKE 'video/%' OR split_part(a.object_path, '/', 1) <> p_user_id::text
        OR NOT EXISTS (
          SELECT 1 FROM storage.objects s WHERE s.bucket_id = 'reel-source-videos'
            AND s.name = a.object_path
            AND coalesce(to_jsonb(s) ->> 'owner_id', to_jsonb(s) ->> 'owner') = p_user_id::text
        ))
    )
  THEN RETURN 'ineligible'; END IF;

  IF v_job.state = 'reserved' THEN
    IF v_job.asset_ids = v_ids AND v_job.source_paths = v_paths THEN RETURN 'reserved'; END IF;
    RETURN 'conflict';
  END IF;
  SELECT coalesce(sum(cardinality(j.asset_ids)) FILTER (WHERE j.state = 'reserved'), 0)::integer
    + (SELECT count(*)::integer FROM public.billing_v2_trial_outputs o
       JOIN public.billing_v2_trial_jobs used ON used.batch_id = o.batch_id WHERE used.user_id = p_user_id)
    INTO v_used FROM public.billing_v2_trial_jobs j WHERE j.user_id = p_user_id;
  IF v_used + v_batch.source_count > 5 THEN RETURN 'limit'; END IF;
  INSERT INTO public.billing_v2_trial_jobs (batch_id, user_id, asset_ids, source_paths)
    VALUES (p_batch_id, p_user_id, v_ids, v_paths);
  RETURN 'reserved';
END;
$$;

CREATE FUNCTION public.settle_billing_v2_trial_reels(p_user_id uuid, p_batch_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_batch public.reel_batches%ROWTYPE;
  v_job public.billing_v2_trial_jobs%ROWTYPE;
  v_ids uuid[];
  v_paths text[];
  v_outputs integer;
BEGIN
  SELECT trial_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  PERFORM 1 FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  SELECT * INTO v_job FROM public.billing_v2_trial_jobs WHERE batch_id = p_batch_id AND user_id = p_user_id;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_job.state <> 'reserved' THEN RETURN 'duplicate'; END IF;
  SELECT * INTO v_batch FROM public.reel_batches WHERE id = p_batch_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unverifiable'; END IF; -- Absence does not prove cancellation.
  IF v_batch.kind <> 'standard' OR v_batch.template_id IS NOT NULL THEN RETURN 'unverifiable'; END IF;
  IF v_batch.status = 'failed' THEN
    IF EXISTS (SELECT 1 FROM public.reel_batch_outputs WHERE batch_id = p_batch_id)
    THEN RETURN 'unverifiable'; END IF;
    UPDATE public.billing_v2_trial_jobs SET state = 'released' WHERE batch_id = p_batch_id;
    RETURN 'released';
  END IF;
  IF v_batch.status <> 'ready' THEN RETURN 'pending'; END IF;

  SELECT array_agg(a.id ORDER BY a.created_at, a.id),
    array_agg(a.object_path ORDER BY a.created_at, a.id)
    INTO v_ids, v_paths FROM public.reel_batch_assets a WHERE a.batch_id = p_batch_id;
  IF v_ids IS DISTINCT FROM v_job.asset_ids OR v_paths IS DISTINCT FROM v_job.source_paths
    OR v_batch.source_count <> cardinality(v_job.asset_ids) THEN RETURN 'unverifiable'; END IF;

  -- complete_reel_batch (0004) authenticates the worker, checks storage, and
  -- publishes result rows + ready in one transaction. Recheck persisted
  -- IDs, sequences and storage paths here, not the notification body.
  SELECT count(*)::integer INTO v_outputs FROM public.reel_batch_outputs WHERE batch_id = p_batch_id;
  IF v_outputs < 1 OR v_outputs > cardinality(v_job.asset_ids) OR EXISTS (
    SELECT 1 FROM public.reel_batch_outputs o WHERE o.batch_id = p_batch_id
    AND (o.sequence NOT BETWEEN 1 AND cardinality(v_job.asset_ids)
      OR o.object_path IS DISTINCT FROM
        p_user_id::text || '/' || p_batch_id::text || '/reel-' || o.sequence::text || '.mp4'
      OR NOT EXISTS (SELECT 1 FROM storage.objects s WHERE s.bucket_id = 'reel-ready-videos' AND s.name = o.object_path))
  ) THEN RETURN 'unverifiable'; END IF;

  INSERT INTO public.billing_v2_trial_outputs (batch_id, sequence, output_id)
    SELECT o.batch_id, o.sequence, o.id FROM public.reel_batch_outputs o WHERE o.batch_id = p_batch_id;
  UPDATE public.billing_v2_trial_jobs SET state = 'settled' WHERE batch_id = p_batch_id;
  RETURN 'settled';
END;
$$;

-- Bridge for the authenticated worker. The existing completion inserts the
-- checked storage results and marks ready; settle in the SAME transaction.
-- A malformed result rolls the ready state back instead of freeing a slot.
CREATE FUNCTION public.complete_billing_v2_trial_reels(
  p_user_id uuid, p_batch_id uuid, p_outputs jsonb
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_state text;
  v_result text;
BEGIN
  SELECT trial_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  PERFORM 1 FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  SELECT state INTO v_state FROM public.billing_v2_trial_jobs
    WHERE batch_id = p_batch_id AND user_id = p_user_id;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_state = 'settled' THEN RETURN 'duplicate'; END IF;
  IF v_state <> 'reserved' THEN RETURN 'conflict'; END IF;
  PERFORM 1 FROM public.reel_batches WHERE id = p_batch_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF NOT public.complete_reel_batch(p_batch_id, p_outputs) THEN RETURN 'conflict'; END IF;
  v_result := public.settle_billing_v2_trial_reels(p_user_id, p_batch_id);
  IF v_result <> 'settled' THEN RAISE EXCEPTION 'Invalid trial completion'; END IF;
  RETURN v_result;
END;
$$;

-- Optional cancellation at the admission boundary, before the worker claims it.
-- Operates on one authenticated owner's reserved queued job; never deletes a ready result.
CREATE FUNCTION public.cancel_billing_v2_trial_reels(p_user_id uuid, p_batch_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_state text;
BEGIN
  SELECT trial_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  PERFORM 1 FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  SELECT state INTO v_state FROM public.billing_v2_trial_jobs
    WHERE batch_id = p_batch_id AND user_id = p_user_id;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_state = 'released' THEN RETURN 'duplicate'; END IF;
  IF v_state <> 'reserved' THEN RETURN 'conflict'; END IF;
  DELETE FROM public.reel_batches WHERE id = p_batch_id AND user_id = p_user_id AND status = 'queued'
    AND NOT EXISTS (SELECT 1 FROM public.reel_batch_outputs WHERE batch_id = p_batch_id);
  IF NOT FOUND THEN RETURN 'conflict'; END IF;
  UPDATE public.billing_v2_trial_jobs SET state = 'released' WHERE batch_id = p_batch_id;
  RETURN 'released';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_billing_v2_trial_reels(uuid,uuid,uuid[]),
  public.settle_billing_v2_trial_reels(uuid,uuid), public.cancel_billing_v2_trial_reels(uuid,uuid),
  public.complete_billing_v2_trial_reels(uuid,uuid,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_billing_v2_trial_reels(uuid,uuid,uuid[]),
  public.settle_billing_v2_trial_reels(uuid,uuid), public.cancel_billing_v2_trial_reels(uuid,uuid),
  public.complete_billing_v2_trial_reels(uuid,uuid,jsonb)
  TO service_role;
