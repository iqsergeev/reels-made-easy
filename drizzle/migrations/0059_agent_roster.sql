-- «Работа агентов» (только владелец/админ): команда из 26 агентов в той же таблице agent_tasks.
--
-- kind: 'task' - задача ассистента (как раньше, по умолчанию), 'agent' - карточка агента.
-- product - название продукта, к которому приписан агент (группа на странице). Переименовать
--   продукт можно одной строкой: UPDATE public.agent_tasks SET product = 'Новое имя' WHERE key LIKE 'agent-p2-%';
-- role - зона агента («Подложки видео», «Заготовки», «Сборка и публикация», «Тексты и хуки»,
--   «Тестирование», у координатора - заглушка без закреплённой зоны).
-- is_tester - агент-тестировщик продукта (на странице помечен отдельно).
--
-- Состав: 5 продуктов × (4 рабочих агента + 1 тестировщик) = 25, плюс координатор = 26.
-- Строки агентов добавляются только если их ещё нет (ON CONFLICT DO NOTHING), правки владельца
-- не затираются. Права и RLS не меняются: читает только админ. Идемпотентна.

ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'task';
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS product text;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS is_tester boolean NOT NULL DEFAULT false;

ALTER TABLE public.agent_tasks DROP CONSTRAINT IF EXISTS agent_tasks_kind_check;
ALTER TABLE public.agent_tasks ADD CONSTRAINT agent_tasks_kind_check CHECK (kind IN ('task', 'agent'));
ALTER TABLE public.agent_tasks DROP CONSTRAINT IF EXISTS agent_tasks_product_check;
ALTER TABLE public.agent_tasks ADD CONSTRAINT agent_tasks_product_check
  CHECK (product IS NULL OR char_length(product) BETWEEN 1 AND 60);
ALTER TABLE public.agent_tasks DROP CONSTRAINT IF EXISTS agent_tasks_role_check;
ALTER TABLE public.agent_tasks ADD CONSTRAINT agent_tasks_role_check
  CHECK (role IS NULL OR char_length(role) BETWEEN 1 AND 60);

CREATE INDEX IF NOT EXISTS agent_tasks_kind_sort_idx ON public.agent_tasks (kind, sort);

INSERT INTO public.agent_tasks (key, kind, title, product, role, is_tester, status, progress, current_step, sort) VALUES
  ('agent-coordinator', 'agent', 'Координатор', NULL, 'Без закреплённой зоны', false, 'in_progress', 50, 'Распределяет задачи между агентами', 1),
  ('agent-p1-backings', 'agent', 'Агент подложек', 'xReels', 'Подложки видео', false, 'in_progress', 70, 'Проверяет загрузку подложек и обрезку под вертикальное видео', 101),
  ('agent-p1-drafts', 'agent', 'Агент заготовок', 'xReels', 'Заготовки', false, 'in_progress', 45, 'Готовит заготовки роликов по направлению', 102),
  ('agent-p1-assembly', 'agent', 'Агент сборки', 'xReels', 'Сборка и публикация', false, 'in_progress', 60, 'Собирает ролики и ставит их в медиаплан', 103),
  ('agent-p1-texts', 'agent', 'Агент текстов', 'xReels', 'Тексты и хуки', false, 'in_progress', 55, 'Пишет хуки и описания живым языком', 104),
  ('agent-p1-tester', 'agent', 'Тестировщик', 'xReels', 'Тестирование', true, 'remaining', 30, 'Прогоняет «Цех» на телефоне и компьютере', 105),
  ('agent-p2-backings', 'agent', 'Агент подложек', 'Продукт 2', 'Подложки видео', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 201),
  ('agent-p2-drafts', 'agent', 'Агент заготовок', 'Продукт 2', 'Заготовки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 202),
  ('agent-p2-assembly', 'agent', 'Агент сборки', 'Продукт 2', 'Сборка и публикация', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 203),
  ('agent-p2-texts', 'agent', 'Агент текстов', 'Продукт 2', 'Тексты и хуки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 204),
  ('agent-p2-tester', 'agent', 'Тестировщик', 'Продукт 2', 'Тестирование', true, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 205),
  ('agent-p3-backings', 'agent', 'Агент подложек', 'Продукт 3', 'Подложки видео', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 301),
  ('agent-p3-drafts', 'agent', 'Агент заготовок', 'Продукт 3', 'Заготовки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 302),
  ('agent-p3-assembly', 'agent', 'Агент сборки', 'Продукт 3', 'Сборка и публикация', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 303),
  ('agent-p3-texts', 'agent', 'Агент текстов', 'Продукт 3', 'Тексты и хуки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 304),
  ('agent-p3-tester', 'agent', 'Тестировщик', 'Продукт 3', 'Тестирование', true, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 305),
  ('agent-p4-backings', 'agent', 'Агент подложек', 'Продукт 4', 'Подложки видео', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 401),
  ('agent-p4-drafts', 'agent', 'Агент заготовок', 'Продукт 4', 'Заготовки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 402),
  ('agent-p4-assembly', 'agent', 'Агент сборки', 'Продукт 4', 'Сборка и публикация', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 403),
  ('agent-p4-texts', 'agent', 'Агент текстов', 'Продукт 4', 'Тексты и хуки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 404),
  ('agent-p4-tester', 'agent', 'Тестировщик', 'Продукт 4', 'Тестирование', true, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 405),
  ('agent-p5-backings', 'agent', 'Агент подложек', 'Продукт 5', 'Подложки видео', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 501),
  ('agent-p5-drafts', 'agent', 'Агент заготовок', 'Продукт 5', 'Заготовки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 502),
  ('agent-p5-assembly', 'agent', 'Агент сборки', 'Продукт 5', 'Сборка и публикация', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 503),
  ('agent-p5-texts', 'agent', 'Агент текстов', 'Продукт 5', 'Тексты и хуки', false, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 504),
  ('agent-p5-tester', 'agent', 'Тестировщик', 'Продукт 5', 'Тестирование', true, 'queued', 0, 'Ждёт, когда ты назовёшь продукт', 505)
ON CONFLICT (key) DO NOTHING;
