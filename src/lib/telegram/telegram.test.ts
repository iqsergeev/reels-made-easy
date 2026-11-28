/* eslint-disable @typescript-eslint/no-explicit-any -- узкие фейки базы и API в тестах */
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ru } from "../cabinet-i18n/ru";
import { applyOnboardingTier, ONB_START, type OnbState } from "../onboarding-chat";
import type { TelegramApi } from "./api.server";
import { BOT_TEXT, processUpdate, type BotDeps, type ChatLogic } from "./bot.server";
import { telegramConfig, webhookSecret, safeEqual } from "./config.server";
import { assistantMessage, chunkText, stepMessage, upsellReelsMessage } from "./format";
import { hashLinkCode, isLinkCode, newLinkCode, parseCommand, telegramDeepLink } from "./link";
import { helpTurnItems, onboardingItems } from "./notify.server";
import { answerAction, routeChatText } from "./route";
import type { TgDb } from "./store.server";
import { handleTelegramWebhook } from "./webhook.server";
import type { BackingSave, SttResult } from "./media.server";
import { transcriptText } from "./media.server";
import type { AccountFacts } from "../next-step";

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

function fakeApi(
  file: Awaited<ReturnType<TelegramApi["file"]>> = { ok: true, blob: new Blob(["x"]) },
) {
  const sent: Array<{ method: string; body: Record<string, unknown> }> = [];
  const files: string[] = [];
  const api: TelegramApi = {
    call: async (method: string, body: Record<string, unknown>) => {
      sent.push({ method, body });
      return { ok: true, result: {} } as any;
    },
    file: async (id: string) => (files.push(id), file),
  } as TelegramApi;
  const texts = () =>
    sent.filter((s) => s.method === "sendMessage").map((s) => String(s.body["text"]));
  return { api, sent, texts, files };
}

const FACTS: AccountFacts = {
  unpacked: true,
  started: true,
  free: true,
  backings: 0,
  reels: 0,
  socials: 0,
  autopilot: true,
  autopilotUnlocked: true,
  planned: 0,
  published: 0,
};

function fakeChat(
  state: OnbState,
  opts: {
    stt?: SttResult;
    save?: BackingSave;
    facts?: AccountFacts | null;
    help?: string;
    locked?: boolean;
  } = {},
): ChatLogic & { acts: unknown[]; turns: unknown[]; saved: string[]; heard: number } {
  const acts: unknown[] = [];
  const turns: unknown[] = [];
  const saved: string[] = [];
  const self = {
    acts,
    turns,
    saved,
    heard: 0,
    facts: async () => (opts.facts === undefined ? FACTS : opts.facts),
    transcribe: async () => {
      self.heard += 1;
      return opts.stt ?? { ok: true as const, text: "риелтор" };
    },
    saveBacking: async (_u: string, _b: Blob, name: string) => {
      saved.push(name);
      return opts.save ?? { ok: true as const, path: "u/x.mp4" };
    },
    loadState: async () => state,
    locked: async () => opts.locked ?? false,
    act: async (_u: string, action: unknown) => (acts.push(action), { ok: true, state }),
    help: async () => ({
      ok: true as const,
      intent: "help" as const,
      answer: { kind: "text" as const, text: opts.help ?? "Ответ" },
    }),
    saveTurn: async (_u: string, t: unknown) => (turns.push(t), true),
  };
  return self as ChatLogic & typeof self;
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

describe("telegram bot - голос, видео и следующее задание", () => {
  const linked = () => fakeDb([{ user_id: "u", chat_id: 555 }], null).db;
  const media = (extra: Record<string, unknown>) => ({
    update_id: 3,
    message: { message_id: 3, from: { id: 9 }, chat: { id: 555, type: "private" }, ...extra },
  });

  it("голосовое: распознаёт, показывает текст и отвечает на шаг", async () => {
    const { api, texts, files } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "who" });
    await processUpdate(
      { db: linked(), api, chat },
      media({ voice: { file_id: "v1", duration: 5 } }),
    );
    expect(files).toEqual(["v1"]);
    expect(texts()[0]).toBe(BOT_TEXT.heard("риелтор"));
    expect(chat.acts).toEqual([{ type: "answer", step: "who", text: "риелтор" }]);
  });

  it("кружок тоже распознаётся", async () => {
    const { api } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "who" });
    await processUpdate(
      { db: linked(), api, chat },
      media({ video_note: { file_id: "n1", duration: 20 } }),
    );
    expect(chat.heard).toBe(1);
  });

  it("голосовое длиннее 3 минут не скачивается", async () => {
    const { api, texts, files } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      media({ voice: { file_id: "v2", duration: 200 } }),
    );
    expect(files).toEqual([]);
    expect(texts()).toEqual([BOT_TEXT.voiceTooLong]);
  });

  it("не распозналось - понятный ответ", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat({ ...ONB_START }, { stt: { ok: false, error: "empty" } });
    await processUpdate(
      { db: linked(), api, chat },
      media({ voice: { file_id: "v3", duration: 3 } }),
    );
    expect(texts()).toEqual([BOT_TEXT.voiceFailed]);
    expect(chat.acts).toEqual([]);
  });

  it("видео сохраняется как подложка, потом - следующее задание", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(
      { ...ONB_START, step: "results", completedAt: "2026-11-29T00:00:00Z" },
      { facts: { ...FACTS, backings: 1 } },
    );
    await processUpdate(
      { db: linked(), api, chat },
      media({
        video: { file_id: "f1", file_size: 1000, mime_type: "video/mp4", file_name: "me.mp4" },
      }),
    );
    expect(chat.saved).toEqual(["me.mp4"]);
    expect(texts()[0]).toBe(BOT_TEXT.backingSaved);
    expect(texts()[1]).toContain("Следующее задание: собери первый ролик");
  });

  it("файл video/* тоже подложка, а не-видео документ - нет", async () => {
    const { api } = fakeApi();
    const chat = fakeChat({ ...ONB_START, completedAt: "x" });
    await processUpdate(
      { db: linked(), api, chat },
      media({ document: { file_id: "d1", mime_type: "video/quicktime", file_name: "a.mov" } }),
    );
    await processUpdate(
      { db: linked(), api, chat },
      media({ document: { file_id: "d2", mime_type: "application/pdf", file_name: "a.pdf" } }),
    );
    expect(chat.saved).toEqual(["a.mov"]);
  });

  it("видео больше 20 МБ - ответ с кнопкой «Открыть кабинет», без скачивания", async () => {
    const { api, sent, files } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      media({ video: { file_id: "big", file_size: 25 * 1024 * 1024, mime_type: "video/mp4" } }),
    );
    expect(files).toEqual([]);
    const m = sent.find((s) => s.method === "sendMessage")!;
    expect(m.body["text"]).toBe(BOT_TEXT.fileTooBig);
    expect(JSON.stringify(m.body["reply_markup"])).toContain("Открыть кабинет");
  });

  it("после распаковки /start даёт задание, а не «чем помочь»", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "results", completedAt: "x" });
    await processUpdate({ db: linked(), api, chat }, msg("/start"));
    expect(texts()).toHaveLength(1);
    expect(texts()[0]).toContain("Следующее задание: загрузи подложки");
  });

  it("новый бесплатный: одно вступление без отдельного вопроса и без «привет»", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false));
    await processUpdate({ db: linked(), api, chat }, msg("/start"));
    expect(texts()).toEqual([ru.onboardingChat.leadFree]);
    expect(texts()[0]).toMatch(/^Смотри, тебе первым делом нужно пройти экспресс-распаковку/);
    expect(texts().join(" ")).not.toMatch(/привет|Какое у тебя направление/i);
  });

  it("новый бесплатный: ответ на вступление засчитывается как ответ на шаг направления", async () => {
    const { api } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false));
    await processUpdate({ db: linked(), api, chat }, msg("Я фитнес-тренер"));
    expect(chat.acts).toContainEqual({ type: "answer", step: "focus", text: "Я фитнес-тренер" });
  });

  it("полная распаковка: вступление, затем первый вопрос без «привет»", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, true));
    await processUpdate({ db: linked(), api, chat }, msg("/start"));
    expect(texts()).toHaveLength(2);
    expect(texts()[1]).not.toMatch(/Привет/);
  });

  it("ответ шлюза распознавания читается и строкой, и объектом", () => {
    expect(transcriptText({ text: " привет " })).toBe("привет");
    expect(transcriptText("ok")).toBe("ok");
    expect(transcriptText(null)).toBe("");
  });
});

describe("telegram bot - экспресс: направление, подложки, хуки", () => {
  const linked = () => fakeDb([{ user_id: "u", chat_id: 555 }], null).db;
  const atBackings = (): OnbState => ({
    ...applyOnboardingTier(ONB_START, false),
    step: "backings",
    answers: { focus: "Я фитнес-тренер" },
    direction: { niche: "blog", subtype: "фитнес", source: "ai", confirmed: true, label: "фитнес для мам" },
    results: { headlines: [], hooks: [{ text: "Хук 1", caption: "" }], scripts: [], checks: [], generatedAt: "g1" },
  });
  const video = {
    update_id: 7,
    message: {
      message_id: 7,
      from: { id: 9, first_name: "A" },
      chat: { id: 555, type: "private" },
      video: { file_id: "v", file_size: 1000, mime_type: "video/mp4", file_name: "me.mp4" },
    },
  };

  it("/start на шаге подложек: направление и задание загрузить 1-3 видео, без хуков", async () => {
    const { api, texts } = fakeApi();
    await processUpdate({ db: linked(), api, chat: fakeChat(atBackings()) }, msg("/start"));
    expect(texts()).toHaveLength(1);
    expect(texts()[0]).toContain("Твоё направление - фитнес для мам.");
    expect(texts()[0]).toContain("Следующее задание: загрузи от 1 до 3 подложек");
    expect(texts()[0]).not.toContain("Хук 1");
  });

  it("первая подложка: счётчик и кнопка «Показать хуки», хуки ещё не открываются", async () => {
    const { api, texts, sent } = fakeApi();
    const chat = fakeChat(atBackings(), { facts: { ...FACTS, unpacked: false, backings: 1 } });
    await processUpdate({ db: linked(), api, chat }, video);
    expect(chat.saved).toEqual(["me.mp4"]);
    expect(texts()).toEqual([BOT_TEXT.backingsProgress(1)]);
    const markup = JSON.stringify(sent.find((x) => x.method === "sendMessage")?.body);
    expect(markup).toContain("b:done");
    expect(chat.acts).toEqual([]);
  });

  it("третья подложка - сразу к хукам", async () => {
    const { api } = fakeApi();
    const chat = fakeChat(atBackings(), { facts: { ...FACTS, unpacked: false, backings: 3 } });
    await processUpdate({ db: linked(), api, chat }, video);
    expect(chat.acts).toContainEqual({ type: "backings_done" });
  });

  it("кнопка «Показать хуки» открывает хуки: сначала «печатает» и «Подбираю хуки…»", async () => {
    const { api, sent, texts } = fakeApi();
    const chat = fakeChat(atBackings());
    await processUpdate(
      { db: linked(), api, chat },
      {
        update_id: 8,
        callback_query: { id: "q", from: { id: 9 }, data: "b:done", message: { chat: { id: 555, type: "private" } } },
      },
    );
    expect(chat.acts).toEqual([{ type: "backings_done" }]);
    expect(sent.some((x) => x.method === "sendChatAction" && x.body["action"] === "typing")).toBe(true);
    expect(texts()).toContain(BOT_TEXT.pickingHooks);
  });

  it("предложение подписки в боте - одно сообщение с одной кнопкой и ценой", () => {
    const m = upsellReelsMessage(ru);
    expect(m.text).toBe(ru.onboardingChat.results.upsellAfterReels);
    expect(m.buttons).toHaveLength(1);
    expect(m.buttons?.[0]).toHaveLength(1);
    expect(m.buttons?.[0]?.[0]?.text).toBe("Оформить подписку за 1 590 ₽");
  });

  it("дубль в бот: после направления - задание на подложки, хуки - только после подложек", () => {
    const start = { ...applyOnboardingTier(ONB_START, false), step: "focus" as const };
    const afterFocus = atBackings();
    const first = onboardingItems(start, afterFocus, "web").items.map((i) => (i.kind === "text" ? i.msg.text : ""));
    expect(first.join("\n")).toContain("Следующее задание: загрузи от 1 до 3 подложек");
    expect(first.join("\n")).not.toContain("Хук 1");
    const done: OnbState = { ...afterFocus, step: "results", backingsAt: "2026-11-29T00:00:00Z" };
    const second = onboardingItems(afterFocus, done, "web").items.map((i) => (i.kind === "text" ? i.msg.text : ""));
    expect(second.join("\n")).toContain(ru.onboardingChat.q.resultsBackings);
    expect(second.join("\n")).toContain("Хук 1");
  });
});

describe("telegram bot - до конца распаковки только она", () => {
  const linked = () => fakeDb([{ user_id: "u", chat_id: 555 }], null).db;
  const video = {
    update_id: 9,
    message: {
      message_id: 9,
      from: { id: 9, first_name: "A" },
      chat: { id: 555, type: "private" },
      video: { file_id: "v", file_size: 1000, mime_type: "video/mp4", file_name: "me.mp4" },
    },
  };

  it("команда вне распаковки - «Сначала сделай распаковку» и текущий шаг", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false), { locked: true });
    await processUpdate({ db: linked(), api, chat }, msg("/help"));
    expect(texts()[0]).toBe(BOT_TEXT.unpackFirst);
    expect(texts()[1]).toBe(ru.onboardingChat.leadFree);
  });

  it("видео до шага подложек не сохраняется - сначала направление", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false), { locked: true });
    await processUpdate({ db: linked(), api, chat }, video);
    expect(chat.saved).toEqual([]);
    expect(texts()[0]).toBe(BOT_TEXT.unpackFirst);
  });

  it("на шаге подложек видео принимается", async () => {
    const { api } = fakeApi();
    const st: OnbState = {
      ...applyOnboardingTier(ONB_START, false),
      step: "backings",
      answers: { focus: "тренер" },
      direction: { niche: "blog", subtype: "фитнес", source: "ai", confirmed: true },
    };
    const chat = fakeChat(st, { locked: true, facts: { ...FACTS, unpacked: false, backings: 1 } });
    await processUpdate({ db: linked(), api, chat }, video);
    expect(chat.saved).toEqual(["me.mp4"]);
  });

  it("открытый кабинет: /help как раньше", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "results", completedAt: "x" });
    await processUpdate({ db: linked(), api, chat }, msg("/help"));
    expect(texts()).toEqual([BOT_TEXT.help]);
  });
});

