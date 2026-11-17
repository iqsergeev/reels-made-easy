-- Статус публикации готового ролика по сетям (Instagram, TikTok).
-- Сводный publish_status / zernio_post_id на reel_batch_outputs оставляем для блокировок и старого кода.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.reel_output_publications (
  output_id uuid NOT NULL REFERENCES public.reel_batch_outputs(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok')),
  status text NOT NULL DEFAULT 'none' CHECK (status IN ('none', 'scheduled', 'publishing', 'published', 'failed')),
  zernio_post_id text,
  post_url text,
  error_message text,
  scheduled_for timestamptz,
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (output_id, platform)
);

CREATE INDEX IF NOT EXISTS reel_output_publications_sync_idx
  ON public.reel_output_publications (status)
  WHERE status IN ('scheduled', 'publishing');

ALTER TABLE public.reel_output_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reel_output_publications FROM anon, authenticated;
GRANT SELECT ON public.reel_output_publications TO authenticated;
GRANT ALL ON public.reel_output_publications TO service_role;

DROP POLICY IF EXISTS reel_output_publications_select_own ON public.reel_output_publications;
CREATE POLICY reel_output_publications_select_own ON public.reel_output_publications
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.reel_batch_outputs o
      JOIN public.reel_batches b ON b.id = o.batch_id
      WHERE o.id = output_id AND b.user_id = auth.uid()
    )
  );
