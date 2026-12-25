import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  notifyVideoReady,
  pushPayload,
  telegramReadyMessage,
  vapidConfig,
  type NotifyDeps,
  type PushSubRow,
} from "@/lib/video-ready-notify.server";
import { parseSubscription } from "@/lib/push-subscriptions.server";
import type { TgDb } from "@/lib/telegram/store.server";

function fakeDb(subs: PushSubRow[]) {
  const outbox = new Set<string>();
  const deleted: string[] = [];
  const db = {
    from(table: string) {
      if (table === "telegram_outbox") {
        return {
          insert: async (row: { user_id: string; key: string }) => {
            const k = row.user_id + "|" + row.key;
            if (outbox.has(k)) return { error: { code: "23505" } };
            outbox.add(k);
            return { error: null };
          },
        };
      }
      return {
        select: () => ({
          eq: async () => ({
            data: subs.filter((s) => !deleted.includes(s.endpoint)),
            error: null,
          }),
        }),
        delete: () => ({
          eq: async (_c: string, v: string) => {
            deleted.push(v);
            return { error: null };
          },
        }),
      };
    },
  } as unknown as TgDb;
  return { db, deleted, outbox };
}

const vapid = { publicKey: "pub", privateKey: "priv", subject: "mailto:support@xreels.one" };

function deps(db: TgDb, statuses: Record<string, number>, tg: string[]) {
  const pushes: { endpoint: string; payload: string }[] = [];
  const d: NotifyDeps = {
    db: async () => db,
    vapid: () => vapid,
    sendPush: async (sub, payload) => {
      pushes.push({ endpoint: sub.endpoint, payload });
      return { status: statuses[sub.endpoint] ?? 201 };
    },
    sendTelegram: async (userId) => {
      tg.push(userId);
      return true;
    },
    log: () => undefined,
  };
  return { d, pushes };
}

const sub = (endpoint: string, lang = "ru"): PushSubRow => ({
  endpoint,
  p256dh: "p",
  auth: "a",
  lang,
});

describe("notifyVideoReady", () => {
  it("шлёт Web Push во все браузеры и дубль в Telegram", async () => {
    const { db } = fakeDb([sub("https://p/1"), sub("https://p/2", "en")]);
    const tg: string[] = [];
    const { d, pushes } = deps(db, {}, tg);
    const res = await notifyVideoReady("u1", "gen:1", {}, d);
    expect(res.pushed).toBe(2);
    expect(pushes).toHaveLength(2);
    expect(tg).toEqual(["u1"]);
    const ru = JSON.parse(pushes[0]!.payload);
    expect(ru.title).toBe("Видео готово - от OKI");
    expect(ru.icon).toBe("/icon-192.png");
    expect(ru.data.url).toBe("/cabinet?section=content");
    expect(JSON.parse(pushes[1]!.payload).title).toBe("Video is ready - from OKI");
  });

  it("не шлёт повторно за одно и то же видео", async () => {
    const { db } = fakeDb([sub("https://p/1")]);
    const tg: string[] = [];
    const { d, pushes } = deps(db, {}, tg);
    await notifyVideoReady("u1", "gen:1", {}, d);
    const second = await notifyVideoReady("u1", "gen:1", {}, d);
    expect(second.skipped).toBe(true);
    expect(pushes).toHaveLength(1);
    expect(tg).toHaveLength(1);
    await notifyVideoReady("u1", "gen:2", {}, d);
    expect(pushes).toHaveLength(2);
  });

  it("удаляет протухшие подписки при 404/410", async () => {
    const { db, deleted } = fakeDb([
      sub("https://p/gone"),
      sub("https://p/ok"),
      sub("https://p/404"),
    ]);
    const { d } = deps(db, { "https://p/gone": 410, "https://p/404": 404 }, []);
    const res = await notifyVideoReady("u1", "batch:1", { telegram: false }, d);
    expect(res.removed).toBe(2);
    expect(res.pushed).toBe(1);
    expect(deleted.sort()).toEqual(["https://p/404", "https://p/gone"]);
  });

  it("для сборки роликов Telegram не дублирует (ролики уже уходят в Telegram)", async () => {
    const { db } = fakeDb([]);
    const tg: string[] = [];
    const { d } = deps(db, {}, tg);
    await notifyVideoReady("u1", "batch:2", { telegram: false }, d);
    expect(tg).toEqual([]);
  });

  it("ошибка отправки не бросает исключение", async () => {
    const { db } = fakeDb([sub("https://p/1")]);
    const d: NotifyDeps = {
      db: async () => db,
      vapid: () => vapid,
      sendPush: async () => {
        throw new Error("net");
      },
      sendTelegram: async () => {
        throw new Error("tg");
      },
      log: () => undefined,
    };
    await expect(notifyVideoReady("u1", "gen:9", {}, d)).resolves.toBeTruthy();
  });
});

describe("тексты и настройки", () => {
  it("Telegram-сообщение со ссылкой на Мой контент", () => {
    const m = telegramReadyMessage("ru");
    expect(m.text).toBe("Видео готово - от OKI");
    expect(m.buttons[0]![0]!.url).toBe("https://xreels.one/cabinet?section=content");
  });
  it("payload содержит бейдж и тег", () => {
    const p = JSON.parse(pushPayload("ru", "t"));
    expect(p.badge).toBe("/favicon-192.png");
    expect(p.tag).toBe("t");
  });
  it("VAPID без ключей выключен, subject по умолчанию", () => {
    expect(vapidConfig({})).toBeNull();
    expect(vapidConfig({ VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" })?.subject).toBe(
      "mailto:support@xreels.one",
    );
  });
  it("проверка подписки", () => {
    const ok = parseSubscription(
      {
        endpoint: "https://fcm.googleapis.com/x",
        keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
        lang: "en",
      },
      "UA",
    );
    expect(ok?.lang).toBe("en");
    expect(
      parseSubscription(
        { endpoint: "http://x", keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } },
        null,
      ),
    ).toBeNull();
    expect(parseSubscription({ endpoint: "https://x" }, null)).toBeNull();
  });
  it("service worker показывает уведомление и открывает Мой контент", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain('addEventListener("notificationclick"');
    expect(sw).toContain("/cabinet?section=content");
    expect(sw).toContain("openWindow");
  });
});
