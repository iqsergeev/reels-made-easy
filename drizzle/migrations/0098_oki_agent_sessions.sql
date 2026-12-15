-- Агентный режим OKI «Настрой всё» (1.484): состояние настройки на сервере - шаг, ответы, план, лента и ожидающее действие.
-- Одна строка на человека: прервать (status = paused), продолжить и сбросить (удаление строки) можно в любой момент.
-- Пишет только сервер (service_role) после проверки подписки; человек читает только свою строку (RLS).
-- Ничего не включает и существующие данные не меняет. Идемпотентна. На прод применять только после «ок» владельца.

CREATE TABLE IF NOT EXISTS public.oki_agent_sessions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- active | paused | done
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
  -- Шаг, ответы, план, лента (до 60 сообщений), ожидающее действие (oki-agent.ts, AgentSession).
  state jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(state) <= 262144),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.oki_agent_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oki_agent_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.oki_agent_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.oki_agent_sessions TO service_role;

DO $$ BEGIN
  CREATE POLICY "Users read own agent session"
  ON public.oki_agent_sessions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON TABLE public.oki_agent_sessions IS 'Агентный режим OKI «Настрой всё»: состояние настройки человека (пишет только сервер).';
