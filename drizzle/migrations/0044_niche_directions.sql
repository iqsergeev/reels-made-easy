-- «Ниша» -> «Направление»: в кабинете ровно три направления.
--   realty - Недвижимость (подтипы: realtor, broker)
--   mlm    - МЛМ / сетевой бизнес
--   blog   - Личный блог / эксперт (подтипы: personal, psychologist, tarot или свой текст)
-- profiles.niche_subtype - подтип: id из src/lib/cabinet-content.ts (NICHES) или свой текст («Другое»).
-- Старые ниши профилей переводятся в blog; бывшая ниша сохраняется подтипом-текстом,
-- чтобы генерация хуков не потеряла тему (fitness -> «Фитнес и питание» и т.п.).
-- reel_batches.niche - история: старые значения остаются допустимыми.
--
-- Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS niche_subtype text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_niche_subtype_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_niche_subtype_check
  CHECK (niche_subtype IS NULL OR char_length(niche_subtype) BETWEEN 1 AND 40);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_niche_check;

UPDATE public.profiles
SET niche_subtype = CASE niche
    WHEN 'beauty' THEN 'Бьюти и уход'
    WHEN 'auto' THEN 'Авто'
    WHEN 'fitness' THEN 'Фитнес и питание'
    WHEN 'food' THEN 'Кафе и еда'
    ELSE niche_subtype
  END,
  niche = 'blog'
WHERE niche IN ('expert', 'beauty', 'auto', 'fitness', 'food');

ALTER TABLE public.profiles ADD CONSTRAINT profiles_niche_check
  CHECK (niche IS NULL OR niche IN ('realty', 'mlm', 'blog'));

ALTER TABLE public.reel_batches DROP CONSTRAINT IF EXISTS reel_batches_niche_check;
ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_niche_check
  CHECK (niche IS NULL OR niche IN ('realty', 'mlm', 'blog', 'expert', 'beauty', 'auto', 'fitness', 'food'));

DROP FUNCTION IF EXISTS public.set_profile_niche(text);
CREATE OR REPLACE FUNCTION public.set_profile_niche(p_niche text, p_subtype text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_subtype text := nullif(btrim(coalesce(p_subtype, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_niche NOT IN ('realty', 'mlm', 'blog') THEN RAISE EXCEPTION 'Invalid niche'; END IF;
  IF v_subtype IS NOT NULL AND char_length(v_subtype) > 40 THEN RAISE EXCEPTION 'Invalid niche subtype'; END IF;
  UPDATE public.profiles SET niche = p_niche, niche_subtype = v_subtype WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_niche(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_niche(text, text) TO authenticated;
