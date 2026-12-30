-- XR-GROWTH-013: продуктовая воронка и атрибуция. Только аддитивно. Пишет и читает только сервер (service_role).

-- Первый визит браузера (first-touch). visitor_id - случайный id браузера, без IP и личных данных.
CREATE TABLE IF NOT EXISTS public.funnel_visits (
  visitor_id uuid PRIMARY KEY,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  landing_path text,
  referrer_host text,
  source text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  ref_code text,
  lang text CHECK (lang IS NULL OR lang IN ('ru', 'en')),
  is_test boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS funnel_visits_seen_idx ON public.funnel_visits (first_seen_at);

-- Привязка первого визита к аккаунту (один раз на аккаунт).
CREATE TABLE IF NOT EXISTS public.funnel_attributions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  visitor_id uuid,
  visit_at timestamptz,
  bound_at timestamptz NOT NULL DEFAULT now(),
  landing_path text,
  referrer_host text,
  source text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  ref_code text,
  lang text CHECK (lang IS NULL OR lang IN ('ru', 'en')),
  is_test boolean NOT NULL DEFAULT false
);

-- События пути пользователя: одно событие одного вида на пользователя (идемпотентно).
CREATE TABLE IF NOT EXISTS public.funnel_events (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('result_view', 'download', 'build_failed')),
  tool text,
  first_at timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 1,
  is_test boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, event)
);

-- Роль «отчёт по воронке, только чтение». Не даёт прав администратора.
CREATE TABLE IF NOT EXISTS public.funnel_report_viewers (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  note text
);

ALTER TABLE public.funnel_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_report_viewers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.funnel_visits, public.funnel_attributions, public.funnel_events, public.funnel_report_viewers FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.funnel_visits, public.funnel_attributions, public.funnel_events, public.funnel_report_viewers TO service_role;

-- Обрезка строк атрибуции: без управляющих символов, не длиннее 120.
CREATE OR REPLACE FUNCTION public.funnel_clean(p text, p_len integer DEFAULT 120) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(left(regexp_replace(btrim(coalesce(p, '')), '[[:cntrl:]]', '', 'g'), p_len), '')
$$;

-- Первый визит: повтор того же браузера ничего не меняет (first-touch).
CREATE OR REPLACE FUNCTION public.funnel_record_visit(
  p_visitor uuid, p_landing text, p_referrer_host text, p_utm_source text, p_utm_medium text,
  p_utm_campaign text, p_utm_content text, p_utm_term text, p_ref text, p_lang text, p_test boolean DEFAULT false
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_src text;
  v_utm text := funnel_clean(p_utm_source, 80);
  v_ref text := funnel_clean(p_ref, 64);
  v_host text := lower(funnel_clean(p_referrer_host, 120));
  v_new integer;
BEGIN
  IF p_visitor IS NULL THEN RETURN false; END IF;
  IF v_host IS NOT NULL AND (v_host LIKE '%xreels.one' OR v_host LIKE 'localhost%') THEN v_host := NULL; END IF;
  v_src := CASE
    WHEN v_utm IS NOT NULL THEN lower(v_utm)
    WHEN v_ref IS NOT NULL THEN 'referral'
    WHEN v_host IS NOT NULL THEN v_host
    ELSE 'direct' END;
  INSERT INTO funnel_visits (visitor_id, landing_path, referrer_host, source, utm_source, utm_medium, utm_campaign, utm_content, utm_term, ref_code, lang, is_test)
  VALUES (p_visitor, funnel_clean(split_part(coalesce(p_landing, ''), '?', 1), 200), v_host, v_src, v_utm,
          funnel_clean(p_utm_medium, 80), funnel_clean(p_utm_campaign, 120), funnel_clean(p_utm_content, 120),
          funnel_clean(p_utm_term, 120), v_ref, CASE WHEN p_lang IN ('ru', 'en') THEN p_lang END, coalesce(p_test, false))
  ON CONFLICT (visitor_id) DO NOTHING;
  GET DIAGNOSTICS v_new = ROW_COUNT;
  RETURN v_new > 0;
END $$;

-- Привязка к аккаунту: только если у аккаунта ещё нет атрибуции. Данные берутся из сохранённого визита,
-- иначе из переданных параметров первого визита. Реферал - из существующего учёта referrals, иначе код ссылки.
CREATE OR REPLACE FUNCTION public.funnel_bind_attribution(
  p_uid uuid, p_visitor uuid, p_landing text, p_referrer_host text, p_utm_source text, p_utm_medium text,
  p_utm_campaign text, p_utm_content text, p_utm_term text, p_ref text, p_lang text, p_test boolean DEFAULT false
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v funnel_visits%ROWTYPE;
  v_ref text;
  v_created timestamptz;
BEGIN
  IF p_uid IS NULL THEN RETURN 'no_user'; END IF;
  IF EXISTS (SELECT 1 FROM funnel_attributions WHERE user_id = p_uid) THEN RETURN 'exists'; END IF;
  SELECT created_at INTO v_created FROM auth.users WHERE id = p_uid;
  IF v_created IS NULL THEN RETURN 'no_user'; END IF;
  IF p_visitor IS NOT NULL THEN
    PERFORM funnel_record_visit(p_visitor, p_landing, p_referrer_host, p_utm_source, p_utm_medium, p_utm_campaign, p_utm_content, p_utm_term, p_ref, p_lang, p_test);
    SELECT * INTO v FROM funnel_visits WHERE visitor_id = p_visitor;
  END IF;
  SELECT r.code INTO v_ref FROM referrals r WHERE r.referred_user_id = p_uid LIMIT 1;
  IF v_ref IS NULL THEN v_ref := coalesce(v.ref_code, funnel_clean(p_ref, 64)); END IF;
  INSERT INTO funnel_attributions (user_id, visitor_id, visit_at, landing_path, referrer_host, source, utm_source, utm_medium, utm_campaign, utm_content, utm_term, ref_code, lang, is_test)
  VALUES (p_uid, p_visitor, v.first_seen_at, v.landing_path, v.referrer_host,
          coalesce(v.source, CASE WHEN v_ref IS NOT NULL THEN 'referral' END),
          v.utm_source, v.utm_medium, v.utm_campaign, v.utm_content, v.utm_term, v_ref,
          coalesce(v.lang, CASE WHEN p_lang IN ('ru', 'en') THEN p_lang END),
          coalesce(p_test, false) OR coalesce(v.is_test, false))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN 'bound';
END $$;

-- Событие: один раз на пользователя и вид; повторы только увеличивают счётчик hits.
CREATE OR REPLACE FUNCTION public.funnel_record_event(p_uid uuid, p_event text, p_tool text DEFAULT NULL, p_test boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_uid IS NULL OR p_event NOT IN ('result_view', 'download', 'build_failed') THEN RETURN; END IF;
  INSERT INTO funnel_events (user_id, event, tool, is_test) VALUES (p_uid, p_event, funnel_clean(p_tool, 40), coalesce(p_test, false))
  ON CONFLICT (user_id, event) DO UPDATE SET hits = funnel_events.hits + 1;
END $$;

CREATE OR REPLACE FUNCTION public.funnel_can_view(p_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM user_features WHERE user_id = p_uid AND is_admin)
      OR EXISTS (SELECT 1 FROM funnel_report_viewers WHERE user_id = p_uid)
$$;

-- Нормализованная почта для поиска дублей: без +метки, для gmail без точек.
CREATE OR REPLACE FUNCTION public.funnel_norm_email(p text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p IS NULL THEN NULL ELSE
    (CASE WHEN split_part(lower(p), '@', 2) IN ('gmail.com', 'googlemail.com')
          THEN replace(split_part(split_part(lower(p), '@', 1), '+', 1), '.', '')
          ELSE split_part(split_part(lower(p), '@', 1), '+', 1) END)
    || '@' || split_part(lower(p), '@', 2) END
$$;

-- Пользователи с пометкой: тест, админ, дубль, подтверждён.
CREATE OR REPLACE VIEW public.funnel_users_v AS
WITH base AS (
  SELECT u.id, u.created_at, u.email_confirmed_at IS NOT NULL AS confirmed, u.last_sign_in_at,
         lower(coalesce(u.email, '')) AS email,
         public.funnel_norm_email(u.email) AS nemail,
         coalesce(f.is_admin, false) AS is_admin,
         coalesce(a.is_test, false) AS attr_test,
         u.raw_user_meta_data->>'locale' AS locale
  FROM auth.users u
  LEFT JOIN user_features f ON f.user_id = u.id
  LEFT JOIN funnel_attributions a ON a.user_id = u.id
  WHERE u.deleted_at IS NULL
), marked AS (
  SELECT b.*,
    (b.is_admin OR b.attr_test OR b.email LIKE '%@mail.grokbot.com' OR b.email LIKE 'dh1fcy9x%'
      OR b.email LIKE '%+test%' OR b.email LIKE 'test%@%' OR b.email LIKE '%@example.%') AS is_test,
    row_number() OVER (PARTITION BY b.nemail ORDER BY b.created_at, b.id) AS dup_rank
  FROM base b
)
SELECT m.*, (m.dup_rank > 1) AS is_duplicate FROM marked m;

-- Успешные сборки по инструментам (свой исходник или своя генерация).
CREATE OR REPLACE VIEW public.funnel_builds_v AS
  SELECT b.user_id, b.created_at AS at, 'ok'::text AS status,
         CASE WHEN b.kind = 'cuts' THEN 'cuts'
              WHEN b.reel_style = 'scenario' THEN 'scenario'
              ELSE 'backings' END AS tool,
         b.lang
  FROM reel_batches b
  WHERE b.status = 'ready' AND (b.source_count > 0 OR EXISTS (SELECT 1 FROM reel_batch_assets a WHERE a.batch_id = b.id))
  UNION ALL
  SELECT b.user_id, b.created_at, 'failed',
         CASE WHEN b.kind = 'cuts' THEN 'cuts' WHEN b.reel_style = 'scenario' THEN 'scenario' ELSE 'backings' END, b.lang
  FROM reel_batches b WHERE b.status = 'failed'
  UNION ALL
  SELECT g.user_id, coalesce(g.finished_at, g.created_at), CASE WHEN g.status = 'ready' THEN 'ok' ELSE 'failed' END,
         CASE WHEN g.model = 'yapping-recording' THEN 'yapping'
              WHEN g.model = 'story-video' THEN 'story'
              WHEN g.model = 'video-template' THEN 'templates'
              WHEN g.kind = 'carousel' THEN 'carousel'
              WHEN g.kind = 'image' THEN 'images'
              ELSE 'generation' END,
         NULL
  FROM generated_content g WHERE g.status IN ('ready', 'failed')
  UNION ALL
  SELECT v.user_id, coalesce(v.completed_at, v.created_at), CASE WHEN v.status = 'ready' THEN 'ok' ELSE 'failed' END, 'templates', v.language
  FROM video_template_renders v WHERE v.status IN ('ready', 'failed')
    AND NOT EXISTS (SELECT 1 FROM generated_content g2 WHERE g2.id = v.generated_content_id)
  UNION ALL
  SELECT s.user_id, s.updated_at, CASE WHEN s.status = 'ready' THEN 'ok' ELSE 'failed' END, 'story', NULL
  FROM story_videos s WHERE s.status IN ('ready', 'failed')
    AND NOT EXISTS (SELECT 1 FROM generated_content g3 WHERE g3.id = s.generated_content_id);

-- Фактические оплаты (без админских начислений).
CREATE OR REPLACE VIEW public.funnel_payments_v AS
  SELECT user_id, verified_at AS at, 'payment'::text AS kind FROM verified_production_purchases
  UNION ALL
  SELECT p.user_id, coalesce(p.lava_event_at, p.subscription_expires_at - interval '30 days'), 'payment'
  FROM profiles p
  WHERE p.lava_contract_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM verified_production_purchases v WHERE v.user_id = p.user_id)
  UNION ALL
  SELECT t.user_id, t.credited_at, 'payment' FROM credit_topup_purchases t;

REVOKE ALL ON public.funnel_users_v, public.funnel_builds_v, public.funnel_payments_v FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.funnel_users_v, public.funnel_builds_v, public.funnel_payments_v TO service_role;

-- Агрегатный отчёт. Только числа, без личных данных.
CREATE OR REPLACE FUNCTION public.funnel_report(p_from timestamptz DEFAULT NULL, p_to timestamptz DEFAULT NULL, p_include_test boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_from timestamptz := coalesce(p_from, '-infinity'::timestamptz);
  v_to timestamptz := coalesce(p_to, 'infinity'::timestamptz);
  v_tracking timestamptz;
  res jsonb;
BEGIN
  SELECT min(first_seen_at) INTO v_tracking FROM funnel_visits WHERE NOT is_test OR p_include_test;

  -- cohort: included users registered in period
  WITH inc AS (
    SELECT u.*, coalesce(a.lang, CASE WHEN u.locale IN ('ru','en') THEN u.locale END) AS lang,
           coalesce(a.source, CASE WHEN r.referred_user_id IS NOT NULL THEN 'referral' END, 'unknown') AS source,
           coalesce(a.utm_source, 'unknown') AS utm_source,
           coalesce(a.utm_medium, 'unknown') AS utm_medium,
           coalesce(a.utm_campaign, 'unknown') AS utm_campaign,
           CASE WHEN r.referred_user_id IS NOT NULL OR a.ref_code IS NOT NULL THEN 'referral' ELSE 'unknown' END AS partner,
           a.ref_code, a.landing_path
    FROM funnel_users_v u
    LEFT JOIN funnel_attributions a ON a.user_id = u.id
    LEFT JOIN referrals r ON r.referred_user_id = u.id
    WHERE (p_include_test OR (NOT u.is_test AND NOT u.is_duplicate))
  ),
  reg AS (
    SELECT * FROM inc WHERE confirmed AND created_at >= v_from AND created_at < v_to
  ),
  builds AS (
    SELECT b.*, row_number() OVER (PARTITION BY b.user_id ORDER BY b.at) AS n
    FROM funnel_builds_v b JOIN reg ON reg.id = b.user_id
    WHERE b.status = 'ok'
  ),
  first_build AS (SELECT user_id, at, tool FROM builds WHERE n = 1),
  per_user AS (
    SELECT reg.id, reg.created_at, coalesce(reg.lang, 'unknown') AS lang, reg.source, reg.utm_source, reg.utm_medium, reg.utm_campaign, reg.partner,
      fb.user_id IS NOT NULL AS activated,
      coalesce(fb.tool, 'unknown') AS tool,
      (fb.user_id IS NOT NULL AND (
          EXISTS (SELECT 1 FROM funnel_events e WHERE e.user_id = reg.id AND e.event IN ('result_view', 'download'))
          OR EXISTS (SELECT 1 FROM reel_batches rb JOIN reel_batch_outputs o ON o.batch_id = rb.id WHERE rb.user_id = reg.id)
          OR EXISTS (SELECT 1 FROM generated_content g WHERE g.user_id = reg.id AND g.status = 'ready'))) AS viewed_or_saved,
      (EXISTS (SELECT 1 FROM funnel_events e WHERE e.user_id = reg.id AND e.event = 'download')
          OR EXISTS (SELECT 1 FROM reel_batches rb JOIN reel_batch_outputs o ON o.batch_id = rb.id
                     LEFT JOIN reel_output_publications op ON op.output_id = o.id
                     WHERE rb.user_id = reg.id AND (o.publish_status IN ('scheduled', 'published') OR op.status IN ('scheduled', 'published')))) AS exported,
      EXISTS (SELECT 1 FROM builds b2 WHERE b2.user_id = reg.id AND b2.n >= 2) AS repeated,
      EXISTS (SELECT 1 FROM funnel_payments_v p WHERE p.user_id = reg.id) AS paid,
      (reg.last_sign_in_at >= now() - interval '7 days'
        OR EXISTS (SELECT 1 FROM credit_ledger l WHERE l.user_id = reg.id AND l.delta < 0 AND l.created_at >= now() - interval '7 days')) AS active7,
      (reg.last_sign_in_at >= now() - interval '30 days'
        OR EXISTS (SELECT 1 FROM credit_ledger l WHERE l.user_id = reg.id AND l.delta < 0 AND l.created_at >= now() - interval '30 days')) AS active30
    FROM reg LEFT JOIN first_build fb ON fb.user_id = reg.id
  ),
  visits AS (
    SELECT v.*, CASE WHEN v.ref_code IS NOT NULL THEN 'referral' ELSE 'unknown' END AS partner
    FROM funnel_visits v
    WHERE v.first_seen_at >= v_from AND v.first_seen_at < v_to AND (p_include_test OR NOT v.is_test)
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'tracking_since', v_tracking,
    'include_test', p_include_test,
    'summary', jsonb_build_object(
      'registered_total', (SELECT count(*) FROM inc WHERE confirmed),
      'registered_7d', (SELECT count(*) FROM inc WHERE confirmed AND created_at >= now() - interval '7 days'),
      'registered_30d', (SELECT count(*) FROM inc WHERE confirmed AND created_at >= now() - interval '30 days'),
      'unconfirmed_total', (SELECT count(*) FROM inc WHERE NOT confirmed),
      'excluded_test', (SELECT count(*) FROM funnel_users_v WHERE is_test),
      'excluded_duplicate', (SELECT count(*) FROM funnel_users_v WHERE is_duplicate AND NOT is_test),
      'paid_total', (SELECT count(DISTINCT p.user_id) FROM funnel_payments_v p JOIN inc ON inc.id = p.user_id AND inc.confirmed),
      'active_7d', (SELECT count(*) FROM inc WHERE confirmed AND (last_sign_in_at >= now() - interval '7 days' OR EXISTS (SELECT 1 FROM credit_ledger l WHERE l.user_id = inc.id AND l.delta < 0 AND l.created_at >= now() - interval '7 days'))),
      'active_30d', (SELECT count(*) FROM inc WHERE confirmed AND (last_sign_in_at >= now() - interval '30 days' OR EXISTS (SELECT 1 FROM credit_ledger l WHERE l.user_id = inc.id AND l.delta < 0 AND l.created_at >= now() - interval '30 days'))),
      'activated_total', (SELECT count(DISTINCT b.user_id) FROM funnel_builds_v b JOIN inc ON inc.id = b.user_id AND inc.confirmed WHERE b.status = 'ok'),
      'exported_total', (SELECT count(*) FROM inc WHERE confirmed AND (
            EXISTS (SELECT 1 FROM funnel_events e WHERE e.user_id = inc.id AND e.event = 'download')
            OR EXISTS (SELECT 1 FROM reel_batches rb JOIN reel_batch_outputs o ON o.batch_id = rb.id LEFT JOIN reel_output_publications op ON op.output_id = o.id
                       WHERE rb.user_id = inc.id AND (o.publish_status IN ('scheduled','published') OR op.status IN ('scheduled','published'))))),
      'referred_total', (SELECT count(*) FROM referrals r JOIN inc ON inc.id = r.referred_user_id AND inc.confirmed),
      'referral_clicks_total', (SELECT count(*) FROM referral_click_log),
      'visits_total', CASE WHEN v_tracking IS NULL THEN NULL ELSE (SELECT count(*) FROM funnel_visits v WHERE p_include_test OR NOT v.is_test) END
    ),
    'period', jsonb_build_object(
      'visits', CASE WHEN v_tracking IS NULL OR v_to <= v_tracking THEN NULL ELSE (SELECT count(*) FROM visits) END,
      'registered', (SELECT count(*) FROM per_user),
      'activated', (SELECT count(*) FROM per_user WHERE activated),
      'viewed_or_saved', (SELECT count(*) FROM per_user WHERE viewed_or_saved),
      'exported', (SELECT count(*) FROM per_user WHERE exported),
      'repeated', (SELECT count(*) FROM per_user WHERE repeated),
      'paid', (SELECT count(*) FROM per_user WHERE paid),
      'failed_build_users', (SELECT count(DISTINCT b.user_id) FROM funnel_builds_v b JOIN reg ON reg.id = b.user_id WHERE b.status = 'failed')
    ),
    'by_day', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'day'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('day', d.day, 'registered', count(pu.id), 'activated', count(*) FILTER (WHERE pu.activated), 'paid', count(*) FILTER (WHERE pu.paid)) x
        FROM (SELECT DISTINCT (created_at AT TIME ZONE 'Europe/Moscow')::date AS day FROM per_user) d
        JOIN per_user pu ON (pu.created_at AT TIME ZONE 'Europe/Moscow')::date = d.day
        GROUP BY d.day) s),
    'by_lang', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', lang, 'registered', count(*), 'activated', count(*) FILTER (WHERE activated), 'paid', count(*) FILTER (WHERE paid)) x FROM per_user GROUP BY lang) s),
    'by_source', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', source, 'registered', count(*), 'activated', count(*) FILTER (WHERE activated), 'paid', count(*) FILTER (WHERE paid)) x FROM per_user GROUP BY source) s),
    'by_utm_source', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', utm_source, 'registered', count(*), 'activated', count(*) FILTER (WHERE activated), 'paid', count(*) FILTER (WHERE paid)) x FROM per_user GROUP BY utm_source) s),
    'by_utm_campaign', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', utm_campaign, 'registered', count(*), 'activated', count(*) FILTER (WHERE activated), 'paid', count(*) FILTER (WHERE paid)) x FROM per_user GROUP BY utm_campaign) s),
    'by_partner', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', partner, 'registered', count(*), 'activated', count(*) FILTER (WHERE activated), 'paid', count(*) FILTER (WHERE paid)) x FROM per_user GROUP BY partner) s),
    'by_tool', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', tool, 'registered', count(*), 'activated', count(*) FILTER (WHERE activated), 'paid', count(*) FILTER (WHERE paid)) x FROM per_user GROUP BY tool) s),
    'visits_by_source', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'key'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('key', coalesce(source, 'unknown'), 'visits', count(*)) x FROM visits GROUP BY coalesce(source, 'unknown')) s),
    'refunds', NULL
  ) INTO res;
  RETURN res;
END $$;

REVOKE ALL ON FUNCTION public.funnel_record_visit(uuid, text, text, text, text, text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.funnel_bind_attribution(uuid, uuid, text, text, text, text, text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.funnel_record_event(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.funnel_can_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.funnel_report(timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.funnel_record_visit(uuid, text, text, text, text, text, text, text, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.funnel_bind_attribution(uuid, uuid, text, text, text, text, text, text, text, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.funnel_record_event(uuid, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.funnel_can_view(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.funnel_report(timestamptz, timestamptz, boolean) TO service_role;

NOTIFY pgrst, 'reload schema';
