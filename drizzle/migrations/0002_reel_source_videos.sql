INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('reel-source-videos', 'reel-source-videos', false, 524288000)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Users upload own source videos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'reel-source-videos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

CREATE POLICY "Users read own source videos"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'reel-source-videos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

CREATE POLICY "Users delete own source videos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'reel-source-videos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

CREATE TABLE public.reel_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
  source_count integer NOT NULL CHECK (source_count > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.reel_batch_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.reel_batches(id) ON DELETE CASCADE,
  object_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  file_size bigint NOT NULL CHECK (file_size > 0),
  content_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reel_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_batch_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users create own reel batches"
ON public.reel_batches FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users read own reel batches"
ON public.reel_batches FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users create assets for own reel batches"
ON public.reel_batch_assets FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.reel_batches
    WHERE reel_batches.id = reel_batch_assets.batch_id
      AND reel_batches.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY "Users read assets for own reel batches"
ON public.reel_batch_assets FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.reel_batches
    WHERE reel_batches.id = reel_batch_assets.batch_id
      AND reel_batches.user_id = (SELECT auth.uid())
  )
);

GRANT SELECT, INSERT ON public.reel_batches, public.reel_batch_assets TO authenticated;
GRANT ALL ON public.reel_batches, public.reel_batch_assets TO service_role;
