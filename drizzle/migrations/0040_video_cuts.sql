-- «Нарезка видео»: человек вставляет ссылку на YouTube, воркер на VPS скачивает ролик (yt-dlp),
-- выбирает 3-5 ярких моментов по 10-30 секунд и собирает вертикальные клипы 1080x1920
-- (кадр 16:9 по центру на размытом фоне, звук сохраняется). Подписи с хэштегами пишет сайт.
-- Ничего не публикуется само: человек смотрит клипы, правит подписи и сам выбирает, что скачать.
--
-- video_cut_jobs  - одна ссылка = одна задача (queued -> processing -> ready | failed).
-- video_cut_clips - готовые клипы задачи; файлы в reel-ready-videos/<user_id>/cuts/<job_id>/clip-<n>.mp4
--                   (политика «Users read own finished reels» уже пускает владельца к своей папке).
-- Пишет только сервер (service_role); владелец читает свои строки.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.video_cut_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  source_url text NOT NULL CHECK (char_length(source_url) BETWEEN 10 AND 500),
  video_id text CHECK (video_id IS NULL OR video_id ~ '^[A-Za-z0-9_-]{6,20}$'),
  title text CHECK (title IS NULL OR char_length(title) <= 300),
  duration_sec numeric CHECK (duration_sec IS NULL OR duration_sec >= 0),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
  error text CHECK (error IS NULL OR char_length(error) <= 2000),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS video_cut_jobs_user_idx ON public.video_cut_jobs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS video_cut_jobs_queue_idx ON public.video_cut_jobs (status, created_at);

CREATE TABLE IF NOT EXISTS public.video_cut_clips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.video_cut_jobs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 10),
  start_sec numeric NOT NULL CHECK (start_sec >= 0),
  end_sec numeric NOT NULL,
  object_path text NOT NULL UNIQUE CHECK (char_length(object_path) <= 700 AND object_path NOT LIKE '%..%'),
  transcript text CHECK (transcript IS NULL OR char_length(transcript) <= 4000),
  caption text NOT NULL CHECK (char_length(caption) BETWEEN 1 AND 2200),
  selected boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT video_cut_clips_range CHECK (end_sec > start_sec),
  CONSTRAINT video_cut_clips_job_seq UNIQUE (job_id, sequence)
);
CREATE INDEX IF NOT EXISTS video_cut_clips_user_idx ON public.video_cut_clips (user_id);

ALTER TABLE public.video_cut_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_cut_clips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.video_cut_jobs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.video_cut_clips FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.video_cut_jobs TO authenticated;
GRANT SELECT ON public.video_cut_clips TO authenticated;
GRANT ALL ON public.video_cut_jobs TO service_role;
GRANT ALL ON public.video_cut_clips TO service_role;
DROP POLICY IF EXISTS "video_cut_jobs_select_own" ON public.video_cut_jobs;
CREATE POLICY "video_cut_jobs_select_own" ON public.video_cut_jobs
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "video_cut_clips_select_own" ON public.video_cut_clips;
CREATE POLICY "video_cut_clips_select_own" ON public.video_cut_clips
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Воркер берёт самую старую задачу в очереди. Зависшую в processing дольше 45 минут
-- (воркер перезапустили посреди работы) берёт ещё раз, но не больше трёх попыток всего.
CREATE OR REPLACE FUNCTION public.claim_video_cut_job()
RETURNS SETOF public.video_cut_jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
BEGIN
  UPDATE public.video_cut_jobs
     SET status = 'failed', error = 'Не получилось нарезать видео за три попытки', finished_at = now()
   WHERE status = 'processing' AND claimed_at < now() - interval '45 minutes' AND attempts >= 3;

  SELECT id INTO v_id
    FROM public.video_cut_jobs
   WHERE status = 'queued'
      OR (status = 'processing' AND claimed_at < now() - interval '45 minutes' AND attempts < 3)
   ORDER BY created_at, id
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
  IF v_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  UPDATE public.video_cut_jobs
     SET status = 'processing', claimed_at = now(), attempts = attempts + 1, error = NULL
   WHERE id = v_id
  RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_video_cut_job() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_video_cut_job() TO service_role;
