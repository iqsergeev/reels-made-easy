/**
 * Разбор строк вложений в сообщении «Чата»: чистые функции без браузерных зависимостей,
 * их используют и экран, и сервер (картинки уходят в модель как изображения).
 */
export const CHAT_ATTACH_BUCKET = "chat-attachments";

export type ChatAttachKind = "image" | "file" | "video";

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

const VIDEO_EXT_RE = /\.(mp4|mov|webm)(\?|#|$)/i;

/** В сообщении есть видеофайл: метка [video] или расширение ролика. */
export function chatMessageHasVideo(text: string): boolean {
  return splitChatAttachments(text).attachments.some((item) => {
    if (item.kind === "video") return true;
    return VIDEO_EXT_RE.test(item.name) || VIDEO_EXT_RE.test(item.url ?? "");
  });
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
