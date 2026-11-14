-- Кабинет слушает изменения статусов своих партий в реальном времени.
-- Realtime отдаёт строки только тем, кому их разрешает SELECT-политика
-- "Users read own reel batches", поэтому чужие партии не утекают.
-- Ролики (reel_batch_outputs) пишутся в той же транзакции, что и переход
-- партии в 'ready', поэтому отдельная подписка на них не нужна.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reel_batches'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.reel_batches;
  END IF;
END;
$$;
