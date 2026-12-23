/**
 * Сервер автопилота: подложки идут по кругу (курсор в профиле), новые хуки
 * на каждый заход той же подложки, буфер на завтра по числу слотов.
 * Один заход - одна пачка до UPLOAD_MAX.
 */
import { SCENARIO_SAMPLES_MIN, joinScenarioText } from "./scenario-samples";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hasActiveSubscription } from "./subscription";
import {
  COUNTED_BATCH_STATUSES,
  DEMO_HOOK_LIMIT_MESSAGE,
  DEMO_LIMIT_MESSAGE,
  canCreateBatch,
  remainingDemoVideos,
  usedVideosFromBatches,
} from "./demo-limit";
import { finalizeHooks, hookForVideo, templateHooks } from "./hook-text";
import { parseCodeWordMode } from "./code-words";
import { normalizeNicheId, type HookLang } from "./cabinet-content";
import { isMissingColumn } from "./reel-batches.functions";
import { queueRegularReelBatch, type RegularBatchAsset } from "./reel-batches.functions";
import {
  AUTOPILOT_AI_BUDGET_MS,
  AUTOPILOT_SCENARIO_MODEL,
  AUTOPILOT_STALE_MS,
  remainingGenerationMs,
  shouldSkipSlowHooks,
  autopilotRoom,
  assignUnusedHooks,
  backingShortage,
  canResumeAutopilotStatus,
  codeWordsForAutopilot,
  eligibleAutopilotItems,
  hookReuseKey,
  inferBrokenAssetPaths,
  isAutopilotSourcePath,
  rotateAutopilotItems,
  tomorrowBuffer,
  type TomorrowBuffer,
} from "./gallery-autopilot";
import { parsePostingSlots } from "./calendar-slots";
import { isFunnelSourcePath } from "./funnel-clean";
import { isMissingRelation } from "./reach-section";
import type { ReelStyle } from "./scenario-reels";
import { nextAutopilotReelStyle } from "./autopilot-reel-type";
import type { UnpackProfile } from "./unpack";

type Db = SupabaseClient<Database>;

export type AutopilotRunResult = {
  enabled: boolean;
  available: boolean;
  queued: number;
  leftover: number;
  pendingLeft: number;
  paymentRequired?: boolean | undefined;
  error?: string | undefined;
  buffer?: TomorrowBuffer | undefined;
  freeBackings?: number | undefined;
  shortage?: number | undefined;
  batchId?: string | undefined;
  /** Вид собранных роликов: simple или scenario (0041). */
  style?: ReelStyle | undefined;
};

const EMPTY: AutopilotRunResult = {
  enabled: false,
  available: false,
  queued: 0,
  leftover: 0,
  pendingLeft: 0,
};

export type AutopilotBacking = {
  path: string;
  name: string;
  size: number;
  contentType: string;
};

/**
 * Открыт ли автопилот для человека: SQL-функция autopilot_unlocked (экспресс-распаковка,
 * первые ролики, этап оплаты). Не смогли проверить - считаем закрытым.
 */
export async function loadAutopilotUnlocked(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db.rpc("autopilot_unlocked", { p_user: userId });
  if (error) {
    console.error("autopilot unlocked check failed", error.message);
    return false;
  }
  return data === true;
}

/**
 * enabled - флаг включён И условия открытия выполнены. Нет строки или нет значения - выключен.
 * Через это чтение идут сборка, дозаправка воркером, постановка в Zernio и состояние кабинета.
 */
async function loadAutopilotFlag(
  db: Db,
  userId: string,
): Promise<{ available: boolean; enabled: boolean; unlocked: boolean; planOnly: boolean; autoPublish: boolean }> {
  // planOnly (0095, autopilot_plan_only): автопилот включён кнопкой в «Медиаплане».
  // autoPublish (1.470, autopilot_auto_publish, тумблер «Публиковать сам»): без него автопилот в Zernio ничего не ставит.
  // Колонок ещё нет (миграция не применена) - режимов ни у кого нет, публикации нет.
  const off = { available: false, enabled: false, unlocked: false, planOnly: false, autoPublish: false };
  let planOnly = false;
  let autoPublish = false;
  let row: { gallery_autopilot?: boolean | null } | null = null;
  const both = await db
    .from("profiles")
    .select("gallery_autopilot, autopilot_plan_only, autopilot_auto_publish")
    .eq("user_id", userId)
    .maybeSingle();
  if (!both.error) {
    const data = both.data as { gallery_autopilot?: boolean | null; autopilot_plan_only?: boolean | null; autopilot_auto_publish?: boolean | null } | null;
    row = data;
    planOnly = data?.autopilot_plan_only === true;
    autoPublish = data?.autopilot_auto_publish === true;
  } else if (isMissingColumn(both.error)) {
    const only = await db.from("profiles").select("gallery_autopilot").eq("user_id", userId).maybeSingle();
    if (only.error && isMissingColumn(only.error)) return off;
    if (only.error) {
      console.error("gallery autopilot flag failed", only.error.message);
      return off;
    }
    row = only.data as { gallery_autopilot?: boolean | null } | null;
  } else {
    console.error("gallery autopilot flag failed", both.error.message);
    return off;
  }
  const unlocked = await loadAutopilotUnlocked(db, userId);
  return { available: true, enabled: row?.gallery_autopilot === true && unlocked, unlocked, planOnly, autoPublish };
}

export async function loadTomorrowBuffer(
  db: Db,
  userId: string,
  /** Слоты, которые вызывающий уже прочитал из профиля: тогда лишний запрос не делаем. */
  knownSlots?: ReturnType<typeof parsePostingSlots>,
): Promise<TomorrowBuffer> {
  let slots = knownSlots;
  if (!slots) {
    const { data: profile } = await db
      .from("profiles")
      .select("posting_slots")
      .eq("user_id", userId)
      .maybeSingle();
    slots = parsePostingSlots(profile?.posting_slots);
  }
  const { data: batches, error: batchError } = await db
    .from("reel_batches")
    .select("id, source_count, status, kind")
    .eq("user_id", userId);
  if (batchError) console.error("autopilot buffer batches failed", batchError.message);
  const list = batches ?? [];
  const cutsBatches = new Set(list.filter((row) => row.kind === "cuts").map((row) => row.id));
  const inWork = list.filter(
    (row) => !cutsBatches.has(row.id) && (row.status === "queued" || row.status === "processing"),
  );
  const pipelineFromWork = inWork.reduce((sum, row) => sum + (row.source_count ?? 0), 0);
  const ids = list.map((row) => row.id);
  let scheduledFor: (string | null)[] = [];
  let unscheduledReady = 0;
  if (ids.length) {
    const { data: outputs, error } = await db
      .from("reel_batch_outputs")
      .select("id, scheduled_for, batch_id")
      .in("batch_id", ids);
    if (error) console.error("autopilot buffer outputs failed", error.message);
    scheduledFor = (outputs ?? []).map((row) => row.scheduled_for);
    // Считаем в буфере только подтверждённые готовые ролики (и не клипы «Нарезки»),
    // иначе неподтверждённые ролики намертво блокируют сборку автопилота (assemble = 0).
    const unscheduledCandidateIds = (outputs ?? [])
      .filter((row) => !row.scheduled_for && !cutsBatches.has(row.batch_id))
      .map((row) => row.id);
    if (unscheduledCandidateIds.length) {
      const { filterApprovedOutputIds } = await import("./reel-approval");
      const approved = await filterApprovedOutputIds(db, unscheduledCandidateIds);
      unscheduledReady = approved.length;
    }
  }
  return tomorrowBuffer({
    slotsPerDay: slots.length,
    slots,
    scheduledFor,
    inPipeline: pipelineFromWork + unscheduledReady,
  });
}

/** К хукам каждой подложки добавляем все недавние хуки человека: ролики одного человека не повторяются. */
function withUserHistory(
  byPath: Map<string, Set<string>>,
  paths: readonly string[],
  recent: readonly string[],
): Map<string, Set<string>> {
  const keys = recent.map((h) => hookReuseKey(hookForVideo(h))).filter(Boolean);
  for (const path of paths) {
    const set = byPath.get(path) ?? new Set<string>();
    for (const k of keys) set.add(k);
    byPath.set(path, set);
  }
  return byPath;
}

async function usedHooksByPath(db: Db, paths: string[]): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();
  if (!paths.length) return map;
  const { data, error } = await db
    .from("reel_batch_assets")
    .select("object_path, hook_text")
    .in("object_path", paths);
  if (error) {
    if (!isMissingColumn(error)) console.error("autopilot used hooks failed", error.message);
    return map;
  }
  for (const row of data ?? []) {
    const hook = typeof row.hook_text === "string" ? hookReuseKey(row.hook_text) : "";
    if (!hook) continue;
    const set = map.get(row.object_path) ?? new Set<string>();
    set.add(hook);
    map.set(row.object_path, set);
  }
  return map;
}

async function loadCursor(db: Db, userId: string): Promise<string | null> {
  const { data, error } = await db
    .from("profiles")
    .select("gallery_autopilot_cursor")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumn(error)) console.error("autopilot cursor load failed", error.message);
    return null;
  }
  const value = (data as { gallery_autopilot_cursor?: string | null } | null)
    ?.gallery_autopilot_cursor;
  return value && value.length ? value : null;
}

async function saveCursor(userId: string, path: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ gallery_autopilot_cursor: path } as never)
    .eq("user_id", userId);
  if (error && !isMissingColumn(error))
    console.error("autopilot cursor save failed", error.message);
}

async function markBrokenBackings(db: Db, userId: string, paths: string[]): Promise<void> {
  if (!paths.length) return;
  const unique = [...new Set(paths)];
  const { error } = await db
    .from("user_backings")
    .update({
      autopilot_broken: true,
      autopilot_status: "skipped",
      autopilot_error: "broken",
    } as never)
    .eq("user_id", userId)
    .in("object_path", unique);
  if (error && !isMissingColumn(error) && !isMissingRelation(error))
    console.error("autopilot mark broken failed", error.message);
}

/** По уже готовым сборкам с пропущенными исходниками помечаем битые подложки. */
async function discoverBrokenBackings(db: Db, userId: string): Promise<Set<string>> {
  const broken = new Set<string>();
  const { data: batches, error } = await db
    .from("reel_batches")
    .select("id, skipped_sources")
    .eq("user_id", userId)
    .gt("skipped_sources", 0);
  if (error) {
    if (!isMissingColumn(error)) console.error("autopilot skipped batches failed", error.message);
    return broken;
  }
  for (const batch of batches ?? []) {
    const { data: assets } = await db
      .from("reel_batch_assets")
      .select("object_path")
      .eq("batch_id", batch.id)
      .order("created_at")
      .order("id");
    const { data: outputs } = await db
      .from("reel_batch_outputs")
      .select("sequence")
      .eq("batch_id", batch.id);
    const paths = inferBrokenAssetPaths({
      assetPaths: (assets ?? []).map((row) => row.object_path),
      outputSequences: (outputs ?? []).map((row) => row.sequence),
      skippedCount: batch.skipped_sources ?? 0,
    });
    for (const path of paths) broken.add(path);
  }
  if (broken.size) await markBrokenBackings(db, userId, [...broken]);
  return broken;
}

type StatusRow = {
  object_path: string;
  autopilot_status: string | null;
  autopilot_started_at: string | null;
  autopilot_broken?: boolean | null;
};

async function loadStatuses(
  db: Db,
  userId: string,
  paths: string[],
): Promise<Map<string, { status: string | null; startedAt: string | null; broken: boolean }>> {
  const map = new Map<
    string,
    { status: string | null; startedAt: string | null; broken: boolean }
  >();
  if (!paths.length) return map;
  const withBroken = await db
    .from("user_backings")
    .select("object_path, autopilot_status, autopilot_started_at, autopilot_broken")
    .eq("user_id", userId)
    .in("object_path", paths);
  const { data, error } =
    withBroken.error && isMissingColumn(withBroken.error)
      ? await db
          .from("user_backings")
          .select("object_path, autopilot_status, autopilot_started_at")
          .eq("user_id", userId)
          .in("object_path", paths)
      : withBroken;
  if (error) {
    if (!isMissingColumn(error) && !isMissingRelation(error))
      console.error("autopilot status load failed", error.message);
    return map;
  }
  for (const row of (data ?? []) as unknown as StatusRow[]) {
    map.set(row.object_path, {
      status: row.autopilot_status,
      startedAt: row.autopilot_started_at,
      broken: row.autopilot_broken === true,
    });
  }
  return map;
}

async function markBackings(
  db: Db,
  userId: string,
  paths: string[],
  patch: Record<string, unknown>,
): Promise<string[]> {
  if (!paths.length) return [];
  const { data, error } = await db
    .from("user_backings")
    .update(patch as never)
    .eq("user_id", userId)
    .in("object_path", paths)
    .select("object_path");
  if (error) {
    if (!isMissingColumn(error) && !isMissingRelation(error))
      console.error("autopilot status save failed", error.message);
    return [];
  }
  return (data ?? []).map((row) => row.object_path);
}

async function claimChunk(
  db: Db,
  userId: string,
  paths: string[],
  lang: HookLang,
  nowIso: string,
): Promise<string[]> {
  if (!paths.length) return [];
  const staleBefore = new Date(Date.now() - AUTOPILOT_STALE_MS).toISOString();
  const { data, error } = await db
    .from("user_backings")
    .update({
      autopilot_status: "running",
      autopilot_error: null,
      autopilot_lang: lang,
      autopilot_started_at: nowIso,
    } as never)
    .eq("user_id", userId)
    .in("object_path", paths)
    .or("autopilot_broken.is.null,autopilot_broken.eq.false")
    .or(
      `autopilot_status.is.null,autopilot_status.eq.pending,autopilot_status.eq.failed,autopilot_status.eq.done,autopilot_status.eq.skipped,and(autopilot_status.eq.running,autopilot_started_at.lt.${staleBefore})`,
    )
    .select("object_path");
  if (error && isMissingColumn(error)) {
    const retry = await db
      .from("user_backings")
      .update({
        autopilot_status: "running",
        autopilot_error: null,
        autopilot_lang: lang,
        autopilot_started_at: nowIso,
      } as never)
      .eq("user_id", userId)
      .in("object_path", paths)
      .or(
        `autopilot_status.is.null,autopilot_status.eq.pending,autopilot_status.eq.failed,autopilot_status.eq.done,autopilot_status.eq.skipped,and(autopilot_status.eq.running,autopilot_started_at.lt.${staleBefore})`,
      )
      .select("object_path");
    if (retry.error) {
      if (!isMissingColumn(retry.error) && !isMissingRelation(retry.error))
        console.error("autopilot claim failed", retry.error.message);
      return [];
    }
    return (retry.data ?? []).map((row) => row.object_path);
  }
  if (error) {
    if (!isMissingRelation(error)) console.error("autopilot claim failed", error.message);
    return [];
  }
  return (data ?? []).map((row) => row.object_path);
}

async function hooksFor(args: {
  niche: string | null;
  nicheSubtype: string | null;
  lang: HookLang;
  tone: "ty" | "vy";
  count: number;
  product: string;
  audience: string;
  notes: string[];
  about: string;
  /** Полная распаковка (если пройдена): хуки под боли и язык аудитории. */
  unpack?: UnpackProfile | null;
  /** Последние хуки человека: не повторять. */
  avoid?: string[];
  /** unix ms: если времени почти не осталось, сразу шаблоны. */
  deadline?: number;
}): Promise<string[]> {
  const opts = {
    niche: args.niche,
    codeWord: "",
    count: args.count,
    lang: args.lang,
    tone: args.tone,
  };
  if (args.deadline != null && shouldSkipSlowHooks(args.deadline)) {
    return templateHooks(args.niche, "", args.count, args.lang, args.tone);
  }
  const remaining =
    args.deadline != null ? remainingGenerationMs(args.deadline) : AUTOPILOT_AI_BUDGET_MS;
  try {
    const { generateBriefHooks } = await import("./niche-hooks.server");
    const raw = await generateBriefHooks(
      {
        niche: args.niche,
        nicheSubtype: args.nicheSubtype,
        codeWord: "",
        product: args.product,
        audience: args.audience,
        tone: args.tone,
        notes: args.notes,
        about: args.about,
        lang: args.lang,
        unpack: args.unpack ?? null,
        avoid: args.avoid ?? [],
      },
      args.count,
      {
        model: AUTOPILOT_SCENARIO_MODEL,
        maxRetries: 0,
        signal: AbortSignal.timeout(Math.max(1, remaining)),
      },
    );
    return finalizeHooks(raw, opts);
  } catch (e) {
    console.error("autopilot hooks failed, using templates", e instanceof Error ? e.message : e);
    return templateHooks(args.niche, "", args.count, args.lang, args.tone);
  }
}

/**
 * Истории для сценарной сборки автопилота: по одной на подложку, тот же генератор,
 * что у «Сценарных роликов» в «Студии» (без кодового слова и без пометки о вымысле).
 * null - хотя бы одна история не написалась: сборка уйдёт простой.
 */
/** Галочка «Сделать сценарные ролики» (profiles.workshop_scenario, 0057). Нет колонки - выключено. */
async function workshopScenarioOn(db: Db, userId: string): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("profiles")
      .select("workshop_scenario" as never)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return false;
    return Boolean((data as { workshop_scenario?: boolean } | null)?.workshop_scenario);
  } catch {
    return false;
  }
}

async function scenarioAssetsFor(args: {
  /** Прошёл онбординг-чат: истории - явно условные примеры, без выдуманных клиентов и цифр. */
  honest?: boolean;
  db: Db;
  userId: string;
  items: readonly AutopilotBacking[];
  lang: HookLang;
  tone: "ty" | "vy";
  /** unix ms: обрываем генерацию, чтобы успеть записать партию. */
  deadline?: number;
  unpack?: UnpackProfile | null;
  history?: string[];
  profile: {
    niche?: string | null;
    niche_subtype?: string | null;
    about?: string | null;
    brief_product?: string | null;
    brief_audience?: string | null;
    brief_notes?: string[] | null;
  } | null;
}): Promise<RegularBatchAsset[] | null> {
  let handle = "";
  const { data: row, error: handleError } = await args.db
    .from("profiles")
    .select("instagram_username" as never)
    .eq("user_id", args.userId)
    .maybeSingle();
  if (!handleError) {
    handle = String(
      (row as { instagram_username?: string | null } | null)?.instagram_username ?? "",
    )
      .replace(/^@+/, "")
      .trim();
  }
  const brief = {
    niche: args.profile?.niche ?? null,
    nicheSubtype: args.profile?.niche_subtype ?? null,
    product: args.profile?.brief_product ?? "",
    audience: args.profile?.brief_audience ?? "",
    tone: args.tone,
    notes: args.profile?.brief_notes ?? [],
    about: args.profile?.about ?? "",
    lang: args.lang,
    handle,
    honest: Boolean(args.honest),
    unpack: args.unpack ?? null,
    history: args.history ?? [],
  };
  try {
    const { generateScenarioItem } = await import("./scenario-reels.server");
    const offset = Math.floor(Math.random() * 10);
    const remaining =
      args.deadline != null ? remainingGenerationMs(args.deadline) : AUTOPILOT_AI_BUDGET_MS;
    if (remaining < 1) {
      console.error("autopilot scenario stories skipped, no time left");
      return null;
    }
    const signal = AbortSignal.timeout(remaining);
    // 1.168: есть образцы из таблицы владельца - пишем 3 абзаца на подложку и описание по ним.
    const { loadUsableSamples, generateSampleScenarios } =
      await import("./scenario-samples.server");
    const samples = await loadUsableSamples(args.db as never);
    if (samples.length >= SCENARIO_SAMPLES_MIN) {
      try {
        const items = await generateSampleScenarios(
          { ...brief, avoid: brief.history.slice(0, 12) },
          args.items.length,
          { samples, model: AUTOPILOT_SCENARIO_MODEL, attempts: 2, maxRetries: 0, signal },
        );
        return args.items.map((item, i) => ({
          path: item.path,
          name: item.name,
          size: item.size,
          contentType: item.contentType,
          hookText: joinScenarioText(items[i]!.paragraphs),
          scenarioCaption: items[i]!.caption,
        }));
      } catch (e) {
        console.error(
          "autopilot sample scenarios failed",
          e instanceof Error ? e.message.slice(0, 160) : e,
        );
        if (signal.aborted) return null;
      }
    }
    const settled = await Promise.allSettled(
      args.items.map((_, i) =>
        generateScenarioItem(brief, i, [], offset, {
          model: AUTOPILOT_SCENARIO_MODEL,
          attempts: 1,
          maxRetries: 0,
          signal,
        }),
      ),
    );
    const stories = settled.map((res) => (res.status === "fulfilled" ? res.value : null));
    if (stories.some((story) => !story || !story.hook || !story.caption)) {
      console.error("autopilot scenario stories incomplete, building simple reels");
      return null;
    }
    return args.items.map((item, i) => ({
      path: item.path,
      name: item.name,
      size: item.size,
      contentType: item.contentType,
      hookText: stories[i]!.hook,
      scenarioCaption: stories[i]!.caption,
    }));
  } catch (e) {
    console.error("autopilot scenario stories failed", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function runGalleryAutopilot(args: {
  db: Db;
  userId: string;
  items: readonly AutopilotBacking[];
  lang: HookLang;
  /** Если true, берём ещё и незавершённые (pending/failed/зависшие). */
  resume?: boolean;
  /** Если true, не собираем ролики за счёт демо-квоты (фоновая дозаправка воркером). */
  paidOnly?: boolean;
}): Promise<AutopilotRunResult> {
  const flag = await loadAutopilotFlag(args.db, args.userId);
  if (!flag.available) return { ...EMPTY };
  if (!flag.enabled) return { ...EMPTY, available: true, enabled: false };

  await discoverBrokenBackings(args.db, args.userId);

  const candidates = args.items.filter((item) => isAutopilotSourcePath(args.userId, item.path));
  const libraryCount = candidates.length;
  const shortage = backingShortage(libraryCount);
  if (!candidates.length) {
    const buffer = await loadTomorrowBuffer(args.db, args.userId);
    return { ...EMPTY, available: true, enabled: true, buffer, freeBackings: 0, shortage };
  }

  const paths = candidates.map((item) => item.path);
  const statuses = await loadStatuses(args.db, args.userId, paths);
  const brokenPaths = new Set(
    [...statuses.entries()].filter(([, row]) => row.broken).map(([path]) => path),
  );
  const eligible = eligibleAutopilotItems({
    userId: args.userId,
    items: candidates,
    brokenPaths,
    statusOf: (path) => statuses.get(path),
  });
  if (!eligible.length) {
    const buffer = await loadTomorrowBuffer(args.db, args.userId);
    return { ...EMPTY, available: true, enabled: true, buffer, freeBackings: 0, shortage };
  }

  const profileSelect =
    "subscription_status, subscription_expires_at, niche, niche_subtype, code_word, code_word_mode, code_word_reward, about, brief_product, brief_audience, brief_tone, brief_notes";
  let profileRes = await args.db
    .from("profiles")
    .select(`${profileSelect}, gallery_autopilot_cursor`)
    .eq("user_id", args.userId)
    .maybeSingle();
  if (profileRes.error && isMissingColumn(profileRes.error)) {
    profileRes = await args.db
      .from("profiles")
      .select(profileSelect)
      .eq("user_id", args.userId)
      .maybeSingle();
  }
  const { data: profile, error: profileError } = profileRes;
  if (profileError) {
    console.error("autopilot profile failed", profileError.message);
    return {
      ...EMPTY,
      available: true,
      enabled: true,
      error: "Не удалось проверить подписку. Попробуй ещё раз.",
      shortage,
    };
  }
  const active = hasActiveSubscription(profile);
  if (args.paidOnly && !active) {
    return {
      ...EMPTY,
      available: true,
      enabled: true,
      paymentRequired: true,
      freeBackings: eligible.length,
      shortage,
    };
  }
  let remainingDemo = 0;
  /** Бесплатно: на каждую подложку один заголовок или сценарий - подложки с уже собранным роликом пропускаем. */
  let usedFreePaths = new Set<string>();
  if (!active) {
    const { data: counted, error: countError } = await args.db
      .from("reel_batches")
      .select("id, source_count, status, kind")
      .eq("user_id", args.userId)
      .in("status", [...COUNTED_BATCH_STATUSES]);
    if (countError) {
      console.error("autopilot demo count failed", countError.message);
      return {
        ...EMPTY,
        available: true,
        enabled: true,
        error: "Не удалось проверить подписку. Попробуй ещё раз.",
        shortage,
      };
    }
    remainingDemo = remainingDemoVideos(usedVideosFromBatches(counted));
    const countedIds = (counted ?? [])
      .filter((row: { kind?: string | null }) => row.kind !== "cuts")
      .map((row: { id: string }) => row.id);
    if (countedIds.length) {
      const { data: usedAssets } = await args.db
        .from("reel_batch_assets")
        .select("object_path")
        .in("batch_id", countedIds);
      usedFreePaths = new Set((usedAssets ?? []).map((row: { object_path: string }) => row.object_path));
    }
    if (!canCreateBatch({ active, usedVideos: usedVideosFromBatches(counted) })) {
      return {
        available: true,
        enabled: true,
        queued: 0,
        leftover: 0,
        pendingLeft: 0,
        paymentRequired: true,
        error: DEMO_LIMIT_MESSAGE,
        freeBackings: eligible.length,
        shortage,
      };
    }
  }

  const buffer = await loadTomorrowBuffer(args.db, args.userId);
  const want = buffer.assemble;
  const pool = active ? eligible : eligible.filter((item) => !usedFreePaths.has(item.path));
  const room = Math.min(autopilotRoom({ active, remainingDemo }), want, active ? Infinity : pool.length);
  const cursorPath =
    (profile as { gallery_autopilot_cursor?: string | null } | null)?.gallery_autopilot_cursor ??
    (await loadCursor(args.db, args.userId));
  const rotated = rotateAutopilotItems({ items: pool, cursorPath, need: room });
  const take = rotated.take;
  const leftover = eligible.length && want > take.length ? want - take.length : 0;
  if (!take.length) {
    return {
      available: true,
      enabled: true,
      queued: 0,
      leftover,
      pendingLeft: leftover,
      paymentRequired: !active && (remainingDemo <= 0 || pool.length === 0),
      error: !active
        ? remainingDemo <= 0
          ? DEMO_LIMIT_MESSAGE
          : pool.length === 0
            ? DEMO_HOOK_LIMIT_MESSAGE
            : undefined
        : undefined,
      buffer,
      freeBackings: eligible.length,
      shortage,
    };
  }

  const uniquePaths = [...new Set(take.map((item) => item.path))];
  await markBackings(args.db, args.userId, uniquePaths, {
    autopilot_status: "pending",
    autopilot_error: null,
    autopilot_lang: args.lang,
  });
  const claimed = await claimChunk(
    args.db,
    args.userId,
    uniquePaths,
    args.lang,
    new Date().toISOString(),
  );
  const claimedItems = take.filter((item) => claimed.includes(item.path));
  if (!claimedItems.length) {
    return {
      available: true,
      enabled: true,
      queued: 0,
      leftover,
      pendingLeft: leftover,
      buffer,
      freeBackings: eligible.length,
      shortage,
    };
  }

  let claimedSettled = false;
  try {
    const deadline = Date.now() + AUTOPILOT_AI_BUDGET_MS;
    const tone = profile?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
    // Вид сборки (0041): «Простые», «Сценарные» или «Чередовать» по кругу на пользователя.
    const { loadAutopilotReelType, saveAutopilotReelTypeLast } =
      await import("./autopilot-reel-type.server");
    const reelType = await loadAutopilotReelType(args.db as never, args.userId);
    let style: ReelStyle = nextAutopilotReelStyle(reelType.type, reelType.last);
    // Галочка «Сделать сценарные ролики» в «Цехе» (0057): пока она стоит, автопилот собирает сценарные.
    if (style !== "scenario" && (await workshopScenarioOn(args.db, args.userId)))
      style = "scenario";
    let assets: RegularBatchAsset[] | null = null;
    // Онбординг-чат: его заголовки идут в сборки первыми, сценарные - без выдуманных историй.
    const { loadOnboardingAutopilot, freshOnboardingHeadlines, markOnboardingHeadlinesUsed } =
      await import("./onboarding-autopilot.server");
    const onboarding = await loadOnboardingAutopilot(args.userId);
    // Полная распаковка (если пройдена) и история хуков человека: хуки под него и без повторов.
    // Нет распаковки - автопилот работает на тех данных, что есть, как раньше.
    const { loadUnpackProfile, loadRecentHooks, hooksForPrompt } = await import("./unpack.server");
    const [unpack, recentHooks] = await Promise.all([
      loadUnpackProfile(args.userId, args.db as never),
      loadRecentHooks(args.userId, args.db as never),
    ]);
    if (style === "scenario") {
      assets = await scenarioAssetsFor({
        honest: Boolean(onboarding?.completed),
        db: args.db,
        userId: args.userId,
        items: claimedItems,
        lang: args.lang,
        tone,
        deadline,
        unpack,
        history: hooksForPrompt(recentHooks),
        profile,
      });
      // Истории не написались - не стопорим автопилот: эта сборка будет простой.
      if (!assets) style = "simple";
    }
    if (!assets) {
      const poolCount = Math.max(claimedItems.length * 3, claimedItems.length + 8);
      const generated = await hooksFor({
        niche: profile?.niche ?? null,
        nicheSubtype: profile?.niche_subtype ?? null,
        lang: args.lang,
        tone,
        count: poolCount,
        product: profile?.brief_product ?? "",
        audience: profile?.brief_audience ?? "",
        notes: profile?.brief_notes ?? [],
        about: profile?.about ?? "",
        unpack,
        avoid: hooksForPrompt(recentHooks),
        deadline,
      });
      // С распаковкой запас - заготовки под человека; общие заготовки направления - только последними.
      const templates = [
        ...(unpack?.hookAngles ?? []),
        ...templateHooks(profile?.niche ?? null, "", poolCount, args.lang, tone),
      ];
      const usedHooks = withUserHistory(
        await usedHooksByPath(args.db, uniquePaths),
        uniquePaths,
        recentHooks,
      );
      const savedItems = freshOnboardingHeadlines(onboarding, claimedItems.length);
      const saved = savedItems.map((item) => hookForVideo(item.text));
      const captionByHook = new Map<string, string>();
      for (const item of savedItems) {
        const hook = hookForVideo(item.text);
        const caption = item.caption.trim();
        if (hook && caption) captionByHook.set(hook, caption);
      }
      const hooks = assignUnusedHooks({
        paths: claimedItems.map((item) => item.path),
        pool: [
          ...saved,
          ...generated.map((hook) => hookForVideo(hook)),
          ...templates.map((hook) => hookForVideo(hook)),
        ],
        usedByPath: usedHooks,
      });
      const takenSaved = saved.filter((hook) => hooks.includes(hook)).length;
      if (onboarding && takenSaved > 0)
        await markOnboardingHeadlinesUsed(args.userId, onboarding.used + takenSaved);
      const words = codeWordsForAutopilot(
        parseCodeWordMode(profile?.code_word_mode),
        profile?.code_word,
        profile?.code_word_reward,
        claimedItems.length,
      );
      assets = claimedItems.map((item, i) => {
        const hook = hookForVideo(hooks[i] ?? "");
        const postCaption = captionByHook.get(hook);
        return {
          path: item.path,
          name: item.name,
          size: item.size,
          contentType: item.contentType,
          hookText: hook,
          ...(postCaption ? { postCaption } : {}),
          ...(words.words[i] ? { codeWord: words.words[i] } : {}),
          ...(words.rewards[i] ? { codeWordReward: words.rewards[i] } : {}),
        };
      });
    }

    const queued = await queueRegularReelBatch({
      supabase: args.db,
      userId: args.userId,
      assets,
      niche: normalizeNicheId(profile?.niche),
      lang: args.lang,
      remember: false,
      ...(style === "scenario" ? { style } : {}),
    });

    if (!queued.ok) {
      claimedSettled = true;
      await markBackings(args.db, args.userId, claimed, {
        autopilot_status: queued.paymentRequired ? "skipped" : "failed",
        autopilot_error: (queued.error ?? "error").slice(0, 500),
        autopilot_started_at: null,
      });
      return {
        available: true,
        enabled: true,
        queued: 0,
        leftover,
        pendingLeft: leftover,
        paymentRequired: queued.paymentRequired,
        error: queued.error,
        buffer,
        freeBackings: eligible.length,
        shortage,
      };
    }

    claimedSettled = true;
    const now = new Date().toISOString();
    await markBackings(args.db, args.userId, claimed, {
      autopilot_status: "done",
      autopilot_batch_id: queued.id,
      autopilot_error: null,
      autopilot_started_at: now,
      last_used_at: now,
    });
    const nextCursor = claimedItems[claimedItems.length - 1]!.path;
    await saveCursor(args.userId, nextCursor);
    if (reelType.editable) await saveAutopilotReelTypeLast(args.userId, style);

    return {
      available: true,
      enabled: true,
      queued: claimedItems.length,
      batchId: queued.id,
      style,
      leftover,
      pendingLeft: leftover,
      buffer,
      freeBackings: eligible.length,
      shortage,
    };
  } catch (e) {
    console.error("autopilot run aborted", e instanceof Error ? e.message : e);
    return {
      available: true,
      enabled: true,
      queued: 0,
      leftover,
      pendingLeft: leftover,
      buffer,
      freeBackings: eligible.length,
      shortage,
      error:
        e instanceof Error ? e.message.slice(0, 500) : "Сборка оборвалась до постановки в очередь.",
    };
  } finally {
    if (!claimedSettled) {
      await markBackings(args.db, args.userId, claimed, {
        autopilot_status: "failed",
        autopilot_error: "Сборка оборвалась до постановки в очередь.",
        autopilot_started_at: null,
      });
    }
  }
}

export type AutopilotLibrary = {
  library: AutopilotBacking[];
  usable: AutopilotBacking[];
  /** Подложки из воронки нового пользователя: в «Подложках для видео» они есть, но автопилот их не берёт. */
  funnelCount: number;
};

/** Библиотека автопилота в порядке загрузки: все свои подложки и те, что можно взять в круг. */
export async function loadAutopilotLibrary(db: Db, userId: string): Promise<AutopilotLibrary> {
  await discoverBrokenBackings(db, userId);
  const withBroken = await db
    .from("user_backings")
    .select(
      "object_path, file_name, file_size, content_type, autopilot_status, autopilot_started_at, autopilot_broken",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  const { data, error } =
    withBroken.error && isMissingColumn(withBroken.error)
      ? await db
          .from("user_backings")
          .select(
            "object_path, file_name, file_size, content_type, autopilot_status, autopilot_started_at",
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: true })
      : withBroken;
  if (error) {
    if (!isMissingColumn(error) && !isMissingRelation(error))
      console.error("autopilot library load failed", error.message);
    return { library: [], usable: [], funnelCount: 0 };
  }
  const now = Date.now();
  let funnelCount = 0;
  const library: AutopilotBacking[] = [];
  const usable: AutopilotBacking[] = [];
  for (const row of data ?? []) {
    if (isFunnelSourcePath(userId, row.object_path)) funnelCount += 1;
    if (!isAutopilotSourcePath(userId, row.object_path)) continue;
    const item = {
      path: row.object_path,
      name: row.file_name,
      size: row.file_size,
      contentType: row.content_type,
    };
    library.push(item);
    const broken = (row as { autopilot_broken?: boolean | null }).autopilot_broken === true;
    if (broken) continue;
    if (!canResumeAutopilotStatus(row.autopilot_status, row.autopilot_started_at, now)) continue;
    usable.push(item);
  }
  return { library, usable, funnelCount };
}

/** Подложки, которые можно взять в круг (порядок загрузки, без битых и занятых). */
export async function loadUnassembledAutopilotItems(
  db: Db,
  userId: string,
): Promise<AutopilotBacking[]> {
  return (await loadAutopilotLibrary(db, userId)).usable;
}

/** @deprecated имя оставлено для вызовов resume: берём подложки круга. */
export const loadPendingAutopilotItems = loadUnassembledAutopilotItems;

/** Снимает отложенную автопубликацию, чтобы ролики ждали ручного «Опубликовать». */
export async function cancelScheduledAutoPublish(userId: string): Promise<{ cancelled: number }> {
  // Посты автопилот ставил своим ключом человека (1.470) - им же и снимаем. Общий ключ сайта не трогаем.
  const { loadUserZernioKey } = await import("./zernio-key.server");
  const key = await loadUserZernioKey(userId);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: allBatches, error: batchError } = await supabaseAdmin
    .from("reel_batches")
    .select("id, kind")
    .eq("user_id", userId);
  // Клипы из «Нарезки видео» (0042) человек ставил сам - выключение автопилота их не снимает.
  const batches = (allBatches ?? []).filter((row) => row.kind !== "cuts");
  if (batchError || !batches.length) {
    if (batchError) console.error("autopilot cancel batches failed", batchError.message);
    return { cancelled: 0 };
  }
  const ids = batches.map((row) => row.id);
  // Снимаем только то, что поставил сам автопилот (0096, autopilot_scheduled): посты, которые человек
  // опубликовал кнопкой «Опубликовать», остаются. Колонки нет - ничего не снимаем.
  const { data: outputs, error: outError } = await supabaseAdmin
    .from("reel_batch_outputs")
    .select("id, publish_status, scheduled_for, zernio_post_id")
    .in("batch_id", ids)
    .eq("publish_status", "scheduled")
    .eq("autopilot_scheduled" as never, true as never);
  if (outError) {
    if (!isMissingColumn(outError)) console.error("autopilot cancel outputs failed", outError.message);
    return { cancelled: 0 };
  }
  const rows = outputs ?? [];
  if (!rows.length) return { cancelled: 0 };
  // Без ключа Zernio посты не снимаются: календарь не очищаем, иначе в очереди останутся сироты.
  if (!key) {
    console.error("autopilot cancel skipped: no zernio key");
    return { cancelled: 0 };
  }
  const { loadPublications, upsertPublications, updateOutputPublishStatus } =
    await import("./publish-status.server");
  const { canClearAfterZernioCancel, scheduledZernioPostIds } = await import("./publish-status");
  const { deleteVideoPost } = await import("./zernio.server");
  const { PUBLISH_NETWORKS } = await import("./publish-targets");
  const { byOutput } = await loadPublications(
    supabaseAdmin,
    rows.map((row) => row.id),
  );
  let cancelled = 0;
  for (const row of rows) {
    const pubs = byOutput.get(row.id) ?? [];
    const postIds = scheduledZernioPostIds(pubs, [...PUBLISH_NETWORKS]);
    const leftover = typeof row.zernio_post_id === "string" ? row.zernio_post_id.trim() : "";
    if (leftover && !postIds.includes(leftover)) postIds.push(leftover);
    const results: ("ok" | "missing" | "rejected")[] = [];
    for (const postId of postIds) {
      const result = await deleteVideoPost(key, postId);
      results.push(result);
      if (result === "rejected") console.error("autopilot cancel zernio rejected", postId);
    }
    if (!canClearAfterZernioCancel(results)) continue;
    const cleared = pubs.map((pub) =>
      pub.status === "scheduled"
        ? { ...pub, status: "none" as const, zernioPostId: null, scheduledFor: null, error: null }
        : pub,
    );
    await upsertPublications(supabaseAdmin, row.id, cleared);
    await updateOutputPublishStatus(supabaseAdmin, row.id, cleared);
    await supabaseAdmin
      .from("reel_batch_outputs")
      .update({ publish_status: "none", zernio_post_id: null, autopilot_scheduled: false } as never)
      .eq("id", row.id)
      .eq("publish_status", "scheduled");
    cancelled += 1;
  }
  return { cancelled };
}

export { loadAutopilotFlag };
