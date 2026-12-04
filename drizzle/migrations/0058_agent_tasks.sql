-- Раздел «Работа агента» (1.175, только владелец/админ): что сейчас делает ассистент,
-- что осталось по каждой задаче, очередь шагов, что ждёт владельца и что сделано.
--
-- agent_tasks - одна строка на задачу, ключ key - короткий слаг (например xreels-rename).
--   status: in_progress (в работе), remaining (не доделано), waiting_owner (ждёт владельца),
--           done (сделано), queued (в очереди).
--   progress 0-100 - грубая оценка для задач в работе; current_step - что делается прямо сейчас;
--   remaining - что осталось доделать; next_steps - jsonb-массив строк (следующие шаги);
--   owner_action - что конкретно нужно от владельца; version и pr_url - для готовых задач.
--
-- Читает только админ (user_features.is_admin, как админка треков из 1.168): у остальных
-- запрос к таблице возвращает пустой ответ. Писать клиенту нельзя - только service_role и
-- SQL от владельца базы (upsert по key). Изменения приходят в кабинет через Realtime.
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.agent_tasks (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('in_progress', 'remaining', 'waiting_owner', 'done', 'queued')),
  progress integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  current_step text CHECK (current_step IS NULL OR char_length(current_step) <= 400),
  remaining text CHECK (remaining IS NULL OR char_length(remaining) <= 800),
  next_steps jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(next_steps) = 'array'),
  owner_action text CHECK (owner_action IS NULL OR char_length(owner_action) <= 800),
  version text CHECK (version IS NULL OR char_length(version) <= 20),
  pr_url text CHECK (pr_url IS NULL OR (pr_url ~ '^https://' AND char_length(pr_url) <= 300)),
  sort integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_tasks_status_sort_idx ON public.agent_tasks (status, sort, updated_at DESC);

ALTER TABLE public.agent_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_tasks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agent_tasks TO authenticated;
GRANT ALL ON public.agent_tasks TO service_role;

DROP POLICY IF EXISTS agent_tasks_admin_select ON public.agent_tasks;
CREATE POLICY agent_tasks_admin_select ON public.agent_tasks
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.user_features f
    WHERE f.user_id = auth.uid() AND f.is_admin
  ));

-- updated_at ставит база: даже если upsert его не передал, время последнего изменения верное.
CREATE OR REPLACE FUNCTION public.agent_tasks_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.agent_tasks_touch() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS agent_tasks_touch ON public.agent_tasks;
CREATE TRIGGER agent_tasks_touch
  BEFORE UPDATE ON public.agent_tasks
  FOR EACH ROW EXECUTE FUNCTION public.agent_tasks_touch();

-- Realtime: строки приходят только тем, кто проходит политику выше.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'agent_tasks'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_tasks;
  END IF;
END $$;
