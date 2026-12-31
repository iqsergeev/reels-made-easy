/**
 * Серверная часть референсов MCP: загрузка файлов, поиск материала по id и подготовка файлов для модели.
 * Все выборки ограничены user_id владельца ключа.
 */
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { maxSlotItems, type ContentModel, type ContentSlot } from "./content-models";
import { mcpModelName } from "./mcp-media";
import {
  MCP_INLINE_MAX_BYTES,
  MCP_UPLOAD_MAX_BYTES,
  MCP_LINK_UPLOAD_MAX_BYTES,
  planReferences,
  refBudget,
  refTag,
  slotFor,
  sniffMedia,
  splitBudget,
  type AcceptedRef,
  type McpReferenceArg,
  type PlannedRef,
  type RefType,
  type ResolvedRef,
} from "./mcp-references";

const run = promisify(execFile);
const ATTACH = "chat-attachments";
const GENERATED = "generated-content";
const READY = "reel-ready-videos";
const UPLOADS = "mcp-uploads";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UPLOAD_ID_RE = /^upload_([0-9a-f]{32})\.([a-z0-9]{2,4})$/;

export const UPLOAD_TYPES: Record<string, { type: RefType; mime: string }> = {
  jpg: { type: "image", mime: "image/jpeg" },
  png: { type: "image", mime: "image/png" },
  webp: { type: "image", mime: "image/webp" },
  mp4: { type: "video", mime: "video/mp4" },
  mov: { type: "video", mime: "video/quicktime" },
  mp3: { type: "audio", mime: "audio/mpeg" },
  wav: { type: "audio", mime: "audio/wav" },
  m4a: { type: "audio", mime: "audio/mp4" },
  aac: { type: "audio", mime: "audio/aac" },
  ogg: { type: "audio", mime: "audio/ogg" },
};

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

const own = (userId: string, path: unknown): path is string =>
  typeof path === "string" &&
  path.startsWith(userId + "/") &&
  !path.includes("..") &&
  !path.includes("\\");

const uploadPath = (userId: string, hex: string, ext: string) =>
  `${userId}/${UPLOADS}/${hex}.${ext}`;

export function decodeBase64(raw: string): Uint8Array | null {
  const clean = raw.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(clean)) return null;
  const bytes = new Uint8Array(Buffer.from(clean, "base64"));
  return bytes.byteLength ? bytes : null;
}

export type UploadResult =
  { ok: true; id: string; type: RefType; sizeBytes: number } | { ok: false; error: string };

/** Сохраняет файл пользователя. Одинаковый файл получает тот же id. */
export async function storeUpload(
  userId: string,
  bytes: Uint8Array,
  max = MCP_INLINE_MAX_BYTES,
): Promise<UploadResult> {
  if (bytes.byteLength > max)
    return { ok: false, error: `Файл больше ${Math.round(max / 1048576)} МБ.` };
  const kind = sniffMedia(bytes);
  if (!kind)
    return {
      ok: false,
      error: "Не узнал формат файла. Подойдут JPG, PNG, WEBP, MP4, MOV, MP3, WAV, M4A, AAC, OGG.",
    };
  const hex = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  const db = await admin();
  const up = await db.storage
    .from(ATTACH)
    .upload(uploadPath(userId, hex, kind.ext), bytes, { contentType: kind.mime, upsert: true });
  if (up.error) {
    console.error("mcp upload failed", up.error.message);
    return { ok: false, error: "Не получилось сохранить файл. Попробуй ещё раз." };
  }
  return {
    ok: true,
    id: `upload_${hex}.${kind.ext}`,
    type: kind.type,
    sizeBytes: bytes.byteLength,
  };
}

export function publicStorageUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return u.pathname.startsWith("/storage/v1/")
      ? "https://xreels.one" + u.pathname + u.search
      : raw;
  } catch {
    return raw;
  }
}

/** Ссылка для прямой загрузки большого файла методом PUT. */
export async function createUploadLink(userId: string, fileName: string) {
  let ext = (fileName.split(".").pop() ?? "").toLowerCase();
  if (ext === "jpeg") ext = "jpg";
  const t = UPLOAD_TYPES[ext];
  if (!t)
    return {
      ok: false as const,
      error: "Укажи fileName с расширением: " + Object.keys(UPLOAD_TYPES).join(", ") + ".",
    };
  const hex = randomUUID().replace(/-/g, "");
  const db = await admin();
  const { data, error } = await db.storage
    .from(ATTACH)
    .createSignedUploadUrl(uploadPath(userId, hex, ext));
  if (error || !data)
    return {
      ok: false as const,
      error: "Не получилось выдать ссылку для загрузки. Попробуй ещё раз.",
    };
  return {
    ok: true as const,
    id: `upload_${hex}.${ext}`,
    type: t.type,
    uploadUrl: publicStorageUrl(data.signedUrl),
    method: "PUT",
    headers: { "Content-Type": t.mime },
    maxBytes: MCP_LINK_UPLOAD_MAX_BYTES,
    limits: { maxMb: 300, inlineMaxMb: 8, format: "MP4 с видео H.264 для import_reel" },
    hint: "Отправь файл на uploadUrl методом PUT с указанным Content-Type, затем вызови upload_media с checkId = id, чтобы проверить загрузку и увидеть данные файла.",
  };
}

/** Проверка загруженного файла (upload_media с checkId): размер, лимит и данные видео через ffprobe. */
export async function checkUpload(userId: string, id: string) {
  const { readyLimit, readyLimitMb } = await import("./ready-upload");
  const files = await import("./ready-video-file.server");
  const src = await findSource(userId, id);
  const limits = { maxMb: readyLimitMb, maxBytes: readyLimit };
  if (!src)
    return {
      ok: false as const,
      error:
        "Файл ещё не загружен или не найден. Отправь файл на uploadUrl методом PUT и попробуй ещё раз.",
    };
  const db = await admin();
  const dir = await files.tempDir("xr-mcp-check-");
  try {
    const { join } = await import("node:path");
    const local = join(dir, "in.bin");
    const size = await files.objectSize(db, src.bucket, src.path);
    if (size !== null && size > readyLimit) {
      await db.storage.from(src.bucket).remove([src.path]);
      return {
        ok: false as const,
        error: `Файл больше ${readyLimitMb} МБ и не сохранён. Лимит - ${readyLimitMb} МБ.`,
      };
    }
    const got = await files.downloadToFile(db, src.bucket, src.path, local, readyLimit);
    if (got === null) return { ok: false as const, error: "Не получилось прочитать файл." };
    const probe =
      src.type === "video" || src.type === "audio" ? await files.probeVideoFile(local) : null;
    if (src.type === "video" && (!probe || !probe.isMp4)) {
      return {
        ok: false as const,
        error: "Формат не подходит. Для import_reel нужен MP4 с видео H.264.",
      };
    }
    const video = probe ? (({ isMp4: _m, ...rest }) => rest)(probe) : null;
    return {
      ok: true as const,
      id,
      type: src.type,
      status: "uploaded",
      sizeBytes: got,
      limits,
      ...(video ? { video } : {}),
      ...(src.type === "video" && probe?.videoCodec !== "h264"
        ? { warning: "Видео не в H.264: import_reel принимает только MP4 с видео H.264." }
        : {}),
    };
  } finally {
    await files.dropDir(dir);
  }
}

type Source = Omit<ResolvedRef, "role">;

async function objectSize(
  db: SupabaseClient,
  bucket: string,
  path: string,
): Promise<number | null> {
  const { data, error } = await db.storage.from(bucket).info(path);
  if (error || !data) return null;
  const size = Number(data.size ?? data.metadata?.["size"]);
  return Number.isFinite(size) ? size : null;
}

/** Один файл пользователя по id. */
export async function findSource(userId: string, id: string): Promise<Source | null> {
  const db = await admin();
  const up = UPLOAD_ID_RE.exec(id);
  if (up) {
    const t = UPLOAD_TYPES[up[2]!];
    if (!t) return null;
    const path = uploadPath(userId, up[1]!, up[2]!);
    if ((await objectSize(db, ATTACH, path)) === null) return null;
    return { id, type: t.type, source: "upload", bucket: ATTACH, path };
  }
  if (!UUID_RE.test(id)) return null;
  const gen = await db
    .from("generated_content")
    .select("id, kind, status, file_path")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  const g = gen.data as { kind: string; status: string; file_path: string | null } | null;
  if (g) {
    if (g.status !== "ready" || !own(userId, g.file_path)) return null;
    if (g.kind !== "image" && g.kind !== "video" && g.kind !== "avatar") return null;
    const type: RefType = g.kind === "video" || g.kind === "avatar" ? "video" : "image";
    return { id, type, source: "content", bucket: GENERATED, path: g.file_path };
  }
  const reel = await db
    .from("reel_batch_outputs")
    .select("id, object_path, reel_batches!inner(user_id, status)")
    .eq("id", id)
    .eq("reel_batches.user_id", userId)
    .eq("reel_batches.status", "ready")
    .maybeSingle();
  const r = reel.data as { object_path: string } | null;
  if (r?.object_path)
    return { id, type: "video", source: "reel", bucket: READY, path: r.object_path };
  const file = await db
    .from("user_avatar_files")
    .select("id, avatar_id, kind, path")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  const f = file.error
    ? null
    : (file.data as { avatar_id: string; kind: RefType; path: string } | null);
  if (f && own(userId, f.path)) {
    const avatar = await loadAvatar(db, userId, f.avatar_id);
    return {
      id,
      type: f.kind,
      source: "avatar",
      bucket: ATTACH,
      path: f.path,
      ...(avatar ? { avatar } : {}),
    };
  }
  return null;
}

async function loadAvatar(db: SupabaseClient, userId: string, id: string) {
  const { data, error } = await db
    .from("user_avatars")
    .select("id, name, description, traits")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return data as NonNullable<ResolvedRef["avatar"]>;
}

/** Весь паспорт аватара: файлы, которые принимает модель. */
async function avatarSources(
  userId: string,
  id: string,
  model: ContentModel,
): Promise<ResolvedRef[] | null> {
  if (!UUID_RE.test(id)) return null;
  const db = await admin();
  const avatar = await loadAvatar(db, userId, id);
  if (!avatar) return null;
  const { data } = await db
    .from("user_avatar_files")
    .select("id, kind, path, position")
    .eq("user_id", userId)
    .eq("avatar_id", id)
    .order("position", { ascending: true });
  const files = ((data ?? []) as { id: string; kind: RefType; path: string }[]).filter((f) =>
    own(userId, f.path),
  );
  const out: ResolvedRef[] = [];
  const count: Partial<Record<ContentSlot, number>> = {};
  for (const f of files) {
    const slot = slotFor(model, f.kind, "reference");
    if (!slot) {
      // Для картинки из паспорта берём только фото. Для видео неподдерживаемый тип - явная ошибка.
      if (model.group === "video")
        out.push({
          id: f.id,
          type: f.kind,
          source: "avatar",
          bucket: ATTACH,
          path: f.path,
          role: "reference",
          avatar,
        });
      continue;
    }
    count[slot] = (count[slot] ?? 0) + 1;
    if (count[slot]! > maxSlotItems(model, slot)) continue;
    out.push({
      id: f.id,
      type: f.kind,
      source: "avatar",
      bucket: ATTACH,
      path: f.path,
      role: "reference",
      avatar,
      ...(f.kind === "video" && !files.some((o) => o.kind === "audio") ? { autoVoice: true } : {}),
    });
  }
  return out;
}

export async function downloadSource(
  src: { bucket: string; path: string },
  max = MCP_UPLOAD_MAX_BYTES,
): Promise<Uint8Array | null> {
  const db = await admin();
  const size = await objectSize(db, src.bucket, src.path);
  if (size !== null && size > max) return null;
  const { data, error } = await db.storage.from(src.bucket).download(src.path);
  if (error || !data || data.size > max) return null;
  return new Uint8Array(await data.arrayBuffer());
}

export type Probe = { duration: number; video: boolean; audio: boolean; codec: string | null };

export async function probeMedia(bytes: Uint8Array): Promise<Probe | null> {
  const dir = await mkdtemp(join(tmpdir(), "xr-mcp-probe-"));
  try {
    const file = join(dir, "in.bin");
    await writeFile(file, bytes);
    const { stdout } = await run(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-show_entries",
        "stream=codec_type,codec_name:stream_disposition=attached_pic:format=duration",
        "-of",
        "json",
        file,
      ],
      { timeout: 20_000 },
    );
    const j = JSON.parse(stdout) as {
      streams?: {
        codec_type?: string;
        codec_name?: string;
        disposition?: { attached_pic?: number };
      }[];
      format?: { duration?: string };
    };
    const streams = j.streams ?? [];
    const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
    return {
      duration: Number(j.format?.duration) || 0,
      video: Boolean(v),
      audio: streams.some((s) => s.codec_type === "audio"),
      codec: v?.codec_name ?? null,
    };
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function convert(
  bytes: Uint8Array,
  out: string,
  args: (src: string, dst: string) => string[],
): Promise<Uint8Array | null> {
  const dir = await mkdtemp(join(tmpdir(), "xr-mcp-conv-"));
  try {
    const src = join(dir, "in.bin");
    const dst = join(dir, out);
    await writeFile(src, bytes);
    await run("ffmpeg", ["-y", "-v", "error", "-protocol_whitelist", "file", ...args(src, dst)], {
      timeout: 120_000,
    });
    const res = await readFile(dst);
    return res.byteLength ? new Uint8Array(res) : null;
  } catch (e) {
    console.error("mcp ref convert failed", e instanceof Error ? e.message.slice(0, 200) : "error");
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function toVoice(bytes: Uint8Array, start: number, seconds: number) {
  return convert(bytes, "out.mp3", (s, d) => [
    "-ss",
    String(start),
    "-i",
    s,
    "-t",
    String(seconds),
    "-map",
    "0:a:0",
    "-vn",
    "-acodec",
    "libmp3lame",
    "-ar",
    "44100",
    "-ac",
    "1",
    "-b:a",
    "128k",
    d,
  ]);
}

/** Отрезок видео. sample - несколько кусков по всей длине, чтобы сохранить разные ракурсы. */
export function toClip(
  bytes: Uint8Array,
  start: number,
  seconds: number,
  total: number,
  sample: boolean,
) {
  const enc = [
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
  ];
  const scale = "scale='min(720,iw)':-2";
  if (!sample || seconds < 6) {
    return convert(bytes, "out.mp4", (s, d) => [
      "-ss",
      String(start),
      "-i",
      s,
      "-t",
      String(seconds),
      "-vf",
      scale,
      ...enc,
      d,
    ]);
  }
  const n = 4;
  const part = seconds / n;
  const step = (total - part) / (n - 1);
  const chains: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i * step).toFixed(2);
    chains.push(
      `[0:v]trim=start=${a}:duration=${part.toFixed(2)},setpts=PTS-STARTPTS,${scale}[v${i}]`,
    );
  }
  const filter =
    chains.join(";") +
    ";" +
    Array.from({ length: n }, (_, i) => `[v${i}]`).join("") +
    `concat=n=${n}:v=1:a=0[out]`;
  return convert(bytes, "out.mp4", (s, d) => [
    "-i",
    s,
    "-filter_complex",
    filter,
    "-map",
    "[out]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    d,
  ]);
}

async function keep(userId: string, bytes: Uint8Array, ext: string): Promise<string | null> {
  const hex = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  const path = `${userId}/mcp-refs/${hex}.${ext}`;
  const db = await admin();
  const up = await db.storage
    .from(ATTACH)
    .upload(path, bytes, { contentType: UPLOAD_TYPES[ext]!.mime, upsert: true });
  return up.error ? null : `storage://${ATTACH}/${path}`;
}

export type PreparedRefs = {
  params: Record<string, string[]>;
  accepted: AcceptedRef[];
  plan: PlannedRef[];
  inputVideoSeconds: number;
};

/** Находит, проверяет и готовит референсы. Любая ошибка - до запуска генерации и списания. */
export async function prepareMcpReferences(
  userId: string,
  model: ContentModel,
  args: readonly McpReferenceArg[],
): Promise<{ ok: true; refs: PreparedRefs } | { ok: false; error: string }> {
  const bad = (error: string) => ({
    ok: false as const,
    error: error.includes("Кредиты не списаны") ? error : error + " Кредиты не списаны.",
  });
  const resolved: ResolvedRef[] = [];
  for (const arg of args) {
    const a = typeof arg === "string" ? { id: arg } : arg;
    const extra = { role: a.role ?? "reference", start: a.start, seconds: a.seconds } as const;
    let id = a.id;
    if (!id && a.fileBase64) {
      const bytes = decodeBase64(a.fileBase64);
      if (!bytes) return bad("Не получилось прочитать fileBase64.");
      const saved = await storeUpload(userId, bytes);
      if (!saved.ok) return bad(saved.error);
      id = saved.id;
    }
    if (!id) return bad("Передай id референса.");
    const src = await findSource(userId, id);
    if (src) {
      const autoVoice = src.source === "avatar" && src.type === "video" && a.role === undefined;
      resolved.push({ ...src, ...extra, ...(autoVoice ? { autoVoice } : {}) });
      continue;
    }
    const pack = await avatarSources(userId, id, model);
    if (pack) {
      if (!pack.length)
        return bad(
          `В паспорте аватара ${id} нет файлов, которые принимает модель «${mcpModelName(model)}».`,
        );
      resolved.push(...pack);
      continue;
    }
    return bad(
      `Референс ${id} не найден среди твоих готовых файлов. Возьми id из list_library или upload_media.`,
    );
  }
  const planned = planReferences(model, resolved);
  if (!planned.ok) return planned;
  let plan = planned.plan;

  const cache = new Map<string, { bytes: Uint8Array; probe: Probe | null }>();
  for (const p of plan) {
    const key = p.bucket + "/" + p.path;
    if (cache.has(key)) continue;
    const bytes = await downloadSource(p);
    if (!bytes) return bad(`Не получилось прочитать файл ${p.id} или он больше 100 МБ.`);
    const kind = sniffMedia(bytes);
    if (!kind) return bad(`Формат файла ${p.id} не подходит для референса.`);
    const probe = p.type === "image" && kind.type === "image" ? null : await probeMedia(bytes);
    if (p.type !== "image" && !probe) return bad(`Файл ${p.id} повреждён или не читается.`);
    cache.set(key, { bytes, probe });
  }

  // Необязательный голос аватара: берём первое видео, в котором есть звук.
  const auto = plan.find((p) => p.optional);
  if (auto) {
    const heard = plan.find((p) => {
      if (!p.autoVoice || p.type !== "video") return false;
      const probe = cache.get(p.bucket + "/" + p.path)?.probe;
      return Boolean(probe?.audio && probe.duration - (p.start ?? 0) >= 2);
    });
    plan = plan.filter((p) => !p.optional);
    if (heard) {
      const at = plan.indexOf(heard) + 1;
      plan.splice(at, 0, {
        ...heard,
        type: "audio",
        slot: "audioRefs",
        extractAudio: true,
        optional: true,
      });
    }
  }

  const budget = refBudget(model);
  const lengths = new Map<
    PlannedRef,
    { start: number; take: number; avail: number; total: number }
  >();
  for (const type of ["video", "audio"] as const) {
    const list = plan.filter((p) => p.type === type);
    const avail: number[] = [];
    for (const p of list) {
      const probe = cache.get(p.bucket + "/" + p.path)!.probe!;
      if (type === "video" && !probe.video) return bad(`В файле ${p.id} нет видео.`);
      if (type === "audio" && !probe.audio) return bad(`В файле ${p.id} нет звуковой дорожки.`);
      const start = p.start ?? 0;
      const left = Math.max(0, probe.duration - start);
      const want = Math.min(left, p.seconds ?? left);
      if (want < budget.min) return bad(`Референс ${p.id} короче ${budget.min} секунд.`);
      avail.push(want);
      lengths.set(p, { start, take: want, avail: want, total: probe.duration });
    }
    // Небольшой запас, чтобы округление контейнера не вышло за лимит модели.
    const limit = budget[type];
    const sum = avail.reduce((x, y) => x + y, 0);
    const split = sum > limit - 0.5 ? splitBudget(avail, limit - 0.5) : avail;
    for (const [i, p] of list.entries()) {
      if (split[i]! < budget.min)
        return bad(
          `Слишком много референсов: модели «${mcpModelName(model)}» доступно ${limit} секунд на всех.`,
        );
      lengths.get(p)!.take = split[i]!;
    }
  }

  const params: Record<string, string[]> = {};
  const accepted: AcceptedRef[] = [];
  let inputVideoSeconds = 0;
  const counters: Record<RefType, number> = { image: 0, video: 0, audio: 0 };
  // У Muse первый кадр занимает @Image1.
  if (model.id === "muse-video-2" && plan.some((p) => p.slot === "firstFrame")) counters.image = 1;
  for (const p of plan) {
    const { bytes, probe } = cache.get(p.bucket + "/" + p.path)!;
    const kind = sniffMedia(bytes)!;
    let out = bytes;
    let ext = kind.ext;
    let note: string | undefined;
    const len = lengths.get(p);
    if (p.type === "image") {
      if (kind.type !== "image") return bad(`Файл ${p.id} не является изображением.`);
      if (bytes.byteLength > 30 * 1024 * 1024) return bad(`Изображение ${p.id} больше 30 МБ.`);
    } else if (len) {
      const cut = len.start > 0 || len.take < len.total - 0.05;
      const shrunk = len.take < len.avail - 0.05;
      if (p.type === "audio") {
        if (
          p.extractAudio ||
          cut ||
          (ext !== "mp3" && ext !== "wav") ||
          bytes.byteLength > 15 * 1024 * 1024
        ) {
          const voice = await toVoice(bytes, len.start, len.take);
          if (!voice) return bad(`Не получилось подготовить звук из ${p.id}.`);
          out = voice;
          ext = "mp3";
        }
        if (shrunk) note = `Взяты первые ${len.take} с звука: лимит модели ${budget.audio} с.`;
      } else {
        const sample = shrunk && p.start === undefined && p.seconds === undefined && len.take >= 6;
        if (cut || probe!.codec !== "h264") {
          const clip = await toClip(bytes, len.start, len.take, len.total, sample);
          if (!clip) return bad(`Не получилось подготовить видео ${p.id}.`);
          out = clip;
          ext = "mp4";
        }
        if (shrunk)
          note = sample
            ? `Собраны 4 отрезка по всей длине видео, всего ${len.take} с: лимит модели ${budget.video} с.`
            : `Взято ${len.take} с видео: лимит модели ${budget.video} с.`;
        inputVideoSeconds += len.take;
      }
    }
    const ref =
      out === bytes && p.bucket === ATTACH
        ? `storage://${ATTACH}/${p.path}`
        : await keep(userId, out, ext);
    if (!ref) return bad(`Не получилось подготовить референс ${p.id}.`);
    (params["ref_" + p.slot] ??= []).push(ref);
    const frame = p.slot === "firstFrame" || p.slot === "lastFrame";
    accepted.push({
      id: p.id,
      type: p.type,
      slot: p.slot,
      source: p.source,
      status: "accepted",
      ...(frame || model.group !== "video"
        ? {}
        : { tag: refTag(model, p.type, ++counters[p.type]) }),
      ...(p.extractAudio ? { extractedFrom: p.id } : {}),
      ...(len ? { seconds: Math.round(len.take * 10) / 10 } : {}),
      ...(note ? { note } : {}),
    });
  }
  return { ok: true, refs: { params, accepted, plan, inputVideoSeconds } };
}

/**
 * upload_media с fileUrl (XR-MEDIA-016): сервер сам скачивает публичную https-ссылку потоком на диск.
 * Так MCP принимает файлы больше 100 МБ, которые не проходят одним запросом через внешний прокси сайта.
 */
export async function storeUploadFromUrl(userId: string, rawUrl: string) {
  const { isPublicHttpsUrl } = await import("./voice-clone");
  const { readyLimit, readyLimitMb } = await import("./ready-upload");
  const files = await import("./ready-video-file.server");
  if (!isPublicHttpsUrl(rawUrl))
    return { ok: false as const, error: "Нужна публичная https-ссылка на файл." };
  const dir = await files.tempDir("xr-mcp-url-");
  try {
    const { join } = await import("node:path");
    const { createWriteStream } = await import("node:fs");
    const { Readable, Transform } = await import("node:stream");
    const { pipeline } = await import("node:stream/promises");
    let url = rawUrl;
    let res: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15 * 60_000) });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        if (!next) break;
        url = new URL(next, url).toString();
        if (!isPublicHttpsUrl(url))
          return {
            ok: false as const,
            error: "Ссылка ведёт на закрытый адрес. Нужна публичная https-ссылка.",
          };
        continue;
      }
      break;
    }
    if (!res || !res.ok || !res.body)
      return {
        ok: false as const,
        error: `Не получилось скачать файл по ссылке (${res?.status ?? "нет ответа"}).`,
      };
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > readyLimit)
      return {
        ok: false as const,
        error: `Файл больше ${readyLimitMb} МБ. Лимит - ${readyLimitMb} МБ.`,
      };
    const local = join(dir, "in.bin");
    let total = 0;
    let tooBig = false;
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        total += chunk.length;
        if (total > readyLimit) {
          tooBig = true;
          cb(new Error("too big"));
          return;
        }
        cb(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(res.body as never), limiter, createWriteStream(local));
    } catch {
      if (tooBig)
        return {
          ok: false as const,
          error: `Файл больше ${readyLimitMb} МБ. Лимит - ${readyLimitMb} МБ.`,
        };
      return { ok: false as const, error: "Загрузка по ссылке оборвалась. Попробуй ещё раз." };
    }
    if (total === 0) return { ok: false as const, error: "По ссылке пришёл пустой файл." };
    const { open } = await import("node:fs/promises");
    const fh = await open(local, "r");
    const head = new Uint8Array(64);
    await fh.read(head, 0, 64, 0);
    await fh.close();
    const kind = sniffMedia(head);
    if (!kind)
      return {
        ok: false as const,
        error: "Не узнал формат файла. Подойдут JPG, PNG, WEBP, MP4, MOV, MP3, WAV, M4A, AAC, OGG.",
      };
    const hex = await files.sha256File(local);
    const path = uploadPath(userId, hex.slice(0, 32), kind.ext);
    const db = await admin();
    if (!(await files.uploadFile(db, ATTACH, path, local, kind.mime))) {
      // Тот же файл уже загружен раньше: используем его.
      if ((await files.objectSize(db, ATTACH, path)) === null)
        return { ok: false as const, error: "Не получилось сохранить файл. Попробуй ещё раз." };
    }
    const probe = kind.type === "image" ? null : await files.probeVideoFile(local);
    const video = probe ? (({ isMp4: _m, ...rest }) => rest)(probe) : null;
    return {
      ok: true as const,
      id: `upload_${hex.slice(0, 32)}.${kind.ext}`,
      type: kind.type,
      status: "uploaded",
      sizeBytes: total,
      limits: { maxMb: readyLimitMb, maxBytes: readyLimit },
      ...(video ? { video } : {}),
    };
  } finally {
    await files.dropDir(dir);
  }
}
