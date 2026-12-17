-- Private camera recordings. Neither bucket nor ticket rows are publicly readable.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('yapping-recordings', 'yapping-recordings', false, 41943040, ARRAY['video/mp4', 'video/webm'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE IF NOT EXISTS public.yapping_recording_uploads (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mime_type text NOT NULL CHECK (mime_type IN ('video/mp4', 'video/webm')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 16 AND 41943040),
  created_at timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz
);
CREATE INDEX IF NOT EXISTS yapping_recording_uploads_owner_time
  ON public.yapping_recording_uploads (user_id, created_at DESC);
ALTER TABLE public.yapping_recording_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.yapping_recording_uploads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.yapping_recording_uploads TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_yapping_recording(
  p_user_id uuid, p_recording_id uuid, p_mime_type text, p_byte_size integer
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  ticket public.yapping_recording_uploads%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_recording_id IS NULL OR
     p_mime_type IS NULL OR p_mime_type NOT IN ('video/mp4', 'video/webm') OR
     p_byte_size IS NULL OR p_byte_size NOT BETWEEN 16 AND 41943040 THEN
    RETURN 'invalid';
  END IF;
  -- Serialize allocation for the owner, so parallel requests cannot exceed the caps.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('yapping:' || p_user_id::text, 0));
  SELECT * INTO ticket FROM public.yapping_recording_uploads WHERE id = p_recording_id;
  IF FOUND THEN
    IF ticket.user_id <> p_user_id OR ticket.mime_type <> p_mime_type OR ticket.byte_size <> p_byte_size THEN
      RETURN 'invalid';
    END IF;
    IF ticket.finalized_at IS NOT NULL THEN RETURN 'ready'; END IF;
    IF ticket.created_at < now() - interval '2 hours' THEN RETURN 'expired'; END IF;
    RETURN 'upload';
  END IF;
  IF (SELECT count(*) FROM public.yapping_recording_uploads
      WHERE user_id = p_user_id AND created_at >= now() - interval '24 hours') >= 12
     OR (SELECT count(*) FROM public.yapping_recording_uploads
         WHERE user_id = p_user_id AND finalized_at IS NULL AND created_at >= now() - interval '4 hours') >= 3
  THEN RETURN 'limit'; END IF;
  INSERT INTO public.yapping_recording_uploads (id, user_id, mime_type, byte_size)
  VALUES (p_recording_id, p_user_id, p_mime_type, p_byte_size)
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;
  RETURN 'upload';
END;
$$;

CREATE OR REPLACE FUNCTION public.commit_yapping_recording(p_user_id uuid, p_recording_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  ticket public.yapping_recording_uploads%ROWTYPE;
  recording_path text;
BEGIN
  SELECT * INTO ticket FROM public.yapping_recording_uploads
    WHERE id = p_recording_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;
  IF ticket.finalized_at IS NOT NULL THEN RETURN 'ready'; END IF;
  IF ticket.created_at < now() - interval '4 hours' THEN RETURN 'expired'; END IF;
  recording_path := ticket.user_id::text || '/' || ticket.id::text
    || CASE ticket.mime_type WHEN 'video/mp4' THEN '.mp4' ELSE '.webm' END;
  -- The private immutable object must still exist at commit, under the reserved name.
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'yapping-recordings' AND name = recording_path)
    THEN RETURN 'not_uploaded'; END IF;
  INSERT INTO public.generated_content
    (id, user_id, kind, model, prompt, status, file_path, task_id, finished_at)
  VALUES (ticket.id, ticket.user_id, 'video', 'yapping-recording', '', 'ready', recording_path, NULL, now())
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;
  UPDATE public.yapping_recording_uploads SET finalized_at = now() WHERE id = ticket.id;
  RETURN 'ready';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_yapping_recording(uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_yapping_recording(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_yapping_recording(uuid, uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_yapping_recording(uuid, uuid) TO service_role;
