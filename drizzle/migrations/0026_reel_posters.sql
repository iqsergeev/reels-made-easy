-- Превью (постер) готового ролика: маленький JPEG первого кадра.
--
-- Раньше каждая карточка в «Библиотеке», «Календаре» и «Готовых роликах» грузила само
-- видео (preload=metadata + перемотка на первый кадр), и превью появлялось с задержкой,
-- а iPhone часто не грузит видео до нажатия совсем. Теперь кадр снимается в браузере
-- один раз (при первом показе ролика), сервер кладёт его в приватный бакет reel-posters
-- и записывает путь в reel_batch_outputs.poster_path. Дальше карточка показывает картинку
-- (~20 КБ) по подписанной ссылке, а видео грузится только при просмотре.
--
-- Клиент в бакет не пишет: загрузка только через серверную функцию (service_role),
-- после проверки, что ролик принадлежит пользователю. Идемпотентна.

ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS poster_path text
  CHECK (poster_path IS NULL OR (char_length(poster_path) <= 700 AND poster_path NOT LIKE '%..%'));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('reel-posters', 'reel-posters', false, 1048576, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;
