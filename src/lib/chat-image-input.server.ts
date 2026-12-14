/**
 * Картинки из вложений «Чата» -> настоящий ввод изображения для модели.
 * Сообщение хранит строку «Вложение: имя [image]: storage://chat-attachments/<uid>/...»; модель такой текст
 * увидеть картинку не заставит. Здесь строки картинок отделяются от текста, а сами файлы читаются на сервере
 * из приватного бакета (только свои, по префиксу папки человека) и уходят в запрос как data-URL.
 * Подписанные ссылки не делаем и ничего про файлы не логируем.
 */
import { CHAT_ATTACH_BUCKET, STORAGE_REF_PREFIX, splitChatAttachments, type ParsedChatAttachment } from "./chat-attachment-parse";

export const MAX_CHAT_IMAGES = 4;
/** Предел на файл: провайдер принимает до 20 МБ на картинку, base64 прибавляет треть. */
export const MAX_CHAT_IMAGE_BYTES = 10 * 1024 * 1024;

const IMAGE_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export type PreparedChatQuestion = {
  /** Текст для модели: без строк картинок, строки файлов и видео остаются как были. */
  text: string;
  /** Путь внутри бакета для каждой картинки (по порядку, не больше MAX_CHAT_IMAGES). */
  imagePaths: string[];
  /** Сколько картинок приложено всего (в том числе тех, что не удалось взять). */
  imageCount: number;
};

/** Отделяет картинки-вложения (storage://) от остального текста сообщения. Без картинок текст не меняется. */
export function prepareChatQuestion(question: string): PreparedChatQuestion {
  const keep: string[] = [];
  const paths: string[] = [];
  let imageCount = 0;
  for (const line of question.split("\n")) {
    const parsed: ParsedChatAttachment | undefined = splitChatAttachments(line).attachments[0];
    if (parsed && parsed.kind === "image" && parsed.url?.startsWith(STORAGE_REF_PREFIX)) {
      imageCount += 1;
      if (paths.length < MAX_CHAT_IMAGES) paths.push(parsed.url.slice(STORAGE_REF_PREFIX.length));
    } else keep.push(line);
  }
  return { text: imageCount ? keep.join("\n").trim() : question, imagePaths: paths, imageCount };
}

export type ChatImageDownload = (path: string) => Promise<{ bytes: Uint8Array; type: string } | null>;

async function downloadFromStorage(path: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from(CHAT_ATTACH_BUCKET).download(path);
  if (error || !data) return null;
  return { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type };
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

/** Своя ли папка: путь вида <uid>/..., без выхода наверх. */
export function isOwnChatPath(userId: string, path: string): boolean {
  return path.startsWith(`${userId}/`) && !path.split("/").includes("..");
}

/** Картинки человека как data-URL. Чужие пути, неподходящие форматы и слишком большие файлы пропускаются. */
export async function loadChatImages(
  userId: string,
  paths: string[],
  download: ChatImageDownload = downloadFromStorage,
): Promise<string[]> {
  const out: string[] = [];
  for (const path of paths.slice(0, MAX_CHAT_IMAGES)) {
    if (!isOwnChatPath(userId, path)) continue;
    const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
    const mime = IMAGE_MIME[ext];
    if (!mime) continue;
    try {
      const file = await download(path);
      if (!file || file.bytes.length === 0 || file.bytes.length > MAX_CHAT_IMAGE_BYTES) continue;
      out.push(`data:${mime};base64,${toBase64(file.bytes)}`);
    } catch {
      /* файл недоступен: ответим по тексту */
    }
  }
  return out;
}

/** Текст вопроса для модели, когда рядом есть картинки (или они не прочитались). */
export function questionWithImages(prepared: PreparedChatQuestion, loaded: number): string {
  const lost = prepared.imageCount - loaded;
  const notes: string[] = [];
  if (loaded > 0) notes.push(`К сообщению приложено изображений: ${loaded}. Они идут ниже как картинки.`);
  if (lost > 0) notes.push(`Ещё ${lost} ${lost === 1 ? "картинку" : "картинок"} прочитать не получилось - скажи об этом коротко.`);
  const body = prepared.text || (loaded > 0 ? "Посмотри на картинку и скажи, что на ней, и чем можешь помочь." : "Человек приложил картинку.");
  return [body, ...notes].join("\n");
}
