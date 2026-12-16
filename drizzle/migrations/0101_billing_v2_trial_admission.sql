-- Only new, server-sealed trial inputs use this private prefix. No existing
-- admission/claim/completion function or unrelated storage path is changed.
ALTER TABLE public.billing_v2_switch ADD COLUMN trial_admission_enabled boolean NOT NULL DEFAULT false;

CREATE POLICY billing_v2_hold_sealed_objects ON storage.objects AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (bucket_id <> 'reel-source-videos' OR split_part(name, '/', 2) <> '_xreels_v2_trial')
  WITH CHECK (bucket_id <> 'reel-source-videos' OR split_part(name, '/', 2) <> '_xreels_v2_trial');

-- An old direct browser insert also cannot refer to this new sealed namespace.
CREATE POLICY billing_v2_hold_sealed_asset_refs ON public.reel_batch_assets AS RESTRICTIVE
  FOR INSERT TO anon, authenticated
  WITH CHECK (split_part(object_path, '/', 2) <> '_xreels_v2_trial');

CREATE TABLE public.billing_v2_trial_uploads (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.billing_v2_accounts(user_id) ON DELETE CASCADE,
  object_id uuid NOT NULL UNIQUE,
  object_version text NOT NULL CHECK (length(object_version) BETWEEN 1 AND 160),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 524288000),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  sealed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE public.billing_v2_trial_submissions (
  batch_id uuid PRIMARY KEY REFERENCES public.billing_v2_trial_jobs(batch_id) ON DELETE CASCADE,
  lang text NOT NULL CHECK (lang IN ('ru', 'en')),
  manifest jsonb NOT NULL
);
CREATE TABLE public.billing_v2_trial_submission_inputs (
  upload_id uuid PRIMARY KEY REFERENCES public.billing_v2_trial_uploads(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.billing_v2_trial_submissions(batch_id) ON DELETE CASCADE
);
ALTER TABLE public.billing_v2_trial_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_trial_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_trial_submission_inputs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_v2_trial_uploads, public.billing_v2_trial_submissions,
  public.billing_v2_trial_submission_inputs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.billing_v2_trial_uploads, public.billing_v2_trial_submissions,
  public.billing_v2_trial_submission_inputs TO service_role;

CREATE FUNCTION public.billing_v2_trial_path(p_user_id uuid, p_upload_id uuid) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT p_user_id::text || '/_xreels_v2_trial/' || p_upload_id::text || '.mp4'
$$;
REVOKE ALL ON FUNCTION public.billing_v2_trial_path(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Called after a trusted ingress verifies the actual media bytes, upload actor
-- and upload lineage, seals a fresh object with server-owned storage, and
-- observes the persisted object id/version. The browser does not supply proof.
CREATE FUNCTION public.record_billing_v2_trial_upload(
  p_user_id uuid, p_upload_id uuid, p_object_id uuid, p_version text, p_size integer, p_sha256 text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_upload public.billing_v2_trial_uploads%ROWTYPE;
BEGIN
  SELECT trial_enabled AND trial_admission_enabled INTO v_enabled
    FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  PERFORM 1 FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_enrolled'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_user_id
      AND (subscription_status <> 'demo' OR lava_contract_id IS NOT NULL
        OR subscription_expires_at IS NOT NULL OR lava_event_at IS NOT NULL)
  ) THEN RETURN 'legacy'; END IF;
  IF p_upload_id IS NULL OR p_object_id IS NULL
    OR p_version IS NULL OR length(p_version) NOT BETWEEN 1 AND 160
    OR p_size IS NULL OR p_size NOT BETWEEN 1 AND 524288000
    OR p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$' THEN RETURN 'invalid'; END IF;

  -- DB independently verifies the same frozen Storage row. A zero-byte,
  -- missing, changed version, wrong owner-prefix or non-MP4 never seals.
  PERFORM 1 FROM storage.objects o
    WHERE o.id = p_object_id AND o.bucket_id = 'reel-source-videos'
      AND o.name = public.billing_v2_trial_path(p_user_id, p_upload_id)
      AND o.version = p_version AND o.metadata ->> 'size' = p_size::text
      AND o.metadata ->> 'mimetype' = 'video/mp4'
    FOR SHARE;
  IF NOT FOUND THEN RETURN 'unverified'; END IF;

  INSERT INTO public.billing_v2_trial_uploads (id,user_id,object_id,object_version,size_bytes,sha256)
    VALUES (p_upload_id,p_user_id,p_object_id,p_version,p_size,p_sha256) ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN 'sealed'; END IF;
  SELECT * INTO v_upload FROM public.billing_v2_trial_uploads WHERE id = p_upload_id AND user_id = p_user_id;
  IF FOUND AND v_upload.object_id = p_object_id AND v_upload.object_version = p_version
    AND v_upload.size_bytes = p_size AND v_upload.sha256 = p_sha256 THEN RETURN 'sealed'; END IF;
  RETURN 'conflict';
END;
$$;

CREATE FUNCTION public.submit_billing_v2_trial_batch(
  p_user_id uuid, p_batch_id uuid, p_lang text, p_manifest jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_now timestamptz := statement_timestamp();
  v_now_ms bigint := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_count integer;
  v_used integer;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_existing public.billing_v2_trial_submissions%ROWTYPE;
  v_item record;
  v_upload public.billing_v2_trial_uploads%ROWTYPE;
  v_upload_ids uuid[] := '{}';
  v_sizes integer[] := '{}';
  v_paths text[] := '{}';
  v_hooks text[] := '{}';
  v_asset_ids uuid[] := '{}';
  v_path text;
  i integer;
BEGIN
  SELECT trial_enabled AND trial_admission_enabled INTO v_enabled
    FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_user_id IS NULL OR p_batch_id IS NULL OR p_lang IS NULL OR p_lang NOT IN ('ru','en')
    OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array' THEN RETURN 'invalid'; END IF;
  v_count := jsonb_array_length(p_manifest);
  IF v_count NOT BETWEEN 1 AND 5 THEN RETURN 'invalid'; END IF;

  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_user_id
      AND (subscription_status <> 'demo' OR lava_contract_id IS NOT NULL
        OR subscription_expires_at IS NOT NULL OR lava_event_at IS NOT NULL)
  ) THEN RETURN 'legacy'; END IF;
  IF v_account.user_id IS NULL THEN RETURN 'not_enrolled'; END IF;

  SELECT s.* INTO v_existing FROM public.billing_v2_trial_submissions s
    JOIN public.billing_v2_trial_jobs j ON j.batch_id = s.batch_id
    WHERE s.batch_id = p_batch_id AND j.user_id = p_user_id;
  IF FOUND THEN
    IF v_existing.lang = p_lang AND v_existing.manifest = p_manifest THEN RETURN 'duplicate'; END IF;
    RETURN 'conflict';
  END IF;
  IF v_account.plan <> 'free' AND v_now_ms >= v_account.period_start_ms AND v_now_ms < v_account.period_end_ms
  THEN RETURN 'unlimited'; END IF;

  SELECT coalesce(sum(cardinality(j.asset_ids)) FILTER (WHERE j.state = 'reserved'), 0)::integer
    + (SELECT count(*)::integer FROM public.billing_v2_trial_outputs o
       JOIN public.billing_v2_trial_jobs used ON used.batch_id = o.batch_id WHERE used.user_id = p_user_id)
    INTO v_used FROM public.billing_v2_trial_jobs j WHERE j.user_id = p_user_id;
  IF v_used + v_count > 5 THEN RETURN 'limit'; END IF;

  -- Validate and pin every input before writing any queue rows. Preserve
  -- manifest order explicitly, matching the worker's created_at/id sort.
  FOR v_item IN SELECT x.value FROM jsonb_array_elements(p_manifest) WITH ORDINALITY AS x(value, n) ORDER BY x.n
  LOOP
    IF jsonb_typeof(v_item.value) <> 'object'
      OR jsonb_typeof(v_item.value -> 'uploadId') IS DISTINCT FROM 'string'
      OR jsonb_typeof(v_item.value -> 'hook') IS DISTINCT FROM 'string'
      OR length(btrim(v_item.value ->> 'hook')) NOT BETWEEN 1 AND 2000
      OR (v_item.value ->> 'uploadId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    THEN RETURN 'invalid'; END IF;
    SELECT * INTO v_upload FROM public.billing_v2_trial_uploads
      WHERE id = (v_item.value ->> 'uploadId')::uuid AND user_id = p_user_id;
    IF NOT FOUND THEN RETURN 'unverified'; END IF;
    IF v_upload.id = ANY(v_upload_ids) THEN RETURN 'invalid'; END IF;
    IF EXISTS (SELECT 1 FROM public.billing_v2_trial_submission_inputs WHERE upload_id = v_upload.id)
    THEN RETURN 'conflict'; END IF;
    v_path := public.billing_v2_trial_path(p_user_id,v_upload.id);
    PERFORM 1 FROM storage.objects o
      WHERE o.id = v_upload.object_id AND o.bucket_id = 'reel-source-videos'
        AND o.name = v_path AND o.version = v_upload.object_version
        AND o.metadata ->> 'size' = v_upload.size_bytes::text
        AND o.metadata ->> 'mimetype' = 'video/mp4'
      FOR SHARE;
    IF NOT FOUND THEN RETURN 'unverified'; END IF;
    v_upload_ids := array_append(v_upload_ids,v_upload.id);
    v_paths := array_append(v_paths,v_path);
    v_sizes := array_append(v_sizes,v_upload.size_bytes);
    v_hooks := array_append(v_hooks,btrim(v_item.value ->> 'hook'));
    v_asset_ids := array_append(v_asset_ids,gen_random_uuid());
  END LOOP;

  -- Existing queue sees batch, all assets and reservation only after commit.
  BEGIN
    INSERT INTO public.reel_batches (id,user_id,kind,status,source_count,lang)
      VALUES (p_batch_id,p_user_id,'standard','queued',v_count,p_lang);
    FOR i IN 1..v_count LOOP
      INSERT INTO public.reel_batch_assets
        (id,batch_id,object_path,file_name,file_size,content_type,hook_text,created_at)
      VALUES (v_asset_ids[i],p_batch_id,v_paths[i],v_upload_ids[i]::text || '.mp4',v_sizes[i],
        'video/mp4',v_hooks[i],v_now + i * interval '1 microsecond');
    END LOOP;
    INSERT INTO public.billing_v2_trial_jobs (batch_id,user_id,asset_ids,source_paths)
      VALUES (p_batch_id,p_user_id,v_asset_ids,v_paths);
    INSERT INTO public.billing_v2_trial_submissions (batch_id,lang,manifest)
      VALUES (p_batch_id,p_lang,p_manifest);
    INSERT INTO public.billing_v2_trial_submission_inputs (upload_id,batch_id)
      SELECT unnest(v_upload_ids), p_batch_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN 'conflict';
  END;
  RETURN 'queued';
END;
$$;

REVOKE ALL ON FUNCTION public.record_billing_v2_trial_upload(uuid,uuid,uuid,text,integer,text),
  public.submit_billing_v2_trial_batch(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_billing_v2_trial_upload(uuid,uuid,uuid,text,integer,text),
  public.submit_billing_v2_trial_batch(uuid,uuid,text,jsonb) TO service_role;
