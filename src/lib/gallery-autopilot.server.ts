/**
 * Сервер автопилота: собирает свободные подложки в ролики с хуками и держит
 * буфер на завтра (по числу слотов публикации). Один заход - одна пачка до UPLOAD_MAX;
 * остаток добирается при следующем вызове или при открытии кабинета.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hasActiveSubscription } from "./subscription";
import {
  COUNTED_BATCH_STATUSES,
  DEMO_LIMIT_MESSAGE,
  canCreateBatch,
  remainingDemoVideos,
  usedVideosFromBatches,
} from "./demo-limit";
import { finalizeHooks, hookForVideo, templateHooks } from "./hook-text";
import { parseCodeWordMode } from "./code-words";
import { isNicheId, type HookLang } from "./cabinet-content";
import { isMissingColumn } from "./reel-batches.functions";
import { queueRegularReelBatch, type RegularBatchAsset } from "./reel-batches.functions";
import {
  AUTOPILOT_STALE_MS,
  autopilotRoom,
  backingShortage,
  canResumeAutopilotStatus,
  codeWordsForAutopilot,
  eligibleAutopilotItems,
  isAutopilotSourcePath,
  takeAutopilotChunk,
  tomorrowBuffer,
  type TomorrowBuffer,
} from "./gallery-autopilot";
import { parsePostingSlots } from "./calendar-slots";
import { isMissingRelation } from "./reach-section";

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

async function loadAutopilotFlag(db: Db, userId: string): Promise<{ available: boolean; enabled: boolean }> {
  const { data, error } = await db.from("profiles").select("gallery_autopilot").eq("user_id", userId).maybeSingle();
  if (error && isMissingColumn(error)) return { available: false, enabled: false };
  if (error) {
    console.error("gallery autopilot flag failed", error.message);
    return { available: false, enabled: false };
  }
  return { available: true, enabled: data?.gallery_autopilot !== false };
}


export async function loadTomorrowBuffer(db: Db, userId: string): Promise<TomorrowBuffer> {
  const { data: profile } = await db.from("profiles").select("posting_slots").eq("user_id", userId).maybeSingle();
  const slots = parsePostingSlots(profile?.posting_slots);
  const { data: batches, error: batchError } = await db
    .from("reel_batches")
    .select("id, source_count, status")
    .eq("user_id", userId);
  if (batchError) console.error("autopilot buffer batches failed", batchError.message);
  const list = batches ?? [];
  const inWork = list.filter((row) => row.status === "queued" || row.status === "processing");
  const pipelineFromWork = inWork.reduce((sum, row) => sum + (row.source_count ?? 0), 0);
  const ids = list.map((row) => row.id);
  let scheduledFor: (string | null)[] = [];
  let unscheduledReady = 0;
  if (ids.length) {
    const { data: outputs, error } = await db.from("reel_batch_outputs").select("scheduled_for, batch_id").in("batch_id", ids);
    if (error) console.error("autopilot buffer outputs failed", error.message);
    scheduledFor = (outputs ?? []).map((row) => row.scheduled_for);
    unscheduledReady = (outputs ?? []).filter((row) => !row.scheduled_for).length;
  }
  return tomorrowBuffer({
    slotsPerDay: slots.length,
    scheduledFor,
    inPipeline: pipelineFromWork + unscheduledReady,
  });
}

async function usedAssetPaths(db: Db, paths: string[]): Promise<Set<string>> {
  if (!paths.length) return new Set();
  const { data, error } = await db.from("reel_batch_assets").select("object_path").in("object_path", paths);
  if (error) console.error("autopilot used paths failed", error.message);
  return new Set((data ?? []).map((row) => row.object_path));
}

type StatusRow = { object_path: string; autopilot_status: string | null; autopilot_started_at: string | null };

async function loadStatuses(db: Db, userId: string, paths: string[]): Promise<Map<string, { status: string | null; startedAt: string | null }>> {
  const map = new Map<string, { status: string | null; startedAt: string | null }>();
  if (!paths.length) return map;
  const { data, error } = await db
    .from("user_backings")
    .select("object_path, autopilot_status, autopilot_started_at")
    .eq("user_id", userId)
    .in("object_path", paths);
  if (error) {
    if (!isMissingColumn(error) && !isMissingRelation(error)) console.error("autopilot status load failed", error.message);
    return map;
  }
  for (const row of (data ?? []) as unknown as StatusRow[]) {
    map.set(row.object_path, { status: row.autopilot_status, startedAt: row.autopilot_started_at });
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
    if (!isMissingColumn(error) && !isMissingRelation(error)) console.error("autopilot status save failed", error.message);
    return [];
  }
  return (data ?? []).map((row) => row.object_path);
}

async function claimChunk(db: Db, userId: string, paths: string[], lang: HookLang, nowIso: string): Promise<string[]> {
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
    .or(`autopilot_status.is.null,autopilot_status.eq.pending,autopilot_status.eq.failed,and(autopilot_status.eq.running,autopilot_started_at.lt.${staleBefore})`)
    .select("object_path");
  if (error) {
    if (!isMissingColumn(error) && !isMissingRelation(error)) console.error("autopilot claim failed", error.message);
    return [];
  }
  return (data ?? []).map((row) => row.object_path);
}

async function hooksFor(args: {
  niche: string | null;
  lang: HookLang;
  tone: "ty" | "vy";
  count: number;
  product: string;
  audience: string;
  notes: string[];
  about: string;
}): Promise<string[]> {
  const opts = { niche: isNicheId(args.niche) ? args.niche : args.niche, codeWord: "", count: args.count, lang: args.lang, tone: args.tone };
  try {
    const { generateBriefHooks } = await import("./niche-hooks.server");
    const raw = await generateBriefHooks(
      {
        niche: args.niche,
        codeWord: "",
        product: args.product,
        audience: args.audience,
        tone: args.tone,
        notes: args.notes,
        about: args.about,
        lang: args.lang,
      },
      args.count,
    );
    return finalizeHooks(raw, opts);
  } catch (e) {
    console.error("autopilot hooks failed, using templates", e instanceof Error ? e.message : e);
    return templateHooks(args.niche, "", args.count, args.lang, args.tone);
  }
}

export async function runGalleryAutopilot(args: {
  db: Db;
  userId: string;
  items: readonly AutopilotBacking[];
  lang: HookLang;
  /** Если true, берём ещё и незавершённые (pending/failed/зависшие). */
  resume?: boolean;
}): Promise<AutopilotRunResult> {
  const flag = await loadAutopilotFlag(args.db, args.userId);
  if (!flag.available) return { ...EMPTY };
  if (!flag.enabled) return { ...EMPTY, available: true, enabled: false };

  const candidates = args.items.filter((item) => isAutopilotSourcePath(args.userId, item.path));
  if (!candidates.length) return { ...EMPTY, available: true, enabled: true };

  const paths = candidates.map((item) => item.path);
  const used = await usedAssetPaths(args.db, paths);
  const statuses = await loadStatuses(args.db, args.userId, paths);
  const eligible = eligibleAutopilotItems({
    userId: args.userId,
    items: candidates,
    usedPaths: used,
    statusOf: (path) => statuses.get(path),
  }).filter((item) => {
    const row = statuses.get(item.path);
    if (!row?.status) return true;
    return args.resume ? canResumeAutopilotStatus(row.status, row.startedAt) : row.status !== "failed";
  });
  if (!eligible.length) return { ...EMPTY, available: true, enabled: true };

  const { data: profile, error: profileError } = await args.db
    .from("profiles")
    .select(
      "subscription_status, subscription_expires_at, niche, code_word, code_word_mode, code_word_reward, about, brief_product, brief_audience, brief_tone, brief_notes",
    )
    .eq("user_id", args.userId)
    .maybeSingle();
  if (profileError) {
    console.error("autopilot profile failed", profileError.message);
    return { ...EMPTY, available: true, enabled: true, error: "Не удалось проверить тариф. Попробуй ещё раз." };
  }
  const active = hasActiveSubscription(profile);
  let remainingDemo = 0;
  if (!active) {
    const { data: counted, error: countError } = await args.db
      .from("reel_batches")
      .select("source_count, status")
      .eq("user_id", args.userId)
      .in("status", [...COUNTED_BATCH_STATUSES]);
    if (countError) {
      console.error("autopilot demo count failed", countError.message);
      return { ...EMPTY, available: true, enabled: true, error: "Не удалось проверить тариф. Попробуй ещё раз." };
    }
    remainingDemo = remainingDemoVideos(usedVideosFromBatches(counted));
    if (!canCreateBatch({ active, usedVideos: usedVideosFromBatches(counted) })) {
      return {
        available: true,
        enabled: true,
        queued: 0,
        leftover: eligible.length,
        pendingLeft: 0,
        paymentRequired: true,
        error: DEMO_LIMIT_MESSAGE,
      };
    }
  }

  const buffer = await loadTomorrowBuffer(args.db, args.userId);
  const want = buffer.assemble;
  const room = Math.min(autopilotRoom({ active, remainingDemo }), want);
  const { take, leftover } = takeAutopilotChunk(eligible, room);
  const shortage = backingShortage(want, eligible.length);
  if (!take.length) {
    return {
      available: true,
      enabled: true,
      queued: 0,
      leftover,
      pendingLeft: leftover,
      paymentRequired: !active && remainingDemo <= 0,
      error: !active && remainingDemo <= 0 ? DEMO_LIMIT_MESSAGE : undefined,
      buffer,
      freeBackings: eligible.length,
      shortage,
    };
  }

  await markBackings(args.db, args.userId, take.map((item) => item.path), {
    autopilot_status: "pending",
    autopilot_error: null,
    autopilot_lang: args.lang,
  });
  const claimed = await claimChunk(
    args.db,
    args.userId,
    take.map((item) => item.path),
    args.lang,
    new Date().toISOString(),
  );
  const claimedItems = take.filter((item) => claimed.includes(item.path));
  if (!claimedItems.length) {
    return { available: true, enabled: true, queued: 0, leftover, pendingLeft: leftover, buffer, freeBackings: eligible.length, shortage };
  }

  const tone = profile?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
  const hooks = await hooksFor({
    niche: profile?.niche ?? null,
    lang: args.lang,
    tone,
    count: claimedItems.length,
    product: profile?.brief_product ?? "",
    audience: profile?.brief_audience ?? "",
    notes: profile?.brief_notes ?? [],
    about: profile?.about ?? "",
  });
  const words = codeWordsForAutopilot(
    parseCodeWordMode(profile?.code_word_mode),
    profile?.code_word,
    profile?.code_word_reward,
    claimedItems.length,
  );

  const assets: RegularBatchAsset[] = claimedItems.map((item, i) => ({
    path: item.path,
    name: item.name,
    size: item.size,
    contentType: item.contentType,
    hookText: hookForVideo(hooks[i] ?? ""),
    ...(words.words[i] ? { codeWord: words.words[i] } : {}),
    ...(words.rewards[i] ? { codeWordReward: words.rewards[i] } : {}),
  }));

  const queued = await queueRegularReelBatch({
    supabase: args.db,
    userId: args.userId,
    assets,
    niche: isNicheId(profile?.niche) ? profile!.niche : null,
    lang: args.lang,
    remember: false,
  });

  if (!queued.ok) {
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

  const now = new Date().toISOString();
  await markBackings(args.db, args.userId, claimed, {
    autopilot_status: "done",
    autopilot_batch_id: queued.id,
    autopilot_error: null,
    autopilot_started_at: now,
    last_used_at: now,
  });

  return {
    available: true,
    enabled: true,
    queued: claimedItems.length,
    batchId: queued.id,
    leftover,
    pendingLeft: leftover,
    buffer,
    freeBackings: eligible.length,
    shortage,
  };
}

/** Свободные подложки библиотеки: ещё не ушли в ролик и не из воронки. */
export async function loadUnassembledAutopilotItems(db: Db, userId: string): Promise<AutopilotBacking[]> {
  const { data, error } = await db
    .from("user_backings")
    .select("object_path, file_name, file_size, content_type, autopilot_status, autopilot_started_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(24);
  if (error) {
    if (!isMissingColumn(error) && !isMissingRelation(error)) console.error("autopilot library load failed", error.message);
    return [];
  }
  const rows = (data ?? []).filter((row) => isAutopilotSourcePath(userId, row.object_path));
  const used = await usedAssetPaths(db, rows.map((row) => row.object_path));
  const now = Date.now();
  return rows
    .filter((row) => !used.has(row.object_path))
    .filter((row) => canResumeAutopilotStatus(row.autopilot_status, row.autopilot_started_at, now))
    .map((row) => ({
      path: row.object_path,
      name: row.file_name,
      size: row.file_size,
      contentType: row.content_type,
    }));
}

/** @deprecated имя оставлено для вызовов resume: теперь берём все свободные подложки. */
export const loadPendingAutopilotItems = loadUnassembledAutopilotItems;

/** Снимает отложенную автопубликацию, чтобы ролики ждали ручного «Опубликовать». */
export async function cancelScheduledAutoPublish(userId: string): Promise<{ cancelled: number }> {
  const key = process.env["ZERNIO_API_KEY"];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: batches, error: batchError } = await supabaseAdmin
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId);
  if (batchError || !batches?.length) {
    if (batchError) console.error("autopilot cancel batches failed", batchError.message);
    return { cancelled: 0 };
  }
  const ids = batches.map((row) => row.id);
  const { data: outputs, error: outError } = await supabaseAdmin
    .from("reel_batch_outputs")
    .select("id, publish_status, scheduled_for, zernio_post_id")
    .in("batch_id", ids)
    .eq("publish_status", "scheduled");
  if (outError) {
    console.error("autopilot cancel outputs failed", outError.message);
    return { cancelled: 0 };
  }
  const rows = outputs ?? [];
  if (!rows.length) return { cancelled: 0 };
  const { loadPublications, upsertPublications, updateOutputPublishStatus } = await import("./publish-status.server");
  const { scheduledZernioPostIds } = await import("./publish-status");
  const { deleteVideoPost } = await import("./zernio.server");
  const { PUBLISH_NETWORKS } = await import("./publish-targets");
  const { byOutput } = await loadPublications(supabaseAdmin, rows.map((row) => row.id));
  let cancelled = 0;
  for (const row of rows) {
    const pubs = byOutput.get(row.id) ?? [];
    const postIds = scheduledZernioPostIds(pubs, [...PUBLISH_NETWORKS]);
    if (key) {
      for (const postId of postIds) {
        const result = await deleteVideoPost(key, postId);
        if (result === "rejected") console.error("autopilot cancel zernio rejected", postId);
      }
    }
    const cleared = pubs.map((pub) =>
      pub.status === "scheduled"
        ? { ...pub, status: "none" as const, zernioPostId: null, scheduledFor: null, error: null }
        : pub,
    );
    await upsertPublications(supabaseAdmin, row.id, cleared);
    await updateOutputPublishStatus(supabaseAdmin, row.id, cleared);
    await supabaseAdmin.from("reel_batch_outputs").update({ publish_status: "none", zernio_post_id: null }).eq("id", row.id).eq("publish_status", "scheduled");
    cancelled += 1;
  }
  return { cancelled };
}

export { loadAutopilotFlag };
