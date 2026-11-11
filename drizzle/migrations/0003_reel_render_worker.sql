-- Результаты, которые создаёт отдельный сервер обработки видео.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('reel-ready-videos', 'reel-ready-videos', false, 524288000, ARRAY['video/mp4'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE public.reel_batch_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.reel_batches(id) ON DELETE CASCADE,
  object_path text NOT NULL UNIQUE,
  hook_text text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reel_batch_outputs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read outputs from own reel batches"
ON public.reel_batch_outputs FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.reel_batches
    WHERE reel_batches.id = reel_batch_outputs.batch_id
      AND reel_batches.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY "Worker writes reel batch outputs"
ON public.reel_batch_outputs FOR ALL TO service_role
USING (true)
WITH CHECK (true);

CREATE POLICY "Users read own finished reels"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'reel-ready-videos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

GRANT SELECT ON public.reel_batch_outputs TO authenticated;
GRANT ALL ON public.reel_batch_outputs TO service_role;
