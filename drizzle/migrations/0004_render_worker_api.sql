CREATE INDEX IF NOT EXISTS reel_batches_queue_order ON public.reel_batches (created_at, id) WHERE status = 'queued';

CREATE OR REPLACE FUNCTION public.claim_reel_batch()
RETURNS TABLE (id uuid, user_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE picked uuid;
BEGIN
  SELECT b.id INTO picked FROM public.reel_batches b
  WHERE b.status = 'queued'
    AND b.source_count = (SELECT count(*) FROM public.reel_batch_assets a WHERE a.batch_id = b.id)
  ORDER BY b.created_at, b.id FOR UPDATE OF b SKIP LOCKED LIMIT 1;
  IF picked IS NULL THEN RETURN; END IF;
  RETURN QUERY UPDATE public.reel_batches b SET status = 'processing'
    WHERE b.id = picked AND b.status = 'queued' RETURNING b.id, b.user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_reel_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reel_batch() TO service_role;

CREATE OR REPLACE FUNCTION public.complete_reel_batch(p_batch_id uuid, p_outputs jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE owner_id uuid; batch_status text;
BEGIN
  SELECT b.user_id, b.status INTO owner_id, batch_status FROM public.reel_batches b WHERE b.id = p_batch_id FOR UPDATE;
  IF owner_id IS NULL OR batch_status <> 'processing' THEN RETURN false; END IF;
  IF jsonb_typeof(p_outputs) <> 'array' OR jsonb_array_length(p_outputs) < 1 OR jsonb_array_length(p_outputs) > 500 THEN
    RAISE EXCEPTION 'Invalid outputs';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_outputs) AS o(sequence integer, object_path text, hook_text text)
    WHERE o.sequence IS NULL OR o.sequence < 1 OR o.hook_text IS NULL OR length(o.hook_text) > 2000
      OR o.object_path IS DISTINCT FROM owner_id::text || '/' || p_batch_id::text || '/reel-' || o.sequence::text || '.mp4'
      OR NOT EXISTS (SELECT 1 FROM storage.objects s WHERE s.bucket_id = 'reel-ready-videos' AND s.name = o.object_path)) THEN
    RAISE EXCEPTION 'Invalid or missing output object';
  END IF;
  IF (SELECT count(DISTINCT o.sequence) FROM jsonb_to_recordset(p_outputs) AS o(sequence integer)) <> jsonb_array_length(p_outputs) THEN
    RAISE EXCEPTION 'Duplicate sequence';
  END IF;
  INSERT INTO public.reel_batch_outputs(batch_id, object_path, hook_text, sequence)
    SELECT p_batch_id, o.object_path, o.hook_text, o.sequence
    FROM jsonb_to_recordset(p_outputs) AS o(sequence integer, object_path text, hook_text text)
    ON CONFLICT (object_path) DO UPDATE SET hook_text = EXCLUDED.hook_text, sequence = EXCLUDED.sequence
      WHERE reel_batch_outputs.batch_id = EXCLUDED.batch_id;
  UPDATE public.reel_batches SET status = 'ready' WHERE id = p_batch_id AND status = 'processing';
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_reel_batch(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_reel_batch(uuid, jsonb) TO service_role;