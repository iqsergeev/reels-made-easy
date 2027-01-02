/**
 * Обложки (thumbnail) для постов в Медиаплане: чистые правила без сети.
 * Валидация загружаемых картинок (JPEG/PNG/WebP), генерация пути в хранилище
 * и сборка промпта для вертикальной обложки 9:16.
 */

export const COVER_BUCKET = "reel-covers";
/** Максимум 8 МБ на картинку обложки. */
export const COVER_MAX_BYTES = 8 * 1024 * 1024;
export const COVER_ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;
export type CoverMime = (typeof COVER_ALLOWED_MIME)[number];
export type CoverExt = "jpg" | "png" | "webp";

/** Модель генерации обложек под капотом (вертикальный 3:4). */
export const COVER_AI_MODEL = "nano-banana-2";
/** Обложка 3:4 (1080x1440): сетка профиля показывает вытянутые превью 3:4 целиком. */
export const COVER_AI_ASPECT = "3:4";
export const COVER_PROMPT_MAX = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function extForCoverMime(mime: string): CoverExt | null {
  const m = mime.toLowerCase().split(";")[0]?.trim();
  if (m === "image/jpeg" || m === "image/jpg") return "jpg";
  if (m === "image/png") return "png";
  if (m === "image/webp") return "webp";
  return null;
}

export function mimeForCoverExt(ext: CoverExt): CoverMime {
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "image/jpeg";
}

/** Проверяет сигнатуру файла (magic bytes) для JPEG, PNG и WebP. */
export function detectImageExt(bytes: Uint8Array): CoverExt | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  // WebP: RIFF .... WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export type ParsedCoverUpload = {
  bytes: Uint8Array;
  contentType: CoverMime;
  ext: CoverExt;
};

/** data:image/(jpeg|png|webp);base64,... -> байты + реальный тип по magic bytes. */
export function parseCoverDataUrl(dataUrl: string): ParsedCoverUpload | null {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  let bytes: Uint8Array;
  try {
    const bin = atob(m[2]!);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    return null;
  }
  if (bytes.length < 200 || bytes.length > COVER_MAX_BYTES) return null;
  const detected = detectImageExt(bytes);
  if (!detected) return null;
  return {
    bytes,
    ext: detected,
    contentType: mimeForCoverExt(detected),
  };
}

/** Уникальный путь обложки в бакете reel-covers (с версией, чтобы кэш не держал старую картинку). */
export function nextCoverPath(
  userId: string,
  outputId: string,
  ext: CoverExt,
  nowMs = Date.now(),
): string | null {
  if (!UUID.test(userId) || !UUID.test(outputId)) return null;
  const stamp = Math.max(1, Math.floor(nowMs));
  return `${userId.toLowerCase()}/${outputId.toLowerCase()}-cover-${stamp}.${ext}`;
}

/** Автоподстановка описания обложки на основе хука/текста ролика. */
export function buildDefaultCoverPrompt(caption?: string | null, hook?: string | null): string {
  const raw = (hook?.trim() || caption?.trim() || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return "Минималистичная контрастная обложка для ролика, чистый кадр, кинематографичный свет, заголовок по центру";
  const snippet = raw.length > 180 ? `${raw.slice(0, 177).trim()}...` : raw;
  return `Обложка для вертикального ролика по теме: ${snippet}`;
}

/** Собирает финальный промпт для ИИ-генерации обложки 3:4 с заголовком по центру. */
export function buildAiCoverPrompt(userPrompt: string): string {
  const clean = userPrompt.trim().slice(0, COVER_PROMPT_MAX);
  return [
    "Vertical 3:4 social media video cover thumbnail for the profile grid.",
    "Place the title text in the center of the cover so the profile crop does not cut it.",
    "Clean editorial composition, crisp focus, high visual contrast, cinematic lighting, no watermarks, no UI overlays.",
    `Subject and mood: ${clean}`,
  ].join(" ");
}
