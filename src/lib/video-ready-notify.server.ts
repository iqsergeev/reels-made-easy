/**
 * Уведомление «Видео готово - от OKI»: Web Push во все браузеры пользователя
 * и дубль в Telegram через @x_reels_bot, если чат привязан.
 * Одно уведомление на видео: ключ занимается в telegram_outbox (user_id, key) - повторный опрос не шлёт второй раз.
 * Ошибки никогда не ломают генерацию: всё ловим здесь.
 */
import { adminDb, claimOutbox, linkByUser, setBlocked, type TgDb } from "./telegram/store.server";
import { createTelegramApi, sendTgMessage } from "./telegram/api.server";
import { telegramConfig } from "./telegram/config.server";
import { cabinetUrl } from "./telegram/format";

export const PUSH_TABLE = "push_subscriptions";
export const CONTENT_PATH = "/cabinet?section=content";
export const PUSH_ICON = "/icon-192.png";
export const PUSH_BADGE = "/favicon-192.png";

export type NotifyLang = "ru" | "en";

export type PushSubRow = { endpoint: string; p256dh: string; auth: string; lang: string | null };

export type VapidConfig = { publicKey: string; privateKey: string; subject: string };

export function vapidConfig(
  env: Record<string, string | undefined> = process.env,
): VapidConfig | null {
  const publicKey = (env["VAPID_PUBLIC_KEY"] ?? "").trim();
  const privateKey = (env["VAPID_PRIVATE_KEY"] ?? "").trim();
  const subject = (env["VAPID_SUBJECT"] ?? "").trim() || "mailto:support@xreels.one";
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

export function videoReadyText(lang: NotifyLang): { title: string; body: string } {
  return lang === "en"
    ? { title: "Video is ready - from OKI", body: "Open My content to watch it." }
    : { title: "Видео готово - от OKI", body: "Открой «Мой контент», чтобы посмотреть." };
}

export function pushPayload(lang: NotifyLang, tag: string): string {
  const t = videoReadyText(lang);
  return JSON.stringify({
    title: t.title,
    body: t.body,
    icon: PUSH_ICON,
    badge: PUSH_BADGE,
    tag,
    data: { url: CONTENT_PATH },
  });
}

export function telegramReadyMessage(lang: NotifyLang): {
  text: string;
  buttons: { text: string; url: string }[][];
} {
  return lang === "en"
    ? {
        text: "Video is ready - from OKI",
        buttons: [[{ text: "Open My content", url: cabinetUrl("content") }]],
      }
    : {
        text: "Видео готово - от OKI",
        buttons: [[{ text: "Открыть «Мой контент»", url: cabinetUrl("content") }]],
      };
}

export type PushSendResult = { status: number };

export type NotifyDeps = {
  db: () => Promise<TgDb>;
  vapid: () => VapidConfig | null;
  sendPush: (sub: PushSubRow, payload: string, vapid: VapidConfig) => Promise<PushSendResult>;
  sendTelegram: (userId: string, lang: NotifyLang, db: TgDb) => Promise<boolean>;
  log?: (msg: string) => void;
};

async function defaultSendPush(
  sub: PushSubRow,
  payload: string,
  vapid: VapidConfig,
): Promise<PushSendResult> {
  const mod = (await import("web-push")) as unknown as Record<string, unknown>;
  const lib = (typeof mod["generateRequestDetails"] === "function" ? mod : mod["default"]) as {
    generateRequestDetails: (
      sub: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload: string,
      opts: Record<string, unknown>,
    ) => { endpoint: string; method: string; headers: Record<string, string>; body: Buffer | null };
  };
  const details = lib.generateRequestDetails(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    payload,
    {
      vapidDetails: {
        subject: vapid.subject,
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      },
      TTL: 60 * 60 * 24,
      urgency: "normal",
    },
  );
  const init: RequestInit = {
    method: details.method,
    headers: details.headers,
    signal: AbortSignal.timeout(15000),
  };
  if (details.body) init.body = new Uint8Array(details.body);
  const res = await fetch(details.endpoint, init);
  return { status: res.status };
}

async function defaultSendTelegram(userId: string, lang: NotifyLang, db: TgDb): Promise<boolean> {
  const cfg = telegramConfig();
  if (!cfg) return false;
  const link = await linkByUser(db, userId);
  if (!link || link.blocked) return false;
  const res = await sendTgMessage(
    createTelegramApi(cfg.token),
    link.chatId,
    telegramReadyMessage(lang),
  );
  if (!res.ok && res.blocked) await setBlocked(db, userId, true);
  return res.ok;
}

export const realNotifyDeps: NotifyDeps = {
  db: adminDb,
  vapid: () => vapidConfig(),
  sendPush: defaultSendPush,
  sendTelegram: defaultSendTelegram,
};

type ListQ = {
  select(cols: string): {
    eq(col: string, v: unknown): PromiseLike<{ data: PushSubRow[] | null; error: unknown }>;
  };
  delete(): { eq(col: string, v: unknown): PromiseLike<{ error: unknown }> };
};

async function listSubs(db: TgDb, userId: string): Promise<PushSubRow[]> {
  const { data, error } = await (db.from(PUSH_TABLE) as unknown as ListQ)
    .select("endpoint, p256dh, auth, lang")
    .eq("user_id", userId);
  if (error || !data) return [];
  return data;
}

async function deleteSub(db: TgDb, endpoint: string): Promise<void> {
  await (db.from(PUSH_TABLE) as unknown as ListQ).delete().eq("endpoint", endpoint);
}

export type NotifyResult = { skipped: boolean; pushed: number; removed: number; telegram: boolean };

/**
 * Видео (или сборка роликов) готово. key - уникальный ключ видео, например "gen:<id>" или "batch:<id>".
 * Никогда не бросает исключений.
 */
export async function notifyVideoReady(
  userId: string,
  key: string,
  opts: { lang?: NotifyLang | null; telegram?: boolean } = {},
  deps: NotifyDeps = realNotifyDeps,
): Promise<NotifyResult> {
  const result: NotifyResult = { skipped: false, pushed: 0, removed: 0, telegram: false };
  const log = deps.log ?? ((m: string) => console.error(m));
  try {
    if (!userId || !key) return { ...result, skipped: true };
    const db = await deps.db();
    const claimed = await claimOutbox(db, userId, ("video-ready:" + key).slice(0, 200));
    if (!claimed) return { ...result, skipped: true };

    const subs = await listSubs(db, userId);
    const vapid = deps.vapid();
    const lang: NotifyLang =
      opts.lang ?? (subs.length && subs.every((s) => s.lang === "en") ? "en" : "ru");

    const jobs: Promise<unknown>[] = [];
    if (vapid && subs.length) {
      for (const sub of subs) {
        const subLang: NotifyLang = sub.lang === "en" ? "en" : (opts.lang ?? "ru");
        jobs.push(
          deps
            .sendPush(sub, pushPayload(subLang, "video-ready:" + key), vapid)
            .then(async (r) => {
              if (r.status === 404 || r.status === 410) {
                await deleteSub(db, sub.endpoint);
                result.removed++;
              } else if (r.status >= 200 && r.status < 300) {
                result.pushed++;
              } else {
                log("push send failed: " + r.status);
              }
            })
            .catch(() => log("push send failed: network")),
        );
      }
    }
    if (opts.telegram !== false) {
      jobs.push(
        deps
          .sendTelegram(userId, lang, db)
          .then((ok) => {
            result.telegram = ok;
          })
          .catch(() => log("telegram video ready failed")),
      );
    }
    await Promise.all(jobs);
  } catch (e) {
    log("notify video ready failed: " + (e instanceof Error ? e.name : "error"));
  }
  return result;
}

/** Запуск в фоне: не ждём отправку в основном потоке. */
export function notifyVideoReadyInBackground(
  userId: string,
  key: string,
  opts: { lang?: NotifyLang | null; telegram?: boolean } = {},
): void {
  void notifyVideoReady(userId, key, opts).catch(() => undefined);
}
