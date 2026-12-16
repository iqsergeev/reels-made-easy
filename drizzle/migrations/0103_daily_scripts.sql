-- Отдельный выключенный контур персональных сценариев. Не создаёт заданий и не меняет тарифы.
-- Настройки создаст только сервер после явного выбора автора/аккаунта, количества и часового пояса.
CREATE TABLE IF NOT EXISTS public.daily_script_settings (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_key text NOT NULL CHECK (account_key = 'author' OR account_key ~ '^instagram:[A-Za-z0-9_-]{1,64}$'),
  enabled boolean NOT NULL DEFAULT false,
  daily_count integer NOT NULL CHECK (daily_count BETWEEN 1 AND 20),
  time_zone text NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 64),
  lang text NOT NULL CHECK (lang IN ('ru','en')),
  PRIMARY KEY (user_id,account_key)
);

-- Один день резервируется ДО запроса. scripts IS NULL = не доставлять и не перезапускать
-- автоматически (возможен уже состоявшийся вызов). Готовая строка и есть запись для ленты.
CREATE TABLE IF NOT EXISTS public.daily_script_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_key text NOT NULL,
  local_day date NOT NULL,
  daily_count integer NOT NULL CHECK (daily_count BETWEEN 1 AND 20),
  time_zone text NOT NULL,
  lang text NOT NULL,
  scripts jsonb CHECK (scripts IS NULL OR (jsonb_typeof(scripts) = 'array' AND jsonb_array_length(scripts) = daily_count)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id,account_key,local_day)
);

ALTER TABLE public.daily_script_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_script_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_script_settings,public.daily_script_batches FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.daily_script_settings,public.daily_script_batches TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.daily_script_settings TO service_role;
GRANT SELECT,INSERT,UPDATE(scripts) ON public.daily_script_batches TO service_role;
DROP POLICY IF EXISTS daily_settings_read ON public.daily_script_settings;
CREATE POLICY daily_settings_read ON public.daily_script_settings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS daily_scripts_read ON public.daily_script_batches;
CREATE POLICY daily_scripts_read ON public.daily_script_batches FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND scripts IS NOT NULL);

-- Повторная проверка в транзакции: отозванное согласие, другие настройки или смена дня
-- во время генерации не должны превращаться в доставку по старой конфигурации.
CREATE OR REPLACE FUNCTION public.guard_daily_scripts()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.scripts IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND (OLD.scripts IS NOT NULL OR NEW.scripts IS NULL)) THEN
    RAISE EXCEPTION 'Invalid daily script transition';
  END IF;
  PERFORM 1 FROM public.daily_script_settings
    WHERE user_id = NEW.user_id AND account_key = NEW.account_key AND enabled
      AND daily_count = NEW.daily_count AND time_zone = NEW.time_zone AND lang = NEW.lang
    FOR SHARE;
  IF NOT FOUND OR NEW.local_day <> (statement_timestamp() AT TIME ZONE NEW.time_zone)::date THEN
    RAISE EXCEPTION 'Inactive or stale daily script request';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_daily_scripts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_daily_scripts() TO service_role;
DROP TRIGGER IF EXISTS guard_daily_scripts ON public.daily_script_batches;
CREATE TRIGGER guard_daily_scripts BEFORE INSERT OR UPDATE ON public.daily_script_batches
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_scripts();
