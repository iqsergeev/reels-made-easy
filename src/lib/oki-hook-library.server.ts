/**
 * Серверная интеграция отраслевой библиотеки хуков OKI (XR-OKI-018):
 * - флаг включения hook_library_settings.enabled (по умолчанию выключен);
 * - выбор 8-10 релевантных механизмов по нише, кадру, цели и антидублям пачки;
 * - честный запасной вариант из общих формул при нехватке данных;
 * - фоновая постановка задания на сбор по паре (ниша + язык) с лимитами и приватностью.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  detectGoalFromText,
  formatFrameCuesForPrompt,
  selectFrameCues,
  detectNicheFromText,
  formatMechanismsForPrompt,
  honestFallbackMessage,
  isHookUniqueInBatch,
  rankMechanismsForContext,
  type HookGoal,
  type HookMechanismRecord,
  type NicheAliasRow,
} from "./oki-hook-library";

const SETTINGS_TTL_MS = 30_000;
let settingsCache: { enabled: boolean; ts: number } | null = null;

export function clearHookLibrarySettingsCache(): void {
  settingsCache = null;
}

export async function isHookLibraryEnabled(db?: SupabaseClient): Promise<boolean> {
  if (process.env["OKI_HOOK_LIBRARY_FORCE"] === "1") return true;
  if (process.env["OKI_HOOK_LIBRARY_FORCE"] === "0") return false;
  if (settingsCache && Date.now() - settingsCache.ts < SETTINGS_TTL_MS) {
    return settingsCache.enabled;
  }
  try {
    const client =
      db ??
      ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient);
    const { data } = await client
      .from("hook_library_settings")
      .select("enabled")
      .eq("id", 1)
      .maybeSingle();
    const enabled = Boolean((data as { enabled?: boolean } | null)?.enabled);
    settingsCache = { enabled, ts: Date.now() };
    return enabled;
  } catch {
    return false;
  }
}

export type LibrarySelectionResult = {
  enabled: boolean;
  nicheSlug: string | null;
  mechanisms: HookMechanismRecord[];
  promptBlock: string;
  scarceData: boolean;
  fallbackNote: string | null;
  usedHooksInBatch: string[];
};

const MIN_NICHE_MECHANISMS = 10;

async function loadAliases(db: SupabaseClient, lang: string): Promise<NicheAliasRow[]> {
  try {
    const { data } = await db
      .from("hook_niche_aliases")
      .select("alias_normalized, hook_niches!inner(slug)")
      .eq("language", lang)
      .limit(300);
    return ((data ?? []) as Array<{ alias_normalized: string; hook_niches: { slug: string } | Array<{ slug: string }> }>)
      .map((r) => ({
        alias_normalized: r.alias_normalized,
        niche_slug: Array.isArray(r.hook_niches) ? r.hook_niches[0]?.slug ?? "" : r.hook_niches?.slug ?? "",
      }))
      .filter((r) => r.niche_slug.length > 0);
  } catch {
    return [];
  }
}

/**
 * Приоритет определения ниши:
 * 1) явный текст запроса, 2) бриф ролика, 3) профиль клиента «Ниша», 4) null.
 */
export async function resolveNicheForRequest(
  db: SupabaseClient,
  args: {
    request?: string | null;
    briefText?: string | null;
    profileNiche?: string | null;
    profileText?: string | null;
    lang?: string;
  },
): Promise<string | null> {
  const aliases = await loadAliases(db, args.lang ?? "ru");
  const fromReq = detectNicheFromText(args.request, aliases);
  if (fromReq) return fromReq;
  const fromBrief = detectNicheFromText(args.briefText, aliases);
  if (fromBrief) return fromBrief;
  const fromProfile = detectNicheFromText([args.profileNiche, args.profileText].filter(Boolean).join(" "), aliases);
  if (fromProfile) return fromProfile;
  return null;
}

/**
 * Фоновая постановка задания на сбор новой ниши (1 job на нишу + язык, строгие лимиты, без данных клиента).
 * Никогда не задерживает ответ клиенту и не бросает ошибок наружу.
 */
export async function enqueueBackgroundResearchJob(
  db: SupabaseClient,
  args: { nicheSlug: string; language: string },
): Promise<{ queued: boolean; reason: string }> {
  try {
    const slug = args.nicheSlug.trim().toLowerCase();
    const lang = args.language.trim().toLowerCase() || "ru";
    if (!slug || slug === "general" || !/^[a-z0-9_]{2,64}$/.test(slug)) {
      return { queued: false, reason: "invalid_niche" };
    }
    const [{ data: nicheRow }, { data: settingsRow }] = await Promise.all([
      db.from("hook_niches").select("id, status").eq("slug", slug).maybeSingle(),
      db.from("hook_library_settings").select("daily_job_limit, monthly_job_limit").eq("id", 1).maybeSingle(),
    ]);
    const niche = nicheRow as { id: string; status: string } | null;
    if (!niche || niche.status === "rejected" || niche.status === "archived") {
      return { queued: false, reason: "niche_not_allowed" };
    }
    const settings = (settingsRow ?? { daily_job_limit: 2, monthly_job_limit: 10 }) as {
      daily_job_limit: number;
      monthly_job_limit: number;
    };
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [dayJobs, monthJobs, recentPartial] = await Promise.all([
      db.from("hook_research_jobs").select("id", { count: "exact", head: true }).gte("created_at", dayAgo),
      db.from("hook_research_jobs").select("id", { count: "exact", head: true }).gte("created_at", monthAgo),
      db
        .from("hook_research_jobs")
        .select("id")
        .eq("niche_id", niche.id)
        .eq("language", lang)
        .eq("status", "partial")
        .gte("finished_at", new Date(Date.now() - 14 * 86_400_000).toISOString())
        .limit(1),
    ]);
    if ((dayJobs.count ?? 0) >= settings.daily_job_limit) {
      return { queued: false, reason: "daily_limit_reached" };
    }
    if ((monthJobs.count ?? 0) >= settings.monthly_job_limit) {
      return { queued: false, reason: "monthly_limit_reached" };
    }
    if ((recentPartial.data ?? []).length > 0) {
      return { queued: false, reason: "cooldown_14d" };
    }
    // В задании передаются ТОЛЬКО niche_id и language - никаких данных клиента!
    const { error } = await db.from("hook_research_jobs").insert({
      niche_id: niche.id,
      language: lang,
      mode: "initial",
      status: "queued",
      target_count: 100,
      max_collection_credits: 30,
      max_llm_usd: 1.5,
    });
    if (error) {
      // Код 23505 - уже есть активное задание по уникальному индексу (niche_id, language)
      return { queued: false, reason: error.code === "23505" ? "already_active" : "insert_error" };
    }
    return { queued: true, reason: "queued" };
  } catch {
    return { queued: false, reason: "error" };
  }
}

async function getHookLibraryMode(db: SupabaseClient): Promise<"frame_only" | "full" | null> {
  try {
    const { data, error } = await db
      .from("hook_library_settings")
      .select("mode")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return null;
    const mode = (data as { mode?: string }).mode;
    return mode === "full" ? "full" : mode === "frame_only" ? "frame_only" : null;
  } catch {
    return null;
  }
}

/** Выбирает до 9 одобренных механизмов из библиотеки для промпта OKI. */
export async function selectLibraryContextForOki(
  db: SupabaseClient,
  args: {
    userId?: string | null;
    request?: string | null;
    briefText?: string | null;
    profileNiche?: string | null;
    profileText?: string | null;
    lang?: "ru" | "en";
    hasFrames: boolean;
    goal?: HookGoal | null;
    batchId?: string | null;
    forceEnabled?: boolean;
  },
): Promise<LibrarySelectionResult> {
  const lang = args.lang ?? "ru";
  const enabled = args.forceEnabled ?? (await isHookLibraryEnabled(db));
  if (!enabled) {
    return {
      enabled: false,
      nicheSlug: null,
      mechanisms: [],
      promptBlock: "",
      scarceData: false,
      fallbackNote: null,
      usedHooksInBatch: [],
    };
  }

  const noLibrary = (niche: string | null): LibrarySelectionResult => ({
    enabled: true,
    nicheSlug: niche,
    mechanisms: [],
    promptBlock: "",
    scarceData: false,
    fallbackNote: null,
    usedHooksInBatch: [],
  });
  // Без кадра режим привязки к кадру оставляет обычную генерацию OKI без изменений.
  const mode = await getHookLibraryMode(db);
  if (!mode || (mode === "frame_only" && !args.hasFrames)) return noLibrary(null);

  const nicheSlug = await resolveNicheForRequest(db, {
    request: args.request,
    briefText: args.briefText,
    profileNiche: args.profileNiche,
    profileText: args.profileText,
    lang,
  });

  // Загружаем уже использованные в этой пачке хуки/механизмы
  const usedHooksInBatch: string[] = [];
  const usedMechIds = new Set<string>();
  if (args.userId && args.batchId) {
    const { data: usageRows } = await db
      .from("hook_batch_usage")
      .select("mechanism_id, normalized_hook")
      .eq("user_id", args.userId)
      .eq("batch_id", args.batchId)
      .limit(100);
    for (const r of (usageRows ?? []) as Array<{ mechanism_id: string | null; normalized_hook: string }>) {
      if (r.normalized_hook) usedHooksInBatch.push(r.normalized_hook);
      if (r.mechanism_id) usedMechIds.add(r.mechanism_id);
    }
  }

  const slugsToLoad = nicheSlug ? [nicheSlug, "general"] : ["general"];
  const { data: nicheRows } = await db
    .from("hook_niches")
    .select("id, slug")
    .in("slug", slugsToLoad);

  const idBySlug = new Map<string, string>();
  const slugById = new Map<string, string>();
  for (const r of (nicheRows ?? []) as Array<{ id: string; slug: string }>) {
    idBySlug.set(r.slug, r.id);
    slugById.set(r.id, r.slug);
  }

  const nicheId = nicheSlug ? idBySlug.get(nicheSlug) : undefined;
  const generalId = idBySlug.get("general");

  let nicheMechs: HookMechanismRecord[] = [];
  if (nicheId) {
    const { data } = await db
      .from("hook_mechanisms")
      .select("id, niche_id, language, name, target_audience, audience_code, trigger, trigger_code, structure, structure_code, frame_condition_code, short_template, long_template, frame_requirements, goals, contraindications, dedup_key, status, evidence_level, quality_score, last_verified_at")
      .eq("niche_id", nicheId)
      .eq("language", lang)
      .eq("status", "approved")
      .not("indexed_at", "is", null)
      .order("quality_score", { ascending: false })
      .limit(40);
    nicheMechs = ((data ?? []) as HookMechanismRecord[]).map((m) => ({
      ...m,
      niche_slug: slugById.get(m.niche_id) ?? nicheSlug ?? undefined,
    }));
  }

  let generalMechs: HookMechanismRecord[] = [];
  const scarceData = !nicheSlug || nicheMechs.length < MIN_NICHE_MECHANISMS;
  if (scarceData && generalId) {
    const { data } = await db
      .from("hook_mechanisms")
      .select("id, niche_id, language, name, target_audience, audience_code, trigger, trigger_code, structure, structure_code, frame_condition_code, short_template, long_template, frame_requirements, goals, contraindications, dedup_key, status, evidence_level, quality_score, last_verified_at")
      .eq("niche_id", generalId)
      .eq("language", lang)
      .eq("status", "approved")
      .not("indexed_at", "is", null)
      .order("quality_score", { ascending: false })
      .limit(35);
    generalMechs = ((data ?? []) as HookMechanismRecord[]).map((m) => ({ ...m, niche_slug: "general" }));
  }

  if (mode === "frame_only") {
    const contextText = [args.request, args.briefText].filter(Boolean).join(" ");
    let selected = selectFrameCues(nicheMechs, contextText, { excludeIds: usedMechIds, lang });
    if (!selected.cues.length && generalMechs.length) {
      selected = selectFrameCues(generalMechs, contextText, { excludeIds: usedMechIds, lang });
    }
    if (!selected.cues.length) {
      // Для ниши вне библиотеки берём только нейтральные виды визуальных деталей из общих одобренных записей.
      const { data: crossRows } = await db
        .from("hook_mechanisms")
        .select(
          "id, niche_id, language, name, target_audience, audience_code, trigger, trigger_code, structure, structure_code, frame_condition_code, short_template, long_template, frame_requirements, goals, contraindications, dedup_key, status, evidence_level, quality_score, last_verified_at",
        )
        .eq("language", lang)
        .eq("status", "approved")
        .not("indexed_at", "is", null)
        .order("quality_score", { ascending: false })
        .limit(40);
      const cross = ((crossRows ?? []) as HookMechanismRecord[]).map((m) => ({
        ...m,
        niche_slug: "general",
      }));
      selected = selectFrameCues(cross, contextText, { excludeIds: usedMechIds, lang });
    }
    if (!selected.cues.length) return noLibrary(nicheSlug);
    return {
      enabled: true,
      nicheSlug,
      mechanisms: selected.mechanisms,
      promptBlock: formatFrameCuesForPrompt(selected.cues, lang),
      scarceData,
      fallbackNote: null,
      usedHooksInBatch: [],
    };
  }

  // Если ниша известна, но записей мало - ставим фоновый сбор неблокирующе
  if (nicheSlug && nicheMechs.length < MIN_NICHE_MECHANISMS) {
    void enqueueBackgroundResearchJob(db, { nicheSlug, language: lang }).catch(() => undefined);
  }

  const resolvedGoal =
    args.goal ?? detectGoalFromText([args.request, args.briefText].filter(Boolean).join(" "));

  const primary = rankMechanismsForContext(nicheMechs, {
    hasFrames: args.hasFrames,
    goal: resolvedGoal,
    excludeIds: usedMechIds,
    limit: 6,
  });
  const needMore = Math.max(0, 6 - primary.length);
  const extra =
    needMore > 0
      ? rankMechanismsForContext(generalMechs, {
          hasFrames: args.hasFrames,
          goal: resolvedGoal,
          excludeIds: usedMechIds,
          limit: needMore,
        })
      : [];
  const mechanisms = [...primary, ...extra];

  const fallbackNote = !nicheSlug
    ? honestFallbackMessage("unknown_niche", lang)
    : nicheMechs.length < MIN_NICHE_MECHANISMS
      ? honestFallbackMessage("scarce_niche", lang)
      : null;

  return {
    enabled: true,
    nicheSlug,
    mechanisms,
    promptBlock: formatMechanismsForPrompt(mechanisms, lang, resolvedGoal),
    scarceData,
    fallbackNote,
    usedHooksInBatch,
  };
}

/** Записывает выданные хуки в hook_batch_usage для защиты от повторов в пачке. */
export async function recordBatchHookUsage(
  db: SupabaseClient,
  args: {
    userId: string;
    batchId: string;
    itemId: string;
    hooks: readonly { text: string; mechanismId?: string | null }[];
  },
): Promise<void> {
  if (!args.userId || !args.batchId || !args.hooks.length) return;
  const rows = args.hooks
    .filter((h) => h.text.trim().length > 0)
    .map((h) => ({
      user_id: args.userId,
      batch_id: args.batchId,
      item_id: args.itemId,
      mechanism_id: h.mechanismId ?? null,
      normalized_hook: h.text.trim().slice(0, 240),
    }));
  if (!rows.length) return;
  await db.from("hook_batch_usage").insert(rows).then(() => undefined, () => undefined);
}

/** Фильтрует сгенерированные хуки с учётом уже использованных в пачке. */
export function filterUniqueBatchHooks(
  candidates: readonly string[],
  usedInBatch: readonly string[],
  maxCount = 5,
): string[] {
  const seen = [...usedInBatch];
  const out: string[] = [];
  for (const c of candidates) {
    if (out.length >= maxCount) break;
    if (isHookUniqueInBatch(c, seen)) {
      out.push(c);
      seen.push(c);
    }
  }
  return out;
}
