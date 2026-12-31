/**
 * MCP import_reel: финальный MP4 в реальный медиаплан на явный аккаунт и в явном режиме Reels.
 * Один и тот же файл на одном аккаунте - одна запись: повторный вызов не создаёт дубль.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  moscowLabel,
  pickInstagramAccount,
  resolveScheduleMoment,
  type McpAccountOption,
} from "./mcp-carousel";
import { readyLimit, readyLimitMb, validPlanDate, type ReadyVideoInfo } from "./ready-upload";

export const mcpImportReelArgs = z
  .object({
    mediaId: z.string().trim().min(1).max(120),
    account: z.string().trim().min(1).max(120),
    reelsMode: z.enum(["trial", "feed"]),
    caption: z.string().trim().min(1).max(2200),
    scheduledFor: z.string().max(40).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Дата в формате ГГГГ-ММ-ДД")
      .optional(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Время в формате ЧЧ:ММ")
      .optional(),
    originalSound: z.boolean().optional(),
  })
  .strict();
export type McpImportReelArgs = z.infer<typeof mcpImportReelArgs>;

export type ImportedState = {
  id: string;
  batchId: string;
  scheduledFor: string | null;
  publishStatus: string;
  mode: string | null;
  accountId: string | null;
  taskId: string | null;
  postUrl: string | null;
  error: string | null;
};

export type ImportReelDeps = {
  hasSubscription: (userId: string) => Promise<boolean>;
  loadAccounts: (userId: string) => Promise<{ hasKey: boolean; accounts: McpAccountOption[] }>;
  loadMedia: (userId: string, id: string) => Promise<{ bytes: Uint8Array } | { error: string }>;
  /** Потоковая загрузка на диск (XR-MEDIA-016): большой файл не держится в памяти сервера. */
  loadMediaFile?: (
    userId: string,
    id: string,
    dir: string,
  ) => Promise<{ file: string; size: number } | { error: string }>;
  probeFile?: (file: string) => Promise<(ReadyVideoInfo & { isMp4: boolean }) | null>;
  isMp4: (bytes: Uint8Array) => Promise<boolean>;
  loadState: (userId: string, id: string) => Promise<ImportedState | null>;
  slotTaken: (userId: string, iso: string, accountId: string, exceptId: string) => Promise<boolean>;
  create: (p: {
    userId: string;
    id: string;
    bytes?: Uint8Array;
    /** Файл на диске вместо bytes (потоковая загрузка большого MP4). */
    file?: string;
    at: string;
    caption: string;
    reelsMode: "trial" | "feed";
    originalSound: boolean;
    accountId: string;
  }) => Promise<"ok" | "exists" | "error">;
  requeue: (p: {
    userId: string;
    id: string;
    at: string;
    caption: string;
    reelsMode: "trial" | "feed";
    originalSound: boolean;
    accountId: string;
  }) => Promise<boolean>;
  publish: (
    userId: string,
    state: { id: string; batchId: string },
    accountId: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  nowMs?: () => number;
};

/** Детерминированный id: пользователь + аккаунт + содержимое файла. */
export function importReelId(userId: string, accountId: string, bytes: Uint8Array): string {
  return importReelIdFromHash(userId, accountId, createHash("sha256").update(bytes).digest("hex"));
}

export function importReelIdFromHash(userId: string, accountId: string, file: string): string {
  const h = createHash("sha256")
    .update(userId + "|mcp-import|" + accountId + "|" + file)
    .digest("hex");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "4" + h.slice(13, 16),
    "a" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}

const inFlight = new Set<string>();
const slotInFlight = new Set<string>();

function view(s: ImportedState, account: McpAccountOption, duplicate: boolean) {
  const confirmed =
    Boolean(s.taskId) &&
    (s.publishStatus === "scheduled" ||
      s.publishStatus === "published" ||
      s.publishStatus === "publishing");
  return {
    reelId: s.id,
    duplicate,
    confirmed,
    status: s.publishStatus,
    publishStatus: s.publishStatus,
    accountId: s.accountId ?? account.id,
    username: account.username,
    taskId: s.taskId,
    postUrl: s.postUrl,
    reelsMode: s.mode,
    scheduledFor: s.scheduledFor,
    scheduledMoscow: s.scheduledFor ? moscowLabel(s.scheduledFor) + " МСК" : null,
    ...(s.error ? { error: s.error } : {}),
  };
}

export async function importReelForMcp(
  userId: string,
  args: McpImportReelArgs,
  deps: ImportReelDeps,
): Promise<{ ok: true; payload: Record<string, unknown> } | { ok: false; text: string }> {
  const now = deps.nowMs ? deps.nowMs() : Date.now();
  const moment = resolveScheduleMoment(
    {
      ...(args.date ? { date: args.date } : {}),
      ...(args.time ? { time: args.time } : {}),
      ...(args.scheduledFor ? { scheduledFor: args.scheduledFor } : {}),
    },
    now,
  );
  if (!moment.ok) return { ok: false, text: moment.error };
  const at = moment.iso;
  if (!validPlanDate(at, now))
    return { ok: false, text: "Укажи время с точностью до минуты, не позже чем через 90 дней." };
  if (!(await deps.hasSubscription(userId)))
    return { ok: false, text: "Постановка в медиаплан доступна по подписке." };
  const { hasKey, accounts } = await deps.loadAccounts(userId);
  if (!hasKey)
    return { ok: false, text: "Публикация ещё не настроена. Подключи аккаунт в разделе «Модули»." };
  const picked = pickInstagramAccount(accounts, args.account);
  if (!picked.ok) return { ok: false, text: picked.error };
  const account = picked.account;

  const { mkdtemp, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const workDir = deps.loadMediaFile ? await mkdtemp(join(tmpdir(), "xr-import-")) : null;
  try {
    return await runImport();
  } finally {
    if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }

  async function runImport(): Promise<
    { ok: true; payload: Record<string, unknown> } | { ok: false; text: string }
  > {
    let bytes: Uint8Array | undefined;
    let localFile: string | undefined;
    let size = 0;
    let id: string;
    let video: ReadyVideoInfo | null = null;
    if (deps.loadMediaFile && workDir) {
      const media = await deps.loadMediaFile(userId, args.mediaId, workDir);
      if ("error" in media) return { ok: false, text: media.error };
      if (media.size > readyLimit)
        return {
          ok: false,
          text: `Файл больше ${readyLimitMb} МБ. Лимит готового видео - ${readyLimitMb} МБ.`,
        };
      localFile = media.file;
      size = media.size;
      const probe = deps.probeFile ? await deps.probeFile(media.file) : null;
      if (
        !probe ||
        !probe.isMp4 ||
        probe.videoCodec !== "h264" ||
        !(probe.durationSec && probe.durationSec > 0)
      )
        return { ok: false, text: "Нужен MP4 с видео H.264." };
      const { isMp4: _m, ...rest } = probe;
      video = rest;
      const { sha256File } = await import("./ready-video-file.server");
      id = importReelIdFromHash(userId, account.id, await sha256File(media.file));
    } else {
      const media = await deps.loadMedia(userId, args.mediaId);
      if ("error" in media) return { ok: false, text: media.error };
      if (media.bytes.byteLength > readyLimit)
        return { ok: false, text: `Файл больше ${readyLimitMb} МБ.` };
      if (!(await deps.isMp4(media.bytes))) return { ok: false, text: "Нужен MP4 с видео H.264." };
      bytes = media.bytes;
      size = bytes.byteLength;
      id = importReelId(userId, account.id, media.bytes);
    }
    void size;
    if (inFlight.has(id))
      return {
        ok: false,
        text: "Этот файл уже ставится в медиаплан. Дождись ответа и проверь get_calendar.",
      };
    const slotKey = userId + "|" + account.id + "|" + at;
    if (slotInFlight.has(slotKey))
      return { ok: false, text: "На это время уже ставится другой ролик. Проверь get_calendar." };
    inFlight.add(id);
    slotInFlight.add(slotKey);
    try {
      const originalSound = args.originalSound !== false;
      let state = await deps.loadState(userId, id);
      const live = (s: ImportedState) =>
        ["scheduled", "publishing", "published"].includes(s.publishStatus) || Boolean(s.taskId);
      if (state && live(state) && !view(state, account, true).confirmed) {
        return {
          ok: false,
          text:
            "Этот файл уже отправлялся в публикацию на этом аккаунте, новая запись не создана. " +
            JSON.stringify(view(state, account, true)),
        };
      }
      if (state && live(state)) {
        return {
          ok: true,
          payload: {
            ...view(state, account, true),
            hint: "Этот файл уже стоит в медиаплане на этом аккаунте. Новая запись не создана, время и режим не менялись.",
          },
        };
      }
      if (await deps.slotTaken(userId, at, account.id, id))
        return {
          ok: false,
          text: `Это время уже занято другим роликом на @${account.username}. Выбери другое время.`,
        };
      if (state) {
        if (
          !(await deps.requeue({
            userId,
            id,
            at,
            caption: args.caption,
            reelsMode: args.reelsMode,
            originalSound,
            accountId: account.id,
          }))
        )
          return { ok: false, text: "Не получилось обновить запись. Попробуй ещё раз." };
      } else {
        const made = await deps.create({
          userId,
          id,
          ...(bytes ? { bytes } : {}),
          ...(localFile ? { file: localFile } : {}),
          at,
          caption: args.caption,
          reelsMode: args.reelsMode,
          originalSound,
          accountId: account.id,
        });
        if (made === "exists")
          return { ok: false, text: "Этот файл уже ставится в медиаплан. Проверь get_calendar." };
        if (made !== "ok")
          return { ok: false, text: "Не получилось сохранить ролик. Попробуй ещё раз." };
      }
      state = await deps.loadState(userId, id);
      if (!state) return { ok: false, text: "Не получилось прочитать сохранённый ролик." };
      const sent = await deps
        .publish(userId, state, account.id)
        .catch(() => ({ ok: false, error: "generic" }));
      const after = (await deps.loadState(userId, id)) ?? state;
      const result = view(after, account, false);
      if (!sent.ok || !result.confirmed) {
        return {
          ok: false,
          text:
            "Ролик сохранён, но публикация не поставлена в очередь. " +
            (sent.error && sent.error !== "generic" ? "Причина: " + sent.error + ". " : "") +
            "Повторный вызов import_reel с этим файлом попробует снова без дубля. " +
            JSON.stringify(result),
        };
      }
      return {
        ok: true,
        payload: {
          ...result,
          hint: "Ролик поставлен в отложенную публикацию. Статус проверяй через get_calendar.",
          limits: { maxMb: readyLimitMb, format: "MP4, видео H.264" },
          originalKept: true,
          ...(video ? { video } : {}),
        },
      };
    } finally {
      inFlight.delete(id);
      slotInFlight.delete(slotKey);
    }
  }
}

export async function realImportReelDeps(): Promise<ImportReelDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as never as import("@supabase/supabase-js").SupabaseClient;
  const refs = await import("./mcp-references.server");
  const options = async (userId: string, mode: "trial" | "feed", originalSound: boolean) => {
    const base: Record<string, unknown> = {
      mode,
      originalSound,
      ...(originalSound ? { music: "none" } : {}),
    };
    if (mode === "trial") {
      const { loadReelsSetting } = await import("./instagram-trial.server");
      base["graduation"] = (await loadReelsSetting(db as never, userId)).setting.graduation;
    }
    return base;
  };
  const reserve = async (id: string, accountId: string, at: string) => {
    const { error } = await db.from("reel_output_publications").upsert(
      {
        output_id: id,
        platform: "instagram",
        account_id: accountId,
        status: "none",
        zernio_post_id: null,
        post_url: null,
        scheduled_for: at,
        error_message: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "output_id,platform,account_id" },
    );
    return !error;
  };
  return {
    hasSubscription: async (userId) => {
      const { hasActiveSubscription } = await import("./subscription");
      const { data } = await db
        .from("profiles")
        .select("subscription_status, subscription_expires_at")
        .eq("user_id", userId)
        .maybeSingle();
      return hasActiveSubscription(data as never);
    },
    loadAccounts: async (userId) =>
      (await import("./carousel-publish.server")).loadCarouselPublishAccounts(db as never, userId),
    loadMedia: async (userId, mediaId) => {
      const src = await refs.findSource(userId, mediaId);
      if (!src)
        return {
          error:
            "Файл не найден. Загрузи MP4 через upload_media или возьми id видео из list_library.",
        };
      if (src.type !== "video") return { error: "Нужен видеофайл MP4." };
      if (src.source === "reel")
        return { error: "Это уже готовый ролик. Поставь его через schedule_reel." };
      const bytes = await refs.downloadSource(src, readyLimit);
      return bytes ? { bytes } : { error: "Не получилось прочитать файл или он больше 64 МБ." };
    },
    loadMediaFile: async (userId, mediaId, dir) => {
      const src = await refs.findSource(userId, mediaId);
      if (!src)
        return {
          error:
            "Файл не найден. Загрузи MP4 через upload_media или возьми id видео из list_library.",
        };
      if (src.type !== "video") return { error: "Нужен видеофайл MP4." };
      if (src.source === "reel")
        return { error: "Это уже готовый ролик. Поставь его через schedule_reel." };
      const files = await import("./ready-video-file.server");
      const { join } = await import("node:path");
      const known = await files.objectSize(db as never, src.bucket, src.path);
      if (known !== null && known > readyLimit)
        return {
          error: `Файл больше ${readyLimitMb} МБ. Лимит готового видео - ${readyLimitMb} МБ.`,
        };
      const file = join(dir, "source.mp4");
      const size = await files.downloadToFile(db as never, src.bucket, src.path, file, readyLimit);
      return size === null
        ? { error: `Не получилось прочитать файл или он больше ${readyLimitMb} МБ.` }
        : { file, size };
    },
    probeFile: async (file) => (await import("./ready-video-file.server")).probeVideoFile(file),
    isMp4: async (bytes) => {
      const { sniffMedia } = await import("./mcp-references");
      if (sniffMedia(bytes)?.ext !== "mp4") return false;
      const p = await refs.probeMedia(bytes);
      return Boolean(p?.video && p.codec === "h264" && p.duration > 0);
    },
    loadState: async (userId, id) => {
      const { data } = await db
        .from("reel_batch_outputs")
        .select(
          "id, batch_id, scheduled_for, publish_status, zernio_post_id, video_options, reel_batches!inner(user_id)",
        )
        .eq("id", id)
        .eq("reel_batches.user_id", userId)
        .maybeSingle();
      const r = data as {
        id: string;
        batch_id: string;
        scheduled_for: string | null;
        publish_status: string;
        zernio_post_id: string | null;
        video_options: { mode?: string } | null;
      } | null;
      if (!r) return null;
      const { loadPublications } = await import("./publish-status.server");
      const pubs = (await loadPublications(db, [id])).byOutput.get(id) ?? [];
      const pub = pubs.find((x) => x.zernioPostId) ?? pubs[0];
      return {
        id: r.id,
        batchId: r.batch_id,
        scheduledFor: r.scheduled_for,
        publishStatus:
          pub && pub.status !== "none" && r.publish_status === "none"
            ? pub.status
            : pub?.status === "publishing"
              ? "publishing"
              : r.publish_status,
        mode: r.video_options?.mode ?? null,
        accountId: pub?.accountId ?? null,
        taskId: pub?.zernioPostId ?? (r.publish_status === "none" ? null : r.zernio_post_id),
        postUrl: pub?.postUrl ?? null,
        error: pub?.error ?? null,
      };
    },
    slotTaken: async (userId, iso, accountId, exceptId) => {
      const { loadScheduledOutputs } = await import("./calendar-query");
      const { accountsFromPublications, accountsOverlap } = await import("./account-time-conflict");
      const day = new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
      const res = await loadScheduledOutputs(db, userId, { from: day, to: day });
      if (res.error) return true;
      const same = (res.data ?? []).filter(
        (r) => r.id !== exceptId && Date.parse(r.scheduled_for) === Date.parse(iso),
      );
      if (!same.length) return false;
      const { loadPublications } = await import("./publish-status.server");
      const pubs = await loadPublications(
        db,
        same.map((r) => r.id),
      );
      if (!pubs.ok) return true;
      return same.some((r) =>
        accountsOverlap(
          [{ id: accountId, platform: "instagram" }],
          accountsFromPublications(pubs.byOutput.get(r.id)),
        ),
      );
    },
    create: async (p) => {
      const batchId = crypto.randomUUID();
      const path = p.userId + "/ready/" + batchId + ".mp4";
      const storage = db.storage.from("reel-ready-videos");
      if (p.file) {
        // Большой файл: очистка метаданных и отправка в хранилище потоком, без перекодирования.
        const files = await import("./ready-video-file.server");
        const { dirname } = await import("node:path");
        const clean = await files.cleanMetadataFile(
          p.file,
          dirname(p.file),
          "ready-upload:" + batchId,
        );
        if (!(await files.uploadFile(db as never, "reel-ready-videos", path, clean)))
          return "error";
      } else {
        const { stripVideoMetadataBlob } = await import("./video-metadata-strip.server");
        const clean = await stripVideoMetadataBlob(
          new Blob([(p.bytes ?? new Uint8Array()) as BlobPart], { type: "video/mp4" }),
          "ready-upload:" + batchId,
        );
        const up = await storage.upload(path, clean, { contentType: "video/mp4", upsert: false });
        if (up.error) return "error";
      }
      const batch = await db.from("reel_batches").insert({
        id: batchId,
        user_id: p.userId,
        status: "ready",
        source_count: 1,
        kind: "cuts",
        lang: "ru",
      });
      if (batch.error) {
        await storage.remove([path]);
        return "error";
      }
      const out = await db.from("reel_batch_outputs").insert({
        id: p.id,
        batch_id: batchId,
        object_path: path,
        hook_text: "",
        sequence: 1,
        caption: p.caption,
        scheduled_for: p.at,
        publish_status: "none",
        approved_at: new Date().toISOString(),
        video_options: await options(p.userId, p.reelsMode, p.originalSound),
      });
      if (out.error || !(await reserve(p.id, p.accountId, p.at))) {
        await db.from("reel_batches").delete().eq("id", batchId).eq("user_id", p.userId);
        await storage.remove([path]);
        return out.error?.code === "23505" ? "exists" : "error";
      }
      return "ok";
    },
    requeue: async (p) => {
      const { data, error } = await db
        .from("reel_batch_outputs")
        .update({
          scheduled_for: p.at,
          caption: p.caption,
          publish_status: "none",
          zernio_post_id: null,
          video_options: await options(p.userId, p.reelsMode, p.originalSound),
        })
        .eq("id", p.id)
        .in("publish_status", ["none", "failed"])
        .select("id");
      if (error || !data?.length) return false;
      return reserve(p.id, p.accountId, p.at);
    },
    publish: async (userId, s, accountId) => {
      const { publishOutputsFor } = await import("./cabinet.functions");
      const res = await publishOutputsFor(
        {
          batchId: s.batchId,
          outputIds: [s.id],
          mode: "schedule",
          periodDays: 7,
          platforms: ["instagram"],
          accountIds: [accountId],
        },
        { supabase: supabaseAdmin as never, userId },
      );
      return res.ok ? { ok: true } : { ok: false, error: String(res.error) };
    },
  };
}
