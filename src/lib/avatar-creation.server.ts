/**
 * Серверная сборка своего аватара. Кредиты списываются обычной генерацией (runCreateGeneration),
 * для всех аккаунтов одинаково. Повторное списание исключено: id заявки уникален,
 * у пользователя одна активная сборка, каждый шаг забирается атомарной сменой статуса.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_ATTACH_BUCKET, storageRef } from "./chat-attachment-parse";
import {
  ACTIVE_AVATAR_STATUSES,
  AVATAR_JOB_PARAM,
  AVATAR_MAX_PHOTOS,
  AVATAR_PHOTO_ASPECT,
  AVATAR_PHOTO_MODEL,
  AVATAR_PHOTO_PARAMS,
  AVATAR_VIDEO_ASPECT,
  AVATAR_VIDEO_MODEL,
  AVATAR_VIDEO_PARAMS,
  AVATAR_VOICE_MAX_SEC,
  AVATAR_VOICE_MIN_SEC,
  avatarCreationQuote,
  avatarPhotoPrompt,
  avatarVideoPrompt,
  isActiveAvatarCreation,
  type AvatarCreation,
  type AvatarCreationQuote,
  type AvatarCreationStatus,
} from "./avatar-creation";
import {
  USER_AVATAR_LIMITS,
  cleanAvatarText,
  isOwnAvatarPath,
  type UserAvatarFileKind,
} from "./user-avatars";
import { copyGeneratedToAvatarFile, saveUserAvatar } from "./user-avatars.server";

const execFileAsync = promisify(execFile);
const TABLE = "avatar_creations";
const PHOTO_EXT = /\.(jpe?g|png|webp)$/i;
const STUCK_MS = 5 * 60_000;

type JobRow = {
  id: string;
  user_id: string;
  avatar_id: string | null;
  name: string;
  traits: string;
  lang: string;
  photos: string[];
  voice_path: string;
  status: AvatarCreationStatus;
  photo_content_id: string | null;
  video_content_id: string | null;
  cost: number;
  error: string | null;
  created_at: string;
  updated_at: string;
};

type GenRow = {
  id: string;
  user_id: string;
  kind: string;
  model: string;
  params: unknown;
  task_id: string | null;
  status: string;
  created_at: string;
};

export type AvatarStartError =
  | "subscription"
  | "unavailable"
  | "insufficient_credits"
  | "price_changed"
  | "photos"
  | "voice"
  | "voice_short"
  | "name"
  | "limit"
  | "in_progress"
  | "failed";

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

function toCreation(r: JobRow): AvatarCreation {
  return {
    id: r.id,
    avatarId: r.avatar_id,
    name: r.name,
    status: r.status,
    error: r.error,
    cost: r.cost,
    createdAt: r.created_at,
  };
}

async function accessError(userId: string): Promise<AvatarStartError | null> {
  const { canUseLegacyProduction } = await import("./production-launch.server");
  if (!(await canUseLegacyProduction(userId))) return "subscription";
  const gen = await import("./content-generation.server");
  const block = await gen.checkGenerationAccess(userId);
  if (block === "subscription") return "subscription";
  if (block) return "unavailable";
  return null;
}

async function balanceOf(db: SupabaseClient, userId: string): Promise<number | null> {
  try {
    const { ensureUserCredits } = await import("./credits.server");
    return (await ensureUserCredits(db, userId)).balance;
  } catch {
    return null;
  }
}

export async function avatarCreationOffer(userId: string): Promise<{
  quote: AvatarCreationQuote;
  balance: number | null;
  blocked: AvatarStartError | null;
}> {
  const db = await admin();
  const [blocked, balance] = await Promise.all([accessError(userId), balanceOf(db, userId)]);
  return { quote: avatarCreationQuote(), balance, blocked };
}

/** Голос: проверяем длину и обрезаем до предела модели. */
async function prepareVoice(
  db: SupabaseClient,
  userId: string,
  path: string,
): Promise<string | "voice" | "voice_short"> {
  if (!isOwnAvatarPath(path, userId)) return "voice";
  const bucket = db.storage.from(CHAT_ATTACH_BUCKET);
  const { data } = await bucket.download(path);
  if (!data) return "voice";
  const bytes = new Uint8Array(await data.arrayBuffer());
  const { probeDurationSeconds } = await import("./media-duration.server");
  const seconds = await probeDurationSeconds(bytes);
  if (!seconds) return "voice";
  if (seconds < AVATAR_VOICE_MIN_SEC) return "voice_short";
  if (seconds <= AVATAR_VOICE_MAX_SEC && /\.mp3$/i.test(path)) return path;
  const dir = await mkdtemp(join(tmpdir(), "xr-avatar-voice-"));
  try {
    const src = join(dir, "in.bin");
    const out = join(dir, "out.mp3");
    await writeFile(src, bytes);
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        src,
        "-t",
        String(AVATAR_VOICE_MAX_SEC),
        "-vn",
        "-acodec",
        "libmp3lame",
        "-ar",
        "44100",
        "-ac",
        "1",
        "-b:a",
        "128k",
        out,
      ],
      { timeout: 30_000 },
    );
    const trimmed = userId + "/avatars/voice-" + crypto.randomUUID() + ".mp3";
    const up = await bucket.upload(trimmed, new Uint8Array(await readFile(out)), {
      contentType: "audio/mpeg",
      upsert: false,
    });
    return up.error ? "voice" : trimmed;
  } catch {
    return "voice";
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function transition(
  db: SupabaseClient,
  id: string,
  from: AvatarCreationStatus,
  patch: Partial<JobRow>,
): Promise<boolean> {
  const { data, error } = await db
    .from(TABLE)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", from)
    .select("id");
  return !error && Boolean(data?.length);
}

function mapGenError(e: string): AvatarStartError {
  if (e === "later" || e === "subscription") return "subscription";
  if (e === "insufficient_credits") return "insufficient_credits";
  if (e === "already_in_progress") return "in_progress";
  if (e === "unavailable" || e === "busy" || e === "not_configured" || e === "disabled")
    return "unavailable";
  return "failed";
}

async function launch(
  db: SupabaseClient,
  job: JobRow,
  input: {
    model: string;
    prompt: string;
    aspect: string;
    params: Record<string, string | number | boolean | string[]>;
  },
) {
  const { runCreateGeneration } = await import("./content.functions");
  return runCreateGeneration(
    { ...input, params: { ...input.params, [AVATAR_JOB_PARAM]: job.id } },
    { userId: job.user_id, supabase: db as never },
  );
}

export async function startAvatarCreation(
  userId: string,
  input: {
    requestId: string;
    name: string;
    traits?: string | undefined;
    photos: string[];
    voice: string;
    confirmedCost: number;
    lang: "ru" | "en";
  },
): Promise<
  | { ok: true; creation: AvatarCreation; balance: number | null }
  | { ok: false; error: AvatarStartError }
> {
  const db = await admin();
  const { data: same } = await db.from(TABLE).select("*").eq("id", input.requestId).maybeSingle();
  if (same) {
    const row = same as JobRow;
    if (row.user_id !== userId) return { ok: false, error: "failed" };
    return { ok: true, creation: toCreation(row), balance: await balanceOf(db, userId) };
  }

  const quote = avatarCreationQuote();
  if (input.confirmedCost !== quote.total) return { ok: false, error: "price_changed" };
  const name = cleanAvatarText(input.name, USER_AVATAR_LIMITS.name);
  if (!name) return { ok: false, error: "name" };
  const traits = cleanAvatarText(input.traits, 600);
  const photos = [...new Set(input.photos)];
  if (
    !photos.length ||
    photos.length > AVATAR_MAX_PHOTOS ||
    photos.some((p) => !isOwnAvatarPath(p, userId) || !PHOTO_EXT.test(p))
  ) {
    return { ok: false, error: "photos" };
  }

  const blocked = await accessError(userId);
  if (blocked) return { ok: false, error: blocked };
  const balance = await balanceOf(db, userId);
  if (balance === null) return { ok: false, error: "failed" };
  if (balance < quote.total) return { ok: false, error: "insufficient_credits" };

  const { count } = await db
    .from("user_avatars")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if ((count ?? 0) >= USER_AVATAR_LIMITS.avatars) return { ok: false, error: "limit" };

  const { data: signed } = await db.storage.from(CHAT_ATTACH_BUCKET).createSignedUrls(photos, 60);
  if ((signed ?? []).filter((s) => s.signedUrl).length !== photos.length)
    return { ok: false, error: "photos" };
  const voice = await prepareVoice(db, userId, input.voice);
  if (voice === "voice" || voice === "voice_short") return { ok: false, error: voice };

  const { prepareAvatarPhotos } = await import("./avatar-photo-normalize.server");
  const readyPhotos = await prepareAvatarPhotos(db, userId, photos);

  const { data: inserted, error } = await db
    .from(TABLE)
    .insert({
      id: input.requestId,
      user_id: userId,
      name,
      traits,
      lang: input.lang,
      photos: readyPhotos,
      voice_path: voice,
      status: "starting",
      cost: quote.total,
    })
    .select("*")
    .single();
  if (error || !inserted) {
    const { data: again } = await db
      .from(TABLE)
      .select("*")
      .eq("id", input.requestId)
      .eq("user_id", userId)
      .maybeSingle();
    if (again)
      return {
        ok: true,
        creation: toCreation(again as JobRow),
        balance: await balanceOf(db, userId),
      };
    return {
      ok: false,
      error: (error as { code?: string } | null)?.code === "23505" ? "in_progress" : "failed",
    };
  }
  const job = inserted as JobRow;

  const saved = await saveUserAvatar(userId, {
    name,
    description: input.lang === "en" ? "My personal avatar" : "Мой личный аватар",
    traits,
    files: [
      ...readyPhotos.map((path, i) => ({ kind: "image" as const, path, name: "photo-" + (i + 1) })),
      { kind: "audio" as const, path: voice, name: "voice" },
    ],
  }).catch(() => ({ ok: false as const, error: "failed" as const }));
  if (!saved.ok) {
    await transition(db, job.id, "starting", { status: "failed", error: "failed" });
    return { ok: false, error: "failed" };
  }
  job.avatar_id = saved.avatar.id;
  await db.from(TABLE).update({ avatar_id: job.avatar_id }).eq("id", job.id);

  const res = await launch(db, job, {
    model: AVATAR_PHOTO_MODEL,
    prompt: avatarPhotoPrompt(input.lang, traits),
    aspect: AVATAR_PHOTO_ASPECT,
    params: { ...AVATAR_PHOTO_PARAMS, ref_refs: readyPhotos.map(storageRef) },
  }).catch(() => ({ ok: false as const, error: "failed" }));
  if (!res.ok) {
    const tagged = await findTagged(db, job, AVATAR_PHOTO_MODEL).catch(() => null);
    if (tagged) {
      await transition(db, job.id, "starting", { status: "photo", photo_content_id: tagged });
      watchAvatarCreation(job.id);
      return {
        ok: true,
        creation: toCreation({ ...job, status: "photo" }),
        balance: await balanceOf(db, userId),
      };
    }
    const reason = mapGenError(String(res.error));
    await transition(db, job.id, "starting", { status: "failed", error: reason });
    await db.from("user_avatars").delete().eq("id", job.avatar_id).eq("user_id", userId);
    return { ok: false, error: reason };
  }
  await transition(db, job.id, "starting", { status: "photo", photo_content_id: res.item.id });
  watchAvatarCreation(job.id);
  return {
    ok: true,
    creation: toCreation({ ...job, status: "photo", photo_content_id: res.item.id }),
    balance:
      "creditsBalance" in res && typeof res.creditsBalance === "number" ? res.creditsBalance : null,
  };
}

async function readGen(db: SupabaseClient, userId: string, id: string): Promise<GenRow | null> {
  const load = async () => {
    const { data } = await db
      .from("generated_content")
      .select("id, user_id, kind, model, params, task_id, status, created_at")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    return (data as GenRow | null) ?? null;
  };
  const row = await load();
  if (!row || (row.status !== "processing" && row.status !== "queued")) return row;
  const gen = await import("./content-generation.server");
  const done = await gen.refreshGeneration(row).catch(() => false);
  return done ? load() : row;
}

/** Находит генерацию шага по метке, если сервер перезапустился до записи её id. */
async function findTagged(db: SupabaseClient, job: JobRow, model: string): Promise<string | null> {
  const { data } = await db
    .from("generated_content")
    .select("id")
    .eq("user_id", job.user_id)
    .eq("model", model)
    .eq("params->>" + AVATAR_JOB_PARAM, job.id)
    .limit(1);
  return ((data ?? []) as { id: string }[])[0]?.id ?? null;
}

async function attachFile(
  db: SupabaseClient,
  job: JobRow,
  kind: UserAvatarFileKind,
  path: string,
  name: string,
  position: number,
) {
  if (!job.avatar_id) return;
  await db
    .from("user_avatar_files")
    .upsert(
      { avatar_id: job.avatar_id, user_id: job.user_id, kind, path, name, position },
      { onConflict: "avatar_id,path", ignoreDuplicates: true },
    );
  await db
    .from("user_avatars")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", job.avatar_id)
    .eq("user_id", job.user_id);
}

const advancing = new Set<string>();

/** Один шаг сборки. Возвращает актуальный статус. */
export async function advanceAvatarCreation(id: string): Promise<AvatarCreationStatus | null> {
  if (advancing.has(id)) return null;
  advancing.add(id);
  try {
    const db = await admin();
    const { data } = await db.from(TABLE).select("*").eq("id", id).maybeSingle();
    if (!data) return null;
    const job = data as JobRow;
    const lang = job.lang === "en" ? "en" : "ru";
    const stale = Date.now() - Date.parse(job.updated_at) > STUCK_MS;

    if (job.status === "starting" || job.status === "video_starting") {
      if (!stale) return job.status;
      const isPhoto = job.status === "starting";
      const found = await findTagged(db, job, isPhoto ? AVATAR_PHOTO_MODEL : AVATAR_VIDEO_MODEL);
      if (found) {
        const next: AvatarCreationStatus = isPhoto ? "photo" : "video";
        await transition(
          db,
          id,
          job.status,
          isPhoto
            ? { status: next, photo_content_id: found }
            : { status: next, video_content_id: found },
        );
        return next;
      }
      await transition(db, id, job.status, { status: "failed", error: "failed" });
      return "failed";
    }

    if (job.status === "photo" && job.photo_content_id) {
      const gen = await readGen(db, job.user_id, job.photo_content_id);
      if (gen && (gen.status === "processing" || gen.status === "queued")) return "photo";
      if (!gen || gen.status !== "ready") {
        await transition(db, id, "photo", { status: "failed", error: "photo_failed" });
        return "failed";
      }
      const file = await copyGeneratedToAvatarFile(job.user_id, gen.id);
      if (!file) return "photo";
      await attachFile(db, job, "image", file.path, "passport", -1);
      if (!(await transition(db, id, "photo", { status: "video_starting" })))
        return "video_starting";
      const res = await launch(db, job, {
        model: AVATAR_VIDEO_MODEL,
        prompt: avatarVideoPrompt(lang),
        aspect: AVATAR_VIDEO_ASPECT,
        params: {
          ...AVATAR_VIDEO_PARAMS,
          ref_imageRefs: storageRef(file.path),
          ref_audioRefs: storageRef(job.voice_path),
        },
      }).catch(() => ({ ok: false as const, error: "failed" }));
      if (!res.ok) {
        const tagged = await findTagged(db, job, AVATAR_VIDEO_MODEL).catch(() => null);
        if (tagged) {
          await transition(db, id, "video_starting", { status: "video", video_content_id: tagged });
          return "video";
        }
        await transition(db, id, "video_starting", {
          status: "failed",
          error: "video_" + mapGenError(String(res.error)),
        });
        return "failed";
      }
      await transition(db, id, "video_starting", {
        status: "video",
        video_content_id: res.item.id,
      });
      return "video";
    }

    if (job.status === "video" && job.video_content_id) {
      const gen = await readGen(db, job.user_id, job.video_content_id);
      if (gen && (gen.status === "processing" || gen.status === "queued")) return "video";
      if (!gen || gen.status !== "ready") {
        await transition(db, id, "video", { status: "failed", error: "video_failed" });
        return "failed";
      }
      const file = await copyGeneratedToAvatarFile(job.user_id, gen.id);
      if (!file) return "video";
      await attachFile(db, job, "video", file.path, "video-passport", -2);
      await transition(db, id, "video", { status: "done" });
      return "done";
    }
    return job.status;
  } catch (e) {
    console.error("avatar creation step failed", e instanceof Error ? e.message : "error");
    return null;
  } finally {
    advancing.delete(id);
  }
}

const watching = new Set<string>();

export function watchAvatarCreation(id: string): void {
  if (watching.has(id)) return;
  watching.add(id);
  const started = Date.now();
  const tick = async () => {
    const status = await advanceAvatarCreation(id);
    if ((status && !isActiveAvatarCreation(status)) || Date.now() - started > 2 * 60 * 60_000) {
      watching.delete(id);
      return;
    }
    setTimeout(() => void tick(), 8000);
  };
  setTimeout(() => void tick(), 8000);
}

/** Последняя сборка пользователя; активную заодно продвигает. */
export async function latestAvatarCreation(userId: string): Promise<AvatarCreation | null> {
  const db = await admin();
  const load = async () => {
    const { data } = await db
      .from(TABLE)
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1);
    return ((data ?? []) as JobRow[])[0] ?? null;
  };
  let row = await load();
  if (row && ACTIVE_AVATAR_STATUSES.includes(row.status)) {
    await advanceAvatarCreation(row.id);
    watchAvatarCreation(row.id);
    row = await load();
  }
  return row ? toCreation(row) : null;
}
