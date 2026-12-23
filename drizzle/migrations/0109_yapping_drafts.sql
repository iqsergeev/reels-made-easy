-- Черновики сценариев Яппинга для телесуфлёра (1 или 3 сценария из чата OKI).
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.yapping_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  script_text text NOT NULL,
  duration_sec integer NOT NULL DEFAULT 35,
  aspect_ratio text NOT NULL DEFAULT '9:16' CHECK (aspect_ratio IN ('9:16', '16:9')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'recorded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS yapping_drafts_user_created_idx
  ON public.yapping_drafts (user_id, created_at DESC);

ALTER TABLE public.yapping_drafts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.yapping_drafts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.yapping_drafts TO authenticated, service_role;

DROP POLICY IF EXISTS yapping_drafts_select_own ON public.yapping_drafts;
CREATE POLICY yapping_drafts_select_own ON public.yapping_drafts
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS yapping_drafts_insert_own ON public.yapping_drafts;
CREATE POLICY yapping_drafts_insert_own ON public.yapping_drafts
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS yapping_drafts_update_own ON public.yapping_drafts;
CREATE POLICY yapping_drafts_update_own ON public.yapping_drafts
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS yapping_drafts_delete_own ON public.yapping_drafts;
CREATE POLICY yapping_drafts_delete_own ON public.yapping_drafts
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
