-- Support tickets & chat messages for xReels cabinet chat and @xReels_support_bot
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('cabinet', 'telegram')),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  telegram_chat_id bigint,
  telegram_username text,
  kind text NOT NULL DEFAULT 'question' CHECK (kind IN ('question', 'feedback', 'bug')),
  severity text NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high')),
  is_objective_bug boolean NOT NULL DEFAULT false,
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'escalated', 'resolved')),
  escalated_at timestamptz,
  page text,
  app_version text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_tickets_user_time
  ON public.support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_tg_time
  ON public.support_tickets (telegram_chat_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('cabinet', 'telegram')),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  telegram_chat_id bigint,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  kind text NOT NULL DEFAULT 'question' CHECK (kind IN ('question', 'feedback', 'bug')),
  content text NOT NULL,
  is_objective_bug boolean NOT NULL DEFAULT false,
  escalated boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_messages_user_time
  ON public.support_messages (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_messages_tg_time
  ON public.support_messages (telegram_chat_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_messages_ticket_time
  ON public.support_messages (ticket_id, created_at ASC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.support_tickets TO service_role;

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.support_messages TO service_role;
