/* eslint-disable @typescript-eslint/no-explicit-any -- узкие фейки базы и API в тестах */
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ru } from "../cabinet-i18n/ru";
import { ONB_START, type OnbState } from "../onboarding-chat";
import type { TelegramApi } from "./api.server";
import { BOT_TEXT, processUpdate, type BotDeps, type ChatLogic } from "./bot.server";
import { telegramConfig, webhookSecret, safeEqual } from "./config.server";
import { assistantMessage, chunkText, stepMessage } from "./format";
import { hashLinkCode, isLinkCode, newLinkCode, parseCommand, telegramDeepLink } from "./link";
import { helpTurnItems, onboardingItems } from "./notify.server";
import { answerAction, routeChatText } from "./route";
import type { TgDb } from "./store.server";
import { handleTelegramWebhook } from "./webhook.server";

const TOKEN = "123456789:AAFakeTokenForTestsOnly_abcdefghijklmn";

describe("telegram link codes", () => {
  it("makes unguessable one-time codes and deep links", async () => {
    const a = newLinkCode();
    const b = newLinkCode();
    expect(a).not.toBe(b);
    expect(isLinkCode(a)).toBe(true);
    expect(isLinkCode("short")).toBe(false);
    expect(await hashLinkCode(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(telegramDeepLink("x_reels_bot", a)).toBe(`https://t.me/x_reels_bot?start=${a}`);
  });

  it("parses commands with bot mention", () => {
    expect(parseCommand("/start@x_reels_bot abc")).toEqual({ command: "start", arg: "abc" });
    expect(parseCommand("/stop")).toEqual({ command: "stop", arg: "" });
  });
});

describe("telegram config", () => {
  it("is off without a valid token", () => {
    expect(telegramConfig({})).toBeNull();
    expect(telegramConfig({ TELEGRAM_BOT_TOKEN: "nope" })).toBeNull();
    expect(telegramConfig({ TELEGRAM_BOT_TOKEN: TOKEN })).toEqual({
      token: TOKEN,
      username: "x_reels_bot",
    });
  });

  it("derives the webhook secret as hex HMAC-SHA256(token, 'tg-webhook')", async () => {
    const expected = createHmac("sha256", TOKEN).update("tg-webhook").digest("hex");
    expect(await webhookSecret(TOKEN)).toBe(expected);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
  });
});

describe("telegram webhook", () => {
  const update = {
    update_id: 7,
    message: { message_id: 1, chat: { id: 1, type: "private" }, text: "hi" },
  };
  const req = (secret: string | null, body: unknown = update) =>
    new Request("https://x/api/public/telegram-webhook", {
      method: "POST",
      headers: secret ? { "X-Telegram-Bot-Api-Secret-Token": secret } : {},
      body: JSON.stringify(body),
    });

  it("rejects wrong secret and missing config", async () => {
    const process = vi.fn(async () => undefined);
    const deps = {
      config: { token: TOKEN, username: "x_reels_bot" },
      firstSeen: async () => true,
      process,
    };
    expect((await handleTelegramWebhook(req(null), deps)).status).toBe(401);
    expect((await handleTelegramWebhook(req("bad"), deps)).status).toBe(401);
    expect((await handleTelegramWebhook(req("x"), { ...deps, config: null })).status).toBe(503);
    expect(process).not.toHaveBeenCalled();
  });

  it("processes a new update once", async () => {
    const secret = await webhookSecret(TOKEN);
    const process = vi.fn(async () => undefined);
    const seen = new Set<number>();
    const deps = {
      config: { token: TOKEN, username: "x_reels_bot" },
      firstSeen: async (id: number) => (seen.has(id) ? false : (seen.add(id), true)),
      process,
    };
    expect((await handleTelegramWebhook(req(secret), deps)).status).toBe(200);
    expect((await handleTelegramWebhook(req(secret), deps)).status).toBe(200);
    expect(process).toHaveBeenCalledTimes(1);
    expect((await handleTelegramWebhook(req(secret, { foo: 1 }), deps)).status).toBe(400);
  });
});

describe("telegram formatting", () => {
  it("turns cabinet links into buttons", () => {
    const m = assistantMessage("Смотри [Медиаплан](cabinet:calendar).");
    expect(m.text).toBe("Смотри Медиаплан.");
    expect(m.buttons?.[0]?.[0]).toEqual({
      text: "Медиаплан",
      url: "https://trygrowig.com/cabinet?section=mediaplan",
    });
  });

  it("splits long text", () => {
    const parts = chunkText("а".repeat(9000));
    expect(parts.length).toBe(3);
    expect(parts.every((p) => p.length <= 4000)).toBe(true);
  });

  it("puts answer options into an inline keyboard", () => {
    const s: OnbState = {
      ...ONB_START,
      step: "goal",
      answers: { who: "риелтор", what: "квартиры" },
    };
    const m = stepMessage(ru, s);
    expect(m.buttons?.length).toBe(ru.onboardingChat.chips.goal.length);
    expect(m.buttons?.[0]?.[0]).toMatchObject({ callback_data: "c:goal:0" });
  });
});

describe("telegram routing", () => {
  it("answers the current step like the web chat", () => {
    const s: OnbState = { ...ONB_START, step: "who" };
    expect(answerAction(s, "риелтор")).toEqual({ type: "answer", step: "who", text: "риелтор" });
    expect(answerAction({ ...s, step: "tone" }, "на вы")).toEqual({ type: "tone", tone: "vy" });
    expect(routeChatText(s, "   ")).toEqual({ kind: "none" });
  });
});

describe("telegram mirror items", () => {
  it("does not echo the user's own Telegram message", () => {
    const tg = helpTurnItems({
      id: "tg-1-a",
      at: 1,
      user: "привет",
      answer: { kind: "text", text: "Привет!" },
    });
    expect(tg.map((i) => (i.kind === "text" ? i.msg.text : ""))).toEqual(["Привет!"]);
    const web = helpTurnItems({
      id: "w1",
      at: 1,
      user: "привет",
      answer: { kind: "text", text: "Привет!" },
    });
    expect(web.length).toBe(2);
  });

  it("sends the next question after an answer", () => {
    const prev: OnbState = { ...ONB_START, step: "who" };
    const next: OnbState = { ...ONB_START, step: "what", answers: { who: "риелтор" } };
    const fromTg = onboardingItems(prev, next, "tg");
    expect(
      fromTg.items.some(
        (i) =>
          i.kind === "text" && i.msg.buttons?.[0]?.[0] && "callback_data" in i.msg.buttons[0][0],
      ),
    ).toBe(true);
    expect(fromTg.upsell).toBe(false);
  });
});

// ---- бот с подменёнными зависимостями ----

function fakeDb(
  links: Array<{ user_id: string; chat_id: number; blocked_at?: string | null }>,
  claim: string | null,
) {
  const calls: string[] = [];
  const db: TgDb = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let op = "select";
      const q: any = {
        select: () => q,
        insert: () => ((op = "insert"), q),
        upsert: () => ((op = "upsert"), q),
        update: () => ((op = "update"), q),
        delete: () => ((op = "delete"), q),
        eq: (c: string, v: unknown) => ((filters[c] = v), q),
        lt: () => q,
        is: () => q,
        maybeSingle: async () => {
          const row =
            links.find((l) => Object.entries(filters).every(([k, v]) => (l as any)[k] === v)) ??
            null;
          return { data: row, error: null };
        },
        then: (res: any) => {
          calls.push(`${op}:${table}:${JSON.stringify(filters)}`);
          if (op === "delete" && table === "telegram_links") {
            for (let i = links.length - 1; i >= 0; i--) {
              if (Object.entries(filters).every(([k, v]) => (links[i] as any)[k] === v))
                links.splice(i, 1);
            }
          }
          return Promise.resolve({ data: [], error: null }).then(res);
        },
      };
      return q;
    },
    rpc: async () => ({ data: claim, error: null }),
  };
  return { db, calls };
}

function fakeApi() {
  const sent: Array<{ method: string; body: Record<string, unknown> }> = [];
  const api: TelegramApi = {
    call: async (method: string, body: Record<string, unknown>) => {
      sent.push({ method, body });
      return { ok: true, result: {} } as any;
    },
  } as TelegramApi;
  const texts = () =>
    sent.filter((s) => s.method === "sendMessage").map((s) => String(s.body["text"]));
  return { api, sent, texts };
}

function fakeChat(state: OnbState): ChatLogic & { acts: unknown[]; turns: unknown[] } {
  const acts: unknown[] = [];
  const turns: unknown[] = [];
  return {
    acts,
    turns,
    loadState: async () => state,
    act: async (_u, action) => (acts.push(action), { ok: true, state }),
    help: async () => ({ ok: true, intent: "help", answer: { kind: "text", text: "Ответ" } }),
    saveTurn: async (_u, t) => (turns.push(t), true),
  };
}

const msg = (text: string, chatId = 555, type = "private") => ({
  update_id: 1,
  message: { message_id: 1, from: { id: 9, first_name: "A" }, chat: { id: chatId, type }, text },
});

describe("telegram bot", () => {
  it("links the account with a valid /start code", async () => {
    const { db } = fakeDb([], "user-1");
    const { api, texts } = fakeApi();
    const deps: BotDeps = { db, api, chat: fakeChat({ ...ONB_START }) };
    await processUpdate(deps, msg(`/start ${newLinkCode()}`));
    expect(texts()[0]).toBe(BOT_TEXT.linked);
    expect(texts().length).toBeGreaterThan(1);
  });

  it("refuses a bad code and ignores group chats", async () => {
    const { db } = fakeDb([], null);
    const { api, texts } = fakeApi();
    const deps: BotDeps = { db, api, chat: fakeChat({ ...ONB_START }) };
    await processUpdate(deps, msg(`/start ${newLinkCode()}`));
    expect(texts()).toEqual([BOT_TEXT.badCode]);
    await processUpdate(deps, msg("/start x", 1, "group"));
    expect(texts()).toEqual([BOT_TEXT.badCode]);
  });

  it("asks unlinked chats to connect from the cabinet", async () => {
    const { db } = fakeDb([], null);
    const { api, texts } = fakeApi();
    await processUpdate({ db, api, chat: fakeChat({ ...ONB_START }) }, msg("привет"));
    expect(texts()).toEqual([BOT_TEXT.connect]);
  });

  it("/stop unlinks", async () => {
    const links = [{ user_id: "u", chat_id: 555 }];
    const { db } = fakeDb(links, null);
    const { api, texts } = fakeApi();
    await processUpdate({ db, api, chat: fakeChat({ ...ONB_START }) }, msg("/stop"));
    expect(links.length).toBe(0);
    expect(texts()).toEqual([BOT_TEXT.stopped]);
  });

  it("routes a text answer into the shared chat logic", async () => {
    const { db } = fakeDb([{ user_id: "u", chat_id: 555 }], null);
    const { api } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "who" });
    await processUpdate({ db, api, chat }, msg("риелтор"));
    expect(chat.acts).toEqual([{ type: "answer", step: "who", text: "риелтор" }]);
  });

  it("an inline button answers the step", async () => {
    const { db } = fakeDb([{ user_id: "u", chat_id: 555 }], null);
    const { api, sent } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "tone" });
    await processUpdate(
      { db, api, chat },
      {
        update_id: 2,
        callback_query: {
          id: "q",
          from: { id: 9 },
          data: "c:tone:1",
          message: { chat: { id: 555, type: "private" } },
        },
      },
    );
    expect(sent[0]?.method).toBe("answerCallbackQuery");
    expect(chat.acts).toEqual([{ type: "tone", tone: "vy" }]);
  });
});
