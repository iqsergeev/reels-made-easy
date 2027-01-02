import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  AUDIO_REFS_FOLDER,
  CHAT_ATTACH_BUCKET,
  audioRefStoragePath,
  audioRefToStorageUri,
  formatAudioRefLabel,
  type AudioRefItem,
} from "./audio-refs";

const execFileAsync = promisify(execFile);

/** Максимальный размер загружаемого аудио-референса (15 МБ - лимит видеомоделей). */
export const AUDIO_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;

export type AudioRefSave =
  | { ok: true; path: string; ref: string; url?: string | null }
  | { ok: false; error: "format" | "failed" };

export type ConvertedAudio = {
  bytes: Uint8Array;
  contentType: "audio/mpeg" | "audio/wav";
  ext: "mp3" | "wav";
};

function fileExtLower(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

export function isAlreadySupportedAudio(name: string, mime: string): "mp3" | "wav" | null {
  const ext = fileExtLower(name);
  const m = mime.toLowerCase();
  if (ext === "mp3" || m === "audio/mpeg" || m === "audio/mp3") return "mp3";
  if (ext === "wav" || m === "audio/wav" || m === "audio/x-wav" || m === "audio/wave") return "wav";
  return null;
}

/**
 * Конвертирует входящий аудиофайл (например, .ogg/opus из Telegram) в mp3 через ffmpeg.
 * Если файл уже mp3 или wav - оставляет без перекодирования.
 */
export async function convertAudioForRef(
  audio: Blob,
  rawName: string,
  rawType: string,
): Promise<ConvertedAudio | null> {
  const mime = (rawType || audio.type || "").split(";")[0]?.trim() ?? "";
  const inputBytes = new Uint8Array(await audio.arrayBuffer());
  if (inputBytes.byteLength === 0) return null;

  const ready = isAlreadySupportedAudio(rawName, mime);
  if (ready === "mp3") return { bytes: inputBytes, contentType: "audio/mpeg", ext: "mp3" };
  if (ready === "wav") return { bytes: inputBytes, contentType: "audio/wav", ext: "wav" };

  const dir = await mkdtemp(join(tmpdir(), "xreels-audio-ref-"));
  const extFromMime = mime.includes("ogg") || mime.includes("opus")
    ? "ogg"
    : mime.includes("webm")
      ? "webm"
      : mime.includes("aac")
        ? "aac"
        : mime.includes("flac")
          ? "flac"
          : mime.includes("m4a") || mime.includes("mp4")
            ? "m4a"
            : "bin";
  const inExt = fileExtLower(rawName) || extFromMime;
  const inPath = join(dir, `in.${inExt}`);
  const mp3Path = join(dir, "out.mp3");
  const wavPath = join(dir, "out.wav");

  try {
    await writeFile(inPath, inputBytes);
    try {
      await execFileAsync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", inPath, "-vn", "-acodec", "libmp3lame", "-compression_level", "0", "-ar", "44100", "-ac", "1", "-b:a", "128k", mp3Path],
        { timeout: 30_000 },
      );
      const out = await readFile(mp3Path);
      if (out.byteLength > 0) {
        return { bytes: new Uint8Array(out), contentType: "audio/mpeg", ext: "mp3" };
      }
    } catch {
      // Фолбэк на wav, если в окружении нет libmp3lame
      await execFileAsync(
        "ffmpeg",
        ["-y", "-i", inPath, "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "1", wavPath],
        { timeout: 30_000 },
      );
      const out = await readFile(wavPath);
      if (out.byteLength > 0) {
        return { bytes: new Uint8Array(out), contentType: "audio/wav", ext: "wav" };
      }
    }
    return null;
  } catch (e) {
    console.error("audio ref ffmpeg convert failed", e instanceof Error ? e.message : "error");
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function saveAudioReference(
  userId: string,
  audio: Blob,
  rawName: string,
  rawType: string,
): Promise<AudioRefSave> {
  const converted = await convertAudioForRef(audio, rawName, rawType);
  if (!converted) return { ok: false, error: "format" };

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = audioRefStoragePath(userId, rawName || "tg-voice", converted.ext);
    const up = await supabaseAdmin.storage
      .from(CHAT_ATTACH_BUCKET)
      .upload(path, converted.bytes, { contentType: converted.contentType, upsert: false });
    if (up.error) {
      console.error("audio ref upload failed", up.error.message ?? up.error.name ?? "error");
      return { ok: false, error: "failed" };
    }
    const signed = await supabaseAdmin.storage
      .from(CHAT_ATTACH_BUCKET)
      .createSignedUrl(path, 60 * 60)
      .catch(() => ({ data: null }));
    return { ok: true, path, ref: audioRefToStorageUri(path), url: signed.data?.signedUrl ?? null };
  } catch (e) {
    console.error("audio ref save failed", e instanceof Error ? e.name : "error");
    return { ok: false, error: "failed" };
  }
}

export async function listUserAudioRefs(userId: string): Promise<AudioRefItem[]> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const folder = `${userId}/${AUDIO_REFS_FOLDER}`;
    const { data, error } = await supabaseAdmin.storage
      .from(CHAT_ATTACH_BUCKET)
      .list(folder, { limit: 30, sortBy: { column: "created_at", order: "desc" } });
    if (error || !data) {
      if (error) console.error("audio ref list failed", error.message);
      return [];
    }
    const items: AudioRefItem[] = [];
    for (const entry of data) {
      if (!entry.name || entry.name.startsWith(".") || !/\.(mp3|wav|m4a|aac|ogg)$/i.test(entry.name)) continue;
      const fullPath = `${folder}/${entry.name}`;
      const createdAt = entry.created_at ?? entry.updated_at ?? new Date().toISOString();
      items.push({
        id: entry.id || entry.name,
        name: formatAudioRefLabel(entry.name, createdAt),
        ref: audioRefToStorageUri(fullPath),
        createdAt,
      });
    }
    return items;
  } catch (e) {
    console.error("audio ref list error", e instanceof Error ? e.name : "error");
    return [];
  }
}

const STORAGE_PREFIX = "storage://chat-attachments/";

/**
 * Страховка на этапе запуска генерации: если в слот аудио пришла ссылка на старый
 * файл формата .ogg/.m4a/.webm/.aac/.flac из chat-attachments, конвертируем его в mp3/wav
 * перед подписанием URL для генерации.
 */
export async function ensureCompatibleAudioStorageRef(userId: string, ref: string): Promise<string> {
  if (!ref.startsWith(STORAGE_PREFIX)) return ref;
  const path = ref.slice(STORAGE_PREFIX.length);
  if (!path.startsWith(`${userId}/`) || path.includes("..")) return ref;
  if (isAlreadySupportedAudio(path, "")) return ref;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage.from(CHAT_ATTACH_BUCKET).download(path);
    if (error || !data) return ref;
    const fileName = path.split("/").pop() || "audio";
    const saved = await saveAudioReference(userId, data, fileName, data.type || "");
    return saved.ok ? saved.ref : ref;
  } catch (e) {
    console.error("ensureCompatibleAudioStorageRef failed", e instanceof Error ? e.name : "error");
    return ref;
  }
}
