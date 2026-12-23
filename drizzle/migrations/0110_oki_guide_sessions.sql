-- Гайд OKI «С чего начать»: состояние шагов, лента диалога и ожидающее платное действие.
-- Одна строка на пользователя: прогресс и пропущенные шаги сохраняются на сервере.
-- Пишет только сервер (service_role); пользователь читает только свою строку (RLS). Идемпотентна.

CREATE TABLE IF NOT EXISTS public.oki_guide_sessions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
  current_step text NOT NULL DEFAULT 'memory',
  steps jsonb NOT NULL DEFAULT '{}'::jsonb,
  messages jsonb NOT NULL DEFAULT '[]'::jsonb,
  pending_action jsonb,
  auto_opened boolean NOT NULL DEFAULT false,
  turns_today integer NOT NULL DEFAULT 0,
  turns_day text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.oki_guide_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own guide session" ON public.oki_guide_sessions;
CREATE POLICY "Users read own guide session"
  ON public.oki_guide_sessions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
