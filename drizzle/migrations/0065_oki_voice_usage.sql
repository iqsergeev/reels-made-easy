-- Дневной расход озвучки и распознавания речи OKI. Пишет только сервер.
CREATE TABLE IF NOT EXISTS public.oki_voice_usage (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  day text NOT NULL,
  tts_chars integer NOT NULL DEFAULT 0,
  stt_calls integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oki_voice_usage_tts_chars_nonneg CHECK (tts_chars >= 0),
  CONSTRAINT oki_voice_usage_stt_calls_nonneg CHECK (stt_calls >= 0)
);

COMMENT ON TABLE public.oki_voice_usage IS 'Дневной расход голоса OKI: только сервер, без клиентского доступа.';

ALTER TABLE public.oki_voice_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oki_voice_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.oki_voice_usage TO service_role;
