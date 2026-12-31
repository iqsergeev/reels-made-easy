import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  accountsKeyPart,
  hasAccountTimeConflict,
  type SlotAccounts,
} from "./account-time-conflict";
import { loadBusySlots } from "./account-time-conflict.server";

async function validVideo(file: Blob) {
  const dir = await mkdtemp(join(tmpdir(), "plan-"));
  try {
    const path = join(dir, "video.mp4");
    await writeFile(path, new Uint8Array(await file.arrayBuffer()));
    const { stdout } = await promisify(execFile)(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_name,width,height:format=duration",
        "-of",
        "json",
        path,
      ],
      { timeout: 12000 },
    );
    const { streams, format } = JSON.parse(stdout);
    const v = streams?.[0];
    return v?.codec_name === "h264" && v.width > 0 && v.height > 0 && Number(format.duration) > 0;
  } catch {
    return false;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function saveReady(
  userId: string,
  {
    file,
    caption,
    at,
    reelsMode,
    originalSound,
    accounts,
  }: {
    file: Blob;
    caption: string;
    at: string;
    /** Целевые аккаунты загрузки (1.671). Нет - общий слот, конфликт со всеми роликами на это время. */
    accounts?: SlotAccounts;
    reelsMode?: "trial" | "feed" | undefined;
    /** «Сохранить оригинальный звук» (по умолчанию включён): без трендовой музыки. */
    originalSound?: boolean | undefined;
  },
) {
  const { data: ownBatches, error } = await db
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId);
  if (error) return { error: "save" } as const;
  const target: SlotAccounts = accounts?.length ? accounts : null;
  // Одно и то же время можно занять на разных аккаунтах; внутри одного аккаунта - нельзя.
  const busySlots = await loadBusySlots(
    db as unknown as SupabaseClient,
    ((ownBatches ?? []) as { id: string }[]).map((b) => b.id),
  );
  if (hasAccountTimeConflict({ at, accounts: target, busy: busySlots }))
    return { error: "busy" } as const;
  if (!(await validVideo(file))) return { error: "video" } as const;
  // A unique output id makes two simultaneous imports of the same slot mutually exclusive.
  const hash = createHash("sha256")
    .update(userId + "|ready|" + new Date(at).toISOString() + accountsKeyPart(target))
    .digest("hex");
  const id = [
    hash.slice(0, 8),
    hash.slice(8, 12),
    "4" + hash.slice(13, 16),
    "a" + hash.slice(17, 20),
    hash.slice(20, 32),
  ].join("-");
  const batchId = randomUUID();
  const path = userId + "/ready/" + batchId + ".mp4";
  // Оригинальный звук включён по умолчанию: пишем music «none», чтобы трендовая музыка не подставилась.
  const keepOriginal = originalSound !== false;
  const videoOptions: { mode?: "trial" | "feed"; music?: "none"; originalSound: boolean } = {
    ...(reelsMode ? { mode: reelsMode } : {}),
    ...(keepOriginal ? { music: "none" as const } : {}),
    originalSound: keepOriginal,
  };
  const storage = db.storage.from("reel-ready-videos");
  // Загруженный MP4 сохраняем без скрытых метаданных исходника (метки ИИ, теги, гео).
  const { stripVideoMetadataBlob } = await import("./video-metadata-strip.server");
  const cleanFile = await stripVideoMetadataBlob(file, "ready-upload:" + batchId);
  const uploaded = await storage.upload(path, cleanFile, {
    contentType: "video/mp4",
    upsert: false,
  });
  if (uploaded.error) return { error: "storage" } as const;
  const batch = await db.from("reel_batches").insert({
    id: batchId,
    user_id: userId,
    status: "ready",
    source_count: 1,
    kind: "cuts",
    lang: "ru",
  });
  if (batch.error) {
    await storage.remove([path]);
    return { error: "batch" } as const;
  }
  const output = await db.from("reel_batch_outputs").insert({
    id,
    batch_id: batchId,
    object_path: path,
    hook_text: "",
    sequence: 1,
    caption,
    scheduled_for: at,
    publish_status: "none",
    // Режим выхода в Instagram и звук этого ролика (video_options): их берут публикация и автопостановка.
    ...(Object.keys(videoOptions).length ? { video_options: videoOptions } : {}),
  });
  if (output.error && reelsMode) {
    const { isMissingColumn } = await import("./reel-batches.functions");
    if (isMissingColumn(output.error)) {
      const retry = await db.from("reel_batch_outputs").insert({
        id,
        batch_id: batchId,
        object_path: path,
        hook_text: "",
        sequence: 1,
        caption,
        scheduled_for: at,
        publish_status: "none",
      });
      if (!retry.error) return { id, batchId } as const;
    }
  }
  if (output.error) {
    await db.from("reel_batches").delete().eq("id", batchId).eq("user_id", userId);
    await storage.remove([path]);
    return { error: output.error.code === "23505" ? "busy" : "save" } as const;
  }
  return { id, batchId } as const;
}

export const READY_STAGING_BUCKET = "reel-source-videos";
export const readyStagingPath = (userId: string, uploadId: string) =>
  `${userId}/ready-import/${uploadId}.mp4`;

/**
 * Прямая загрузка большого готового MP4 (XR-MEDIA-016): браузер уже положил файл в свою папку
 * reel-source-videos/<user>/ready-import/<uploadId>.mp4. Здесь файл проверяется на диске (ffprobe),
 * очищается от скрытых метаданных без перекодирования и переносится в reel-ready-videos.
 */
export async function saveReadyFromUpload(
  userId: string,
  {
    uploadId,
    caption,
    at,
    reelsMode,
    originalSound,
    accounts,
  }: {
    uploadId: string;
    caption: string;
    at: string;
    accounts?: SlotAccounts;
    reelsMode?: "trial" | "feed" | undefined;
    originalSound?: boolean | undefined;
  },
) {
  const { readyLimit, readyLimitMb } = await import("./ready-upload");
  const files = await import("./ready-video-file.server");
  const staging = db.storage.from(READY_STAGING_BUCKET);
  const stagingPath = readyStagingPath(userId, uploadId);
  const drop = () => staging.remove([stagingPath]).catch(() => undefined);
  const size = await files.objectSize(
    db as unknown as SupabaseClient,
    READY_STAGING_BUCKET,
    stagingPath,
  );
  if (size === null) return { error: "missing" } as const;
  if (size > readyLimit || size < 64) {
    await drop();
    return { error: "too_large", limitMb: readyLimitMb, sizeBytes: size } as const;
  }
  const { data: ownBatches, error } = await db
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId);
  if (error) return { error: "save" } as const;
  const target: SlotAccounts = accounts?.length ? accounts : null;
  const busySlots = await loadBusySlots(
    db as unknown as SupabaseClient,
    ((ownBatches ?? []) as { id: string }[]).map((b) => b.id),
  );
  if (hasAccountTimeConflict({ at, accounts: target, busy: busySlots }))
    return { error: "busy" } as const;
  const dir = await files.tempDir("plan-direct-");
  try {
    const local = join(dir, "video.mp4");
    const got = await files.downloadToFile(
      db as unknown as SupabaseClient,
      READY_STAGING_BUCKET,
      stagingPath,
      local,
      readyLimit,
    );
    if (got === null) return { error: "missing" } as const;
    const info = await files.probeVideoFile(local);
    if (
      !info ||
      !info.isMp4 ||
      info.videoCodec !== "h264" ||
      !(info.width && info.height) ||
      !(info.durationSec && info.durationSec > 0)
    ) {
      await drop();
      return { error: "video" } as const;
    }
    const hash = createHash("sha256")
      .update(userId + "|ready|" + new Date(at).toISOString() + accountsKeyPart(target))
      .digest("hex");
    const id = [
      hash.slice(0, 8),
      hash.slice(8, 12),
      "4" + hash.slice(13, 16),
      "a" + hash.slice(17, 20),
      hash.slice(20, 32),
    ].join("-");
    const batchId = randomUUID();
    const path = userId + "/ready/" + batchId + ".mp4";
    const keepOriginal = originalSound !== false;
    const videoOptions: { mode?: "trial" | "feed"; music?: "none"; originalSound: boolean } = {
      ...(reelsMode ? { mode: reelsMode } : {}),
      ...(keepOriginal ? { music: "none" as const } : {}),
      originalSound: keepOriginal,
    };
    const clean = await files.cleanMetadataFile(local, dir, "ready-upload:" + batchId);
    const storage = db.storage.from("reel-ready-videos");
    if (
      !(await files.uploadFile(db as unknown as SupabaseClient, "reel-ready-videos", path, clean))
    )
      return { error: "storage" } as const;
    const batch = await db.from("reel_batches").insert({
      id: batchId,
      user_id: userId,
      status: "ready",
      source_count: 1,
      kind: "cuts",
      lang: "ru",
    });
    if (batch.error) {
      await storage.remove([path]);
      return { error: "batch" } as const;
    }
    const row = {
      id,
      batch_id: batchId,
      object_path: path,
      hook_text: "",
      sequence: 1,
      caption,
      scheduled_for: at,
      publish_status: "none",
    };
    let output = await db.from("reel_batch_outputs").insert({
      ...row,
      ...(Object.keys(videoOptions).length ? { video_options: videoOptions } : {}),
    });
    if (output.error && reelsMode) {
      const { isMissingColumn } = await import("./reel-batches.functions");
      if (isMissingColumn(output.error)) output = await db.from("reel_batch_outputs").insert(row);
    }
    if (output.error) {
      await db.from("reel_batches").delete().eq("id", batchId).eq("user_id", userId);
      await storage.remove([path]);
      return { error: output.error.code === "23505" ? "busy" : "save" } as const;
    }
    await drop();
    const { isMp4: _isMp4, ...video } = info;
    return { id, batchId, video, limitMb: readyLimitMb } as const;
  } finally {
    await files.dropDir(dir);
  }
}
