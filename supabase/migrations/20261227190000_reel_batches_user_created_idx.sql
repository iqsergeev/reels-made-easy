-- Ускорение выборки последних партий кабинета (loadCabinetBatches: WHERE user_id = ? ORDER BY created_at DESC LIMIT 50)
CREATE INDEX IF NOT EXISTS reel_batches_user_created_idx
  ON public.reel_batches (user_id, created_at DESC);
