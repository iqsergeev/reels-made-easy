import { CHAT_ATTACH_BUCKET, STORAGE_REF_PREFIX } from "./chat-attachment-parse";
import { storageSafeFileName } from "./chat-attachment-parse";

export const AUDIO_REFS_FOLDER = "audio-refs";

export type AudioRefItem = {
  id: string;
  name: string;
  ref: string;
  createdAt: string;
};

const MSK_OFFSET_MS = 3 * 3600_000;

function formatShortMskDate(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + MSK_OFFSET_MS);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${dd}.${mm} ${hh}:${min}`;
}

export function sanitizeAudioSlug(rawName: string): string {
  const withoutExt = rawName.replace(/\.[a-z0-9]{1,6}$/i, "").trim();
  // Ключ в хранилище - только латиница: кириллица в имени даёт 400 InvalidKey.
  const clean = storageSafeFileName(withoutExt)
    .replaceAll(/[\\/]/g, "-")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return clean || "tg-voice";
}

export function audioRefStoragePath(
  userId: string,
  rawName: string,
  ext: "mp3" | "wav",
  now = Date.now(),
  uid = crypto.randomUUID().slice(0, 8),
): string {
  const slug = sanitizeAudioSlug(rawName);
  return `${userId}/${AUDIO_REFS_FOLDER}/${now}-${uid}-${slug}.${ext}`;
}

export function audioRefToStorageUri(path: string): string {
  return `${STORAGE_REF_PREFIX}${path}`;
}

export function formatAudioRefLabel(fileName: string, createdAt?: string | null): string {
  const noExt = fileName.replace(/\.[a-z0-9]{1,6}$/i, "");
  // Ожидаемый шаблон: <timestamp>-<8hex>-<slug>
  const match = /^\d{10,15}-[a-z0-9]{6,12}-(.+)$/i.exec(noExt);
  const slug = (match?.[1] ?? noExt).trim();
  const stamp = formatShortMskDate(createdAt);
  if (!slug || /^(tg-voice|voice|audio|tg-audio)$/i.test(slug)) {
    return stamp ? `Голос из Telegram · ${stamp}` : "Голос из Telegram";
  }
  const readable = slug.replace(/[_-]+/g, " ").trim().slice(0, 48);
  return stamp ? `${readable} · ${stamp}` : readable;
}

export { CHAT_ATTACH_BUCKET };

const AUDIO_EXT_RE = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i;

/** Определяет, является ли файл аудиозаписью (по MIME или расширению, включая .ogg/.m4a без MIME). */
export function isAudioAttachmentFile(file: { name: string; type?: string | null }): boolean {
  const mime = (file.type ?? "").toLowerCase();
  if (mime.startsWith("audio/")) return true;
  if (mime === "application/ogg") return true;
  return AUDIO_EXT_RE.test(file.name);
}
