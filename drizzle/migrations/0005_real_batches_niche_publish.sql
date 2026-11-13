ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS niche text
  CHECK (niche IS NULL OR niche IN ('expert','beauty','realty','auto','fitness','food'));
ALTER TABLE public.reel_batches ADD COLUMN IF NOT EXISTS niche text
  CHECK (niche IS NULL OR niche IN ('expert','beauty','realty','auto','fitness','food'));
ALTER TABLE public.reel_batches ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'ru'
  CHECK (lang IN ('ru','en'));
ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS publish_status text NOT NULL DEFAULT 'none'
  CHECK (publish_status IN ('none','scheduled','published','failed'));
ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS zernio_post_id text;
ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;

CREATE OR REPLACE FUNCTION public.set_profile_niche(p_niche text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_niche NOT IN ('expert','beauty','realty','auto','fitness','food') THEN RAISE EXCEPTION 'Invalid niche'; END IF;
  UPDATE public.profiles SET niche = p_niche WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_niche(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_niche(text) TO authenticated;