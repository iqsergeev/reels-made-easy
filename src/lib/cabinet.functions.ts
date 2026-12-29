import { createServerFn } from "@tanstack/react-start";
import { ADDON_REQUIRED_ERROR, accountCovered, type PublishAccess } from "./account-addons";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { pickPublishAccounts, splitIntoPosts, verifyPublishTargets, type SocialAccountItem } from "./social-accounts";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription, isSubscriptionAutoRenewCancelled } from "./subscription";
import { loadActiveSubscriptionTier } from "./subscription-tier.server";
import { parsePostingSlots } from "./calendar-slots";
import { COUNTED_BATCH_STATUSES, DEMO_VIDEOS, needsPayment, remainingDemoVideos, usedVideosFromBatches } from "./demo-limit";
import { parseCodeWordMode } from "./code-words";
import { assetRewardAt, assetWordAt, displayReelCaption, groupAssetsByBatch, reelCaptionFallback } from "./calendar-caption";
import { HOOK_SCENARIO_MAX, captionWord, hookForVideo } from "./hook-text";
import { parseReelStyle, type ReelStyle } from "./scenario-reels";
import { PUBLISH_NETWORKS, publishIdempotencyKey, type PublishNetwork } from "./publish-targets";
import { AUDIO_ID_RE, audioConfiguration } from "./instagram-music";
import { TRIAL_GRADUATIONS } from "./instagram-trial";
import { type VideoOptions, VIDEO_MODES, effectiveMode, instagramPlan, isReadyUploadPath, keepsOriginalSound, musicSettingFor, planKeyPart } from "./video-mode";
import { aggregatePublishStatus, availableAccountTargets, publicationsFromZernioPost, publishErrorCode, replacePublications, scheduledZernioPostIds, type PlatformPublication } from "./publish-status";
import { NICHE_IDS, cleanSubtype, normalizeNicheId, type HookLang } from "./cabinet-content";
import { isMissingColumn } from "./reel-batches.functions";
import { parseCalendarReelKind, type CalendarReelKind } from "./calendar-reel-kind";
import { parseSkippedSources } from "./skipped-sources";
import { loadUserFeatures } from "./user-features";
import { PENDING_MAX, UNPLANNED_MAX, loadOutputApproval } from "./reel-approval";
import { claimPublicationSync } from "./publication-sync-throttle";
import { CALENDAR_STATUSES, calendarPage, chunks, loadAllReadyBatches, loadScheduledOutputs, publicationFields, readByChunks, type CalendarQuery } from "./calendar-query";

const READY_BUCKET = "reel-ready-videos";
const POSTER_BUCKET = "reel-posters";
const DEMO_REELS = DEMO_VIDEOS;
const nicheEnum = z.enum(NICHE_IDS);

export const saveNiche = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ niche: nicheEnum, nicheSubtype: z.string().max(200).default("") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const subtype = cleanSubtype(data.niche, data.nicheSubtype);
    const { error } = await context.supabase.rpc("set_profile_niche", {
      p_niche: data.niche,
      ...(subtype ? { p_subtype: subtype } : {}),
    });
    if (error) console.error("save niche failed", error);
    return { ok: !error };
  });

export type CabinetOutput = {
  id: string;
  sequence: number;
  /** Текст на видео — без призыва с кодовым словом. */
  hook: string;
  /** Подпись к ролику: оффер и призыв, без повтора хука. */
  caption: string;
  /** Ссылка для просмотра в плеере (подписана на 1 час). */
  url: string;
  /** Та же запись, но с Content-Disposition: attachment — для кнопки «Скачать». */
  downloadUrl: string;
  publishStatus: string;
  scheduledFor: string | null;
  /** Тип ролика: reach — охватный (метка «Охватный» в «Готовых роликах»). */
  kind: CalendarReelKind;
  /** Вид «Ролика с заголовками»: scenario - сценарный (метка «Сценарный»), 0036. */
  style?: ReelStyle;
  /** Превью (JPEG первого кадра, 0026), подписанная ссылка. Пусто - превью ещё не снято. */
  posterUrl?: string;
  /** Пользовательская обложка (0102), подписанная ссылка. Пусто - обложка не задана. */
  coverUrl?: string;
  /** Статус публикации по сетям (0029). Пусто, если таблицу ещё не накатили. */
  publications?: PlatformPublication[];
  /** Когда ролик собрали (created_at выхода). */
  createdAt?: string;
};

export type CabinetCalendarItem = {
  id: string;
  /** Партия ролика: нужна, чтобы опубликовать из карточки «Моего контента». */
  batchId?: string;
  hook: string;
  /** Подпись к посту: сохранённая или собранная из хука и кодового слова. */
  caption: string;
  /** Кодовое слово ролика (пустое — без слова). */
  codeWord: string;
  /** Что получит подписчик за слово (пустое — оффера нет). */
  reward: string;
  /** Язык подписи (язык партии). */
  lang: HookLang;
  /** Тип ролика: reach — охватный, expert — экспертный, иначе обычный. */
  kind: CalendarReelKind;
  /** Вид «Ролика с заголовками»: scenario - сценарный (метка «Сценарный»), 0036. */
  style?: ReelStyle;
  scheduledFor: string;
  publishStatus: string;
  url: string;
  /** Та же запись с Content-Disposition: attachment — кнопка «Скачать» в дне календаря. */
  downloadUrl: string;
  /** Превью (JPEG первого кадра, 0026), подписанная ссылка. Пусто - превью ещё не снято. */
  posterUrl?: string;
  /** Пользовательская обложка (0102), подписанная ссылка. Пусто - обложка не задана. */
  coverUrl?: string;
  /** Статус публикации по сетям (0029). Пусто, если таблицу ещё не накатили. */
  publications?: PlatformPublication[];
  /** Когда ролик собрали (created_at выхода). */
  createdAt?: string;
  /** Свой выбор ролика: режим выхода и музыка («Цех», 0060). Нет - действуют значения аккаунта. */
  videoOptions?: VideoOptions;
  /**
   * Ролик подтверждён в «Цехе» (0061): только такие видны в «Моём контенте», медиаплане и берутся автопилотом.
   * false - ждёт проверки в «Цехе», слота нет (scheduledFor пустой). Без поля (до миграции) - как раньше.
   */
  approved?: boolean;
  /** Загруженный пользователем MP4 («Загрузить свой ролик», путь <user>/ready/...). */
  readyUpload?: boolean;
  /** Аккаунт публикации ролика. */
  accountId?: string | null;
  /** ID задания публикации. */
  taskId?: string | null;
  /** Статус публикации. */
  status?: string;
  /** Ссылка на вышедший пост. */
  postUrl?: string | null;
};

export type CabinetBatch = {
  id: string;
  status: string;
  createdAt: string;
  sourceCount: number;
  kind: CalendarReelKind;
  /** Сколько видео воркер пропустил (битый файл). Только у readyBatch; без миграции 0022 всегда 0. */
  skippedSources?: number;
};

/** Сколько партий пользователя в каждом статусе (по последним BATCH_WINDOW партиям). */
export type CabinetQueue = { queued: number; processing: number; ready: number; failed: number };

const BATCH_WINDOW = 50;

/** Срок жизни ссылок на готовые ролики: короткий, кабинет обновляет их при каждой загрузке. */
const SIGNED_URL_TTL = 3600;

type ProfilePartError = { code?: string; message?: string };
type ProfilePart<T> = { data: T | null; error: ProfilePartError | null };
type PickRow<K extends string, V = unknown> = { [P in K]?: V | null };

/**
 * Строка профиля одним запросом вместо десяти (раньше каждая группа колонок читалась отдельно и по очереди).
 * Колонки добавлялись миграциями: если какой-то в базе нет, единый запрос падает, и мы возвращаемся к чтению
 * по группам (теперь параллельному), чтобы ошибка «нет колонки» касалась только своей группы, как и раньше.
 */
const PROFILE_ALL_COLUMNS =
  "niche, niche_subtype, subscription_status, subscription_expires_at, code_word, code_word_reward, code_word_mode, about, site_url, brief_product, brief_audience, brief_tone, brief_notes, instagram_username, zernio_account_id, tiktok_username, zernio_tiktok_account_id, facebook_page_name, zernio_facebook_account_id, posting_slots, gallery_autopilot, auto_approve";

type ProfileParts = {
  core: ProfilePart<{
    niche: string | null;
    niche_subtype: string | null;
    subscription_status: string;
    subscription_expires_at: string | null;
  }>;
  word: ProfilePart<PickRow<"code_word", string>>;
  reward: ProfilePart<PickRow<"code_word_reward", string>>;
  saved: ProfilePart<{
    code_word_mode?: string | null;
    about?: string | null;
    site_url?: string | null;
    brief_product?: string | null;
    brief_audience?: string | null;
    brief_tone?: string | null;
    brief_notes?: string[] | null;
  }>;
  insta: ProfilePart<{ instagram_username?: string | null; zernio_account_id?: string | null }>;
  tiktok: ProfilePart<{ tiktok_username?: string | null; zernio_tiktok_account_id?: string | null }>;
  facebook: ProfilePart<{ facebook_page_name?: string | null; zernio_facebook_account_id?: string | null }>;
  slots: ProfilePart<{ posting_slots?: unknown }>;
  autopilot: ProfilePart<{ gallery_autopilot?: boolean | null }>;
  approve: ProfilePart<{ auto_approve?: boolean | null }>;
};

const PROFILE_GROUP_COLUMNS: Record<keyof ProfileParts, string> = {
  core: "niche, niche_subtype, subscription_status, subscription_expires_at",
  word: "code_word",
  reward: "code_word_reward",
  saved: "code_word_mode, about, site_url, brief_product, brief_audience, brief_tone, brief_notes",
  insta: "instagram_username, zernio_account_id",
  tiktok: "tiktok_username, zernio_tiktok_account_id",
  facebook: "facebook_page_name, zernio_facebook_account_id",
  slots: "posting_slots",
  autopilot: "gallery_autopilot",
  approve: "auto_approve",
};

export async function loadProfileParts(
  db: Pick<SupabaseClient, "from">,
  userId: string,
): Promise<ProfileParts> {
  const all = await db.from("profiles").select(PROFILE_ALL_COLUMNS).eq("user_id", userId).maybeSingle();
  if (!all.error) {
    const row = (all.data ?? null) as Record<string, unknown> | null;
    const part = <T>(): ProfilePart<T> => ({ data: row as T | null, error: null });
    return {
      core: part(),
      word: part(),
      reward: part(),
      saved: part(),
      insta: part(),
      tiktok: part(),
      facebook: part(),
      slots: part(),
      autopilot: part(),
      approve: part(),
    };
  }
  const keys = Object.keys(PROFILE_GROUP_COLUMNS) as (keyof ProfileParts)[];
  const results = await Promise.all(
    keys.map((key) =>
      db.from("profiles").select(PROFILE_GROUP_COLUMNS[key]).eq("user_id", userId).maybeSingle(),
    ),
  );
  const out: Record<string, ProfilePart<unknown>> = {};
  keys.forEach((key, i) => {
    out[key] = { data: (results[i]!.data ?? null) as unknown, error: results[i]!.error };
  });
  return out as unknown as ProfileParts;
}

type BatchRow = {
  id: string;
  status: string;
  created_at: string;
  source_count: number;
  lang?: string | null;
  kind?: string | null;
  reel_style?: string | null;
  skipped_sources?: unknown;
};

async function queryCabinetBatches(
  db: Pick<SupabaseClient, "from">,
  userId: string,
): Promise<{ data: BatchRow[] | null; error: { code?: string; message?: string } | null; hasDetails: boolean }> {
  const full = await db
    .from("reel_batches")
    .select("id, status, created_at, source_count, lang, kind, reel_style, skipped_sources")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(BATCH_WINDOW);
  if (!full.error || !isMissingColumn(full.error)) {
    return { data: (full.data ?? null) as BatchRow[] | null, error: full.error, hasDetails: !full.error };
  }
  const withKind = await db
    .from("reel_batches")
    .select("id, status, created_at, source_count, lang, kind")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(BATCH_WINDOW);
  if (!withKind.error || !isMissingColumn(withKind.error)) {
    return { data: (withKind.data ?? null) as BatchRow[] | null, error: withKind.error, hasDetails: false };
  }
  const plain = await db
    .from("reel_batches")
    .select("id, status, created_at, source_count, lang")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(BATCH_WINDOW);
  return { data: (plain.data ?? null) as BatchRow[] | null, error: plain.error, hasDetails: false };
}

/** Последние партии человека (BATCH_WINDOW). Зависшие в «монтаже» закрываем только если такие партии есть. */
async function loadCabinetBatches(
  db: Pick<SupabaseClient, "from">,
  userId: string,
): Promise<{ data: BatchRow[] | null; error: { code?: string; message?: string } | null; hasDetails: boolean }> {
  const first = await queryCabinetBatches(db, userId);
  if (first.error || !first.data?.some((b) => b.status === "processing")) {
    return first;
  }
  // Зависшую в «монтаже» партию (воркер упал) помечаем сбоем: «Цех» не покажет её вечно (1.391).
  const failed = await import("./stale-batches.server").then((m) => m.failStaleBatches(userId));
  if (failed > 0) {
    return queryCabinetBatches(db, userId);
  }
  return first;
}

/**
 * Направление, тариф, последняя партия и ролики последней ГОТОВОЙ партии.
 * Готовые ролики берутся отдельно от последней партии: если человек уже загрузил
 * новую партию (она в очереди или упала), прошлые ролики не пропадают из кабинета.
 */
/** Кто читает: клиент Supabase (RLS из кабинета или сервисный из MCP) и id владельца. Все выборки ниже фильтруют по userId. */
export type UserScope = { supabase: SupabaseClient<Database>; userId: string };

export const getCabinetState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => cabinetStateFor(context));

/** Полное состояние кабинета: его же читает MCP-сервер (src/lib/mcp.server.ts), логика одна. */
export async function cabinetStateFor(
  context: UserScope,
  opts: { calendar?: CalendarQuery; allReels?: boolean } = {},
) {
    const db = context.supabase;
    // Профиль и партии не зависят друг от друга: читаем одновременно.
    const [parts, batchesResult, scheduledResult] = await Promise.all([
      loadProfileParts(db, context.userId),
      loadCabinetBatches(db, context.userId),
      // Медиаплан: все ролики со слотом по владельцу, дате выхода и статусу, независимо от даты создания.
      (async () => {
        try {
          return await loadScheduledOutputs(db as unknown as SupabaseClient, context.userId, opts.calendar ?? {});
        } catch (e) {
          return { data: null, error: { message: e instanceof Error ? e.message : "error" } };
        }
      })(),
    ]);
    if (scheduledResult.error) {
      console.error("cabinet calendar query failed", scheduledResult.error);
      if (opts.calendar) throw new Error("Не удалось загрузить медиаплан.");
    }
    const scheduledIds = scheduledResult.data ? new Set(scheduledResult.data.map((r) => r.id)) : null;
    const { data: profile, error: profileError } = parts.core;
    if (profileError) {
      console.error("cabinet profile failed", profileError);
      throw new Error("Не удалось загрузить профиль.");
    }
    const active = hasActiveSubscription(profile);
    // Автопубликация входит в ту же подписку 1 690 ₽, что и остальной платный доступ.
    const autopostActive = active;
    // Кодовое слово и бриф: до миграций 0008/0013 колонок нет, и кабинет не должен ломаться.
    const brief = parts.word.data;
    let codeWordReward = "";
    let rewardPersistable = true;
    const { data: rewardRow, error: rewardError } = parts.reward;
    if (rewardError && isMissingColumn(rewardError)) {
      rewardPersistable = false;
    } else if (rewardError) {
      console.error("cabinet code word reward failed", rewardError);
    } else {
      codeWordReward = rewardRow?.code_word_reward ?? "";
    }
    const saved = parts.saved.data;
    // Instagram через Zernio (0013): до миграции колонки нет — считаем, что не подключён.
    const insta = parts.insta.data;
    // TikTok в профиле (0027): до миграции колонок нет - считаем, что не подключён.
    const { data: tt, error: ttError } = parts.tiktok;
    const tiktokRow = ttError && isMissingColumn(ttError) ? null : tt;
    if (ttError && !isMissingColumn(ttError)) console.error("cabinet tiktok failed", ttError);
    // Страница Facebook (0031): до миграции колонок нет - считаем, что не подключена.
    const { data: fb, error: fbError } = parts.facebook;
    const facebookRow = fbError && isMissingColumn(fbError) ? null : fb;
    if (fbError && !isMissingColumn(fbError)) console.error("cabinet facebook failed", fbError);
    // Аккаунты соцсетей и доплаты, права и автопилот не зависят от роликов: считаем параллельно с ними.
    // Каждый промис ловит свои ошибки сам, поэтому «висячих» отказов нет.
    const accountsPromise = (async () => {
      // Доплата за аккаунт автопубликации (0039): что оплачено по каждой подключённой сети.
      let addons: PublishAccess = { enforced: false, accounts: {}, byAccount: {} };
      // Все аккаунты Instagram и TikTok (0046). До миграции - только основной из profiles.
      let socialAccounts: SocialAccountItem[] = [];
      let socialAccountsPersistable = false;
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { loadSocialAccounts } = await import("./social-accounts.server");
        const loadedAccounts = await loadSocialAccounts(supabaseAdmin as unknown as SupabaseClient, context.userId);
        socialAccounts = loadedAccounts.items;
        socialAccountsPersistable = loadedAccounts.persistable;
        const { loadPublishAccess } = await import("./account-addons.server");
        const loaded = await loadPublishAccess(
          supabaseAdmin,
          context.userId,
          {
            instagram: insta?.zernio_account_id ?? null,
            tiktok: tiktokRow?.zernio_tiktok_account_id ?? null,
            facebook: facebookRow?.zernio_facebook_account_id ?? null,
          },
          undefined,
          socialAccounts.map((acc) => acc.id),
        );
        addons = { enforced: loaded.enforced, accounts: loaded.accounts, byAccount: loaded.byAccount ?? {} };
      } catch (e) {
        console.error("cabinet addons failed", e instanceof Error ? e.message : "error");
      }
      return { addons, socialAccounts, socialAccountsPersistable };
    })();
    const featuresPromise = loadUserFeatures(db, context.userId);
    // Автопилот: условия открытия и библиотека подложек не зависят от слотов календаря.
    const autopilotColumn = !parts.autopilot.error;
    const unlockedPromise: Promise<boolean> = autopilotColumn
      ? (async () => {
          const { loadAutopilotUnlocked } = await import("./gallery-autopilot.server");
          return loadAutopilotUnlocked(db, context.userId);
        })()
      : Promise.resolve(false);
    const libraryPromise = autopilotColumn
      ? (async () => {
          const { loadAutopilotLibrary } = await import("./gallery-autopilot.server");
          // Подложки из раздела «Подложки» тоже идут в запас автопилота (копия в user_backings).
          const { syncOverlaysToAutopilot } = await import("./overlay-autopilot-sync.server");
          await syncOverlaysToAutopilot(context.userId);
          return loadAutopilotLibrary(db, context.userId);
        })()
      : null;
    // Ошибку библиотеки покажет await ниже; пока он не дошёл, отказ не должен стать необработанным.
    libraryPromise?.catch(() => undefined);
    unlockedPromise.catch(() => undefined);
    // Своё время слотов (0015): до миграции колонки нет — слоты по умолчанию, сохранять нельзя.
    const { data: slotRow, error: slotError } = parts.slots;
    const postingSlots = parsePostingSlots(slotError ? null : slotRow?.posting_slots);
    const batches = (batchesResult.data ?? null) as BatchRow[] | null;
    const batchError = batchesResult.error;
    if (batchError) {
      console.error("cabinet batches failed", batchError);
      throw new Error("Не удалось загрузить ролики.");
    }
    const kindByBatch = new Map(
      ((batches ?? []) as BatchRow[]).map((b) => [b.id, parseCalendarReelKind(b.kind)]),
    );
    // Служебные партии «Нарезки видео» (0042) нужны только календарю: в «Студии»,
    // очереди и демо-лимите их нет.
    const studioBatches = (batches ?? []).filter((b) => b.kind !== "cuts");
    const latest = studioBatches[0] ?? null;
    const ready = studioBatches.find((b) => b.status === "ready") ?? null;

    // Три независимых чтения запускаем сразу и забираем, когда понадобятся: они идут параллельно с роликами.
    // Вид роликов партии (0036): до миграции колонки нет - все простые.
    const stylesPromise = (async () => {
      const styleByBatch = new Map<string, ReelStyle>();
      if (!batches?.length) return styleByBatch;
      if (batchesResult.hasDetails) {
        for (const row of batches) {
          if (parseReelStyle(row.reel_style) === "scenario") styleByBatch.set(row.id, "scenario");
        }
        return styleByBatch;
      }
      const { data: styleRows, error: styleError } = await db
        .from("reel_batches")
        .select("id, reel_style")
        .in("id", batches.map((b) => b.id));
      if (!styleError) {
        for (const row of (styleRows ?? []) as { id: string; reel_style?: string | null }[]) {
          if (parseReelStyle(row.reel_style) === "scenario") styleByBatch.set(row.id, "scenario");
        }
      }
      return styleByBatch;
    })();
    // Сколько подложек уже ушло в демо: после трёх без подписки показываем оплату.
    const demoPromise = (async () => {
      if (active) return 0;
      const { data: counted, error: usedError } = await db
        .from("reel_batches")
        .select("source_count, status, kind")
        .eq("user_id", context.userId)
        .in("status", [...COUNTED_BATCH_STATUSES]);
      if (usedError) console.error("cabinet demo usage failed", usedError);
      return usedVideosFromBatches(counted);
    })();
    // Пропущенные битые видео в последней готовой сборке (0022). До миграции колонки нет - 0.
    const skippedPromise = (async () => {
      if (!ready) return 0;
      if (batchesResult.hasDetails) return parseSkippedSources(ready.skipped_sources);
      const { data: skippedRow, error: skippedError } = await db
        .from("reel_batches")
        .select("skipped_sources")
        .eq("id", ready.id)
        .maybeSingle();
      if (skippedError && !isMissingColumn(skippedError)) console.error("cabinet skipped sources failed", skippedError);
      return parseSkippedSources(skippedError ? null : skippedRow?.skipped_sources);
    })();
    stylesPromise.catch(() => undefined);
    demoPromise.catch(() => undefined);
    skippedPromise.catch(() => undefined);
    let outputs: CabinetOutput[] = [];
    let totalOutputs = 0;
    /** Сколько готовых роликов (без нарезки) у человека: после трёх бесплатному один раз предлагаем подписку. */
    let readyReels = 0;
    let calendar: CabinetCalendarItem[] = [];
    /** false — миграции 0017 ещё нет, свою подпись сохранить нельзя. */
    let calendarCaptionEditable = false;
    /** false - миграции 0061 нет: «Подтвердить» и автоподтверждение недоступны, всё как раньше. */
    let approvalPersistable = false;
    let calendarRewardEditable = rewardPersistable;
    const tone = saved?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
    const recentReady = (batches ?? []).filter((b) => b.status === "ready");
    // Окно последних сборок нужно только очереди. Медиаплан и «Мой контент» видят все готовые ролики.
    let readyBatches = recentReady;
    if ((batches ?? []).length >= BATCH_WINDOW) {
      const cols = batchesResult.hasDetails
        ? "id, status, created_at, source_count, lang, kind, reel_style, skipped_sources"
        : "id, status, created_at, source_count, lang, kind";
      const older = await loadAllReadyBatches<BatchRow>(db as unknown as SupabaseClient, context.userId, cols);
      if (older.error) {
        console.error("cabinet older batches failed", older.error);
        throw new Error("Не удалось загрузить ролики.");
      }
      const seen = new Set(recentReady.map((b) => b.id));
      const extra = (older.data ?? []).filter((b) => !seen.has(b.id));
      for (const b of extra) kindByBatch.set(b.id, parseCalendarReelKind(b.kind));
      readyBatches = [...recentReady, ...extra];
    }
    // Для слотов — от старых партий к новым, чтобы новые ролики дописывались в конец.
    const readyChrono = [...readyBatches].reverse();
    if (readyChrono.length) {
      const readyIds = readyChrono.map((b) => b.id);
      // caption — миграция 0017: до неё колонки нет, подпись считаем из хука и слова.
      type OutputRow = {
        id: string;
        batch_id: string;
        sequence: number;
        hook_text: string;
        object_path: string;
        publish_status: string;
        scheduled_for: string | null;
        zernio_post_id?: string | null;
        caption?: string | null;
        created_at?: string;
        approved_at?: string | null;
        poster_path?: string | null;
      };
      const outputCols = "id, batch_id, sequence, hook_text, object_path, publish_status, scheduled_for, zernio_post_id, caption, created_at";
      type AssetWordRow = { batch_id: string; code_word: string | null; code_word_reward?: string | null };
      // Слова и офферы партий не зависят от списка роликов: читаем их параллельно с ним.
      const assetsPromise = (async () => {
        let rewardMissing = false;
        let { data: firstAssets, error: assetError } = await readByChunks<AssetWordRow>(readyIds, (part, a, b) =>
          db
            .from("reel_batch_assets")
            .select("batch_id, code_word, code_word_reward")
            .in("batch_id", part)
            .order("created_at")
            .order("id")
            .range(a, b),
        );
        let rows: AssetWordRow[] | null = null;
        if (assetError && isMissingColumn(assetError)) {
          rewardMissing = true;
          const retry = await readByChunks<AssetWordRow>(readyIds, (part, a, b) =>
            db
              .from("reel_batch_assets")
              .select("batch_id, code_word")
              .in("batch_id", part)
              .order("created_at")
              .order("id")
              .range(a, b),
          );
          rows = retry.data;
          assetError = retry.error;
        } else {
          rows = firstAssets;
        }
        return { rows, assetError, rewardMissing };
      })();
      assetsPromise.catch(() => undefined);
      // Ролики, подтверждение (0061) и превью (0026) - одним запросом. Если какой-то колонки ещё нет,
      // откатываемся к прежнему чтению: ролики без них, подтверждение и превью - отдельно.
      let allRows: OutputRow[] | null = null;
      let mergedColumns = true;
      let { data: firstRows, error: allRowsError } = await readByChunks<OutputRow>(readyIds, (part, a, b) =>
        db
          .from("reel_batch_outputs")
          .select(`${outputCols}, approved_at, poster_path`)
          .in("batch_id", part)
          .order("id")
          .range(a, b) as never,
      );
      let captionColumn = true;
      if (allRowsError && isMissingColumn(allRowsError)) {
        mergedColumns = false;
        const plain = await readByChunks<OutputRow>(readyIds, (part, a, b) =>
          db.from("reel_batch_outputs").select(outputCols).in("batch_id", part).order("id").range(a, b) as never,
        );
        firstRows = plain.data as typeof firstRows;
        allRowsError = plain.error;
      }
      if (allRowsError && isMissingColumn(allRowsError)) {
        captionColumn = false;
        const retry = await readByChunks<OutputRow>(readyIds, (part, a, b) =>
          db
            .from("reel_batch_outputs")
            .select("id, batch_id, sequence, hook_text, object_path, publish_status, scheduled_for, zernio_post_id, created_at")
            .in("batch_id", part)
            .order("id")
            .range(a, b) as never,
        );
        allRows = retry.data as OutputRow[] | null;
        allRowsError = retry.error;
      } else {
        allRows = firstRows as OutputRow[] | null;
      }
      if (allRowsError) console.error("cabinet all outputs failed", allRowsError);
      // Подтверждение в «Цехе» (0061): до миграции колонки нет - все ролики считаются подтверждёнными.
      let approval: { persistable: boolean };
      if (mergedColumns && !allRowsError) {
        approval = { persistable: true };
      } else {
        const loaded = await loadOutputApproval(db, (allRows ?? []).map((r) => r.id));
        approval = { persistable: loaded.persistable };
        for (const r of allRows ?? []) r.approved_at = loaded.approvedAt.get(r.id) ?? null;
      }
      approvalPersistable = approval.persistable;
      const isApproved = (r: OutputRow) => !approval.persistable || Boolean(r.approved_at) || Boolean(r.scheduled_for);
      const cutsIds = new Set(
        (readyChrono as { id: string; kind?: string | null }[]).filter((b) => b.kind === "cuts").map((b) => b.id),
      );
      readyReels = (allRows ?? []).filter((r) => !cutsIds.has(r.batch_id)).length;
      calendarCaptionEditable = captionColumn && !allRowsError;
      const langByBatch = new Map((readyChrono as { id: string; lang?: string }[]).map((b) => [b.id, b.lang === "en" ? "en" : "ru"]));
      const assetsLoaded = await assetsPromise;
      const assetRows = assetsLoaded.rows;
      const assetError = assetsLoaded.assetError;
      if (assetsLoaded.rewardMissing) calendarRewardEditable = false;
      if (assetError) {
        console.error("cabinet assets failed", assetError);
        calendarRewardEditable = false;
      }
      const assetsByBatch = groupAssetsByBatch(assetRows ?? []);
      const wordForRow = (r: { batch_id: string; hook_text: string; sequence: number }) =>
        captionWord(r.hook_text, assetWordAt(assetsByBatch.get(r.batch_id), r.sequence));
      const rewardForRow = (r: { batch_id: string; sequence: number }) =>
        assetRewardAt(assetsByBatch.get(r.batch_id), r.sequence);
      const captionForRow = (r: { batch_id: string; hook_text: string; sequence: number; caption?: string | null }) =>
        displayReelCaption(
          r.hook_text,
          wordForRow(r),
          captionColumn ? r.caption : null,
          (langByBatch.get(r.batch_id) ?? "ru") as HookLang,
          tone,
          rewardForRow(r),
          reelCaptionFallback(kindByBatch.get(r.batch_id), r.hook_text),
        );
      const batchOrder = new Map(readyIds.map((id, i) => [id, i]));
      const withSlots = [...(allRows ?? [])].sort((a, b) => {
        const da = batchOrder.get(a.batch_id) ?? 0;
        const dbn = batchOrder.get(b.batch_id) ?? 0;
        return da - dbn || a.sequence - b.sequence;
      });
      // Кабинет только читает: слоты, перенос пропущенных и постановку в публикацию делает planCabinetCalendar
      // (в фоне после загрузки и после «Подтвердить») и воркер через autopilot-refill. См. cabinet-plan.server.ts.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const ready = readyBatches.find((b) => b.kind !== "cuts") ?? null;
      const studioRows = ready ? withSlots.filter((r) => r.batch_id === ready.id) : [];
      totalOutputs = studioRows.length;
      const visible = studioRows.slice(0, active ? undefined : DEMO_REELS);
      // «Цех» видит неподтверждённые, «Мой контент» - подтверждённые без слота («Ещё не в плане»).
      const pendingRows = approval.persistable
        ? withSlots.filter((r) => !isApproved(r) && !cutsIds.has(r.batch_id))
        : [];
      // Кандидаты в «Ещё не в плане»: ролики без файла (сборка оборвалась) отсеем по подписи ссылок ниже.
      const unplannedCandidates = approval.persistable
        ? withSlots
            .filter((r) => !r.scheduled_for && isApproved(r))
            .sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""))
        : [];
      const plannedRows = withSlots.filter(
        (r) => r.scheduled_for && (!opts.calendar || !scheduledIds || scheduledIds.has(r.id)),
      );
      const pendingShown = opts.allReels ? pendingRows : pendingRows.slice(-PENDING_MAX);
      const candidateRows = [...plannedRows, ...unplannedCandidates, ...pendingShown];
      const signPaths = [...new Set([...visible, ...candidateRows].map((r) => r.object_path))];
      const bucket = supabaseAdmin.storage.from(READY_BUCKET);
      const styleByBatch = await stylesPromise;
      for (const b of readyBatches) {
        if (parseReelStyle(b.reel_style) === "scenario") styleByBatch.set(b.id, "scenario");
      }
      // Подпись ссылок, превью, статусы публикаций и параметры видео не зависят друг от друга: один параллельный заход.
      const candidateIds = [...new Set([...visible, ...candidateRows].map((r) => r.id))];
      // Подпись ссылок, превью, статусы публикаций и параметры видео не зависят друг от друга: один параллельный заход.
      const [view, download, posterUrl, coverUrl, publicationsByOutput, videoOptionsById] = await Promise.all([
        signPaths.length ? bucket.createSignedUrls(signPaths, SIGNED_URL_TTL) : Promise.resolve({ data: [], error: null }),
        // Ссылки «Скачать» (Content-Disposition: attachment) — и для «Готовых роликов», и для дня в «Календаре».
        signPaths.length
          ? bucket.createSignedUrls(signPaths, SIGNED_URL_TTL, { download: true })
          : Promise.resolve({ data: [], error: null }),
        // Превью (0026): маленькие JPEG первого кадра, одним запросом на подпись.
        // До миграции колонки нет - превью просто пустые, карточки грузят видео как раньше.
        (async () => {
          const posters = new Map<string, string>();
          if (!candidateIds.length) return posters;
          let posterRows: { id: string; poster_path?: string | null }[] = [];
          if (mergedColumns && !allRowsError) {
            const wanted = new Set(candidateIds);
            posterRows = (allRows ?? []).filter((r) => wanted.has(r.id));
          } else {
            const { data, error: posterError } = await db
              .from("reel_batch_outputs")
              .select("id, poster_path")
              .in("id", candidateIds);
            if (posterError && !isMissingColumn(posterError)) console.error("cabinet posters failed", posterError);
            posterRows = (data ?? []) as typeof posterRows;
          }
          const posterPaths = posterRows.filter((r) => r.poster_path).map((r) => [r.id, r.poster_path!] as const);
          if (posterPaths.length) {
            const signedPosters = await supabaseAdmin.storage
              .from(POSTER_BUCKET)
              .createSignedUrls([...new Set(posterPaths.map(([, p]) => p))], SIGNED_URL_TTL);
            if (signedPosters.error) console.error("cabinet poster sign failed", signedPosters.error);
            const byPath = new Map((signedPosters.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
            for (const [id, path] of posterPaths) {
              const url = byPath.get(path);
              if (url) posters.set(id, url);
            }
          }
          return posters;
        })(),
        // Пользовательские обложки постов (0102): подписанные ссылки из бакета reel-covers.
        (async () => {
          const covers = new Map<string, string>();
          if (!candidateIds.length) return covers;
          const { COVER_BUCKET } = await import("./reel-cover");
          const { data: coverRows, error: coverError } = await readByChunks<{ id: string; cover_path?: string | null }>(
            candidateIds,
            (part, a, b) =>
              db.from("reel_batch_outputs").select("id, cover_path").in("id", part).order("id").range(a, b) as never,
          );
          if (coverError) {
            if (!isMissingColumn(coverError)) console.error("cabinet covers failed", coverError);
            return covers;
          }
          const coverPaths = ((coverRows ?? []) as { id: string; cover_path?: string | null }[])
            .filter((r) => r.cover_path)
            .map((r) => [r.id, r.cover_path!] as const);
          if (coverPaths.length) {
            const signedCovers = await supabaseAdmin.storage
              .from(COVER_BUCKET)
              .createSignedUrls([...new Set(coverPaths.map(([, p]) => p))], SIGNED_URL_TTL);
            if (signedCovers.error) console.error("cabinet cover sign failed", signedCovers.error);
            const byPath = new Map((signedCovers.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
            for (const [id, path] of coverPaths) {
              const url = byPath.get(path);
              if (url) covers.set(id, url);
            }
          }
          return covers;
        })(),
        // Статусы публикаций читаем из базы. Сверка с внешним сервисом вынесена в syncCabinetPublications (в фоне).
        (async () => {
          const { loadPublications } = await import("./publish-status.server");
          const loaded = await Promise.all(chunks(candidateIds).map((part) => loadPublications(db, part)));
          return new Map(loaded.flatMap((l) => [...l.byOutput]));
        })(),
        (async () => {
          let byId = new Map<string, VideoOptions | null>();
          if (!candidateRows.length) return byId;
          try {
            const { loadVideoOptions } = await import("./video-options.server");
            const loaded = await Promise.all(
              chunks(candidateRows).map((part) =>
                loadVideoOptions(
                  supabaseAdmin as unknown as SupabaseClient,
                  part.map((r) => ({ id: r.id, batch_id: r.batch_id, sequence: r.sequence })),
                ),
              ),
            );
            byId = new Map(loaded.flatMap((m) => [...m]));
          } catch (err) {
            console.error("cabinet video options failed", err instanceof Error ? err.message : "error");
          }
          return byId;
        })(),
      ]);
      if (view.error) console.error("cabinet sign failed", view.error);
      const viewUrl = new Map((view.data ?? []).map((s) => [s.path, s.signedUrl]));
      if (download.error) console.error("cabinet sign failed", download.error);
      const downloadUrl = new Map((download.data ?? []).map((s) => [s.path, s.signedUrl]));
      // Ролик без файла в хранилище в «Ещё не в плане» не показываем (раньше это проверял отдельный запрос).
      // Если подпись целиком не удалась, ничего не отсеиваем.
      const unplannedRows = unplannedCandidates
        .filter((r) => view.error || Boolean(viewUrl.get(r.object_path)))
        .slice(0, opts.allReels ? undefined : UNPLANNED_MAX);
      const calendarRows = [...plannedRows, ...unplannedRows, ...pendingShown];

      const [{ signContentDownloadUrl }, { signContentPosterUrl }] = await Promise.all([
        import("./content-download.server"),
        import("./content-poster.server"),
      ]);
      const sameOriginReelDownload = (r: { id: string; object_path: string }) =>
        r.object_path ? signContentDownloadUrl({ kind: "reel", id: r.id, userId: context.userId }) : (downloadUrl.get(r.object_path) ?? viewUrl.get(r.object_path) ?? "");
      const sameOriginReelPoster = (r: { id: string; object_path: string }) =>
        posterUrl.get(r.id) || (r.object_path ? signContentPosterUrl({ kind: "reel", id: r.id, userId: context.userId }) : "");
      if (visible.length) {
        outputs = visible.map((r) => {
          const row = r as typeof r & { caption?: string | null };
          return {
            id: r.id,
            sequence: r.sequence,
            hook: hookForVideo(r.hook_text, HOOK_SCENARIO_MAX),
            caption: captionForRow(row),
            url: viewUrl.get(r.object_path) ?? "",
            downloadUrl: sameOriginReelDownload(r),
            publishStatus: r.publish_status,
            scheduledFor: r.scheduled_for,
            kind: kindByBatch.get(r.batch_id) ?? "regular",
            ...(styleByBatch.get(r.batch_id) ? { style: styleByBatch.get(r.batch_id)! } : {}),
            posterUrl: sameOriginReelPoster(r),
            ...(coverUrl.get(r.id) ? { coverUrl: coverUrl.get(r.id)! } : {}),
            publications: publicationsByOutput.get(r.id) ?? [],
            ...(r.created_at ? { createdAt: r.created_at } : {}),
          };
        });
      }
      calendar = calendarRows.map((r) => {
        const row = r as typeof r & { caption?: string | null };
        const own = videoOptionsById.get(r.id);
        return {
          id: r.id,
          batchId: r.batch_id,
          hook: hookForVideo(r.hook_text, HOOK_SCENARIO_MAX),
          caption: captionForRow(row),
          codeWord: wordForRow(r),
          reward: rewardForRow(r),
          lang: (langByBatch.get(r.batch_id) ?? "ru") as HookLang,
          kind: kindByBatch.get(r.batch_id) ?? "regular",
          ...(styleByBatch.get(r.batch_id) ? { style: styleByBatch.get(r.batch_id)! } : {}),
          scheduledFor: r.scheduled_for ?? "",
          publishStatus: r.publish_status,
          url: viewUrl.get(r.object_path) ?? "",
          downloadUrl: sameOriginReelDownload(r),
          posterUrl: sameOriginReelPoster(r),
          ...(coverUrl.get(r.id) ? { coverUrl: coverUrl.get(r.id)! } : {}),
          publications: publicationsByOutput.get(r.id) ?? [],
          ...(r.created_at ? { createdAt: r.created_at } : {}),
          ...(own ? { videoOptions: own } : {}),
          ...(approval.persistable ? { approved: isApproved(r) } : {}),
          ...(isReadyUploadPath(r.object_path) ? { readyUpload: true } : {}),
          ...publicationFields(
            (publicationsByOutput.get(r.id) ?? []).map((p) => ({ ...p, taskId: p.zernioPostId ?? null })),
            r.publish_status,
            r.zernio_post_id,
          ),
        };
      });
    }
    const toBatch = (b: BatchRow): CabinetBatch => ({
      id: b.id,
      status: b.status,
      createdAt: b.created_at,
      sourceCount: b.source_count,
      kind: parseCalendarReelKind(b.kind),
    });
    let galleryAutopilot = false;
    let galleryAutopilotPersistable = false;
    /** Условия открытия автопилота выполнены (распаковка, первые ролики, этап оплаты). */
    let autopilotUnlocked = false;
    let autopilotPending = false;
    let tomorrowReady = 0;
    let tomorrowNeeded = 0;
    let autopilotShortage = 0;
    let autopilotBackingsCount: number | undefined;
    /** Подложек для автопилота нет, но есть подложки из воронки: они уже собраны, автопилоту нужны новые. */
    let autopilotFunnelOnly = false;
    const { data: autopilotRow, error: autopilotError } = parts.autopilot;
    if (autopilotError && !isMissingColumn(autopilotError)) {
      console.error("cabinet gallery autopilot failed", autopilotError);
    } else if (!autopilotError) {
      galleryAutopilotPersistable = true;
      const { loadTomorrowBuffer } = await import("./gallery-autopilot.server");
      autopilotUnlocked = await unlockedPromise;
      galleryAutopilot = autopilotRow?.gallery_autopilot === true && autopilotUnlocked;
      // Буфер на завтра считаем после назначения слотов (он смотрит на scheduled_for), библиотека уже готова.
      const [buffer, { library, usable, funnelCount }] = await Promise.all([
        loadTomorrowBuffer(db, context.userId, postingSlots),
        libraryPromise!,
      ]);
      tomorrowReady = buffer.tomorrowReady;
      tomorrowNeeded = buffer.slotsPerDay;
      autopilotBackingsCount = library.length;
      autopilotShortage = galleryAutopilot && library.length === 0 ? 1 : 0;
      autopilotFunnelOnly = library.length === 0 && funnelCount > 0;
      if (galleryAutopilot) {
        autopilotPending = buffer.assemble > 0 && usable.length > 0;
      }
    }

    // «Автоподтверждение» в «Цехе» (0061). До миграции колонки нет - переключатель не показываем.
    let autoApprove = false;
    if (approvalPersistable || !readyChrono.length) {
      const { data: approveRow, error: approveError } = parts.approve;
      if (approveError) {
        approvalPersistable = false;
        if (!isMissingColumn(approveError)) console.error("cabinet auto approve failed", approveError);
      } else {
        approvalPersistable = true;
        autoApprove = (approveRow as { auto_approve?: boolean } | null)?.auto_approve === true;
      }
    }
    const readySkipped = await skippedPromise;
    const usedDemoVideos = await demoPromise;
    const remainingDemo = active ? 0 : remainingDemoVideos(usedDemoVideos);
    const accountsLoaded = await accountsPromise;
    const { addons, socialAccounts, socialAccountsPersistable } = accountsLoaded;
    const [userFeatures, subscriptionTier] = await Promise.all([
      featuresPromise,
      loadActiveSubscriptionTier(context.userId, active),
    ]);

    const queue: CabinetQueue = { queued: 0, processing: 0, ready: 0, failed: 0 };
    for (const b of studioBatches) {
      if (b.status in queue) queue[b.status as keyof CabinetQueue] += 1;
    }
    // Старые партии сверху вниз: первая в очереди будет взята воркером раньше.
    const activeBatches = studioBatches
      .filter((b) => b.status === "queued" || b.status === "processing")
      .reverse()
      .map(toBatch);
    return {
      niche: normalizeNicheId(profile?.niche),
      nicheSubtype: cleanSubtype(normalizeNicheId(profile?.niche), profile?.niche_subtype),
      codeWord: brief?.code_word ?? null,
      codeWordMode: parseCodeWordMode(saved?.code_word_mode),
      codeWordReward,
      /** false — миграции 0018 ещё нет, оффер не сохранить. */
      calendarRewardEditable,
      instagram: insta?.zernio_account_id ? { username: insta.instagram_username ?? "" } : null,
      tiktok: tiktokRow?.zernio_tiktok_account_id ? { username: tiktokRow.tiktok_username ?? "" } : null,
      facebook: facebookRow?.zernio_facebook_account_id ? { pageName: facebookRow.facebook_page_name ?? "" } : null,
      /** Все аккаунты Instagram и TikTok (0046): основной отмечен primary. */
      socialAccounts,
      /** false - миграции 0046 ещё нет: «Подключить ещё» не показываем. */
      socialAccountsPersistable,
      autopostActive,
      /** Доплата за аккаунт автопубликации: включена ли и что оплачено по сетям. */
      addons,
      /** Конец оплаченного периода (profiles.subscription_expires_at) - только при активной подписке. */
      subscriptionExpiresAt: active ? (profile?.subscription_expires_at ?? null) : null,
      subscriptionAutoRenewCancelled: isSubscriptionAutoRenewCancelled(profile),
      subscriptionTier,
      calendar,
      /** Сколько всего роликов стоит в медиаплане (без потолка по числу сборок). */
      calendarTotal: calendar.filter((r) => r.scheduledFor).length,
      /** Три времени публикации по Москве (свои или по умолчанию). */
      postingSlots,
      /** false — миграции 0015 ещё нет, своё время сохранить нельзя. */
      postingSlotsEditable: !slotError,
      /** false — миграции 0017 ещё нет, свою подпись сохранить нельзя. */
      calendarCaptionEditable,
      approvalPersistable,
      autoApprove,
      /** Бриф из онбординга (миграция 0013): уходит в генерацию хуков. */
      brief: {
        about: saved?.about ?? "",
        site: saved?.site_url ?? "",
        product: saved?.brief_product ?? "",
        audience: saved?.brief_audience ?? "",
        tone: saved?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const),
        notes: saved?.brief_notes ?? [],
      },
      plan: active ? ("active" as const) : ("demo" as const),
      /** Флаги доступа (0028): охватные ролики и функции владельца. Без строки - всё закрыто. */
      features: userFeatures,
      galleryAutopilot,
      galleryAutopilotPersistable,
      autopilotUnlocked,
      autopilotPending,
      tomorrowReady,
      tomorrowNeeded,
      autopilotShortage,
      autopilotBackingsCount,
      autopilotFunnelOnly,
      /** Самая свежая партия (любой статус). */
      batch: latest ? toBatch(latest) : null,
      /** Последняя готовая партия, чьи ролики лежат в outputs. */
      readyBatch: ready ? { ...toBatch(ready), skippedSources: readySkipped } : null,
      outputs,
      totalOutputs,
      readyReels,
      paymentRequired: needsPayment({ active, usedVideos: usedDemoVideos }),
      usedDemoVideos,
      remainingDemoVideos: remainingDemo,
      queue,
      /** Партии в очереди и в монтаже, от старой к новой. */
      activeBatches,
      /** Статусы последних партий: полоса сборки отличает «готово» от сбоя, когда партия уходит из работы. */
      batchStatuses: Object.fromEntries(studioBatches.map((b) => [b.id, b.status])) as Record<string, string>,
    };
}

/**
 * Лёгкое состояние для первого показа «Цеха»: профиль, тариф, партии и счётчики - без календаря, подписи ссылок,
 * соцсетей, доплат и автопилота. Кабинет показывает «Цех» по нему, а полное getCabinetState догружает следом.
 * Поля и их смысл - те же, что в getCabinetState (одни и те же функции разбора).
 */
export const getWorkshopState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => workshopStateFor(context));

/** Лёгкое состояние «Цеха»: его же читает MCP-сервер. */
export async function workshopStateFor(context: UserScope) {
    const db = context.supabase;
    const [parts, batchesResult, features] = await Promise.all([
      loadProfileParts(db, context.userId),
      loadCabinetBatches(db, context.userId),
      loadUserFeatures(db, context.userId),
    ]);
    const { data: profile, error: profileError } = parts.core;
    if (profileError) {
      console.error("workshop profile failed", profileError);
      throw new Error("Не удалось загрузить профиль.");
    }
    if (batchesResult.error) {
      console.error("workshop batches failed", batchesResult.error);
      throw new Error("Не удалось загрузить ролики.");
    }
    const active = hasActiveSubscription(profile);
    const batches = batchesResult.data ?? [];
    const studioBatches = batches.filter((b) => b.kind !== "cuts");
    const latest = studioBatches[0] ?? null;
    const ready = studioBatches.find((b) => b.status === "ready") ?? null;
    const regularReadyIds = studioBatches
      .filter((b) => b.status === "ready" && parseCalendarReelKind(b.kind) === "regular")
      .map((b) => b.id);
    const [usedDemoVideos, readySkipped, workshopWaiting, subscriptionTier] = await Promise.all([
      (async () => {
        if (active) return 0;
        const { data: counted, error } = await db
          .from("reel_batches")
          .select("source_count, status, kind")
          .eq("user_id", context.userId)
          .in("status", [...COUNTED_BATCH_STATUSES]);
        if (error) console.error("workshop demo usage failed", error);
        return usedVideosFromBatches(counted);
      })(),
      (async () => {
        if (!ready) return 0;
        if (batchesResult.hasDetails) return parseSkippedSources(ready.skipped_sources);
        const { data, error } = await db.from("reel_batches").select("skipped_sources").eq("id", ready.id).maybeSingle();
        if (error && !isMissingColumn(error)) console.error("workshop skipped sources failed", error);
        return parseSkippedSources(error ? null : data?.skipped_sources);
      })(),
      // Сколько роликов ждут проверки в «Цехе» (метка на карточке продукта). До 0061 - 0.
      (async () => {
        if (!regularReadyIds.length) return 0;
        const { count, error } = await db
          .from("reel_batch_outputs")
          .select("id", { count: "exact", head: true })
          .in("batch_id", regularReadyIds)
          .is("approved_at", null)
          .is("scheduled_for", null);
        if (error) {
          if (!isMissingColumn(error)) console.error("workshop waiting failed", error);
          return 0;
        }
        return Math.min(count ?? 0, PENDING_MAX);
      })(),
      loadActiveSubscriptionTier(context.userId, active),
    ]);
    const { data: rewardRow, error: rewardError } = parts.reward;
    const saved = parts.saved.data;
    const { data: slotRow, error: slotError } = parts.slots;
    const { data: approveRow, error: approveError } = parts.approve;
    const toBatch = (b: BatchRow): CabinetBatch => ({
      id: b.id,
      status: b.status,
      createdAt: b.created_at,
      sourceCount: b.source_count,
      kind: parseCalendarReelKind(b.kind),
    });
    const queue: CabinetQueue = { queued: 0, processing: 0, ready: 0, failed: 0 };
    for (const b of studioBatches) {
      if (b.status in queue) queue[b.status as keyof CabinetQueue] += 1;
    }
    return {
      niche: normalizeNicheId(profile?.niche),
      nicheSubtype: cleanSubtype(normalizeNicheId(profile?.niche), profile?.niche_subtype),
      codeWord: parts.word.data?.code_word ?? null,
      codeWordMode: parseCodeWordMode(saved?.code_word_mode),
      codeWordReward: rewardError ? "" : (rewardRow?.code_word_reward ?? ""),
      autopostActive: active,
      subscriptionExpiresAt: active ? (profile?.subscription_expires_at ?? null) : null,
      subscriptionAutoRenewCancelled: isSubscriptionAutoRenewCancelled(profile),
      subscriptionTier,
      postingSlots: parsePostingSlots(slotError ? null : slotRow?.posting_slots),
      postingSlotsEditable: !slotError,
      approvalPersistable: !approveError,
      autoApprove: !approveError && (approveRow as { auto_approve?: boolean } | null)?.auto_approve === true,
      brief: {
        about: saved?.about ?? "",
        site: saved?.site_url ?? "",
        product: saved?.brief_product ?? "",
        audience: saved?.brief_audience ?? "",
        tone: saved?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const),
        notes: saved?.brief_notes ?? [],
      },
      plan: active ? ("active" as const) : ("demo" as const),
      features,
      batch: latest ? toBatch(latest) : null,
      readyBatch: ready ? { ...toBatch(ready), skippedSources: readySkipped } : null,
      /** Есть готовые партии (и «Нарезка» тоже): календарь не пустой. Для выбора стартового экрана. */
      hasReady: batches.some((b) => b.status === "ready"),
      workshopWaiting,
      paymentRequired: needsPayment({ active, usedVideos: usedDemoVideos }),
      usedDemoVideos,
      remainingDemoVideos: active ? 0 : remainingDemoVideos(usedDemoVideos),
      queue,
      activeBatches: studioBatches
        .filter((b) => b.status === "queued" || b.status === "processing")
        .reverse()
        .map(toBatch),
      batchStatuses: Object.fromEntries(studioBatches.map((b) => [b.id, b.status])) as Record<string, string>,
    };
}

export type WorkshopState = Awaited<ReturnType<typeof getWorkshopState>>;

const lastCalendarPlan = new Map<string, number>();
/** Расстановка календаря из кабинета - не чаще раза в 20 с на человека; после «Подтвердить» (force) - раз в 2 с. */
export const CALENDAR_PLAN_MIN_MS = 20_000;
export const CALENDAR_PLAN_FORCE_MIN_MS = 2_000;

/**
 * Слоты, перенос пропущенных и постановка в публикацию (раньше - внутри каждого getCabinetState).
 * Кабинет зовёт её в фоне после загрузки и после «Подтвердить»; changed - перечитать состояние.
 */
export const planCabinetCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ force: z.boolean().default(false) }).default({ force: false }).parse(d ?? {}))
  .handler(async ({ data, context }): Promise<{ ran: boolean; changed: boolean }> => {
    const minMs = data.force ? CALENDAR_PLAN_FORCE_MIN_MS : CALENDAR_PLAN_MIN_MS;
    if (!claimPublicationSync(lastCalendarPlan, context.userId, Date.now(), minMs)) return { ran: false, changed: false };
    try {
      const { planUserCalendar } = await import("./cabinet-plan.server");
      const res = await planUserCalendar({
        db: context.supabase as unknown as SupabaseClient,
        userId: context.userId,
        forceSlotted: data.force,
      });
      return { ran: true, changed: res.changed };
    } catch (e) {
      console.error("cabinet calendar plan failed", e instanceof Error ? e.message : "error");
      return { ran: true, changed: false };
    }
  });

const lastPublicationSync = new Map<string, number>();

/**
 * Сверка статусов публикаций с внешним сервисом. Раньше она шла внутри getCabinetState и тормозила каждую загрузку
 * кабинета (по запросу на каждый запланированный пост). Теперь браузер просит её сам, в фоне и не чаще раза
 * в минуту; если статус поменялся, кабинет перечитывает состояние.
 */
export const syncCabinetPublications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ran: boolean; changed: boolean }> => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ran: false, changed: false };
    if (!claimPublicationSync(lastPublicationSync, context.userId, Date.now())) return { ran: false, changed: false };
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { syncUserPendingPublications } = await import("./publish-status.server");
      const changed = await syncUserPendingPublications({
        db: context.supabase as unknown as SupabaseClient,
        admin: supabaseAdmin as unknown as SupabaseClient,
        key,
      });
      return { ran: true, changed };
    } catch (e) {
      console.error("cabinet publication sync failed", e instanceof Error ? e.message : "error");
      return { ran: true, changed: false };
    }
  });

/** Медиаплан по аккаунту, диапазону дат выхода и статусу: полный счётчик и страница. */
export const getCalendarPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        account: z.string().min(1).max(120).optional(),
        publishStatus: z.array(z.enum(CALENDAR_STATUSES)).min(1).max(5).optional(),
        limit: z.number().int().min(1).max(1000).optional(),
        offset: z.number().int().min(0).max(100000).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const state = await cabinetStateFor(context, { calendar: data });
    const names = new Map(state.socialAccounts.map((a) => [a.id, a.username]));
    const entries = state.calendar
      .filter((r) => r.scheduledFor)
      .map((r) => ({
        ...r,
        networks: (r.publications ?? []).map((p) => ({
          platform: p.platform,
          status: p.status,
          accountId: p.accountId ?? null,
          username: p.accountId ? (names.get(p.accountId) ?? null) : (state.instagram?.username ?? null),
          postUrl: p.postUrl ?? null,
          taskId: p.zernioPostId ?? null,
        })),
      }));
    return calendarPage(entries, data);
  });

/**
 * Лёгкий опрос статусов последних партий: одна выборка вместо полного getCabinetState.
 * Кабинет зовёт его, пока есть партии в работе, и перечитывает всё состояние, только если статусы изменились.
 */
export const getBatchStatuses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => batchStatusesFor(context));

/** Статусы последних партий: их же читает MCP-сервер. */
export async function batchStatusesFor(context: UserScope): Promise<{ ok: boolean; statuses: Record<string, string> }> {
    const db = context.supabase;
    let { data, error } = await db
      .from("reel_batches")
      .select("id, status, kind")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(BATCH_WINDOW);
    if (error && isMissingColumn(error)) {
      const retry = await db
        .from("reel_batches")
        .select("id, status")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(BATCH_WINDOW);
      data = retry.data as typeof data;
      error = retry.error;
    }
    if (error) {
      console.error("cabinet batch statuses failed", error);
      return { ok: false, statuses: {} };
    }
    const statuses: Record<string, string> = {};
    // Как в getCabinetState: служебные партии «Нарезки видео» в «Студию» и очередь не входят.
    for (const b of (data ?? []) as { id: string; status: string; kind?: string | null }[]) {
      if (b.kind !== "cuts") statuses[b.id] = b.status;
    }
    return { ok: true, statuses };
}

/** Публикация через Zernio: сразу или по уже записанным слотам календаря. Только с активной подпиской 1 690 ₽ и своими подключёнными аккаунтами. */
const publishOutputsSchema = z
      .object({
        batchId: z.string().uuid(),
        outputIds: z.array(z.string().uuid()).min(1).max(500),
        mode: z.enum(["now", "schedule"]),
        periodDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
        platforms: z.array(z.enum(["instagram", "tiktok", "facebook"])).min(1).max(3).optional(),
        /** Конкретные аккаунты (0046): при передаче публикуем строго в них, без фолбэка на дефолтные. */
        accountIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(200).optional(),
        /** Трек из каталога Instagram: уходит только в запись instagram, видео не меняется. */
        music: z
          .object({ audioId: z.string().regex(AUDIO_ID_RE), keepVideoSound: z.boolean().default(true) })
          .optional(),
        /** Режим выхода для этой публикации («Reels», «Основная лента», «Пробный»); без него - выбор самого ролика, иначе значение аккаунта. */
        reels: z.object({ mode: z.enum(VIDEO_MODES), graduation: z.enum(TRIAL_GRADUATIONS) }).optional(),
      });
export type PublishOutputsInput = z.infer<typeof publishOutputsSchema>;

export const publishOutputs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => publishOutputsSchema.parse(d))
  .handler(async ({ data, context }) => publishOutputsFor(data, context));

/** Та же публикация для MCP import_reel: вызывающий сам проверяет, что ролик принадлежит context.userId. */
export async function publishOutputsFor(data: PublishOutputsInput, context: UserScope) {
    const db = context.supabase;
    const { data: sub } = await db
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!hasActiveSubscription(sub ?? null))
      return { ok: false as const, error: "Публикация доступна по подписке." };
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false as const, error: "Публикация ещё не настроена." };

    type PublishRow = {
      id: string;
      sequence: number;
      hook_text: string;
      object_path: string;
      publish_status: string;
      scheduled_for: string | null;
      caption?: string | null;
    };
    let rows: PublishRow[] | null = null;
    let { data: firstPublish, error } = await db
      .from("reel_batch_outputs")
      .select("id, sequence, hook_text, object_path, publish_status, scheduled_for, caption")
      .eq("batch_id", data.batchId)
      .in("id", data.outputIds)
      .order("sequence");
    let publishCaptionColumn = true;
    if (error && isMissingColumn(error)) {
      publishCaptionColumn = false;
      const retry = await db
        .from("reel_batch_outputs")
        .select("id, sequence, hook_text, object_path, publish_status, scheduled_for")
        .eq("batch_id", data.batchId)
        .in("id", data.outputIds)
        .order("sequence");
      rows = retry.data;
      error = retry.error;
    } else {
      rows = firstPublish;
    }
    if (error || !rows?.length) return { ok: false as const, error: "Ролики не найдены." };
    const { data: batchInfo } = await db.from("reel_batches").select("lang, kind").eq("id", data.batchId).maybeSingle();
    type PublishAssetRow = { code_word: string | null; code_word_reward?: string | null };
    let assetWords: PublishAssetRow[] | null = null;
    let { data: firstAssetWords, error: assetWordsError } = await db
      .from("reel_batch_assets")
      .select("code_word, code_word_reward")
      .eq("batch_id", data.batchId)
      .order("created_at")
      .order("id");
    if (assetWordsError && isMissingColumn(assetWordsError)) {
      const retry = await db
        .from("reel_batch_assets")
        .select("code_word")
        .eq("batch_id", data.batchId)
        .order("created_at")
        .order("id");
      assetWords = retry.data;
      assetWordsError = retry.error;
    } else {
      assetWords = firstAssetWords;
    }
    if (assetWordsError) console.error("publish assets failed", assetWordsError);
    const { data: brief } = await db
      .from("profiles")
      .select("code_word, brief_tone")
      .eq("user_id", context.userId)
      .maybeSingle();
    const publishLang: HookLang = batchInfo?.lang === "en" ? "en" : "ru";
    const publishTone = brief?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
    const wordFor = (row: (typeof rows)[number]) =>
      captionWord(row.hook_text, assetWords?.[(row.sequence ?? 1) - 1]?.code_word);
    const rewardFor = (row: (typeof rows)[number]) =>
      assetRewardAt(assetWords, row.sequence ?? 1);
    const { createVideoPost, deleteVideoPost } = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadPublications, upsertPublications, updateOutputPublishStatus, failedPublicationsForAccounts } = await import("./publish-status.server");
    // Только аккаунты из профиля пользователя (0046: несколько аккаунтов сети): общий аккаунт Zernio не используем.
    const { loadOwnPublishAccounts } = await import("./social-accounts.server");
    const adminDb = supabaseAdmin as unknown as SupabaseClient;
    const own = (await loadOwnPublishAccounts(adminDb, context.userId)).accounts;
    const primaryOf = (network: PublishNetwork) =>
      own.find((acc) => acc.platform === network && acc.primary)?.id ?? null;
    const ids: Partial<Record<PublishNetwork, string | null>> = {
      instagram: primaryOf("instagram"),
      tiktok: primaryOf("tiktok"),
      facebook: primaryOf("facebook"),
    };
    // Доплата за аккаунт (0039): без неё в аккаунт не публикуем. Пока доплата не включена - как раньше.
    const { loadPublishAccess } = await import("./account-addons.server");
    const access = await loadPublishAccess(supabaseAdmin, context.userId, ids, undefined, own.map((acc) => acc.id));
    if (data.accountIds !== undefined && data.accountIds.length === 0) {
      return { ok: false as const, error: "Выбери хотя бы один аккаунт для публикации." };
    }
    const requestedPlatforms: PublishNetwork[] =
      data.platforms ?? PUBLISH_NETWORKS.filter((network) => own.some((acc) => acc.platform === network));
    const picked = pickPublishAccounts({ own, accountIds: data.accountIds, platforms: requestedPlatforms });
    const allowedAccounts = picked.filter((acc) => accountCovered(access, acc.id));
    if (!allowedAccounts.length) {
      if (picked.length) return { ok: false as const, error: ADDON_REQUIRED_ERROR };
      if (data.accountIds !== undefined) {
        return {
          ok: false as const,
          error: "Выбранные аккаунты не найдены или отключены. Обнови страницу и выбери аккаунт заново.",
        };
      }
      return { ok: false as const, error: "Подключи Instagram, TikTok или Facebook в «Профиле», чтобы публиковать." };
    }
    const allowFacebookFallback = Boolean(
      data.accountIds !== undefined &&
        requestedPlatforms.includes("facebook") &&
        !own.some((acc) => acc.platform === "facebook" && data.accountIds!.includes(acc.id)),
    );
    const verifiedTargets = verifyPublishTargets({
      requestedAccountIds: data.accountIds,
      resolvedAccounts: allowedAccounts,
      allowFacebookFallback,
    });
    if (!verifiedTargets.ok) {
      console.error("publishReels target verification failed", {
        error: verifiedTargets.error,
        expectedIds: verifiedTargets.expectedIds,
        actualIds: verifiedTargets.actualIds,
      });
      return {
        ok: false as const,
        error:
          verifiedTargets.error === "empty_accounts"
            ? "Выбери хотя бы один аккаунт для публикации."
            : "Список выбранных аккаунтов не совпадает с получателями. Отправка отменена.",
      };
    }
    const requested = [...new Set(allowedAccounts.map((acc) => acc.platform))];
    const firstInstagram =
      allowedAccounts.find((acc) => acc.platform === "instagram" && acc.primary) ??
      allowedAccounts.find((acc) => acc.platform === "instagram");

    // Музыка: перепроверяем трек перед публикацией (Meta мог его убрать), иначе пост упадёт.
    let instagramAudio: ReturnType<typeof audioConfiguration> | undefined;
    if (data.music && firstInstagram) {
      const { getInstagramAudio } = await import("./zernio.server");
      const check = await getInstagramAudio(key, firstInstagram.id, data.music.audioId);
      if (!check.ok) {
        const code =
          check.error === "facebook_login" ? "music_login" : check.error === "missing" ? "music_track" : check.error === "key" ? "key" : "network";
        return { ok: false as const, error: code };
      }
      instagramAudio = audioConfiguration(data.music);
    }

    // Режим выхода Instagram (1.183): выбор в окне, иначе свой выбор ролика, иначе значение аккаунта.
    const { loadVideoOptions } = await import("./video-options.server");
    const videoOptions = await loadVideoOptions(adminDb, rows.map((r) => ({ id: r.id, batch_id: data.batchId, sequence: r.sequence })));
    let accountReels: Awaited<ReturnType<typeof import("./instagram-trial.server").loadReelsSetting>>["setting"] | null = null;
    if (requested.includes("instagram")) {
      const { loadReelsSetting } = await import("./instagram-trial.server");
      accountReels = (await loadReelsSetting(db, context.userId)).setting;
    }
    // Музыка ролика: «Трендовая» без трека из окна подбирается так же, как у автопилота.
    const needsAutoMusic =
      !data.music && rows.some((r) => videoOptions.get(r.id)?.music === "trending") && (ids.instagram || ids.tiktok);
    let accountMusic: Awaited<ReturnType<typeof import("./autopilot-music.server").loadAutopilotMusic>>["setting"] | null = null;
    if (needsAutoMusic) {
      const { loadAutopilotMusic } = await import("./autopilot-music.server");
      accountMusic = (await loadAutopilotMusic(adminDb, context.userId)).setting;
    }
    let autoMusicIndex = 0;

    const { byOutput } = await loadPublications(db, rows.map((r) => r.id));
    let published = 0;
    let failed = 0;
    let attempted = 0;
    let lastError: string | undefined;
    for (const row of rows) {
      const currentPubs = byOutput.get(row.id) ?? [];
      // Загруженный MP4 уже стоит в очереди сети на свой слот: «Опубликовать» выкладывает его сейчас,
      // поставленный пост снимается ниже. Занятыми остаются только вышедшие и выходящие.
      const publishQueuedNow =
        data.mode === "now" &&
        isReadyUploadPath(row.object_path) &&
        currentPubs.some((pub) => pub.status === "scheduled");
      const blockingPubs = publishQueuedNow
        ? currentPubs.filter((pub) => pub.status !== "scheduled")
        : currentPubs;
      const open = availableAccountTargets(allowedAccounts, blockingPubs);
      if (!open.length) continue;
      attempted += 1;
      const stored = row.scheduled_for && Date.parse(row.scheduled_for) > Date.now() ? row.scheduled_for : null;
      const when = data.mode === "schedule" ? stored ?? undefined : undefined;
      if (data.mode === "schedule" && !when) {
        lastError = lastError ?? "generic";
        failed += 1;
        continue;
      }
      // «Опубликовать сейчас»: снимаем уже поставленный в очередь пост, иначе выйдет дважды.
      if (!when) {
        const toCancel = scheduledZernioPostIds(currentPubs, open);
        let cancelled = true;
        for (const postId of toCancel) {
          const result = await deleteVideoPost(key, postId);
          if (result === "rejected") {
            cancelled = false;
            break;
          }
        }
        if (!cancelled) {
          lastError = "generic";
          const failedPubs = failedPublicationsForAccounts(open, "generic", row.scheduled_for);
          const merged = replacePublications(currentPubs, failedPubs);
          await upsertPublications(supabaseAdmin, row.id, failedPubs);
          await updateOutputPublishStatus(supabaseAdmin, row.id, merged);
          failed += 1;
          continue;
        }
      }
      // The link must stay valid until the scheduled publish time.
      const ttl = when ? Math.ceil((Date.parse(when) - Date.now()) / 1000) + 86400 : 3600;
      const { data: signed } = await supabaseAdmin.storage.from("reel-ready-videos").createSignedUrl(row.object_path, ttl);
      // Ручная и отложенная публикация: обложку перед выкладкой не генерируем - берём только уже созданную пользователем.
      let signedCoverUrl: string | undefined;
      const { data: coverRow, error: coverRowErr } = await supabaseAdmin
        .from("reel_batch_outputs")
        .select("cover_path")
        .eq("id", row.id)
        .maybeSingle();
      if (!coverRowErr && (coverRow as { cover_path?: string | null } | null)?.cover_path) {
        const { COVER_BUCKET } = await import("./reel-cover");
        const { data: signedCover } = await supabaseAdmin.storage
          .from(COVER_BUCKET)
          .createSignedUrl((coverRow as { cover_path: string }).cover_path, ttl);
        if (signedCover?.signedUrl) signedCoverUrl = signedCover.signedUrl;
      }
      const caption = displayReelCaption(
        row.hook_text,
        wordFor(row),
        publishCaptionColumn ? (row as { caption?: string | null }).caption : null,
        publishLang,
        publishTone,
        rewardFor(row),
        reelCaptionFallback(batchInfo?.kind, row.hook_text),
      );
      let rowPubs = currentPubs;
      let anyOk = false;
      const own = videoOptions.get(row.id) ?? null;
      const plan = accountReels
        ? instagramPlan(...((c) => [c.mode, c.graduation] as const)(data.reels ?? effectiveMode(own, accountReels)))
        : null;
      const instagramTrial = plan?.trial;
      let rowMusic: Awaited<ReturnType<typeof import("./autopilot-music.server").resolveAutopilotPublishMusic>> = {};
      if (
        accountMusic &&
        own?.music === "trending" &&
        !keepsOriginalSound(isReadyUploadPath(row.object_path), own)
      ) {
        const { resolveAutopilotPublishMusic } = await import("./autopilot-music.server");
        try {
          rowMusic = await resolveAutopilotPublishMusic({
            key,
            setting: musicSettingFor(own, accountMusic),
            instagramAccountId: ids.instagram ?? null,
            tiktokAccountId: ids.tiktok ?? null,
            index: autoMusicIndex,
          });
        } catch (e) {
          console.error("publish music resolve failed", e instanceof Error ? e.message : "error");
        }
        autoMusicIndex += 1;
      }
      const rowInstagramAudio = instagramAudio ?? rowMusic.instagramAudio;
      // Страховка перед фактической отправкой: все получатели ролика должны входить в подтверждённый список.
      const allowedIdSet = new Set(allowedAccounts.map((acc) => acc.id));
      const requestedIdSet = data.accountIds ? new Set(data.accountIds) : null;
      const unexpectedTarget = open.find(
        (acc) =>
          !allowedIdSet.has(acc.id) ||
          (requestedIdSet !== null &&
            !(allowFacebookFallback && acc.platform === "facebook") &&
            !requestedIdSet.has(acc.id)),
      );
      if (unexpectedTarget) {
        console.error("publishReels pre-send mismatch", {
          rowId: row.id,
          unexpectedId: unexpectedTarget.id,
          requestedIds: data.accountIds,
          openIds: open.map((a) => a.id),
        });
        return {
          ok: false as const,
          error: "Обнаружено расхождение получателей перед отправкой. Публикация отменена.",
        };
      }
      // В одном посте Zernio - не больше одного аккаунта каждой сети (статистика по аккаунтам).
      const groups = splitIntoPosts(open);
      for (const [index, group] of groups.entries()) {
        const accounts = group.map((acc) => ({ platform: acc.platform, id: acc.id }));
        try {
          if (!signed) throw new Error("sign failed");
          const post = await createVideoPost(key, {
            accounts,
            videoUrl: signed.signedUrl,
            ...(signedCoverUrl ? { coverUrl: signedCoverUrl } : {}),
            caption,
            scheduledFor: when,
            instagramAudio: rowInstagramAudio,
            instagramTrial: accounts.some((a) => a.platform === "instagram") ? instagramTrial : undefined,
            ...(plan?.shareToFeed === false && accounts.some((a) => a.platform === "instagram") ? { instagramShareToFeed: false as const } : {}),
            ...(rowMusic.tiktokAudio ? { tiktokAudio: rowMusic.tiktokAudio } : {}),
            idempotencyKey: publishIdempotencyKey(
              row.id,
              when,
              accounts.map((a) => a.platform),
              (rowInstagramAudio && accounts.some((a) => a.platform === "instagram") ? rowInstagramAudio.audioId : null) ??
                rowMusic.tiktokAudio?.musicSoundId ??
                null,
              instagramTrial && accounts.some((a) => a.platform === "instagram") ? instagramTrial.graduationStrategy : null,
              group.filter((acc) => !acc.primary).map((acc) => acc.id),
              Boolean(plan && accounts.some((a) => a.platform === "instagram") && planKeyPart(plan)),
            ),
          });
          let incoming = publicationsFromZernioPost({
            _id: post.id,
            status: post.status,
            scheduledFor: post.scheduledFor ?? when ?? null,
            platforms: post.platforms,
          });
          if (!incoming.length) {
            incoming = accounts.map((account) => ({
              platform: account.platform,
              status: (when ? "scheduled" : post.status === "published" ? "published" : "publishing") as PlatformPublication["status"],
              scheduledFor: when ?? null,
              zernioPostId: post.id,
              postUrl: null,
              error: null,
              accountId: account.id,
            }));
          }
          rowPubs = replacePublications(rowPubs, incoming);
          await upsertPublications(supabaseAdmin, row.id, incoming);
          await supabaseAdmin
            .from("reel_batch_outputs")
            .update({
              ...(index === 0 ? { zernio_post_id: post.id } : {}),
              publish_status: aggregatePublishStatus(rowPubs),
              scheduled_for: when ?? row.scheduled_for ?? null,
            })
            .eq("id", row.id);
          if (!incoming.every((pub) => pub.status === "failed")) anyOk = true;
        } catch (e) {
          console.error("zernio post failed", row.id, e);
          const message = publishErrorCode(e instanceof Error ? e.message : "");
          lastError = message;
          const failedPubs = failedPublicationsForAccounts(accounts, message, when ?? row.scheduled_for);
          rowPubs = replacePublications(rowPubs, failedPubs);
          await upsertPublications(supabaseAdmin, row.id, failedPubs);
          await updateOutputPublishStatus(supabaseAdmin, row.id, rowPubs);
        }
      }
      if (anyOk) published += 1;
      else failed += 1;
    }
    if (!attempted) return { ok: true as const, published: 0, failed: 0 };
    if (published === 0 && failed > 0) return { ok: false as const, error: lastError ?? "generic" };
    return { ok: true as const, published, failed };
}
