-- Постоянная обратная связь от клиентов через OKI (1.238).
--
-- OKI иногда сам спрашивает, что улучшить и что было бы удобнее. Ответы складываются сюда, сервер (ИИ)
-- раскладывает каждый по разделу и теме и сводит похожие пожелания в один кластер - владелец видит,
-- что называли чаще всего (страница «Обратная связь» в админке).
--
-- public.oki_feedback_clusters - тема внутри раздела (одно пожелание = один кластер); счётчик упоминаний
--   считается по строкам oki_feedback (cluster_id), отдельного поля нет - не разъедется.
-- public.oki_feedback - один ответ клиента: раздел, откуда спросили (point), контекст, текст, оценка 1-5,
--   выбранная быстрая кнопка, тип (wish/problem/praise/question/other), кластер, дата.
-- public.oki_feedback_state - как часто спрашивать каждого человека: когда спросили в последний раз,
--   «Не сейчас» (snoozed_until) и «Больше не спрашивай» (opted_out). Только сервер.
--
-- Пишет только сервер (service_role) после проверки сессии. Клиент читает: свои ответы (RLS), всё - только
-- админ (user_features.is_admin). Кластеры и состояние клиентам недоступны (кластеры - только админу).
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.oki_feedback_clusters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL CHECK (char_length(section) BETWEEN 1 AND 30),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS oki_feedback_clusters_section_title_idx
  ON public.oki_feedback_clusters (section, lower(title));

CREATE TABLE IF NOT EXISTS public.oki_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  section text NOT NULL DEFAULT 'other' CHECK (char_length(section) BETWEEN 1 AND 30),
  point text NOT NULL DEFAULT 'chat' CHECK (char_length(point) BETWEEN 1 AND 30),
  context text NOT NULL DEFAULT '' CHECK (char_length(context) <= 300),
  text text NOT NULL DEFAULT '' CHECK (char_length(text) <= 1000),
  rating smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  choice text CHECK (choice IS NULL OR char_length(choice) <= 80),
  kind text CHECK (kind IS NULL OR kind IN ('wish', 'problem', 'praise', 'question', 'other')),
  cluster_id uuid REFERENCES public.oki_feedback_clusters (id) ON DELETE SET NULL,
  classified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oki_feedback_not_empty CHECK (char_length(text) > 0 OR choice IS NOT NULL OR rating IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS oki_feedback_created_idx ON public.oki_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS oki_feedback_user_idx ON public.oki_feedback (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS oki_feedback_cluster_idx ON public.oki_feedback (cluster_id);

CREATE TABLE IF NOT EXISTS public.oki_feedback_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  last_asked_at timestamptz,
  snoozed_until timestamptz,
  opted_out boolean NOT NULL DEFAULT false,
  asked_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.oki_feedback_clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oki_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oki_feedback_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.oki_feedback_clusters FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.oki_feedback FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.oki_feedback_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.oki_feedback_clusters TO authenticated;
GRANT SELECT ON public.oki_feedback TO authenticated;
GRANT ALL ON public.oki_feedback_clusters TO service_role;
GRANT ALL ON public.oki_feedback TO service_role;
GRANT ALL ON public.oki_feedback_state TO service_role;

DROP POLICY IF EXISTS oki_feedback_clusters_admin_read ON public.oki_feedback_clusters;
CREATE POLICY oki_feedback_clusters_admin_read ON public.oki_feedback_clusters
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.user_features f WHERE f.user_id = auth.uid() AND f.is_admin
  ));

DROP POLICY IF EXISTS oki_feedback_own_or_admin_read ON public.oki_feedback;
CREATE POLICY oki_feedback_own_or_admin_read ON public.oki_feedback
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.user_features f WHERE f.user_id = auth.uid() AND f.is_admin)
  );
-- oki_feedback_state: политик нет, клиентских прав нет - читает и пишет только сервер.
