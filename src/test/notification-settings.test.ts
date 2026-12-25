import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  channelsForEvent,
  defaultNotificationPrefs,
  maskEmail,
  mergeNotificationPrefs,
  parseNotificationPrefs,
  sanitizeNotificationPrefs,
} from "@/lib/notification-prefs";
import {
  notifyUser,
  notifyReferralPayment,
  eventText,
  formatRub,
  type NotifyDeps,
} from "@/lib/notifications.server";
import { notifyVideoReady } from "@/lib/video-ready-notify.server";
import { buildMime, smtpConfig } from "@/lib/notification-mail.server";
import type { TgDb } from "@/lib/telegram/store.server";

type Sub = { endpoint: string; p256dh: string; auth: string; lang: string | null };

function fakeDb(opts: {
  settings?: unknown;
  subs?: Sub[];
  referral?: Record<string, string>;
  ledger?: Record<string, unknown>;
}) {
  const outbox = new Set<string>();
  const db = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const q: Record<string, unknown> = {};
      q["insert"] = async (row: { user_id: string; key: string }) => {
        const k = row.user_id + "|" + row.key;
        if (outbox.has(k)) return { error: { code: "23505" } };
        outbox.add(k);
        return { error: null };
      };
      q["select"] = () => q;
      q["delete"] = () => q;
      q["eq"] = (col: string, v: unknown) => {
        filters[col] = v;
        return q;
      };
      q["maybeSingle"] = async () => {
        if (table === "profiles") return { data: { settings: opts.settings ?? {} }, error: null };
        if (table === "referrals") {
          const ref = opts.referral?.[String(filters["referred_user_id"])];
          return { data: ref ? { referrer_user_id: ref } : null, error: null };
        }
        if (table === "referral_ledger") return { data: opts.ledger ?? null, error: null };
        return { data: null, error: null };
      };
      q["then"] = (resolve: (v: unknown) => unknown) => {
        if (table === "push_subscriptions")
          return Promise.resolve({ data: opts.subs ?? [], error: null }).then(resolve);
        return Promise.resolve({ data: [], error: null }).then(resolve);
      };
      return q;
    },
  } as unknown as TgDb;
  return { db, outbox };
}

const vapid = { publicKey: "pub", privateKey: "priv", subject: "mailto:support@xreels.one" };

function deps(db: TgDb) {
  const calls = {
    push: [] as string[],
    tg: [] as string[],
    mail: [] as { to: string; subject: string; text: string }[],
  };
  const d: NotifyDeps = {
    db: async () => db,
    vapid: () => vapid,
    sendPush: async (sub) => {
      calls.push.push(sub.endpoint);
      return { status: 201 };
    },
    sendTelegram: async (userId) => {
      calls.tg.push(userId);
      return true;
    },
    userEmail: async () => "user@example.com",
    sendEmail: async (msg) => {
      calls.mail.push({ to: msg.to, subject: msg.subject, text: msg.text });
      return true;
    },
    log: () => undefined,
  };
  return { d, calls };
}

const sub: Sub = { endpoint: "https://p/1", p256dh: "p", auth: "a", lang: "ru" };

describe("настройки уведомлений", () => {
  it("по умолчанию все каналы и все события включены", () => {
    const p = parseNotificationPrefs({});
    expect(p).toEqual(defaultNotificationPrefs());
    expect(channelsForEvent(p, "videoReady")).toEqual(["push", "telegram", "email"]);
    expect(channelsForEvent(p, "referralSignup")).toEqual(["push", "telegram", "email"]);
  });

  it("сохранённые значения читаются, остальное профиля не теряется", () => {
    const saved = mergeNotificationPrefs(
      { okiVoice: "v1" },
      {
        ...defaultNotificationPrefs(),
        channels: { push: false, telegram: true, email: false },
        lang: "en",
      },
    );
    expect(saved["okiVoice"]).toBe("v1");
    const p = parseNotificationPrefs(saved);
    expect(p.channels).toEqual({ push: false, telegram: true, email: false });
    expect(p.lang).toBe("en");
  });

  it("неверные данные сохранения отклоняются", () => {
    expect(sanitizeNotificationPrefs(null)).toBeNull();
    expect(sanitizeNotificationPrefs({ channels: {} })).toBeNull();
    expect(
      sanitizeNotificationPrefs({ channels: { email: false }, events: {} })?.channels.email,
    ).toBe(false);
  });

  it("выключенное событие не даёт каналов", () => {
    const p = defaultNotificationPrefs();
    p.events.referralPayment = false;
    expect(channelsForEvent(p, "referralPayment")).toEqual([]);
    expect(channelsForEvent(p, "videoReady")).toHaveLength(3);
  });

  it("маска почты", () => {
    expect(maskEmail("alex@example.com")).toBe("a***@example.com");
    expect(maskEmail(null)).toBeNull();
  });
});

describe("маршрутизация по каналам и событиям", () => {
  it("по умолчанию шлёт пуш, Telegram и письмо", async () => {
    const { db } = fakeDb({ subs: [sub] });
    const { d, calls } = deps(db);
    const r = await notifyUser("u1", "referralSignup", { key: "s1" }, d);
    expect(r.pushed).toBe(1);
    expect(calls.tg).toEqual(["u1"]);
    expect(calls.mail[0]?.to).toBe("user@example.com");
    expect(calls.mail[0]?.text).toContain("По твоей ссылке зарегистрировался новый пользователь.");
  });

  it("выключенный канал пропускается", async () => {
    const settings = mergeNotificationPrefs(
      {},
      {
        ...defaultNotificationPrefs(),
        channels: { push: false, telegram: false, email: true },
      },
    );
    const { db } = fakeDb({ settings, subs: [sub] });
    const { d, calls } = deps(db);
    await notifyUser("u1", "videoReady", { key: "gen:1" }, d);
    expect(calls.push).toEqual([]);
    expect(calls.tg).toEqual([]);
    expect(calls.mail).toHaveLength(1);
  });

  it("выключенное событие ничего не шлёт", async () => {
    const base = defaultNotificationPrefs();
    base.events.referralSignup = false;
    const { db } = fakeDb({ settings: mergeNotificationPrefs({}, base), subs: [sub] });
    const { d, calls } = deps(db);
    const r = await notifyUser("u1", "referralSignup", { key: "s2" }, d);
    expect(r.reason).toBe("event_off");
    expect(calls.push.length + calls.tg.length + calls.mail.length).toBe(0);
  });

  it("повтор того же события не шлёт второй раз", async () => {
    const { db } = fakeDb({ subs: [sub] });
    const { d, calls } = deps(db);
    await notifyUser("u1", "referralPayment", { key: "p1", amountRub: 507 }, d);
    const again = await notifyUser("u1", "referralPayment", { key: "p1", amountRub: 507 }, d);
    expect(again.reason).toBe("duplicate");
    expect(calls.mail).toHaveLength(1);
    expect(calls.mail[0]?.text).toContain("Твой реферал оплатил подписку - тебе начислено 507 ₽.");
  });

  it("готовность видео учитывает настройки и старый ключ защиты от дублей", async () => {
    const { db, outbox } = fakeDb({ subs: [sub] });
    const { d, calls } = deps(db);
    await notifyVideoReady(
      "u1",
      "gen:7",
      {},
      {
        db: d.db,
        vapid: d.vapid,
        sendPush: d.sendPush,
        sendTelegram: async (u) => {
          calls.tg.push(u);
          return true;
        },
        sendEmail: d.sendEmail,
        userEmail: d.userEmail,
        log: () => undefined,
      },
    );
    expect(outbox.has("u1|video-ready:gen:7")).toBe(true);
    expect(calls.mail).toHaveLength(1);
  });

  it("ошибка отправки не бросает исключение", async () => {
    const { db } = fakeDb({ subs: [sub] });
    const { d } = deps(db);
    d.sendEmail = async () => {
      throw new Error("smtp");
    };
    d.sendTelegram = async () => {
      throw new Error("tg");
    };
    d.sendPush = async () => {
      throw new Error("push");
    };
    await expect(notifyUser("u1", "videoReady", { key: "x" }, d)).resolves.toBeTruthy();
  });

  it("оплата реферала берёт сумму начисления из журнала", async () => {
    const { db } = fakeDb({
      ledger: { referrer_user_id: "ref1", amount: "338.00", entry_type: "accrual" },
    });
    const { d, calls } = deps(db);
    await notifyReferralPayment("pay-1", d);
    expect(calls.tg).toEqual(["ref1"]);
    expect(calls.mail[0]?.text).toContain("338 ₽");
  });
});

describe("тексты и почта", () => {
  it("сумма в рублях", () => {
    expect(formatRub(1500, "ru")).toBe("1 500 ₽");
    expect(formatRub(12.5, "ru")).toBe("12,50 ₽");
  });
  it("тексты ru и en без длинного тире", () => {
    for (const lang of ["ru", "en"] as const) {
      for (const ev of ["videoReady", "referralSignup", "referralPayment"] as const) {
        const t = eventText(ev, lang, { amountRub: 10 });
        expect(t.title + t.body).not.toContain("—");
      }
    }
  });
  it("SMTP без настроек выключен", () => {
    expect(smtpConfig({})).toBeNull();
    expect(smtpConfig({ SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASS: "p" })?.port).toBe(465);
  });
  it("письмо multipart с темой в UTF-8", () => {
    const mime = buildMime(
      {
        host: "h",
        port: 465,
        user: "u",
        pass: "p",
        from: "noreply@xreels.one",
        fromName: "xReels",
      },
      { to: "a@b.c", subject: "Новый реферал", text: "t", html: "<p>t</p>" },
    );
    expect(mime).toContain("multipart/alternative");
    expect(mime).toContain("Subject: =?UTF-8?B?");
    expect(mime).toContain("From: =?UTF-8?B?");
  });
  it("блок настроек один, старый блок пушей не дублируется", () => {
    const sheet = readFileSync("src/components/cabinet/CabinetSettingsSheet.tsx", "utf8");
    expect(sheet).toContain("<NotificationSettings />");
    expect(sheet).not.toContain("PushNotifySettings");
    const ui = readFileSync("src/components/cabinet/NotificationSettings.tsx", "utf8");
    expect(ui).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
    expect(ui).not.toContain("—");
    expect(ui).not.toMatch(/тариф|Цех|Производство|Контент-завод|Zernio|Kie|Lava|Supabase|Resend/i);
  });
});
