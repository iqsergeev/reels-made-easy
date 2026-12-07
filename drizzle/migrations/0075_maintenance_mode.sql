-- Режим обслуживания сайта (1.327).
--
-- Строка public.app_settings.key = 'maintenance':
--   {"enabled": false | true, "message": "<свой текст под заголовком>" | null}
-- По умолчанию выключено. Когда включено, все кроме админа (user_features.is_admin)
-- видят экран «Сайт временно недоступен, скоро вернёмся» вместо сайта и кабинета.
-- Страницы входа (/login, /forgot-password, /reset-password) и админ-панель (/admin)
-- остаются доступны, чтобы админ мог войти. /mcp, /api/* и вебхуки не затрагиваются.
--
-- Включить:  UPDATE public.app_settings SET value = jsonb_set(value, '{enabled}', 'true'),  updated_at = now() WHERE key = 'maintenance';
-- Выключить: UPDATE public.app_settings SET value = jsonb_set(value, '{enabled}', 'false'), updated_at = now() WHERE key = 'maintenance';
--
-- get_maintenance_status() отдаёт только этот флаг и текст (anon и authenticated).
-- set_maintenance(boolean, text) - только админ (или service_role).
-- Сама таблица app_settings по-прежнему закрыта для anon и authenticated.
-- Идемпотентна.

INSERT INTO public.app_settings (key, value)
VALUES ('maintenance', '{"enabled": false, "message": null}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_maintenance_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'enabled', COALESCE((SELECT (s.value->>'enabled') = 'true' FROM public.app_settings s WHERE s.key = 'maintenance'), false),
    'message', (SELECT NULLIF(btrim(s.value->>'message'), '') FROM public.app_settings s WHERE s.key = 'maintenance')
  );
$$;

REVOKE ALL ON FUNCTION public.get_maintenance_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_maintenance_status() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_maintenance(p_enabled boolean, p_message text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin boolean;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    SELECT COALESCE(uf.is_admin, false) INTO v_admin
    FROM public.user_features uf
    WHERE uf.user_id = auth.uid();
    IF NOT COALESCE(v_admin, false) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.app_settings (key, value, updated_at)
  VALUES (
    'maintenance',
    jsonb_build_object('enabled', COALESCE(p_enabled, false), 'message', NULLIF(btrim(p_message), '')),
    now()
  )
  ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_at = now();

  RETURN public.get_maintenance_status();
END;
$$;

REVOKE ALL ON FUNCTION public.set_maintenance(boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_maintenance(boolean, text) TO authenticated, service_role;
