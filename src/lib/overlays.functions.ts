import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEMO_LIMIT_MESSAGE } from "./demo-limit";
import { isOverlayPhotoMime, OVERLAY_PHOTO_MAX_BYTES } from "./overlay-upload-client";
import {
  buildOverlayStoragePath,
  canUploadOverlay,
  computeOverlayUpsellStatus,
  countActiveUserOverlays,
  countTodayAutogenRuns,
  generateScenarioScriptForUser,
  isAllowedOverlayMime,
  isDemoLimitDbError,
  loadScenarioAuthorContext,
  OVERLAY_MAX_DURATION_SEC,
  OVERLAY_MAX_FILE_BYTES,
  OVERLAYS_BUCKET,
  resolveUserOverlayTier,
  signOverlayItem,
  type OverlayUpsellStatus,
  type UserOverlayItem,
  type UserOverlayRow,
} from "./overlays.server";
import type { ScenarioScriptPackage, ScenarioValidationResult } from "./scenario-script-template";

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

const uploadSchema = z.object({
  fileName: z.string().min(1).max(200),
  size: z.number().int().positive().max(OVERLAY_MAX_FILE_BYTES),
  mime: z.string().min(3).max(100),
});

export const uploadOverlay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => uploadSchema.parse(d))
  .handler(async ({ data, context }): Promise<
    | { ok: true; overlayId: string; filePath: string; uploadUrl: string; token: string }
    | { ok: false; error: string; limitReached?: boolean }
  > => {
    const userId = context.userId;
    const photo = isOverlayPhotoMime(data.mime);
    if (!photo && !isAllowedOverlayMime(data.mime)) {
      return { ok: false, error: "Поддерживаются видео MP4, MOV, WebM и фото JPG, PNG, HEIC." };
    }
    if (photo && data.size > OVERLAY_PHOTO_MAX_BYTES) {
      return { ok: false, error: "Фото слишком большое (максимум 30 МБ)." };
    }
    const db = await admin();
    const [tier, activeCount] = await Promise.all([
      resolveUserOverlayTier(db, userId),
      countActiveUserOverlays(db, userId),
    ]);
    const allowed = canUploadOverlay({ tier, activeUploadsCount: activeCount });
    if (!allowed.ok) {
      return { ok: false, error: allowed.error, limitReached: true };
    }

    const overlayId = crypto.randomUUID();
    const filePath = photo ? `${userId}/${overlayId}-photo` : buildOverlayStoragePath(userId, overlayId, data.fileName);
    const { error: insertErr } = await db.from("user_overlays").insert({
      id: overlayId,
      user_id: userId,
      file_path: filePath,
      file_name: data.fileName.slice(0, 200),
      file_size: data.size,
      content_type: data.mime.split(";")[0]?.trim() || "video/mp4",
    });
    if (insertErr) {
      if (isDemoLimitDbError(insertErr.message)) {
        return { ok: false, error: DEMO_LIMIT_MESSAGE, limitReached: true };
      }
      return { ok: false, error: "Не получилось создать запись для подложки. Попробуй ещё раз." };
    }

    const signed = await db.storage.from(OVERLAYS_BUCKET).createSignedUploadUrl(filePath);
    if (signed.error || !signed.data) {
      await db.from("user_overlays").update({ deleted_at: new Date().toISOString() }).eq("id", overlayId).eq("user_id", userId);
      return { ok: false, error: "Не получилось выдать ссылку для загрузки. Попробуй ещё раз." };
    }
    return {
      ok: true,
      overlayId,
      filePath,
      uploadUrl: signed.data.signedUrl,
      token: signed.data.token,
    };
  });

const confirmSchema = z.object({
  overlayId: z.string().uuid(),
  duration: z.number().min(0).max(OVERLAY_MAX_DURATION_SEC * 2).nullable().optional(),
  previewDataUrl: z.string().max(400_000).nullable().optional(),
  deferAutopilot: z.boolean().optional(),
});

export const confirmOverlayUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => confirmSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; overlay: UserOverlayItem } | { ok: false; error: string }> => {
    const userId = context.userId;
    const db = await admin();
    const { data: existing } = await db
      .from("user_overlays")
      .select("*")
      .eq("id", data.overlayId)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!existing) return { ok: false, error: "Подложка не найдена." };

    let row = existing as UserOverlayRow;
    if (isOverlayPhotoMime(row.content_type)) {
      const { PHOTO_OVERLAY_SECONDS, photoToOverlayVideo } = await import("./overlay-photo.server");
      const photoPath = row.file_path;
      const videoPath = `${userId}/${row.id}.mp4`;
      try {
        const src = await db.storage.from(OVERLAYS_BUCKET).download(photoPath);
        if (src.error || !src.data) throw new Error("photo missing");
        const video = await photoToOverlayVideo(new Uint8Array(await src.data.arrayBuffer()), row.content_type);
        const up = await db.storage.from(OVERLAYS_BUCKET).upload(videoPath, video, { contentType: "video/mp4", upsert: true });
        if (up.error) throw new Error(up.error.message);
        const { data: converted, error: convErr } = await db
          .from("user_overlays")
          .update({ file_path: videoPath, file_name: photoOverlayName(row.file_name), content_type: "video/mp4", file_size: video.byteLength, duration: PHOTO_OVERLAY_SECONDS })
          .eq("id", row.id)
          .eq("user_id", userId)
          .select("*")
          .single();
        if (convErr || !converted) throw new Error(convErr?.message ?? "no row");
        row = converted as UserOverlayRow;
        await db.storage.from(OVERLAYS_BUCKET).remove([photoPath]).catch(() => undefined);
      } catch (e) {
        console.error("[overlays] photo conversion failed:", e instanceof Error ? e.message.slice(0, 200) : "error");
        await db.from("user_overlays").update({ deleted_at: new Date().toISOString() }).eq("id", row.id).eq("user_id", userId);
        await db.storage.from(OVERLAYS_BUCKET).remove([photoPath, videoPath]).catch(() => undefined);
        return { ok: false, error: "Не получилось превратить фото в видео. Попробуй другое фото." };
      }
    }

    let previewPath: string | null = row.preview_path;
    if (data.previewDataUrl && data.previewDataUrl.startsWith("data:image/")) {
      const base64 = data.previewDataUrl.split(",")[1];
      if (base64) {
        const bytes = Buffer.from(base64, "base64");
        const path = `${userId}/${data.overlayId}-preview.jpg`;
        const up = await db.storage.from(OVERLAYS_BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: true });
        if (!up.error) previewPath = path;
      }
    }

    const patch: Record<string, unknown> = {};
    if (previewPath && previewPath !== row.preview_path) {
      patch["preview_path"] = previewPath;
    }
    if (typeof data.duration === "number" && Number.isFinite(data.duration) && data.duration > 0) {
      patch["duration"] = Math.round(data.duration * 100) / 100;
    }
    if (!data.deferAutopilot) {
      // Новая подложка сразу попадает в запас автопилота - счётчик «Подложек осталось» видит её.
      const { syncOverlaysToAutopilot } = await import("./overlay-autopilot-sync.server");
      await syncOverlaysToAutopilot(userId, [data.overlayId]);
      // Если автопилот включён и буфер не полон - сразу запускаем сборку и постановку в расписание.
      try {
        const [{ loadUnassembledAutopilotItems, runGalleryAutopilot }, { placeAutopilotReadyOutputs }] = await Promise.all([
          import("./gallery-autopilot.server"),
          import("./autopilot-refill.server"),
        ]);
        const items = await loadUnassembledAutopilotItems(db as never, userId);
        if (items.length) {
          await runGalleryAutopilot({ db: db as never, userId, items, lang: "ru", resume: true });
        }
        await placeAutopilotReadyOutputs(userId);
      } catch (e) {
        console.error("[overlays] autopilot trigger failed:", e instanceof Error ? e.message : e);
      }
    }
    if (Object.keys(patch).length === 0) {
      return { ok: true, overlay: await signOverlayItem(db, row) };
    }
    const { data: updated, error } = await db
      .from("user_overlays")
      .update(patch)
      .eq("id", data.overlayId)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !updated) {
      console.error("[overlays] confirmOverlayUpload update failed:", {
        overlayId: data.overlayId,
        error: error?.message ?? "no row returned",
      });
      return { ok: false, error: "Не удалось сохранить данные подложки." };
    }
    return { ok: true, overlay: await signOverlayItem(db, updated as UserOverlayRow) };
  });

const bulkFinalizeSchema = z.object({
  overlayIds: z.array(z.string().uuid()).min(1).max(150),
});

/**
 * Завершение массовой загрузки подложек: один раз копируем всю партию в запас автопилота
 * и запускаем ежедневную автосборку и расстановку по слотам без лишних действий.
 */
export const finalizeBulkOverlayUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => bulkFinalizeSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; synced: number; queued: number; scheduled: number }> => {
    const userId = context.userId;
    const db = await admin();
    const { syncOverlaysToAutopilot } = await import("./overlay-autopilot-sync.server");
    const synced = await syncOverlaysToAutopilot(userId, data.overlayIds);
    let queued = 0;
    let scheduled = 0;
    try {
      const [{ loadUnassembledAutopilotItems, runGalleryAutopilot }, { placeAutopilotReadyOutputs }] = await Promise.all([
        import("./gallery-autopilot.server"),
        import("./autopilot-refill.server"),
      ]);
      const items = await loadUnassembledAutopilotItems(db as never, userId);
      if (items.length) {
        const run = await runGalleryAutopilot({ db: db as never, userId, items, lang: "ru", resume: true });
        queued = run.queued;
      }
      const placed = await placeAutopilotReadyOutputs(userId);
      scheduled = placed.scheduled;
    } catch (e) {
      console.error("[overlays] bulk autopilot trigger failed:", e instanceof Error ? e.message : e);
    }
    return { ok: true, synced, queued, scheduled };
  });

export const listOverlays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; items: UserOverlayItem[] }> => {
    const userId = context.userId;
    const db = await admin();
    const { importChatBackingsToOverlays } = await import("./overlay-chat-sync.server");
    await importChatBackingsToOverlays(db, userId).catch(() => 0);
    const query = () =>
      db
        .from("user_overlays")
        .select("*")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(200);
    let res = await query();
    if (res.error) res = await query();
    // Ошибку базы не выдаём за пустую галерею.
    if (res.error) throw new Error("overlays_unavailable");
    let rows = ((res.data ?? []) as UserOverlayRow[]).filter((r) => !isOverlayPhotoMime(r.content_type));
    // Старые подложки без длительности: определяем её на сервере через ffprobe и сохраняем.
    if (rows.some((r) => r.duration === null || r.duration === undefined)) {
      const { backfillOverlayDurations } = await import("./overlay-poster.server");
      const before = rows;
      rows = await Promise.race([
        backfillOverlayDurations(db, before).catch(() => before),
        new Promise<UserOverlayRow[]>((resolve) => setTimeout(() => resolve(before), 4000)),
      ]);
    }
    const items = await Promise.all(rows.map((r) => signOverlayItem(db, r)));
    return { ok: true, items };
  });

const deleteSchema = z.object({ overlayId: z.string().uuid() });

export const deleteOverlay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => deleteSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const userId = context.userId;
    const db = await admin();
    const { data: updated, error } = await db
      .from("user_overlays")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.overlayId)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error || !updated) return { ok: false, error: "Не удалось удалить подложку." };
    return { ok: true };
  });

export const getOverlayUpsellStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; status: OverlayUpsellStatus }> => {
    const userId = context.userId;
    const db = await admin();
    const [tier, uploadsCount, autogenToday, autopilotFlag] = await Promise.all([
      resolveUserOverlayTier(db, userId),
      countActiveUserOverlays(db, userId),
      countTodayAutogenRuns(db, userId),
      import("./gallery-autopilot.server")
        .then((m) => m.loadAutopilotFlag(db, userId))
        .catch(() => ({ available: false, enabled: false })),
    ]);
    return {
      ok: true,
      status: computeOverlayUpsellStatus({
        tier,
        uploadsCount,
        autogenToday,
        autopilotOn: Boolean(autopilotFlag.enabled),
      }),
    };
  });

const autopilotSchema = z.object({
  enabled: z.boolean(),
  perDay: z.number().int().min(1).max(10).optional(),
  slots: z.array(z.string().min(4).max(5)).max(10).optional(),
});

export const setOverlayAutopilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => autopilotSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const userId = context.userId;
    const db = await admin();
    const tier = await resolveUserOverlayTier(db, userId);
    if (tier === "free") {
      return { ok: false, error: "Полный автопилот доступен по подписке «Базовый» или «Полный доступ»." };
    }
    const patch: Record<string, unknown> = { autopilot_enabled: data.enabled };
    if (data.slots && data.slots.length > 0) patch["posting_slots"] = data.slots;
    const { error } = await db.from("profiles").update(patch).eq("user_id", userId);
    if (error) return { ok: false, error: "Не получилось обновить автопилот. Попробуй ещё раз." };
    return { ok: true };
  });

const generatePackageSchema = z.object({
  overlayId: z.string().uuid().optional(),
  topic: z.string().max(300).default(""),
  mode: z.enum(["simple", "scenario"]),
  variationSeed: z.number().int().min(0).max(1000).default(0),
  lang: z.enum(["ru", "en"]).default("ru"),
});

export const generateOverlayPackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => generatePackageSchema.parse(d))
  .handler(async ({ data, context }): Promise<{
    ok: true;
    mode: "simple" | "scenario";
    script: ScenarioScriptPackage;
    validation?: ScenarioValidationResult;
    usedFallback?: boolean;
  }> => {
    const userId = context.userId;
    const db = await admin();
    const author = await loadScenarioAuthorContext(db, userId);
    // Единый сценарный формат на основе глубокого анализа (шаблонные тексты убраны).
    const res = await generateScenarioScriptForUser({
      userId,
      topic: data.topic,
      author,
      variationSeed: data.variationSeed,
      lang: data.lang,
    });
    return {
      ok: true,
      mode: "scenario",
      script: res.script,
      validation: res.validation,
      usedFallback: res.usedFallback,
    };
  });

export type GeneratedVideoForOverlay = {
  id: string;
  title: string;
  videoUrl: string;
  posterUrl: string | null;
  duration: number | null;
  createdAt: string;
};

type GeneratedVideoRow = {
  id: string;
  user_id: string;
  kind: string;
  model: string | null;
  prompt: string | null;
  status: string;
  file_path: string | null;
  params: Record<string, unknown> | null;
  created_at: string;
};

function readDurationFromParams(params: Record<string, unknown> | null | undefined): number | null {
  if (!params || typeof params !== "object") return null;
  const raw = params["duration"] ?? params["duration_sec"] ?? params["durationSec"];
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export const listGeneratedVideosForOverlay = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; items: GeneratedVideoForOverlay[] }> => {
    const userId = context.userId;
    const db = await admin();
    const [{ GENERATED_BUCKET }, { YAPPING_RECORDING_BUCKET, YAPPING_RECORDING_MODEL }] = await Promise.all([
      import("./content-generation.server"),
      import("./yapping-recording"),
    ]);

    const { data } = await db
      .from("generated_content")
      .select("id,user_id,kind,model,prompt,status,file_path,params,created_at")
      .eq("user_id", userId)
      .in("kind", ["video", "avatar"])
      .eq("status", "ready")
      .not("file_path", "is", null)
      .order("created_at", { ascending: false })
      .limit(30);

    const rows = ((data ?? []) as unknown as GeneratedVideoRow[]).filter((r) => Boolean(r.file_path));
    const items = await Promise.all(
      rows.map(async (row): Promise<GeneratedVideoForOverlay | null> => {
        const bucket = row.model === YAPPING_RECORDING_MODEL ? YAPPING_RECORDING_BUCKET : GENERATED_BUCKET;
        const posterPath = typeof row.params?.["poster_path"] === "string" ? row.params["poster_path"] : null;
        const [videoSigned, posterSigned] = await Promise.all([
          db.storage.from(bucket).createSignedUrl(row.file_path!, 3600).catch(() => ({ data: null })),
          posterPath
            ? db.storage.from(bucket).createSignedUrl(posterPath, 3600).catch(() => ({ data: null }))
            : Promise.resolve({ data: null }),
        ]);
        const videoUrl = videoSigned.data?.signedUrl ?? null;
        if (!videoUrl) return null;
        const cleanPrompt = (row.prompt ?? "").replace(/\s+/g, " ").trim();
        return {
          id: row.id,
          title: cleanPrompt ? cleanPrompt.slice(0, 64) : "Видео из Моего контента",
          videoUrl,
          posterUrl: posterSigned.data?.signedUrl ?? null,
          duration: readDurationFromParams(row.params),
          createdAt: row.created_at,
        };
      }),
    );

    return { ok: true, items: items.filter((x): x is GeneratedVideoForOverlay => x !== null) };
  });

const importGeneratedSchema = z.object({
  contentId: z.string().uuid(),
});

export const importGeneratedVideoAsOverlay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => importGeneratedSchema.parse(d))
  .handler(async ({ data, context }): Promise<
    | { ok: true; overlay: UserOverlayItem }
    | { ok: false; error: string; limitReached?: boolean }
  > => {
    const userId = context.userId;
    const db = await admin();
    const [tier, activeCount] = await Promise.all([
      resolveUserOverlayTier(db, userId),
      countActiveUserOverlays(db, userId),
    ]);
    const allowed = canUploadOverlay({ tier, activeUploadsCount: activeCount });
    if (!allowed.ok) {
      return { ok: false, error: allowed.error, limitReached: true };
    }

    const [{ GENERATED_BUCKET }, { YAPPING_RECORDING_BUCKET, YAPPING_RECORDING_MODEL }] = await Promise.all([
      import("./content-generation.server"),
      import("./yapping-recording"),
    ]);

    const { data: rowData } = await db
      .from("generated_content")
      .select("id,user_id,kind,model,prompt,status,file_path,params,created_at")
      .eq("id", data.contentId)
      .eq("user_id", userId)
      .maybeSingle();

    const row = rowData as unknown as GeneratedVideoRow | null;
    if (!row || row.status !== "ready" || !row.file_path || (row.kind !== "video" && row.kind !== "avatar")) {
      return { ok: false, error: "Ролик не найден или ещё не готов." };
    }

    const sourceBucket = row.model === YAPPING_RECORDING_MODEL ? YAPPING_RECORDING_BUCKET : GENERATED_BUCKET;
    const downloaded = await db.storage.from(sourceBucket).download(row.file_path);
    if (downloaded.error || !downloaded.data) {
      return { ok: false, error: "Не получилось скопировать ролик в подложки. Попробуй ещё раз." };
    }

    const bytes = Buffer.from(await downloaded.data.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > OVERLAY_MAX_FILE_BYTES) {
      return { ok: false, error: "Файл слишком большой для подложки (максимум 150 МБ)." };
    }

    const extMatch = /\.([a-z0-9]{2,5})$/i.exec(row.file_path);
    const ext = extMatch?.[1]?.toLowerCase() === "mov" ? "mov" : extMatch?.[1]?.toLowerCase() === "webm" ? "webm" : "mp4";
    const contentType = ext === "mov" ? "video/quicktime" : ext === "webm" ? "video/webm" : "video/mp4";
    const rawTitle = (row.prompt ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    const fileName = rawTitle ? `${rawTitle}.${ext}` : `content-${row.id.slice(0, 8)}.${ext}`;

    const overlayId = crypto.randomUUID();
    const targetPath = buildOverlayStoragePath(userId, overlayId, fileName);
    const uploaded = await db.storage.from(OVERLAYS_BUCKET).upload(targetPath, bytes, {
      contentType,
      upsert: false,
    });
    if (uploaded.error) {
      return { ok: false, error: "Не получилось сохранить ролик в подложках. Попробуй ещё раз." };
    }

    let previewPath: string | null = null;
    const posterPath = typeof row.params?.["poster_path"] === "string" ? row.params["poster_path"] : null;
    if (posterPath) {
      const posterDl = await db.storage.from(sourceBucket).download(posterPath).catch(() => ({ data: null, error: true }));
      if (!posterDl.error && posterDl.data) {
        const posterBytes = Buffer.from(await posterDl.data.arrayBuffer());
        const targetPreview = `${userId}/${overlayId}-preview.jpg`;
        const upPrev = await db.storage.from(OVERLAYS_BUCKET).upload(targetPreview, posterBytes, {
          contentType: "image/jpeg",
          upsert: true,
        });
        if (!upPrev.error) previewPath = targetPreview;
      }
    }

    const duration = readDurationFromParams(row.params);
    const { data: inserted, error: insertErr } = await db
      .from("user_overlays")
      .insert({
        id: overlayId,
        user_id: userId,
        file_path: targetPath,
        file_name: fileName.slice(0, 200),
        file_size: bytes.byteLength,
        content_type: contentType,
        preview_path: previewPath,
        duration,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      await db.storage.from(OVERLAYS_BUCKET).remove([targetPath, ...(previewPath ? [previewPath] : [])]).catch(() => undefined);
      if (isDemoLimitDbError(insertErr?.message)) {
        return { ok: false, error: DEMO_LIMIT_MESSAGE, limitReached: true };
      }
      return { ok: false, error: "Не удалось сохранить данные подложки." };
    }

    return { ok: true, overlay: await signOverlayItem(db, inserted as UserOverlayRow) };
  });

function photoOverlayName(name: string): string {
  return `${(name.replace(/\.[^.]+$/, "") || "photo").slice(0, 190)}.mp4`;
}

const importChatSchema = z.object({ chatPath: z.string().min(3).max(400), name: z.string().min(1).max(200) });

/** Фото или видео, прикреплённое в чате OKI, становится подложкой. */
export const importChatAttachmentAsOverlay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => importChatSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; overlay: UserOverlayItem } | { ok: false; error: string; limitReached?: boolean }> => {
    const userId = context.userId;
    if (!data.chatPath.startsWith(`${userId}/`) || data.chatPath.includes("..")) return { ok: false, error: "Не удалось подтвердить владельца файла." };
    const db = await admin();
    const [tier, activeCount] = await Promise.all([resolveUserOverlayTier(db, userId), countActiveUserOverlays(db, userId)]);
    const allowed = canUploadOverlay({ tier, activeUploadsCount: activeCount });
    if (!allowed.ok) return { ok: false, error: allowed.error, limitReached: true };
    const { CHAT_ATTACH_BUCKET } = await import("./chat-attachment-parse");
    const { resolveOverlayMime } = await import("./overlay-upload-client");
    const file = await db.storage.from(CHAT_ATTACH_BUCKET).download(data.chatPath);
    if (file.error || !file.data) return { ok: false, error: "Не получилось взять файл. Загрузи его ещё раз." };
    const mime = resolveOverlayMime({ name: data.name, type: file.data.type });
    let bytes = new Uint8Array(await file.data.arrayBuffer());
    let contentType = mime;
    let duration: number | null = null;
    if (isOverlayPhotoMime(mime)) {
      if (bytes.byteLength > OVERLAY_PHOTO_MAX_BYTES) return { ok: false, error: "Фото слишком большое (максимум 30 МБ)." };
      const { PHOTO_OVERLAY_SECONDS, photoToOverlayVideo } = await import("./overlay-photo.server");
      try {
        bytes = (await photoToOverlayVideo(bytes, mime)) as typeof bytes;
      } catch {
        return { ok: false, error: "Не получилось превратить фото в видео. Попробуй другое фото." };
      }
      contentType = "video/mp4";
      duration = PHOTO_OVERLAY_SECONDS;
    } else if (!isAllowedOverlayMime(mime) || bytes.byteLength > OVERLAY_MAX_FILE_BYTES) {
      return { ok: false, error: "Поддерживаются видео MP4, MOV, WebM и фото JPG, PNG, HEIC." };
    }
    const overlayId = crypto.randomUUID();
    const filePath = buildOverlayStoragePath(userId, overlayId, duration ? "photo.mp4" : data.name);
    const up = await db.storage.from(OVERLAYS_BUCKET).upload(filePath, bytes, { contentType, upsert: false });
    if (up.error) return { ok: false, error: "Не получилось сохранить подложку. Попробуй ещё раз." };
    const { data: inserted, error } = await db
      .from("user_overlays")
      .insert({ id: overlayId, user_id: userId, file_path: filePath, file_name: duration ? photoOverlayName(data.name) : data.name, file_size: bytes.byteLength, content_type: contentType, duration })
      .select("*")
      .single();
    if (error || !inserted) {
      await db.storage.from(OVERLAYS_BUCKET).remove([filePath]).catch(() => undefined);
      if (isDemoLimitDbError(error?.message)) return { ok: false, error: DEMO_LIMIT_MESSAGE, limitReached: true };
      return { ok: false, error: "Не удалось сохранить данные подложки." };
    }
    return { ok: true, overlay: await signOverlayItem(db, inserted as UserOverlayRow) };
  });
