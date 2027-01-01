-- Режиссёрский слой раскадровки OKI: флаг включения, по умолчанию выключен.
CREATE TABLE IF NOT EXISTS public.director_composition_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.director_composition_settings (id, enabled)
VALUES (1, false)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.director_composition_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.director_composition_settings FROM anon, authenticated;
GRANT ALL ON public.director_composition_settings TO service_role;
