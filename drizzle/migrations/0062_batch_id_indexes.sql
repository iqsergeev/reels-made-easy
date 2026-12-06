-- Индексы по batch_id (1.230, ускорение «Цеха»).
--
-- Кабинет читает ролики и слова партий через .in("batch_id", ...). Индексов по batch_id не было,
-- поэтому Postgres просматривал таблицы целиком. Сейчас строк мало, но на росте это станет узким местом;
-- те же индексы ускоряют проверку доступа (RLS: «ролик в своей партии»).
--
-- Идемпотентно: IF NOT EXISTS, данные не трогает.

CREATE INDEX IF NOT EXISTS reel_batch_outputs_batch_idx ON public.reel_batch_outputs (batch_id);
CREATE INDEX IF NOT EXISTS reel_batch_assets_batch_idx ON public.reel_batch_assets (batch_id);
