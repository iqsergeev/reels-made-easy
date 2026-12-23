import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMO_LIMIT_DB_ERROR, DEMO_LIMIT_MESSAGE, DEMO_VIDEOS } from "./demo-limit";
import { OVERLAY_AUTOGEN_PER_DAY, OVERLAY_DEMO_UPLOAD_LIMIT, type OverlayPlanTier } from "./plan-limit";
import { hasActiveSubscription, type SubscriptionProfile } from "./subscription";
import {
  buildFallbackScenarioScript,
  buildScenarioScriptPrompt,
  parseScenarioScriptJson,
  validateScenarioScript,
  type ScenarioAuthorContext,
  type ScenarioScriptPackage,
  type ScenarioValidationResult,
} from "./scenario-script-template";

export const OVERLAYS_BUCKET = "overlays";
export const OVERLAY_MAX_DURATION_SEC = 60;
export const OVERLAY_MAX_FILE_BYTES = 150 * 1024 * 1024;
export const OVERLAY_ALLOWED_MIMES = ["video/mp4", "video/quicktime", "video/webm"] as const;

export type UserOverlayRow = {
  id: string;
  user_id: string;
  file_path: string;
  file_name: string;
  file_size: number | null;
  content_type: string;
  preview_path: string | null;
  duration: number | string | null;
  used_count: number;
  last_used_at: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type UserOverlayItem = {
  id: string;
  fileName: string;
  filePath: string;
  fileSize: number | null;
  contentType: string;
  previewUrl: string | null;
  videoUrl: string | null;
  duration: number | null;
  usedCount: number;
  lastUsedAt: string | null;
  createdAt: string;
};

export type OverlayUpsellStatus = {
  plan: "demo" | "basic" | "full";
  uploadsCount: number;
  uploadsLimit: number | null;
  uploadsLeft: number | null;
  autogenToday: number;
  autogenLimit: number;
  autopilotAvailable: boolean;
  autopilotOn: boolean;
};

export function isAllowedOverlayMime(mime: string): boolean {
  const norm = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return (OVERLAY_ALLOWED_MIMES as readonly string[]).includes(norm);
}

export function buildOverlayStoragePath(userId: string, overlayId: string, fileName: string): string {
  const extMatch = /\.([a-z0-9]{2,5})$/i.exec(fileName.trim());
  const ext = extMatch ? extMatch[1]!.toLowerCase() : "mp4";
  const safeExt = ext === "mov" || ext === "webm" ? ext : "mp4";
  return `${userId}/${overlayId}.${safeExt}`;
}

export function computeOverlayUpsellStatus(args: {
  tier: OverlayPlanTier;
  uploadsCount: number;
  autogenToday: number;
  autopilotOn: boolean;
}): OverlayUpsellStatus {
  const isDemo = args.tier === "free";
  const uploadsLimit = isDemo ? OVERLAY_DEMO_UPLOAD_LIMIT : null;
  const uploadsLeft = uploadsLimit === null ? null : Math.max(0, uploadsLimit - Math.max(0, args.uploadsCount));
  const autogenLimit = OVERLAY_AUTOGEN_PER_DAY[args.tier];
  return {
    plan: args.tier === "free" ? "demo" : args.tier,
    uploadsCount: Math.max(0, args.uploadsCount),
    uploadsLimit,
    uploadsLeft,
    autogenToday: Math.max(0, args.autogenToday),
    autogenLimit,
    autopilotAvailable: args.tier !== "free",
    autopilotOn: args.tier !== "free" && args.autopilotOn,
  };
}

export function canUploadOverlay(args: { tier: OverlayPlanTier; activeUploadsCount: number }): { ok: true } | { ok: false; error: string } {
  if (args.tier !== "free") return { ok: true };
  if (args.activeUploadsCount >= DEMO_VIDEOS) {
    return { ok: false, error: DEMO_LIMIT_MESSAGE };
  }
  return { ok: true };
}

/**
 * Тариф для подложек. Админ (user_features.is_admin) - без лимита.
 * Важно: в profiles нет колонки subscription_plan - её выборка ломала запрос,
 * профиль приходил пустым и любой подписчик считался демо (5 из 5).
 */
export async function resolveUserOverlayTier(db: SupabaseClient, userId: string): Promise<OverlayPlanTier> {
  const [{ data: features }, { data: profile }] = await Promise.all([
    db.from("user_features").select("is_admin").eq("user_id", userId).maybeSingle(),
    db.from("profiles").select("subscription_status, subscription_expires_at").eq("user_id", userId).maybeSingle(),
  ]);
  if ((features as { is_admin?: boolean } | null)?.is_admin) return "full";

  const sub = profile as SubscriptionProfile | null;
  if (!hasActiveSubscription(sub)) {
    return "free";
  }

  // Проверяем верифицированную покупку full / backings, если таблица доступна
  try {
    const { data: purchase } = await db
      .from("verified_production_purchases")
      .select("offer_kind")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const kind = (purchase as { offer_kind?: string | null } | null)?.offer_kind;
    if (kind === "full") return "full";
  } catch {
    // нет таблицы - остаёмся на basic
  }
  return "basic";
}

export async function countActiveUserOverlays(db: SupabaseClient, userId: string): Promise<number> {
  const { count } = await db
    .from("user_overlays")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("deleted_at", null);
  return count ?? 0;
}

export async function countTodayAutogenRuns(db: SupabaseClient, userId: string, utcDateKey?: string): Promise<number> {
  const today = utcDateKey ?? new Date().toISOString().slice(0, 10);
  const { count } = await db
    .from("overlay_autogen_runs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("run_date", today)
    .neq("status", "failed");
  return count ?? 0;
}

function strVal(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
}

function listVal(v: unknown, max = 4): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean)
    .slice(0, max);
}

/**
 * Загружает контекст глубокого анализа для сценарных подложек из трёх источников:
 * 1) profiles (ниша, бриф, продукт, аудитория, о себе),
 * 2) author_profiles (подтверждённая распаковка + memory_portrait),
 * 3) account_analyses (последний завершённый глубокий разбор аккаунта).
 */
export async function loadScenarioAuthorContext(db: SupabaseClient, userId: string): Promise<ScenarioAuthorContext> {
  const [profileRes, authorRes, analysisRes] = await Promise.all([
    db
      .from("profiles")
      .select("niche, niche_subtype, brief_product, brief_audience, brief_tone, about")
      .eq("user_id", userId)
      .maybeSingle()
      .then((r) => r.data as Record<string, unknown> | null, () => null),
    db
      .from("author_profiles")
      .select("profile, memory_portrait, status")
      .eq("user_id", userId)
      .maybeSingle()
      .then((r) => r.data as Record<string, unknown> | null, () => null),
    db
      .from("account_analyses")
      .select("brand_profile, analyzed_at")
      .eq("user_id", userId)
      .eq("status", "completed")
      .order("analyzed_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r) => r.data as Record<string, unknown> | null, () => null),
  ]);

  const unpack = (authorRes?.["profile"] && typeof authorRes["profile"] === "object"
    ? authorRes["profile"]
    : null) as Record<string, unknown> | null;
  const brand = (analysisRes?.["brand_profile"] && typeof analysisRes["brand_profile"] === "object"
    ? analysisRes["brand_profile"]
    : null) as Record<string, unknown> | null;

  const niche = strVal(profileRes?.["niche"]) ?? strVal(unpack?.["niche"]) ?? strVal(brand?.["niche"]);
  const subtype = strVal(profileRes?.["niche_subtype"]) ?? strVal(unpack?.["subtype"]);
  const product = strVal(profileRes?.["brief_product"]) ?? strVal(unpack?.["product"]) ?? strVal(brand?.["offer"]);
  const audience =
    strVal(profileRes?.["brief_audience"]) ??
    strVal(unpack?.["audience"]) ??
    strVal(brand?.["targetAudience"]) ??
    strVal(brand?.["audience"]);

  const toneParts = [
    strVal(unpack?.["toneOfVoice"]) ?? strVal(unpack?.["voice"]) ?? strVal(brand?.["toneOfVoice"]),
    profileRes?.["brief_tone"] === "vy" ? "уважительный стиль" : "на ты, живой разговорный",
  ].filter(Boolean);

  const deepParts: string[] = [];
  const about = strVal(profileRes?.["about"]);
  if (about) deepParts.push(about);
  const portrait = strVal(authorRes?.["memory_portrait"]);
  if (portrait) deepParts.push(portrait);
  const pains = listVal(unpack?.["pains"] ?? brand?.["pains"]);
  if (pains.length) deepParts.push("Боли аудитории: " + pains.join("; "));
  const themes = listVal(unpack?.["themes"] ?? brand?.["themes"] ?? brand?.["contentPillars"]);
  if (themes.length) deepParts.push("Ключевые темы: " + themes.join("; "));
  const positioning = strVal(brand?.["positioning"]) ?? strVal(brand?.["summary"]) ?? strVal(unpack?.["positioning"]);
  if (positioning) deepParts.push("Позиционирование: " + positioning);

  return {
    niche,
    subtype,
    product,
    audience,
    toneOfVoice: toneParts.join("; ") || null,
    memoryFacts: deepParts.join("\n").slice(0, 1200) || null,
  };
}

/** Генерирует сценарный пакет с 1 автоматической перегенерацией при сбое валидатора. */
export async function generateScenarioScriptForUser(args: {
  userId: string;
  topic?: string;
  author?: ScenarioAuthorContext;
  variationSeed?: number;
  lang?: "ru" | "en";
}): Promise<{ script: ScenarioScriptPackage; validation: ScenarioValidationResult; usedFallback: boolean }> {
  let lastErrors: ScenarioValidationResult["errors"] = [];
  let bestScript: ScenarioScriptPackage | null = null;
  let bestValidation: ScenarioValidationResult | null = null;

  try {
    const { callAiModelText } = await import("./ai-model-call.server");
    const { SMART_FAST } = await import("./ai-models");

    for (let attempt = 0; attempt < 2; attempt++) {
      const { instructions, input } = buildScenarioScriptPrompt({
        topic: args.topic,
        author: args.author,
        variationSeed: (args.variationSeed ?? 0) + attempt,
        retryErrors: attempt > 0 ? lastErrors : undefined,
        lang: args.lang,
      });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 22_000);
      try {
        const raw = await callAiModelText({
          call: SMART_FAST,
          instructions,
          input,
          maxOutputTokens: 1200,
          signal: ctrl.signal,
          userId: args.userId,
          kind: "overlay-scenario-script",
          preferOpenAi: true,
          requirePaid: false,
        });
        const parsed = parseScenarioScriptJson(raw);
        if (parsed) {
          const validation = validateScenarioScript(parsed);
          bestScript = parsed;
          bestValidation = validation;
          if (validation.ok) {
            return { script: parsed, validation, usedFallback: false };
          }
          lastErrors = validation.errors;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    // Fallback below keeps the funnel responsive even when AI is temporarily unavailable
  }

  if (bestScript && bestValidation && bestValidation.stats.onScreenChars >= 160 && bestValidation.stats.captionChars >= 900) {
    return { script: bestScript, validation: bestValidation, usedFallback: false };
  }

  const fallback = buildFallbackScenarioScript({
    topic: args.topic,
    author: args.author,
    variationSeed: args.variationSeed,
  });
  return {
    script: fallback,
    validation: validateScenarioScript(fallback),
    usedFallback: true,
  };
}

export function isDemoLimitDbError(message: string | undefined | null): boolean {
  return Boolean(message && message.includes(DEMO_LIMIT_DB_ERROR));
}

export async function signOverlayItem(db: SupabaseClient, row: UserOverlayRow): Promise<UserOverlayItem> {
  // Превью всегда серверное (ffmpeg-кадр): клиентские JPEG с iPhone бывают чёрными или отсутствуют.
  const { signOverlayThumbUrl } = await import("./overlay-poster.server");
  const videoSigned = await db.storage.from(OVERLAYS_BUCKET).createSignedUrl(row.file_path, 3600).catch(() => ({ data: null }));
  return {
    id: row.id,
    fileName: row.file_name || "video.mp4",
    filePath: row.file_path,
    fileSize: row.file_size,
    contentType: row.content_type || "video/mp4",
    previewUrl: signOverlayThumbUrl({ id: row.id, userId: row.user_id }),
    videoUrl: videoSigned.data?.signedUrl ?? null,
    duration: row.duration !== null && row.duration !== undefined ? Number(row.duration) : null,
    usedCount: row.used_count ?? 0,
    lastUsedAt: row.last_used_at ?? null,
    createdAt: row.created_at,
  };
}
