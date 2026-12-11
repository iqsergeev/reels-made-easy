import { createVideoUpload } from "@/lib/resumable-upload";
import { supabase } from "@/integrations/supabase/client";

/**
 * Вложения в «Чате» через меню «+»: картинка, файл, видео.
 * Грузим в отдельный приватный бакет chat-attachments (миграция 0073), в свою папку,
 * записи о подложках не создаём - в «Цехе» и «Подложках» эти файлы не появляются.
 */
export const CHAT_ATTACH_BUCKET = "chat-attachments";
const MB = 1024 * 1024;

export type ChatAttachKind = "image" | "file" | "video";

export const CHAT_ATTACH: Record<
  ChatAttachKind,
  { accept: string; maxBytes: number; exts: string[] }
> = {
  image: {
    accept:
      "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic",
    maxBytes: 20 * MB,
    exts: ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"],
  },
  file: {
    accept:
      ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain",
    maxBytes: 5 * MB,
    exts: ["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt"],
  },
  video: {
    accept: "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm",
    maxBytes: 200 * MB,
    exts: ["mp4", "mov", "webm"],
  },
};

export function fileExt(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1)} ГБ`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(bytes >= 10 * MB ? 0 : 1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

/** null - подходит; иначе причина. */
export function checkChatAttachment(
  kind: ChatAttachKind,
  file: { name: string; size: number; type: string },
): "type" | "size" | null {
  const rule = CHAT_ATTACH[kind];
  const ext = fileExt(file.name);
  const mimeOk =
    kind === "image"
      ? file.type.startsWith("image/")
      : kind === "video"
        ? file.type.startsWith("video/")
        : false;
  if (!rule.exts.includes(ext) && !mimeOk) return "type";
  if (file.size > rule.maxBytes) return "size";
  return null;
}

/** Тип по расширению: браузер иногда не знает тип файла, а хранилище пускает только разрешённые типы. */
const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
};

const SIGNED_TTL = 60 * 60 * 24 * 7;

export async function uploadChatAttachment(
  file: File,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ path: string; url: string | null }> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) throw new Error("no-session");
  const safe = file.name
    .replaceAll(/[\\/]/g, "_")
    .replace(/[^\p{L}\p{N}._-]+/gu, "_")
    .slice(-80);
  const path = `${uid}/chat/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${safe}`;
  const upload = createVideoUpload({
    bucket: CHAT_ATTACH_BUCKET,
    path,
    file,
    contentType: EXT_MIME[fileExt(file.name)] ?? (file.type || "application/octet-stream"),
    onProgress: onProgress ?? (() => {}),
  });
  await upload.start();
  let url: string | null = null;
  try {
    const signed = await supabase.storage
      .from(CHAT_ATTACH_BUCKET)
      .createSignedUrl(path, SIGNED_TTL);
    url = signed.data?.signedUrl ?? null;
  } catch {
    url = null;
  }
  return { path, url };
}

/** Ссылка на контент: http(s) или домен без схемы. */
export function normalizeContentLink(raw: string): string | null {
  const v = raw.trim();
  if (!v || /\s/.test(v)) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Строка вложения в сообщении: «Вложение: имя [kind]: ссылка».
 * Вид (image/file/video) записан в квадратных скобках, старые сообщения без него тоже читаются.
 */
const ATTACH_LINE_RE =
  /^\s*(Вложение|Attachment):\s*(.*?)(?:\s\[(image|file|video)\])?(?::\s*((?:https?|storage):\/\/\S+))?\s*$/i;

export type ParsedChatAttachment = {
  name: string;
  kind: ChatAttachKind;
  url: string | null;
};

export function attachmentLine(
  item: { name: string; kind: ChatAttachKind; url: string | null },
  label: (name: string) => string,
): string {
  const head = `${label(item.name)} [${item.kind}]`;
  return item.url ? `${head}: ${item.url}` : head;
}

/** Отделяет строки вложений от текста сообщения человека. */
export function splitChatAttachments(text: string): {
  text: string;
  attachments: ParsedChatAttachment[];
} {
  const attachments: ParsedChatAttachment[] = [];
  const rest: string[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(ATTACH_LINE_RE);
    if (m) {
      const url = m[4] ?? null;
      const tagged = m[3]?.toLowerCase() as ChatAttachKind | undefined;
      const isImage = url
        ? /\.(jpe?g|png|webp|gif|heic)(\?|#|$)/i.test(url.split("?")[0] ?? url)
        : false;
      attachments.push({
        name: (m[2] ?? "").trim() || "файл",
        kind: tagged ?? (isImage ? "image" : "file"),
        url,
      });
    } else rest.push(line);
  }
  return { text: rest.join("\n").trim(), attachments };
}

/**
 * В сообщении храним не длинную подписанную ссылку (она ~400 символов и живёт 7 дней),
 * а короткий адрес файла в хранилище: storage://chat-attachments/<путь>.
 */
export const STORAGE_REF_PREFIX = `storage://${CHAT_ATTACH_BUCKET}/`;

export function storageRef(path: string): string {
  return `${STORAGE_REF_PREFIX}${path}`;
}

const signedCache = new Map<string, Promise<string | null>>();

/** Подписанная ссылка для показа: http(s) возвращаем как есть, storage:// подписываем (свои файлы, по RLS). */
export function resolveAttachmentUrl(ref: string | null): Promise<string | null> {
  if (!ref) return Promise.resolve(null);
  if (!ref.startsWith(STORAGE_REF_PREFIX)) return Promise.resolve(ref);
  const path = ref.slice(STORAGE_REF_PREFIX.length);
  let p = signedCache.get(path);
  if (!p) {
    p = supabase.storage
      .from(CHAT_ATTACH_BUCKET)
      .createSignedUrl(path, SIGNED_TTL)
      .then((r) => r.data?.signedUrl ?? null)
      .catch(() => null);
    signedCache.set(path, p);
  }
  return p;
}
