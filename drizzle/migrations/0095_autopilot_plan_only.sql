-- Автопилот в режиме «только в медиаплан»: ролики собираются и встают на слоты, но в Zernio не уходят.
-- Флаг ставится только кнопкой «Автопилот» в «Медиаплане» (setGalleryAutopilot с planOnly).
-- У всех остальных значение false - их поведение не меняется. Идемпотентна.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS autopilot_plan_only boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.autopilot_plan_only IS 'Автопилот только собирает ролики и ставит их в медиаплан, отложенные посты в Zernio не создаёт.';
