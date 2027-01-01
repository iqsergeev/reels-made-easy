-- XR-OKI-018: Отраслевая библиотека хуков OKI, очередь фонового самообновления и флаг включения.
-- Все таблицы создаются аддитивно, существующие таблицы не изменяются.

CREATE TABLE IF NOT EXISTS public.hook_library_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  daily_job_limit integer NOT NULL DEFAULT 2,
  daily_credit_limit integer NOT NULL DEFAULT 60,
  daily_llm_usd_limit numeric(10, 4) NOT NULL DEFAULT 3.0000,
  monthly_job_limit integer NOT NULL DEFAULT 10,
  monthly_credit_limit integer NOT NULL DEFAULT 300,
  monthly_llm_usd_limit numeric(10, 4) NOT NULL DEFAULT 15.0000,
  min_trends_reserve_credits integer NOT NULL DEFAULT 20,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.hook_library_settings (id, enabled)
VALUES (1, false)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.hook_niches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9_]{2,64}$'),
  parent_id uuid REFERENCES public.hook_niches(id) ON DELETE SET NULL,
  name_ru text NOT NULL,
  name_en text NOT NULL,
  trend_niche_slug text,
  status text NOT NULL DEFAULT 'candidate' CHECK (status IN ('candidate', 'active', 'rejected', 'archived')),
  catalog_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hook_niche_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  niche_id uuid NOT NULL REFERENCES public.hook_niches(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'ru',
  alias_normalized text NOT NULL,
  source text NOT NULL DEFAULT 'editorial' CHECK (source IN ('editorial', 'moderator', 'auto')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (language, alias_normalized)
);

CREATE INDEX IF NOT EXISTS hook_niche_aliases_niche_idx
  ON public.hook_niche_aliases (niche_id, language);

CREATE TABLE IF NOT EXISTS public.hook_mechanisms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  niche_id uuid NOT NULL REFERENCES public.hook_niches(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'ru',
  market text NOT NULL DEFAULT 'RU',
  name text NOT NULL,
  target_audience text NOT NULL,
  audience_code text NOT NULL,
  trigger_code text NOT NULL,
  structure_code text NOT NULL,
  frame_condition_code text NOT NULL DEFAULT 'any',
  trigger text NOT NULL,
  structure jsonb NOT NULL DEFAULT '[]'::jsonb,
  short_template text NOT NULL,
  long_template text NOT NULL,
  frame_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  goals text[] NOT NULL DEFAULT ARRAY['reach']::text[],
  contraindications text NOT NULL DEFAULT '',
  dedup_key text NOT NULL UNIQUE,
  search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector('russian',
      coalesce(name, '') || ' ' ||
      coalesce(target_audience, '') || ' ' ||
      coalesce(trigger, '') || ' ' ||
      coalesce(short_template, '') || ' ' ||
      coalesce(long_template, '')
    )
  ) STORED,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'approved', 'rejected', 'duplicate', 'stale', 'archived')),
  evidence_level text NOT NULL DEFAULT 'single_source' CHECK (evidence_level IN ('multi_source', 'single_source', 'editorial', 'insufficient')),
  provenance text NOT NULL DEFAULT 'trend_discovery' CHECK (provenance IN ('trend_discovery', 'official_api', 'licensed', 'own_editorial', 'client_consented')),
  consent_id uuid,
  duplicate_of uuid REFERENCES public.hook_mechanisms(id) ON DELETE SET NULL,
  quality_score numeric(5, 2) NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  extraction_model text,
  extraction_prompt_version text,
  approved_by text,
  approved_at timestamptz,
  indexed_at timestamptz,
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS hook_mechanisms_active_select_idx
  ON public.hook_mechanisms (niche_id, language, quality_score DESC)
  WHERE status = 'approved' AND indexed_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS hook_mechanisms_status_created_idx
  ON public.hook_mechanisms (status, created_at DESC);

CREATE INDEX IF NOT EXISTS hook_mechanisms_expires_idx
  ON public.hook_mechanisms (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS hook_mechanisms_search_gin_idx
  ON public.hook_mechanisms USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS hook_mechanisms_goals_gin_idx
  ON public.hook_mechanisms USING GIN (goals);

CREATE TABLE IF NOT EXISTS public.hook_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('trend_discovery', 'official_api', 'licensed', 'own_editorial', 'client_consented')),
  platform text NOT NULL,
  external_id text NOT NULL,
  canonical_url text,
  trend_content_item_id bigint,
  published_at timestamptz,
  collected_at timestamptz NOT NULL DEFAULT now(),
  language text NOT NULL DEFAULT 'ru',
  rights_basis text NOT NULL DEFAULT 'public_discovery_abstract',
  license text,
  rights_checked_at timestamptz NOT NULL DEFAULT now(),
  takedown_at timestamptz,
  author_hash text,
  raw_excerpt text,
  raw_expires_at timestamptz DEFAULT (now() + interval '30 days'),
  content_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);

CREATE INDEX IF NOT EXISTS hook_sources_canonical_url_idx
  ON public.hook_sources (canonical_url)
  WHERE canonical_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS hook_sources_content_hash_idx
  ON public.hook_sources (content_hash)
  WHERE content_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.hook_mechanism_sources (
  mechanism_id uuid NOT NULL REFERENCES public.hook_mechanisms(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES public.hook_sources(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'primary' CHECK (role IN ('primary', 'supporting')),
  observed_hook_position text NOT NULL DEFAULT 'caption' CHECK (observed_hook_position IN ('caption', 'speech', 'frame', 'editorial')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mechanism_id, source_id)
);

CREATE INDEX IF NOT EXISTS hook_mechanism_sources_source_idx
  ON public.hook_mechanism_sources (source_id);

CREATE TABLE IF NOT EXISTS public.hook_source_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.hook_sources(id) ON DELETE CASCADE,
  captured_at timestamptz NOT NULL DEFAULT now(),
  views bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  outlier_ratio numeric(10, 2),
  engagement_rate numeric(8, 3),
  baseline_description text,
  UNIQUE (source_id, captured_at)
);

CREATE TABLE IF NOT EXISTS public.hook_moderation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mechanism_id uuid NOT NULL REFERENCES public.hook_mechanisms(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  action text NOT NULL,
  from_status text,
  to_status text NOT NULL,
  actor_id text NOT NULL,
  reason text,
  snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS hook_moderation_events_mech_idx
  ON public.hook_moderation_events (mechanism_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.hook_research_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  niche_id uuid NOT NULL REFERENCES public.hook_niches(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'ru',
  mode text NOT NULL DEFAULT 'initial' CHECK (mode IN ('initial', 'expand', 'refresh')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'collecting', 'extracting', 'awaiting_review', 'completed', 'partial', 'paused_budget', 'failed', 'cancelled')),
  target_count integer NOT NULL DEFAULT 100,
  collected_count integer NOT NULL DEFAULT 0,
  approved_count integer NOT NULL DEFAULT 0,
  max_collection_credits integer NOT NULL DEFAULT 30,
  max_llm_usd numeric(10, 4) NOT NULL DEFAULT 1.5000,
  spent_collection_credits integer NOT NULL DEFAULT 0,
  spent_llm_usd numeric(10, 4) NOT NULL DEFAULT 0,
  cursor jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempts integer NOT NULL DEFAULT 0,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text,
  lease_until timestamptz,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS hook_research_jobs_active_niche_lang_uidx
  ON public.hook_research_jobs (niche_id, language)
  WHERE status IN ('queued', 'collecting', 'extracting', 'awaiting_review', 'paused_budget');

CREATE INDEX IF NOT EXISTS hook_research_jobs_queue_idx
  ON public.hook_research_jobs (status, next_run_at);

CREATE TABLE IF NOT EXISTS public.hook_research_spend (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES public.hook_research_jobs(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL UNIQUE,
  resource text NOT NULL CHECK (resource IN ('collection_credit', 'llm')),
  model text,
  input_tokens integer,
  output_tokens integer,
  reserved_amount numeric(12, 6) NOT NULL DEFAULT 0,
  actual_amount numeric(12, 6),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'committed', 'released')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS hook_research_spend_created_idx
  ON public.hook_research_spend (resource, created_at DESC);

-- Приватные таблицы клиента
CREATE TABLE IF NOT EXISTS public.hook_batch_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  batch_id text NOT NULL,
  item_id text NOT NULL,
  mechanism_id uuid REFERENCES public.hook_mechanisms(id) ON DELETE SET NULL,
  normalized_hook text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS hook_batch_usage_user_batch_idx
  ON public.hook_batch_usage (user_id, batch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.hook_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL,
  material_reference text NOT NULL,
  policy_version text NOT NULL DEFAULT 'v1',
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS hook_consents_user_idx
  ON public.hook_consents (user_id, granted_at DESC);

-- Обезличенные недельные агрегаты (без user_id)
CREATE TABLE IF NOT EXISTS public.hook_feedback_weekly (
  week date NOT NULL,
  niche_id uuid NOT NULL REFERENCES public.hook_niches(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'ru',
  mechanism_id uuid NOT NULL REFERENCES public.hook_mechanisms(id) ON DELETE CASCADE,
  shown integer NOT NULL DEFAULT 0,
  selected integer NOT NULL DEFAULT 0,
  rejected integer NOT NULL DEFAULT 0,
  published integer NOT NULL DEFAULT 0,
  outcome_bucket text,
  contributors_bucket integer NOT NULL DEFAULT 0,
  PRIMARY KEY (week, niche_id, language, mechanism_id)
);

-- RLS на всех новых таблицах
ALTER TABLE public.hook_library_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_niches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_niche_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_mechanisms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_mechanism_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_source_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_moderation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_research_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_research_spend ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_batch_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hook_feedback_weekly ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.hook_library_settings FROM anon, authenticated;
REVOKE ALL ON public.hook_niches FROM anon, authenticated;
REVOKE ALL ON public.hook_niche_aliases FROM anon, authenticated;
REVOKE ALL ON public.hook_mechanisms FROM anon, authenticated;
REVOKE ALL ON public.hook_sources FROM anon, authenticated;
REVOKE ALL ON public.hook_mechanism_sources FROM anon, authenticated;
REVOKE ALL ON public.hook_source_metrics FROM anon, authenticated;
REVOKE ALL ON public.hook_moderation_events FROM anon, authenticated;
REVOKE ALL ON public.hook_research_jobs FROM anon, authenticated;
REVOKE ALL ON public.hook_research_spend FROM anon, authenticated;
REVOKE ALL ON public.hook_feedback_weekly FROM anon, authenticated;
REVOKE ALL ON public.hook_batch_usage FROM anon, authenticated;
REVOKE ALL ON public.hook_consents FROM anon, authenticated;

GRANT ALL ON public.hook_library_settings TO service_role;
GRANT ALL ON public.hook_niches TO service_role;
GRANT ALL ON public.hook_niche_aliases TO service_role;
GRANT ALL ON public.hook_mechanisms TO service_role;
GRANT ALL ON public.hook_sources TO service_role;
GRANT ALL ON public.hook_mechanism_sources TO service_role;
GRANT ALL ON public.hook_source_metrics TO service_role;
GRANT ALL ON public.hook_moderation_events TO service_role;
GRANT ALL ON public.hook_research_jobs TO service_role;
GRANT ALL ON public.hook_research_spend TO service_role;
GRANT ALL ON public.hook_feedback_weekly TO service_role;
GRANT ALL ON public.hook_batch_usage TO service_role;
GRANT ALL ON public.hook_consents TO service_role;

GRANT SELECT, INSERT ON public.hook_batch_usage TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.hook_consents TO authenticated;

DROP POLICY IF EXISTS hook_batch_usage_own ON public.hook_batch_usage;
CREATE POLICY hook_batch_usage_own ON public.hook_batch_usage
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS hook_consents_own ON public.hook_consents;
CREATE POLICY hook_consents_own ON public.hook_consents
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Справочник стартовых ниш и общих формул
INSERT INTO public.hook_niches (slug, name_ru, name_en, trend_niche_slug, status) VALUES
  ('general', 'Общие формулы', 'General formulas', NULL, 'active'),
  ('real_estate', 'Недвижимость', 'Real Estate', 'real_estate', 'active'),
  ('auto_service', 'Автосервис', 'Auto Service', 'auto', 'active'),
  ('beauty', 'Красота', 'Beauty', 'beauty_health', 'active'),
  ('food_service', 'Общепит', 'Food Service', 'food_cooking', 'active'),
  ('mlm_network', 'Сетевой бизнес', 'Network Marketing', 'mlm_network', 'active'),
  ('clothing', 'Одежда и стиль', 'Clothing & Style', 'ecommerce_products', 'candidate'),
  ('ai_tech', 'Технологии и ИИ', 'AI & Tech', 'ai_tech', 'candidate'),
  ('business_marketing', 'Бизнес и маркетинг', 'Business & Marketing', 'business_marketing', 'candidate'),
  ('experts_education', 'Эксперты и обучение', 'Experts & Education', 'experts_education', 'candidate'),
  ('finance_investing', 'Финансы и инвестиции', 'Finance & Investing', 'finance_investing', 'candidate'),
  ('psychology_relationships', 'Психология и отношения', 'Psychology & Relationships', 'psychology_relationships', 'candidate'),
  ('fitness_nutrition', 'Фитнес и питание', 'Fitness & Nutrition', 'fitness_nutrition', 'candidate'),
  ('personal_lifestyle', 'Личный блог и лайфстайл', 'Personal Brand & Lifestyle', 'personal_lifestyle', 'candidate'),
  ('humor_entertainment', 'Юмор и развлечения', 'Humor & Entertainment', 'humor_entertainment', 'candidate')
ON CONFLICT (slug) DO NOTHING;

-- Синонимы ниш для быстрого и точного распознавания
INSERT INTO public.hook_niche_aliases (niche_id, language, alias_normalized, source)
SELECT n.id, 'ru', a.alias, 'editorial'
FROM public.hook_niches n
JOIN (VALUES
  ('real_estate', 'недвижимость'), ('real_estate', 'риелтор'), ('real_estate', 'риэлтор'),
  ('real_estate', 'новостройка'), ('real_estate', 'ипотека'), ('real_estate', 'квартиры'),
  ('real_estate', 'застройщик'), ('real_estate', 'брокер по недвижимости'), ('real_estate', 'аренда квартир'),
  ('auto_service', 'автосервис'), ('auto_service', 'сто'), ('auto_service', 'ремонт авто'),
  ('auto_service', 'ремонт автомобилей'), ('auto_service', 'детейлинг'), ('auto_service', 'шиномонтаж'),
  ('auto_service', 'автомастерская'), ('auto_service', 'автодиагностика'), ('auto_service', 'кузовной ремонт'),
  ('auto_service', 'автоподбор'), ('auto_service', 'автомойка'),
  ('beauty', 'красота'), ('beauty', 'бьюти'), ('beauty', 'салон красоты'),
  ('beauty', 'косметолог'), ('beauty', 'маникюр'), ('beauty', 'ногти'),
  ('beauty', 'визажист'), ('beauty', 'макияж'), ('beauty', 'брови'),
  ('beauty', 'ресницы'), ('beauty', 'парикмахер'), ('beauty', 'барбершоп'), ('beauty', 'колорист'),
  ('food_service', 'общепит'), ('food_service', 'кафе'), ('food_service', 'ресторан'),
  ('food_service', 'кофейня'), ('food_service', 'пекарня'), ('food_service', 'кондитерская'),
  ('food_service', 'доставка еды'), ('food_service', 'бар'), ('food_service', 'бистро'), ('food_service', 'шеф повар'),
  ('mlm_network', 'сетевой бизнес'), ('mlm_network', 'сетевой маркетинг'), ('mlm_network', 'млм'),
  ('mlm_network', 'mlm'), ('mlm_network', 'партнерский бизнес'), ('mlm_network', 'команда в сетевом'),
  ('clothing', 'одежда'), ('clothing', 'бренд одежды'), ('clothing', 'шоурум'), ('clothing', 'стилист'),
  ('ai_tech', 'ии'), ('ai_tech', 'нейросети'), ('ai_tech', 'ит'), ('ai_tech', 'разработка'),
  ('personal_lifestyle', 'личный блог'), ('personal_lifestyle', 'личный бренд'), ('personal_lifestyle', 'лайфстайл')
) AS a(slug, alias) ON a.slug = n.slug
ON CONFLICT (language, alias_normalized) DO NOTHING;
