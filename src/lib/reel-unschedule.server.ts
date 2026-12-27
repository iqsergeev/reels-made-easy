/**
 * «Убрать из плана»: снимает запланированный ролик с медиаплана и отменяет его отложенную
 * публикацию во внешних сетях, не удаляя сам файл - ролик остаётся в «Моём контенте».
 *
 * Поддерживает готовые ролики и загруженные MP4 (reel_batch_outputs) и AI-ролики из
 * «Моего контента» (generated_content, слот в params.mediaplan_at).
 * Уже опубликованный или публикующийся ролик снять нельзя.
 * Если внешнюю отложенную публикацию снять не удалось, в базе ничего не меняем:
 * иначе ролик вышел бы, хотя в кабинете его уже нет в плане.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformPublication } from "./publish-status";

export type UnscheduleError = "notFound" | "locked" | "publish" | "save";

export type UnscheduleResult =
  | {
      ok: true;
      reelId: string;
      source: "reel" | "ai";
      /** Ролик уже не стоял в плане - ничего не меняли. */
      alreadyUnplanned: boolean;
      /** Была ли отложенная публикация во внешних сетях. */
      externalScheduled: boolean;
      /** Внешние отложенные публикации сняты (или их не было). */
      externalCancelled: boolean;
      cancelledPostIds: string[];
      planStatus: "unplanned";
      publishStatus: "none" | string;
      previousScheduledFor: string | null;
      fileKept: true;
    }
  | { ok: false; error: UnscheduleError };

export type DeletePostResult = "ok" | "missing" | "rejected";

export type UnscheduleDeps = {
  /** Ролик из reel_batch_outputs, только если он принадлежит пользователю. */
  loadOutput: (
    userId: string,
    reelId: string,
  ) => Promise<{
    id: string;
    publish_status: string;
    scheduled_for: string | null;
    zernio_post_id: string | null;
  } | null>;
  loadPublications: (outputId: string) => Promise<PlatformPublication[]>;
  /** AI-ролик из generated_content пользователя (только video/avatar). null - нет такого. */
  loadGenerated: (
    userId: string,
    reelId: string,
  ) => Promise<{ id: string; kind: string; params: Record<string, unknown> } | null>;
  loadKey: (userId: string) => Promise<string | null>;
  deletePost: (key: string, postId: string) => Promise<DeletePostResult>;
  /** Переводит строки публикаций «в очереди» в none и очищает их пост и время. */
  clearScheduledPublications: (outputId: string) => Promise<boolean>;
  /** scheduled_for = null, publish_status = none, zernio_post_id = null. Файл не трогаем. */
  clearOutputPlan: (outputId: string) => Promise<boolean>;
  saveGeneratedParams: (
    userId: string,
    id: string,
    params: Record<string, unknown>,
  ) => Promise<boolean>;
};

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function cancelExternal(
  userId: string,
  postIds: string[],
  deps: UnscheduleDeps,
): Promise<{ ok: true } | { ok: false }> {
  if (!postIds.length) return { ok: true };
  const key = await deps.loadKey(userId);
  if (!key) return { ok: false };
  for (const postId of postIds) {
    let result: DeletePostResult;
    try {
      result = await deps.deletePost(key, postId);
    } catch {
      result = "rejected";
    }
    if (result !== "ok" && result !== "missing") return { ok: false };
  }
  return { ok: true };
}

export async function unscheduleReel(
  p: { userId: string; reelId: string },
  deps: UnscheduleDeps,
): Promise<UnscheduleResult> {
  const output = await deps.loadOutput(p.userId, p.reelId);
  if (output) return unscheduleOutput(p.userId, output, deps);
  const gen = await deps.loadGenerated(p.userId, p.reelId);
  if (gen) return unscheduleGenerated(p.userId, gen, deps);
  return { ok: false, error: "notFound" };
}

async function unscheduleOutput(
  userId: string,
  row: NonNullable<Awaited<ReturnType<UnscheduleDeps["loadOutput"]>>>,
  deps: UnscheduleDeps,
): Promise<UnscheduleResult> {
  const pubs = await deps.loadPublications(row.id);
  if (
    row.publish_status === "published" ||
    row.publish_status === "publishing" ||
    pubs.some((pub) => pub.status === "published" || pub.status === "publishing")
  )
    return { ok: false, error: "locked" };

  const queued = pubs.filter((pub) => pub.status === "scheduled");
  const externallyScheduled = row.publish_status === "scheduled" || queued.length > 0;
  const inPlan = Boolean(row.scheduled_for) || externallyScheduled;
  if (!inPlan) {
    return {
      ok: true,
      reelId: row.id,
      source: "reel",
      alreadyUnplanned: true,
      externalScheduled: false,
      externalCancelled: true,
      cancelledPostIds: [],
      planStatus: "unplanned",
      publishStatus: row.publish_status || "none",
      previousScheduledFor: null,
      fileKept: true,
    };
  }

  const postIds = [
    ...new Set(
      [...queued.map((q) => q.zernioPostId), externallyScheduled ? row.zernio_post_id : null]
        .map(clean)
        .filter(Boolean),
    ),
  ];
  const cancelled = await cancelExternal(userId, postIds, deps);
  if (!cancelled.ok) return { ok: false, error: "publish" };

  if (queued.length || pubs.some((pub) => pub.status === "scheduled")) {
    if (!(await deps.clearScheduledPublications(row.id))) return { ok: false, error: "save" };
  }
  if (!(await deps.clearOutputPlan(row.id))) return { ok: false, error: "save" };

  return {
    ok: true,
    reelId: row.id,
    source: "reel",
    alreadyUnplanned: false,
    externalScheduled: externallyScheduled && postIds.length > 0,
    externalCancelled: true,
    cancelledPostIds: postIds,
    planStatus: "unplanned",
    publishStatus: "none",
    previousScheduledFor: row.scheduled_for,
    fileKept: true,
  };
}

async function unscheduleGenerated(
  userId: string,
  gen: { id: string; kind: string; params: Record<string, unknown> },
  deps: UnscheduleDeps,
): Promise<UnscheduleResult> {
  const { generatedPlannedAt } = await import("./mediaplan-send");
  const plannedAt = generatedPlannedAt(gen.params);
  const status = clean(gen.params["publish_status"]);
  if (status === "published" || status === "partial" || status === "publishing")
    return { ok: false, error: "locked" };
  const postId = clean(gen.params["zernio_post_id"]);
  const externallyScheduled = status === "scheduled" && Boolean(postId);
  if (!plannedAt && !externallyScheduled) {
    return {
      ok: true,
      reelId: gen.id,
      source: "ai",
      alreadyUnplanned: true,
      externalScheduled: false,
      externalCancelled: true,
      cancelledPostIds: [],
      planStatus: "unplanned",
      publishStatus: status || "none",
      previousScheduledFor: null,
      fileKept: true,
    };
  }
  const postIds = externallyScheduled ? [postId] : [];
  const cancelled = await cancelExternal(userId, postIds, deps);
  if (!cancelled.ok) return { ok: false, error: "publish" };
  const next = { ...gen.params };
  delete next["mediaplan_at"];
  if (externallyScheduled) {
    delete next["zernio_post_id"];
    next["publish_status"] = "none";
  }
  if (!(await deps.saveGeneratedParams(userId, gen.id, next))) return { ok: false, error: "save" };
  return {
    ok: true,
    reelId: gen.id,
    source: "ai",
    alreadyUnplanned: false,
    externalScheduled: externallyScheduled,
    externalCancelled: true,
    cancelledPostIds: postIds,
    planStatus: "unplanned",
    publishStatus: externallyScheduled ? "none" : status || "none",
    previousScheduledFor: plannedAt,
    fileKept: true,
  };
}

export async function realUnscheduleDeps(): Promise<UnscheduleDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as SupabaseClient;
  return {
    loadOutput: async (userId, reelId) => {
      const { data: batches } = await admin.from("reel_batches").select("id").eq("user_id", userId);
      const ids = ((batches ?? []) as { id: string }[]).map((b) => b.id);
      if (!ids.length) return null;
      const { data } = await admin
        .from("reel_batch_outputs")
        .select("id, publish_status, scheduled_for, zernio_post_id" as never)
        .eq("id", reelId)
        .in("batch_id", ids)
        .maybeSingle();
      return (data as unknown as Awaited<ReturnType<UnscheduleDeps["loadOutput"]>>) ?? null;
    },
    loadPublications: async (outputId) => {
      const { loadPublications } = await import("./publish-status.server");
      return (await loadPublications(admin as never, [outputId])).byOutput.get(outputId) ?? [];
    },
    loadGenerated: async (userId, reelId) => {
      const { data } = await admin
        .from("generated_content")
        .select("id, kind, params")
        .eq("id", reelId)
        .eq("user_id", userId)
        .maybeSingle();
      const row = data as { id: string; kind: string; params: unknown } | null;
      if (!row) return null;
      const { isGeneratedReelKind } = await import("./generated-caption");
      if (!isGeneratedReelKind(row.kind)) return null;
      const params =
        row.params && typeof row.params === "object" && !Array.isArray(row.params)
          ? { ...(row.params as Record<string, unknown>) }
          : {};
      return { id: row.id, kind: row.kind, params };
    },
    loadKey: async (userId) => {
      const { zernioKeyOf } = await import("./zernio-key.server");
      return (await zernioKeyOf(userId)) ?? null;
    },
    deletePost: async (key, postId) => {
      const { deleteVideoPost } = await import("./zernio.server");
      return deleteVideoPost(key, postId);
    },
    clearScheduledPublications: async (outputId) => {
      const { error } = await admin
        .from("reel_output_publications")
        .update({
          status: "none",
          zernio_post_id: null,
          scheduled_for: null,
          error_message: null,
          updated_at: new Date().toISOString(),
        } as never)
        .eq("output_id", outputId)
        .eq("status", "scheduled");
      if (error) console.error("reel unschedule publications failed", error.message);
      return !error;
    },
    clearOutputPlan: async (outputId) => {
      const { error } = await admin
        .from("reel_batch_outputs")
        .update({
          scheduled_for: null,
          publish_status: "none",
          zernio_post_id: null,
          autopilot_scheduled: false,
        } as never)
        .eq("id", outputId)
        .neq("publish_status", "published");
      if (error) console.error("reel unschedule save failed", error.message);
      return !error;
    },
    saveGeneratedParams: async (userId, id, params) => {
      const { data, error } = await admin
        .from("generated_content")
        .update({ params: params as never })
        .eq("id", id)
        .eq("user_id", userId)
        .select("id");
      if (error) console.error("reel unschedule generated save failed", error.message);
      return !error && Boolean(data?.length);
    },
  };
}

/** Серверный вызов: снять ролик пользователя с плана. */
export async function unscheduleReelForUser(
  userId: string,
  reelId: string,
): Promise<UnscheduleResult> {
  return unscheduleReel({ userId, reelId }, await realUnscheduleDeps());
}
