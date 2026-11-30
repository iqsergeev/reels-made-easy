-- Окно «Направление» в «Цеху»: имя, фамилия и соцсети рядом с брифом и распаковкой.
--
-- profiles.first_name   - имя (до 60 знаков);
-- profiles.last_name    - фамилия (до 60 знаков);
-- profiles.social_links - ссылки или @ники соцсетей, до 8 штук по 200 знаков.
-- Сайт уже есть - profiles.site_url (0013).
--
-- У authenticated на profiles только SELECT своей строки (0001), поэтому запись - функцией
-- set_profile_identity (SECURITY DEFINER): меняет только строку auth.uid(), чужую не тронуть.
-- Существующие строки не меняются. Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS first_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS social_links text[];

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_first_name_len;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_first_name_len
  CHECK (first_name IS NULL OR char_length(first_name) BETWEEN 1 AND 60);
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_last_name_len;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_last_name_len
  CHECK (last_name IS NULL OR char_length(last_name) BETWEEN 1 AND 60);
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_social_links_shape;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_social_links_shape
  CHECK (social_links IS NULL OR (cardinality(social_links) <= 8 AND pg_column_size(social_links) <= 4000));

CREATE OR REPLACE FUNCTION public.set_profile_identity(
  p_first_name text, p_last_name text, p_social_links text[]
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_links text[];
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF char_length(btrim(coalesce(p_first_name, ''))) > 60
    OR char_length(btrim(coalesce(p_last_name, ''))) > 60
    OR cardinality(coalesce(p_social_links, '{}'::text[])) > 8 THEN
    RAISE EXCEPTION 'Identity too long';
  END IF;
  SELECT array_agg(left(btrim(l), 200)) INTO v_links
  FROM unnest(coalesce(p_social_links, '{}'::text[])) AS l
  WHERE btrim(l) <> '';
  UPDATE public.profiles SET
    first_name = nullif(btrim(p_first_name), ''),
    last_name = nullif(btrim(p_last_name), ''),
    social_links = v_links
  WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_identity(text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_identity(text, text, text[]) TO authenticated;
