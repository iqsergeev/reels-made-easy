import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { NICHE_IDS } from "./cabinet-content";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import { COUNTED_BATCH_STATUSES, DEMO_LIMIT_MESSAGE, isDemoLimitError, usedVideosFromBatches } from "./demo-limit";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, HOOK_TEXT_MAX, hookForVideo, normalizeCodeWord, optionalReward } from "./hook-text";
import { isOwnerTestUser } from "./owner-test";
import { loadUserFeatures } from "./user-features";
import { canUseReachStudio } from "./features";
import { discardQueuedBatch, isMissingColumn } from "./reel-batches.functions";
import {
  REACH_MAX_PER_REQUEST,
  REACH_BACKINGS_MAX,
  REACH_PENDING_UPLOADS_MAX,
  REACH_SOURCE_BUCKET,
  REACH_TEMPLATE_BUCKET,
  REACH_TEMPLATE_MAX_BYTES,
  autoPickCount,
  isMissingRelation,
  isOwnBackingPath,
  manualHookLayers,
  ownTemplateSourcePath,
  pickAutoTemplates,
  reachAllowance,
  reachBackingCopyPath,
  reusableBackings,
  sortSavedBackings,
  templateHookText,
  templateWatchPath,
  type BackingRow,
  type SavedBackingRow,
  type ReachTemplateCard,
} from "./reach-section";
import { markBackingUsed, rememberBackings } from "./user-backings.server";
import { filterSignedBackings } from "./reach-build";
import { POSTER_BUCKET } from "./reel-poster";

const SIGNED_URL_TTL = 3600;
export const REACH_SOON_MESSAGE = "Охватные ролики скоро появятся.";
export const REACH_SUBSCRIPTION_MESSAGE = "Охватные ролики доступны в подписке. Оформи подписку, чтобы собрать свой.";

/** Раздел доступен: персональный reach_reels и общий флаг (или админ). */
async function hasReachStudioAccess(db: unknown, userId: string): Promise<boolean> {
  return canUseReachStudio(await loadUserFeatures(db, userId));
}

/** Свои шаблоны клиента, которые ещё разбираются или не получились: показываем статус. */
export type ReachOwnUpload = { id: string; hook: string; status: "pending" | "analyzing" | "ready" | "needs_review" | "failed" | "rejected"; createdAt: string };
export type ReachBacking = {
  path: string;
  name: string;
  size: number;
  contentType: string;
  url: string;
  /** Когда подложка последний раз ушла в охватный ролик (null - ещё не уходила). */
  lastUsedAt?: string | null;
  /** Превью (0030): JPEG первого кадра по подписанной ссылке или data URL только что загруженной. */
  posterUrl?: string | undefined;
  /** Превью нет, но есть кадр готового ролика из этой подложки - показываем его, пока своего нет. */
  fallbackPosterUrl?: string | undefined;
};

type AuthContext = {
  supabase: { auth: { getUser: (jwt: string) => Promise<{ data: { user: unknown }; error: unknown }> } };
  userId: string;
};

/** Владелец проекта (импорт шаблонов в общую библиотеку). Почту проверяет Supabase Auth, не браузер. */
async function isProjectOwner(context: AuthContext): Promise<boolean> {
  const token = getRequest()?.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!token) return false;
  const { data, error } = await context.supabase.auth.getUser(token);
  const user = data.user as { id?: string; email?: string | null; email_confirmed_at?: string | null } | null;
  return !error && !!user && user.id === context.userId && isOwnerTestUser(user);
}

type TemplateRow = {
  id: string;
  origin: string;
  owner_user_id: string | null;
  status: string;
  hook_type: string | null;
  duration_sec: number | string | null;
  preview_path: string | null;
  insert_position?: string | null;
  manual_layers: unknown;
  created_at: string;
};

const TEMPLATE_COLS = "id, origin, owner_user_id, status, hook_type, duration_sec, preview_path, manual_layers, created_at";

/** Шаблоны, которые видит клиент (RLS: готовые из библиотеки и свои), с текстом хука и счётчиком использований. */
async function loadTemplates(db: AuthDb, userId: string) {
  let res = await db
    .from("reach_templates")
    .select(`${TEMPLATE_COLS}, insert_position`)
    .order("created_at", { ascending: false })
    .limit(80);
  if (res.error && isMissingColumn(res.error)) {
    // До 0019 нет insert_position — считаем «начало».
    res = (await db.from("reach_templates").select(TEMPLATE_COLS).order("created_at", { ascending: false }).limit(80)) as typeof res;
  }
  if (res.error) return { ok: false as const, error: res.error };
  const rows = (res.data ?? []) as unknown as TemplateRow[];
  const visibleReady = rows.filter(
    (r) => r.status === "ready" && (r.origin === "library" || r.owner_user_id === userId),
  );
  const ids = visibleReady.map((r) => r.id);
  const layersByTemplate = new Map<string, { content: string; region: string | null; z_index: number | null; start_sec: number | null }[]>();
  if (ids.length) {
    const { data: layers, error } = await db
      .from("reach_template_text_layers")
      .select("template_id, content, region, z_index, start_sec")
      .in("template_id", ids);
    if (error) console.error("reach layers failed", error);
    for (const l of layers ?? []) {
      const list = layersByTemplate.get(l.template_id) ?? [];
      list.push(l);
      layersByTemplate.set(l.template_id, list);
    }
  }
  const used = new Map<string, number>();
  const { data: batches, error: batchError } = await db
    .from("reel_batches")
    .select("template_id, status")
    .eq("user_id", userId)
    .eq("kind", "reach");
  if (batchError && !isMissingColumn(batchError)) console.error("reach batches failed", batchError);
  for (const b of batches ?? []) {
    if (!b.template_id || b.status === "failed") continue;
    used.set(b.template_id, (used.get(b.template_id) ?? 0) + 1);
  }
  const hookOf = (r: TemplateRow) => {
    const fromLayers = templateHookText(layersByTemplate.get(r.id));
    if (fromLayers) return fromLayers;
    return templateHookText(Array.isArray(r.manual_layers) ? (r.manual_layers as { content: string }[]) : []);
  };
  return { ok: true as const, rows, visibleReady, hookOf, used };
}

/** Клиент Supabase из requireSupabaseAuth (RLS текущего пользователя). */
type AuthDb = SupabaseClient<Database>;

/** Подложки клиента и остаток демо — общие для экрана и создания партий. */
async function usage(db: AuthDb, userId: string) {
  const { data: profile } = await db
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  const active = hasActiveSubscription(profile);
  let usedVideos = 0;
  if (!active) {
    const { data: counted, error } = await db
      .from("reel_batches")
      .select("source_count, status, kind")
      .eq("user_id", userId)
      .in("status", [...COUNTED_BATCH_STATUSES]);
    if (error) throw new Error("count reel batches failed");
    usedVideos = usedVideosFromBatches(counted);
  }
  return { active, usedVideos, allowance: reachAllowance({ active, usedVideos }) };
}

/**
 * «Ваши подложки»: из user_backings (0021), свежие использованные первыми.
 * Пока миграции нет - прошлые подложки из партий, как раньше (без удаления).
 */
async function loadSavedBackings(db: AuthDb, userId: string): Promise<{ library: boolean; rows: SavedBackingRow[] }> {
  const readSaved = (columns: string) =>
    db
      .from("user_backings")
      .select(columns)
      .eq("user_id", userId)
      .order("last_used_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(REACH_BACKINGS_MAX);
  const base = "object_path, file_name, file_size, content_type, created_at, last_used_at";
  let saved = await readSaved(`${base}, poster_path`);
  // До миграции 0030 колонки poster_path нет - читаем как раньше, превью снимет браузер.
  if (saved.error && isMissingColumn(saved.error)) saved = await readSaved(base);
  if (!saved.error) return { library: true, rows: sortSavedBackings((saved.data ?? []) as unknown as SavedBackingRow[], userId) };
  if (!isMissingRelation(saved.error)) console.error("user backings read failed", saved.error.message);
  const { data: assetRows } = await db
    .from("reel_batch_assets")
    .select("object_path, file_name, file_size, content_type, created_at")
    .order("created_at", { ascending: false })
    .limit(60);
  return {
    library: false,
    rows: reusableBackings((assetRows ?? []) as BackingRow[], userId).map((r) => ({ ...r, last_used_at: null })),
  };
}

/** Карточки «Ваших подложек» с подписанными ссылками (RLS: только свои; ссылки не логируем). */
export async function loadBackingCards(db: AuthDb, userId: string): Promise<{ library: boolean; backings: ReachBacking[] }> {
  const { library, rows: picks } = await loadSavedBackings(db, userId);
  const backingSigned = picks.length
    ? await db.storage.from(REACH_SOURCE_BUCKET).createSignedUrls(picks.map((b) => b.object_path), SIGNED_URL_TTL)
    : { data: [], error: null };
  const backingUrl = new Map((backingSigned.data ?? []).map((s) => [s.path, s.signedUrl]));
  const posters = await loadBackingPosters(db, picks.filter((b) => backingUrl.get(b.object_path)));
  const backings: ReachBacking[] = picks
    .filter((b) => backingUrl.get(b.object_path))
    .map((b) => ({
      path: b.object_path,
      name: b.file_name,
      size: Number(b.file_size ?? 0),
      contentType: b.content_type ?? "video/mp4",
      url: backingUrl.get(b.object_path) ?? "",
      lastUsedAt: b.last_used_at,
      posterUrl: posters.own.get(b.object_path),
      fallbackPosterUrl: posters.fallback.get(b.object_path),
    }));
  return { library, backings };
}

/**
 * Подписанные ссылки на превью подложек (0030) одним запросом. Подложкам без своего превью -
 * кадр готового ролика из этой подложки (0026), если он есть: плитка не остаётся пустой,
 * даже если браузер не может прочитать сам исходник. Любой сбой - просто без превью.
 */
async function loadBackingPosters(
  db: AuthDb,
  picks: readonly SavedBackingRow[],
): Promise<{ own: Map<string, string>; fallback: Map<string, string> }> {
  const own = new Map<string, string>();
  const fallback = new Map<string, string>();
  if (!picks.length) return { own, fallback };
  try {
    const ownPaths = picks.filter((b) => b.poster_path).map((b) => [b.object_path, b.poster_path!] as const);
    const missing = picks.filter((b) => !b.poster_path).map((b) => b.object_path);
    const fromReels: (readonly [string, string])[] = [];
    if (missing.length) {
      // RLS клиента: только свои партии и ролики.
      const { data: assets, error } = await db
        .from("reel_batch_assets")
        .select("object_path, reel_batches!inner(status, reel_batch_outputs(poster_path))")
        .in("object_path", missing);
      if (error) {
        if (!isMissingColumn(error)) console.error("backing fallback posters failed", error.message);
      } else {
        type AssetRow = { object_path: string; reel_batches: { reel_batch_outputs: { poster_path: string | null }[] | null } | null };
        for (const a of (assets ?? []) as unknown as AssetRow[]) {
          if (fromReels.some(([p]) => p === a.object_path)) continue;
          const poster = a.reel_batches?.reel_batch_outputs?.find((o) => o.poster_path)?.poster_path;
          if (poster) fromReels.push([a.object_path, poster]);
        }
      }
    }
    const all = [...ownPaths, ...fromReels];
    if (!all.length) return { own, fallback };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signed = await supabaseAdmin.storage.from(POSTER_BUCKET).createSignedUrls([...new Set(all.map(([, p]) => p))], SIGNED_URL_TTL);
    if (signed.error) console.error("backing poster sign failed", signed.error.message);
    const byPath = new Map((signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
    for (const [backing, poster] of ownPaths) {
      const url = byPath.get(poster);
      if (url) own.set(backing, url);
    }
    for (const [backing, poster] of fromReels) {
      const url = byPath.get(poster);
      if (url) fallback.set(backing, url);
    }
  } catch (e) {
    console.error("backing posters failed", e instanceof Error ? e.message : e);
  }
  return { own, fallback };
}

/**
 * Общий блок «Ваши подложки» над вкладками «Студии»: одни и те же подложки для
 * «Роликов из галереи» и охватных роликов. Не зависит от таблицы шаблонов.
 */
export const getUserBackings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as AuthDb;
    return loadBackingCards(db, context.userId);
  });

/**
 * Экран «Охватные ролики»: готовые шаблоны с превью и хуком, свои загрузки в разборе,
 * прошлые подложки клиента, сколько роликов можно заказать, охватные в работе.
 */
export const getReachStudio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as AuthDb;
    const userId = context.userId;
    // Раздел открыт по reach_reels (0028) и общему флагу SHOW_TREND_AND_EXPERT_REELS (или админ): остальным - «Скоро», база не отдаётся.
    const features = await loadUserFeatures(db, userId);
    if (!canUseReachStudio(features)) {
      return {
        available: false as const,
        soon: true as const,
        templates: [] as ReachTemplateCard[],
        ownUploads: [] as ReachOwnUpload[],
        allowance: 0,
        active: false,
        inWork: 0,
        owner: false,
      };
    }
    const owner = await isProjectOwner(context);
    const loaded = await loadTemplates(db, userId);
    if (!loaded.ok) {
      // Таблицы нет (миграция 0016 не применена) или сбой чтения — раздел честно пустой.
      console.error("reach templates failed", loaded.error);
      return {
        available: false as const,
        templates: [] as ReachTemplateCard[],
        ownUploads: [] as ReachOwnUpload[],
        allowance: 0,
        active: false,
        inWork: 0,
        owner,
      };
    }
    const { rows, visibleReady, hookOf, used } = loaded;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Превью лежат в приватном бакете. Подписываем только то, что клиент уже увидел через RLS,
    // и только пути из папки этого шаблона.
    const previewPaths = visibleReady
      .map((r) => r.preview_path)
      .filter((p): p is string => Boolean(p) && !p!.includes(".."));
    const signed = previewPaths.length
      ? await supabaseAdmin.storage.from(REACH_TEMPLATE_BUCKET).createSignedUrls(previewPaths, SIGNED_URL_TTL)
      : { data: [], error: null };
    if (signed.error) console.error("reach preview sign failed", signed.error);
    const previewUrl = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));

    const templates: ReachTemplateCard[] = visibleReady.map((r) => {
      const folderOk = r.preview_path
        ? r.preview_path.startsWith(r.owner_user_id ? `${r.owner_user_id}/${r.id}/` : `library/${r.id}/`)
        : false;
      return {
        id: r.id,
        hook: hookOf(r),
        hookType: r.hook_type === "person" || r.hook_type === "other" ? r.hook_type : "unknown",
        insertPosition: r.insert_position === "middle" ? "middle" : "start",
        durationSec: r.duration_sec == null ? null : Number(r.duration_sec),
        previewUrl: folderOk && r.preview_path ? previewUrl.get(r.preview_path) ?? "" : "",
        own: r.origin === "user_upload",
        used: used.get(r.id) ?? 0,
        createdAt: r.created_at,
      };
    });

    const ownUploads: ReachOwnUpload[] = rows
      .filter((r) => r.owner_user_id === userId && r.status !== "ready")
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        hook: hookOf(r),
        status: r.status as ReachOwnUpload["status"],
        createdAt: r.created_at,
      }));

    const { data: work } = await db
      .from("reel_batches")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "reach")
      .in("status", ["queued", "processing"]);

    let plan = { active: false, allowance: 0 };
    try {
      const u = await usage(db, userId);
      plan = { active: u.active, allowance: u.allowance };
    } catch (e) {
      console.error("reach usage failed", e);
    }

    return {
      available: true as const,
      templates,
      ownUploads,
      allowance: plan.allowance,
      active: plan.active,
      inWork: work?.length ?? 0,
      owner,
    };
  });

/**
 * Видео шаблона из базы трендовых роликов - посмотреть перед выбором (и без подписки).
 * Шаблон должен быть виден клиенту через RLS и готов (ready): из общей библиотеки или свой.
 * Подписываем только файл из папки этого шаблона (исходник или tail), на короткий срок.
 */
export const getReachTemplateVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ templateId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const db = context.supabase as AuthDb;
    const userId = context.userId;
    if (!(await hasReachStudioAccess(db, userId))) return { ok: false as const };
    const { data: row, error } = await db
      .from("reach_templates")
      .select("id, origin, owner_user_id, status")
      .eq("id", data.templateId)
      .maybeSingle();
    if (error || !row || row.status !== "ready") return { ok: false as const };
    if (!(row.origin === "library" || row.owner_user_id === userId)) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: full } = await supabaseAdmin
      .from("reach_templates")
      .select("source_path, tail_path")
      .eq("id", row.id)
      .maybeSingle();
    const folder = row.owner_user_id ? `${row.owner_user_id}/${row.id}/` : `library/${row.id}/`;
    // Исходник после разбора может быть удалён - тогда показываем основную часть ролика (tail.mp4).
    const path = templateWatchPath(folder, full?.source_path, full?.tail_path);
    if (!path) return { ok: false as const };
    const signed = await supabaseAdmin.storage.from(REACH_TEMPLATE_BUCKET).createSignedUrl(path, 900);
    if (signed.error || !signed.data) return { ok: false as const };
    return { ok: true as const, url: signed.data.signedUrl };
  });

const backingSchema = z.object({
  path: z.string().min(1).max(700),
  name: z.string().min(1).max(255),
  size: z.number().int().positive().max(500 * 1024 * 1024),
  contentType: z.string().max(100).refine((t) => t.startsWith("video/"), "Video only"),
});

const createSchema = z.object({
  /** Выбранные шаблоны. Пусто и auto=true — подбираем сами. */
  templateIds: z.array(z.string().uuid()).max(REACH_MAX_PER_REQUEST).default([]),
  auto: z.boolean().default(false),
  backing: backingSchema,
  codeWord: z.string().trim().max(CODE_WORD_MAX * 2).optional(),
  codeWordReward: z.string().trim().max(CODE_WORD_REWARD_MAX * 2).optional(),
  /** «Своё на каждый»: слово и оффер для конкретного шаблона (пустое слово - без слова). */
  perTemplate: z
    .array(
      z.object({
        templateId: z.string().uuid(),
        codeWord: z.string().trim().max(CODE_WORD_MAX * 2).default(""),
        reward: z.string().trim().max(CODE_WORD_REWARD_MAX * 2).default(""),
      }),
    )
    .max(REACH_MAX_PER_REQUEST)
    .optional(),
  niche: z.enum(NICHE_IDS).nullable(),
  lang: z.enum(["ru", "en"]),
});

/**
 * Ставит охватные ролики в очередь: по партии kind=reach на каждый шаблон, в каждой —
 * подложка клиента (копия файла, если подложка уже где-то использована). Воркер
 * собирает их по /claim, готовые ролики приходят в «Готовые ролики» и «Календарь».
 */
export const createReachBatches = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => createSchema.parse(data))
  .handler(async ({ data, context }) => {
    const db = context.supabase as AuthDb;
    const userId = context.userId;
    if (!(await hasReachStudioAccess(db, userId))) {
      setResponseStatus(403);
      return { ok: false as const, error: REACH_SOON_MESSAGE };
    }
    // Новая сборка - только после полной распаковки (0050).
    const { requireUnpack, requireCabinet } = await import("./unpack.server");
    // Охватные ролики - раздел Студии: только когда экспресс-распаковка пройдена целиком.
    const blocked = (await requireUnpack(userId)) ?? (await requireCabinet(userId));
    if (blocked) return blocked;
    const backing = data.backing;
    if (!backing.path.startsWith(`${userId}/`) || backing.path.includes("..")) {
      return { ok: false as const, error: "Не удалось подтвердить владельца подложки." };
    }

    let plan: Awaited<ReturnType<typeof usage>>;
    try {
      plan = await usage(db, userId);
    } catch {
      return { ok: false as const, error: "Не удалось проверить подписку. Попробуй ещё раз." };
    }
    if (plan.allowance <= 0) {
      // Охватные ролики - только в подписке (база при этом видна в «Студии»).
      return { ok: false as const, paymentRequired: true as const, error: REACH_SUBSCRIPTION_MESSAGE };
    }

    const loaded = await loadTemplates(db, userId);
    if (!loaded.ok) return { ok: false as const, error: "Шаблоны охватных роликов пока недоступны." };
    const ready = loaded.visibleReady;
    const cards = ready.map((r) => ({ id: r.id, used: loaded.used.get(r.id) ?? 0, createdAt: r.created_at }));
    let chosen: string[];
    if (data.auto || data.templateIds.length === 0) {
      chosen = pickAutoTemplates(cards, autoPickCount(plan.allowance, cards.length));
    } else {
      const known = new Set(ready.map((r) => r.id));
      chosen = [...new Set(data.templateIds.map((id) => id.toLowerCase()))];
      if (chosen.some((id) => !known.has(id))) {
        return { ok: false as const, error: "Шаблон больше недоступен. Обнови страницу и выбери другой." };
      }
    }
    if (!chosen.length) return { ok: false as const, error: "Пока нет готовых шаблонов охватных роликов." };
    if (chosen.length > plan.allowance) {
      return {
        ok: false as const,
        error: `За раз можно собрать до ${REACH_MAX_PER_REQUEST} охватных роликов.`,
      };
    }

    // Подложка должна существовать в бакете клиента (RLS: своя папка).
    const probe = await db.storage.from(REACH_SOURCE_BUCKET).createSignedUrl(backing.path, 60);
    if (probe.error || !probe.data) return { ok: false as const, error: "Подложка не найдена. Загрузи видео ещё раз." };

    // object_path в reel_batch_assets уникален: уже использованную подложку копируем.
    const { data: usedRows } = await db.from("reel_batch_assets").select("id").eq("object_path", backing.path).limit(1);
    let originalFree = !usedRows?.length;

    const codeWord = data.codeWord ? normalizeCodeWord(data.codeWord) : "";
    const reward = codeWord ? optionalReward(data.codeWordReward) : "";
    const perTemplate = new Map(
      (data.perTemplate ?? []).map((p) => {
        const word = p.codeWord ? normalizeCodeWord(p.codeWord) : "";
        return [p.templateId.toLowerCase(), { word, gift: word ? optionalReward(p.reward) : "" }] as const;
      }),
    );
    const hookById = new Map(ready.map((r) => [r.id, loaded.hookOf(r)]));
    const wordFor = (id: string) => perTemplate.get(id)?.word ?? codeWord;
    const giftFor = (id: string) => (perTemplate.has(id) ? perTemplate.get(id)!.gift : reward);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bucket = db.storage.from(REACH_SOURCE_BUCKET);
    const created: string[] = [];

    for (const templateId of chosen) {
      let objectPath = backing.path;
      let copied = false;
      if (!originalFree) {
        objectPath = reachBackingCopyPath(userId, crypto.randomUUID().slice(0, 8), backing.name);
        const { error: copyError } = await bucket.copy(backing.path, objectPath);
        if (copyError) {
          console.error("reach backing copy failed", copyError);
          break;
        }
        copied = true;
      }
      const { data: batch, error: batchError } = await db
        .from("reel_batches")
        .insert({
          user_id: userId,
          source_count: 1,
          status: "queued",
          niche: data.niche,
          lang: data.lang,
          kind: "reach",
          template_id: templateId,
        })
        .select("id")
        .single();
      if (batchError || !batch) {
        if (copied) await bucket.remove([objectPath]);
        if (isDemoLimitError(batchError)) {
          if (!created.length) return { ok: false as const, paymentRequired: true as const, error: DEMO_LIMIT_MESSAGE };
          break;
        }
        if (batchError?.message?.includes("reach_not_available")) {
          if (!created.length) return { ok: false as const, error: REACH_SOON_MESSAGE };
          break;
        }
        // Триггер 0025: подписка закончилась между проверкой и вставкой.
        if (batchError?.message?.includes("reach_subscription_required")) {
          if (!created.length) return { ok: false as const, paymentRequired: true as const, error: REACH_SUBSCRIPTION_MESSAGE };
          break;
        }
        console.error("create reach batch failed", batchError);
        break;
      }
      const hook = hookById.get(templateId) ?? "";
      const row = {
        batch_id: batch.id,
        object_path: objectPath,
        file_name: backing.name,
        file_size: backing.size,
        content_type: backing.contentType,
        ...(hook ? { hook_text: hookForVideo(hook).slice(0, HOOK_TEXT_MAX) } : {}),
        ...(wordFor(templateId) ? { code_word: wordFor(templateId) } : {}),
        ...(giftFor(templateId) ? { code_word_reward: giftFor(templateId) } : {}),
      };
      let { error: assetError } = await db.from("reel_batch_assets").insert(row);
      if (assetError && isMissingColumn(assetError) && "code_word_reward" in row) {
        const { code_word_reward: _skip, ...rest } = row;
        ({ error: assetError } = await db.from("reel_batch_assets").insert(rest));
      }
      if (assetError) {
        console.error("create reach asset failed", assetError);
        const removed = await discardQueuedBatch(userId, batch.id);
        if (!removed) console.error("queued reach batch left without assets", batch.id);
        if (copied) await bucket.remove([objectPath]);
        break;
      }
      if (!copied) originalFree = false;
      created.push(batch.id);
    }

    if (!created.length) {
      return { ok: false as const, error: "Не удалось поставить охватные ролики в очередь. Попробуй ещё раз." };
    }
    await markBackingUsed(db, userId, backing);
    return { ok: true as const, ids: created, requested: chosen.length };
  });

/** Новая подложка загружена: сохраняем её в «Ваши подложки», чтобы выбирать без повторной загрузки. */
export const saveReachBacking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => backingSchema.parse(data))
  .handler(async ({ data, context }) => {
    const db = context.supabase as AuthDb;
    const userId = context.userId;
    if (!isOwnBackingPath(userId, data.path)) return { ok: false as const, error: "Не удалось подтвердить владельца подложки." };
    // Файл должен лежать в своей папке бакета (RLS хранилища). Ссылку не логируем и не отдаём.
    const probe = await db.storage.from(REACH_SOURCE_BUCKET).createSignedUrl(data.path, 60);
    if (probe.error || !probe.data) return { ok: false as const, error: "Подложка не найдена. Загрузи видео ещё раз." };
    const saved = await rememberBackings(db, userId, [data]);
    const { loadUnassembledAutopilotItems, runGalleryAutopilot } = await import("./gallery-autopilot.server");
    const autopilot = await runGalleryAutopilot({
      db,
      userId,
      items: await loadUnassembledAutopilotItems(db, userId),
      lang: "ru",
    });
    return { ok: true as const, saved, autopilot };
  });

/** Несколько новых подложек за один запрос: одна проверка файлов и одна запись в user_backings. */
const saveBackingsInput = z.union([
  z.array(backingSchema).min(1).max(REACH_BACKINGS_MAX),
  z.object({
    items: z.array(backingSchema).min(1).max(REACH_BACKINGS_MAX),
    lang: z.enum(["ru", "en"]).optional(),
  }),
]);

function parseSaveBackings(data: z.infer<typeof saveBackingsInput>): { items: z.infer<typeof backingSchema>[]; lang: "ru" | "en" } {
  if (Array.isArray(data)) return { items: data, lang: "ru" };
  return { items: data.items, lang: data.lang ?? "ru" };
}

export const saveReachBackings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => saveBackingsInput.parse(data))
  .handler(async ({ data, context }) => {
    const db = context.supabase as AuthDb;
    const userId = context.userId;
    const parsed = parseSaveBackings(data);
    const own = parsed.items.filter((item) => isOwnBackingPath(userId, item.path));
    if (!own.length) return { ok: false as const, error: "Не удалось подтвердить владельца подложки." };
    const probe = await db.storage.from(REACH_SOURCE_BUCKET).createSignedUrls(own.map((item) => item.path), 60);
    const ready = filterSignedBackings(own, probe.data ?? []);
    if (!ready.length) return { ok: false as const, error: "Подложка не найдена. Загрузи видео ещё раз." };
    const saved = await rememberBackings(db, userId, ready);
    const { loadUnassembledAutopilotItems, runGalleryAutopilot } = await import("./gallery-autopilot.server");
    const autopilot = await runGalleryAutopilot({
      db,
      userId,
      items: await loadUnassembledAutopilotItems(db, userId),
      lang: parsed.lang,
    });
    return { ok: true as const, saved, count: ready.length, autopilot };
  });

/**
 * Удаляет подложку из «Ваших подложек» и сам файл. Подложку, которая сейчас в работе
 * (партия в очереди или собирается), не трогаем: воркеру нужен исходник.
 */
export const deleteReachBacking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ path: z.string().min(1).max(700) }).parse(data))
  .handler(async ({ data, context }) => {
    const db = context.supabase as AuthDb;
    const userId = context.userId;
    if (!isOwnBackingPath(userId, data.path)) return { ok: false as const, error: "Не удалось подтвердить владельца подложки." };
    const { data: assets, error: assetsError } = await db
      .from("reel_batch_assets")
      .select("batch_id")
      .eq("object_path", data.path);
    if (assetsError) return { ok: false as const, error: "Не удалось удалить подложку. Попробуй ещё раз." };
    const batchIds = [...new Set((assets ?? []).map((a) => a.batch_id))];
    if (batchIds.length) {
      const { data: busyRows, error: busyError } = await db
        .from("reel_batches")
        .select("id")
        .in("id", batchIds)
        .in("status", ["queued", "processing"]);
      if (busyError) return { ok: false as const, error: "Не удалось удалить подложку. Попробуй ещё раз." };
      if (busyRows?.length) return { ok: false as const, error: "Эта подложка сейчас в работе. Удали её, когда ролик будет готов." };
    }
    const { error: deleteError } = await db
      .from("user_backings")
      .delete()
      .eq("user_id", userId)
      .eq("object_path", data.path);
    if (deleteError) {
      console.error("user backing delete failed", deleteError.message);
      return { ok: false as const, error: "Не удалось удалить подложку. Попробуй ещё раз." };
    }
    const { error: storageError } = await db.storage.from(REACH_SOURCE_BUCKET).remove([data.path]);
    if (storageError) console.error("user backing file delete failed", storageError.message);
    return { ok: true as const };
  });

const uploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  size: z.number().int().positive().max(REACH_TEMPLATE_MAX_BYTES),
  contentType: z.enum(["video/mp4", "video/quicktime"]),
  /** Заголовок с трендового ролика, один в один. По нему воркер перерисует текст на подложке. */
  hookText: z.string().trim().min(2).max(HOOK_TEXT_MAX),
  hookType: z.enum(["person", "other", "unknown"]).default("unknown"),
  sourceUrl: z.string().trim().url().max(2000).optional(),
  /** true — общая библиотека (только владелец проекта), иначе свой шаблон клиента. */
  library: z.boolean().default(false),
  /** Клиент (или владелец для библиотеки) подтверждает права на ролик. */
  rightsConfirmed: z.literal(true),
});

/**
 * Свой трендовый ролик как шаблон: запись reach_templates (pending, без source_path,
 * поэтому воркер её ещё не возьмёт) и подписанная ссылка на загрузку в reach-templates.
 * Запись — только через service_role после проверки пользователя.
 */
export const startReachTemplateUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => uploadSchema.parse(data))
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    if (!(await hasReachStudioAccess(context.supabase, userId))) {
      setResponseStatus(403);
      return { ok: false as const, error: REACH_SOON_MESSAGE };
    }
    if (data.library && !(await isProjectOwner(context))) {
      setResponseStatus(403);
      return { ok: false as const, error: "Доступ запрещён." };
    }
    const db = context.supabase as AuthDb;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.library) {
      const { data: pending } = await db
        .from("reach_templates")
        .select("id")
        .eq("owner_user_id", userId)
        .in("status", ["pending", "analyzing"]);
      if ((pending?.length ?? 0) >= REACH_PENDING_UPLOADS_MAX) {
        return { ok: false as const, error: "Дождись, пока разберутся прошлые ролики." };
      }
    }
    const id = crypto.randomUUID();
    const ownerId = data.library ? null : userId;
    const path = ownTemplateSourcePath(ownerId, id, data.fileName);
    const { error: insertError } = await supabaseAdmin.from("reach_templates").insert({
      id,
      source_key: `${data.library ? "library" : "upload"}:${id}`,
      source_url: data.sourceUrl ?? null,
      origin: data.library ? "library" : "user_upload",
      owner_user_id: ownerId,
      status: "pending",
      hook_type: data.hookType,
      manual_layers: manualHookLayers(data.hookText),
    });
    if (insertError) {
      console.error("reach template insert failed", insertError);
      return { ok: false as const, error: "Не удалось начать загрузку. Попробуй ещё раз." };
    }
    const { data: signed, error: signError } = await supabaseAdmin.storage
      .from(REACH_TEMPLATE_BUCKET)
      .createSignedUploadUrl(path);
    if (signError || !signed) {
      await supabaseAdmin.from("reach_templates").delete().eq("id", id);
      return { ok: false as const, error: "Не удалось начать загрузку. Попробуй ещё раз." };
    }
    return { ok: true as const, templateId: id, path, token: signed.token };
  });

/** Файл загружен: проверяем, что он на месте, и отдаём шаблон воркеру на разбор. */
export const finishReachTemplateUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ templateId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    if (!(await hasReachStudioAccess(context.supabase, userId))) {
      setResponseStatus(403);
      return { ok: false as const, error: REACH_SOON_MESSAGE };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("reach_templates")
      .select("id, origin, owner_user_id, status, source_path")
      .eq("id", data.templateId)
      .maybeSingle();
    if (!row || row.status !== "pending" || row.source_path) return { ok: false as const, error: "Шаблон не найден." };
    if (row.origin === "library" ? !(await isProjectOwner(context)) : row.owner_user_id !== userId) {
      setResponseStatus(403);
      return { ok: false as const, error: "Доступ запрещён." };
    }
    const folder = row.owner_user_id ? `${row.owner_user_id}/${row.id}` : `library/${row.id}`;
    const { data: files } = await supabaseAdmin.storage.from(REACH_TEMPLATE_BUCKET).list(folder, { limit: 10 });
    const file = files?.find((f) => /^source\.(mp4|mov)$/.test(f.name));
    if (!file) return { ok: false as const, error: "Файл не дошёл. Загрузи ещё раз." };
    const { error } = await supabaseAdmin
      .from("reach_templates")
      .update({ source_path: `${folder}/${file.name}` })
      .eq("id", row.id)
      .eq("status", "pending")
      .is("source_path", null);
    if (error) {
      console.error("reach template finish failed", error);
      return { ok: false as const, error: "Не удалось сохранить шаблон." };
    }
    return { ok: true as const };
  });
