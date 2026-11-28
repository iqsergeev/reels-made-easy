/**
 * Вебхук бота: проверяем X-Telegram-Bot-Api-Secret-Token (HMAC от токена), один update_id - один раз.
 * Отвечаем 200 сразу, работу доделываем в waitUntil (ответ ИИ может идти дольше таймаута Telegram).
 */
import { safeEqual, webhookSecret, type TelegramConfig } from "./config.server";
import type { TgUpdate } from "./bot.server";

const BODY_MAX = 256 * 1024;

export type WebhookDeps = {
  config: TelegramConfig | null;
  firstSeen(updateId: number): Promise<boolean>;
  process(update: TgUpdate): Promise<void>;
  /** waitUntil платформы; нет - обрабатываем до ответа. */
  waitUntil?: ((p: Promise<unknown>) => void) | undefined;
};

export async function handleTelegramWebhook(
  request: Request,
  deps: WebhookDeps,
): Promise<Response> {
  if (!deps.config) return new Response("Not configured", { status: 503 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const supplied = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!supplied || !safeEqual(supplied, await webhookSecret(deps.config.token))) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (Number(request.headers.get("content-length")) > BODY_MAX)
    return new Response("Too large", { status: 413 });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > BODY_MAX)
    return new Response("Too large", { status: 413 });
  let update: TgUpdate;
  try {
    update = JSON.parse(text) as TgUpdate;
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (!update || typeof update.update_id !== "number" || !Number.isSafeInteger(update.update_id)) {
    return new Response("Invalid update", { status: 400 });
  }
  if (!(await deps.firstSeen(update.update_id))) return new Response("OK", { status: 200 });
  const work = deps.process(update).catch(() => undefined);
  if (deps.waitUntil) deps.waitUntil(work);
  else await work;
  return new Response("OK", { status: 200 });
}
