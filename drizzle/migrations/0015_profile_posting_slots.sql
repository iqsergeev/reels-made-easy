-- Своё время публикации: три слота в день по Москве (Europe/Moscow).
-- profiles.posting_slots — ровно три разных времени HH:MM по возрастанию,
-- NULL — слоты по умолчанию (09:00, 13:00, 18:00, их знает код:
-- src/lib/calendar-slots.ts, DEFAULT_SLOT_TIMES).
-- Пользователь пишет колонку только через set_profile_posting_slots
-- (прямые UPDATE на profiles закрыты с 0001). Код работает и до этой миграции:
-- если колонки нет, кабинет берёт слоты по умолчанию.
-- Идемпотентна: можно применить повторно.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS posting_slots text[];

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_posting_slots_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_posting_slots_check
  CHECK (
    posting_slots IS NULL OR (
      cardinality(posting_slots) = 3
      AND array_position(posting_slots, NULL) IS NULL
      AND posting_slots[1] ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND posting_slots[2] ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND posting_slots[3] ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND posting_slots[1] < posting_slots[2]
      AND posting_slots[2] < posting_slots[3]
    )
  );

-- p_slots = NULL — вернуть слоты по умолчанию.
CREATE OR REPLACE FUNCTION public.set_profile_posting_slots(p_slots text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_slots IS NOT NULL AND (
    cardinality(p_slots) <> 3
    OR array_position(p_slots, NULL) IS NOT NULL
    OR p_slots[1] !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_slots[2] !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_slots[3] !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR NOT (p_slots[1] < p_slots[2] AND p_slots[2] < p_slots[3])
  ) THEN
    RAISE EXCEPTION 'Invalid posting slots';
  END IF;
  UPDATE public.profiles SET posting_slots = p_slots WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_posting_slots(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_posting_slots(text[]) TO authenticated;
