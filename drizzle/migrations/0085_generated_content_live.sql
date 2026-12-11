-- «Мой контент» (1.400): реальная генерация. Идемпотентна.
-- task_id - задача у провайдера, error - причина неудачи, finished_at - когда файл лёг в хранилище.
ALTER TABLE public.generated_content ADD COLUMN IF NOT EXISTS task_id text;
ALTER TABLE public.generated_content ADD COLUMN IF NOT EXISTS error text;
ALTER TABLE public.generated_content ADD COLUMN IF NOT EXISTS finished_at timestamptz;
CREATE INDEX IF NOT EXISTS generated_content_user_task_idx
  ON public.generated_content (user_id, created_at DESC) WHERE task_id IS NOT NULL;

-- Готовые файлы: приватный бакет, пишет и подписывает ссылки только сервер (service_role).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('generated-content', 'generated-content', false, 524288000,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'])
ON CONFLICT (id) DO NOTHING;

-- Аудио речи для аватара грузится через вложения: разрешаем аудио в chat-attachments.
UPDATE storage.buckets
SET allowed_mime_types = (
  SELECT array_agg(DISTINCT t) FROM unnest(
    coalesce(allowed_mime_types, ARRAY[]::text[]) ||
    ARRAY['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/mp4', 'audio/x-m4a', 'audio/ogg']
  ) AS t
)
WHERE id = 'chat-attachments';
