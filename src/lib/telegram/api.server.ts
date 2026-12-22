/**
 * Минимальный клиент Bot API на fetch (Cloudflare Workers): без библиотек и без долгих соединений.
 * Токен не попадает в логи: в ошибках - только метод и код ответа.
 */
import { chunkText, replyMarkup, type TgMessage } from "./format";

export type TgResult<T = unknown> =
  | { ok: true; result: T }
  | { ok: false; status: number; blocked: boolean; retryAfter?: number; description?: string };

/** Лимит Bot API на скачивание файла через getFile. */
export const TG_FILE_MAX = 20 * 1024 * 1024;

export type TgFile = { ok: true; blob: Blob } | { ok: false; reason: "too_big" | "failed" };

export type TelegramApi = {
  call<T = unknown>(method: string, body: Record<string, unknown>): Promise<TgResult<T>>;
  /** Скачать файл из сообщения (getFile + /file/bot…). Больше 20 МБ Bot API не отдаёт. */
  file(fileId: string, knownSize?: number): Promise<TgFile>;
};

export function createTelegramApi(token: string, fetcher: typeof fetch = fetch): TelegramApi {
  return {
    async call<T>(method: string, body: Record<string, unknown>): Promise<TgResult<T>> {
      try {
        const res = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          result?: T;
          description?: string;
          parameters?: { retry_after?: number };
        } | null;
        if (res.ok && data?.ok) return { ok: true, result: data.result as T };
        const description =
          typeof data?.description === "string" ? data.description.slice(0, 200) : undefined;
        const blocked =
          res.status === 403 ||
          /bot was blocked|user is deactivated|chat not found/i.test(description ?? "");
        const retryAfter = data?.parameters?.retry_after;
        return {
          ok: false,
          status: res.status,
          blocked,
          ...(typeof retryAfter === "number" ? { retryAfter } : {}),
          ...(description ? { description } : {}),
        };
      } catch {
        console.error(`telegram ${method} failed: network`);
        return { ok: false, status: 0, blocked: false };
      }
    },
    async file(fileId: string, knownSize?: number): Promise<TgFile> {
      if (knownSize && knownSize > TG_FILE_MAX) return { ok: false, reason: "too_big" };
      const meta = await this.call<{ file_path?: string; file_size?: number }>("getFile", {
        file_id: fileId,
      });
      if (!meta.ok)
        return {
          ok: false,
          reason: /too big/i.test(meta.description ?? "") ? "too_big" : "failed",
        };
      const path = meta.result.file_path;
      if ((meta.result.file_size ?? 0) > TG_FILE_MAX) return { ok: false, reason: "too_big" };
      if (!path || path.includes("..")) return { ok: false, reason: "failed" };
      try {
        const res = await fetcher(`https://api.telegram.org/file/bot${token}/${path}`, {
          signal: AbortSignal.timeout(60000),
        });
        if (!res.ok) {
          console.error(`telegram file download failed: ${res.status}`);
          return { ok: false, reason: "failed" };
        }
        const blob = await res.blob();
        if (blob.size > TG_FILE_MAX) return { ok: false, reason: "too_big" };
        return { ok: true, blob };
      } catch {
        console.error("telegram file download failed: network");
        return { ok: false, reason: "failed" };
      }
    },
  };
}

/** Текст с кнопками (длинный - несколькими сообщениями, кнопки у последнего). Повтор один раз при 429. */
export async function sendTgMessage(
  api: TelegramApi,
  chatId: number,
  msg: TgMessage,
): Promise<TgResult> {
  const parts = chunkText(msg.text);
  let last: TgResult = { ok: false, status: 0, blocked: false };
  for (let i = 0; i < parts.length; i++) {
    const markup = i === parts.length - 1 ? replyMarkup(msg.buttons) : undefined;
    const replyTo = i === parts.length - 1 && msg.replyToMessageId ? msg.replyToMessageId : undefined;
    const body = {
      chat_id: chatId,
      text: parts[i],
      link_preview_options: { is_disabled: true },
      ...(replyTo ? { reply_to_message_id: replyTo } : {}),
      ...(markup ? { reply_markup: markup } : {}),
    };
    last = await api.call("sendMessage", body);
    if (!last.ok && last.retryAfter && last.retryAfter <= 5) {
      await new Promise((r) => setTimeout(r, last.ok ? 0 : (last.retryAfter ?? 1) * 1000));
      last = await api.call("sendMessage", body);
    }
    if (!last.ok) {
      console.error(`telegram sendMessage failed: ${last.status}`);
      return last;
    }
  }
  return last;
}

/** Ролик по ссылке (Telegram сам скачивает файл; по URL - до 20 МБ). */
export async function sendTgVideo(
  api: TelegramApi,
  chatId: number,
  url: string,
  caption: string,
  buttons?: TgMessage["buttons"],
): Promise<TgResult> {
  const markup = replyMarkup(buttons);
  const res = await api.call("sendVideo", {
    chat_id: chatId,
    video: url,
    caption: caption.slice(0, 1000),
    supports_streaming: true,
    ...(markup ? { reply_markup: markup } : {}),
  });
  if (!res.ok) console.error(`telegram sendVideo failed: ${res.status}`);
  return res;
}
