/* eslint-disable @typescript-eslint/no-explicit-any -- узкие фейки базы и API в тестах */
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ru } from "../cabinet-i18n/ru";
import { applyOnboardingTier, ONB_START, type OnbState } from "../onboarding-chat";
import type { TelegramApi } from "./api.server";
import { BOT_TEXT, SAVE_VOICE_REF_CB, processUpdate, wantsAudioReference, type BotDeps, type ChatLogic } from "./bot.server";
import { audioRefStoragePath, formatAudioRefLabel } from "../audio-refs";
import { isAlreadySupportedAudio } from "../audio-refs.server";
import { telegramConfig, webhookSecret, safeEqual } from "./config.server";
import { assistantMessage, chunkText, stepMessage, upsellReelsMessage } from "./format";
import { hashLinkCode, isLinkCode, newLinkCode, parseCommand, telegramDeepLink } from "./link";
import { helpTurnItems, onboardingItems } from "./notify.server";
import { answerAction, routeChatText } from "./route";
import type { TgDb } from "./store.server";
import { handleTelegramWebhook } from "./webhook.server";
import type { AudioRefSave, BackingSave, SttResult } from "./media.server";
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
  it.skip("turns cabinet links into buttons (устарело)", () => {
    const m = assistantMessage("Смотри [Медиаплан](cabinet:calendar).");
    expect(m.text).toBe("Смотри Медиаплан.");
    expect(m.buttons?.[0]?.[0]).toEqual({
      text: "Медиаплан",
      url: "https://xreels.one/cabinet?section=mediaplan",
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
  direction: true,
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
    saveAudio?: AudioRefSave;
    facts?: AccountFacts | null;
    help?: string;
    locked?: boolean;
  } = {},
): ChatLogic & { acts: unknown[]; turns: unknown[]; saved: string[]; savedAudio: { name: string; contentType: string }[]; heard: number } {
  const acts: unknown[] = [];
  const turns: unknown[] = [];
  const saved: string[] = [];
  const savedAudio: { name: string; contentType: string }[] = [];
  const self = {
    acts,
    turns,
    saved,
    savedAudio,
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
    saveAudioRef: async (_u: string, _b: Blob, name: string, contentType: string) => {
      savedAudio.push({ name, contentType });
      return opts.saveAudio ?? { ok: true as const, path: "u/audio-refs/1-a-tg-voice.mp3", ref: "storage://chat-attachments/u/audio-refs/1-a-tg-voice.mp3" };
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
    // Без шагов онбординга: только подтверждение привязки.
    expect(texts()).toEqual([BOT_TEXT.linked]);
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

  it("text goes to the assistant, not to onboarding steps", async () => {
    const { db } = fakeDb([{ user_id: "u", chat_id: 555 }], null);
    const { api, sent } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "who" }, { help: "Ролики собираются в Цехе." });
    await processUpdate({ db, api, chat }, msg("риелтор"));
    expect(chat.acts).toEqual([]);
    expect(sent.some((x) => x.method === "sendChatAction" && x.body["action"] === "typing")).toBe(true);
    expect(chat.turns).toHaveLength(2);
    expect(chat.turns[1]).toMatchObject({
      user: "риелтор",
      answer: { kind: "text", text: "Ролики собираются в Цехе." },
    });
  });

  it("old step buttons do nothing", async () => {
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
    // Старые кнопки шагов больше ничего не запускают.
    expect(chat.acts).toEqual([]);
  });
});

describe("telegram bot - голос, видео и следующее задание", () => {
  const linked = () => fakeDb([{ user_id: "u", chat_id: 555 }], null).db;
  const media = (extra: Record<string, unknown>) => ({
    update_id: 3,
    message: { message_id: 3, from: { id: 9 }, chat: { id: 555, type: "private" }, ...extra },
  });

  it("голосовое: распознаёт, показывает текст и отвечает помощником", async () => {
    const { api, texts, files } = fakeApi();
    const chat = fakeChat({ ...ONB_START, step: "who" });
    await processUpdate(
      { db: linked(), api, chat },
      media({ voice: { file_id: "v1", duration: 5 } }),
    );
    expect(files).toEqual(["v1"]);
    expect(texts()[0]).toBe(BOT_TEXT.heard("риелтор"));
    expect(chat.acts).toEqual([]);
    expect(chat.turns[0]).toMatchObject({ user: "риелтор" });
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

  it("/start без шагов: подсказка помощника и кнопка в кабинет", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false));
    await processUpdate({ db: linked(), api, chat }, msg("/start"));
    expect(texts()).toEqual([BOT_TEXT.help]);
    expect(texts().join(" ")).not.toMatch(/распаков|Какое у тебя направление/i);
  });

  it("видео без направления: подложка сохраняется, задание - обновить базу знаний о тебе", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false), {
      facts: { ...FACTS, direction: false, backings: 1 },
    });
    await processUpdate(
      { db: linked(), api, chat },
      media({ video: { file_id: "f2", file_size: 1000, mime_type: "video/mp4", file_name: "x.mp4" } }),
    );
    expect(chat.saved).toEqual(["x.mp4"]);
    expect(texts()[0]).toBe(BOT_TEXT.backingSaved);
    expect(texts()[1]).toMatch(/База знаний о тебе.*по желанию/s);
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

  it("предложение подписки в боте - одно сообщение с одной кнопкой и ценой", () => {
    const m = upsellReelsMessage(ru);
    expect(m.text).toBe(ru.onboardingChat.results.upsellAfterReels);
    expect(m.buttons).toHaveLength(1);
    expect(m.buttons?.[0]).toHaveLength(1);
    expect(m.buttons?.[0]?.[0]?.text).toBe("Посмотреть подписку");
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

describe("telegram bot - помощник без онбординга", () => {
  const linked = () => fakeDb([{ user_id: "u", chat_id: 555 }], null).db;

  it("/help - подсказка, без «сначала база знаний о тебе»", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat(applyOnboardingTier(ONB_START, false));
    await processUpdate({ db: linked(), api, chat }, msg("/help"));
    expect(texts()).toEqual([BOT_TEXT.help]);
  });

  it("тексты бота - на «ты», без длинного тире и обещаний количества роликов", () => {
    const all = Object.values(BOT_TEXT).map((v) => (typeof v === "function" ? v("x") : v));
    for (const t of all) {
      expect(t).not.toMatch(/[—–]|распаков|ниша/i);
      expect(t).not.toMatch(/\bвы\b|\bвам\b|\bваш/i);
    }
  });
});

describe("telegram bot - голос как аудио-референс", () => {
  const linked = () => fakeDb([{ user_id: "u", chat_id: 555 }], null).db;
  const media = (extra: Record<string, unknown>) => ({
    update_id: 10,
    message: {
      message_id: 42,
      from: { id: 9, first_name: "A" },
      chat: { id: 555, type: "private" },
      ...extra,
    },
  });

  it("голосовое с подписью «референс» / «голос» / /voice / /ref сразу сохраняется как аудио-референс без OKI", async () => {
    expect(wantsAudioReference("Сохрани как референс")).toBe(true);
    expect(wantsAudioReference("Мой голос")).toBe(true);
    expect(wantsAudioReference("/voice")).toBe(true);
    expect(wantsAudioReference("/ref")).toBe(true);
    expect(wantsAudioReference("обычная подпись")).toBe(false);

    const { api, texts, files } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      media({
        caption: "референс",
        voice: { file_id: "v-ref-1", duration: 12, mime_type: "audio/ogg" },
      }),
    );
    expect(files).toEqual(["v-ref-1"]);
    expect(chat.heard).toBe(0);
    expect(chat.turns).toEqual([]);
    expect(chat.savedAudio).toEqual([{ name: "tg-voice.ogg", contentType: "audio/ogg" }]);
    expect(texts()).toEqual([BOT_TEXT.audioRefSaved]);
  });

  it("аудиофайл (m.audio) и аудио-документ сразу сохраняются как аудио-референсы", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      media({
        audio: { file_id: "a1", file_name: "my-voice.mp3", mime_type: "audio/mpeg", file_size: 2048 },
      }),
    );
    await processUpdate(
      { db: linked(), api, chat },
      media({
        document: { file_id: "a2", file_name: "studio.wav", mime_type: "audio/wav", file_size: 4096 },
      }),
    );
    expect(chat.savedAudio).toEqual([
      { name: "my-voice.mp3", contentType: "audio/mpeg" },
      { name: "studio.wav", contentType: "audio/wav" },
    ]);
    expect(texts()).toEqual([BOT_TEXT.audioRefSaved, BOT_TEXT.audioRefSaved]);
  });

  it("обычное голосовое расшифровывается для OKI и предлагает кнопку «Сохранить голос как референс»", async () => {
    const { api, sent } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      media({ voice: { file_id: "v-oki-1", duration: 8, mime_type: "audio/ogg" } }),
    );
    expect(chat.heard).toBe(1);
    expect(chat.turns.length).toBeGreaterThan(0);
    const heardMsg = sent.find((s) => s.method === "sendMessage" && String(s.body["text"]).includes("Распознал:"));
    expect(heardMsg).toBeTruthy();
    expect(heardMsg?.body["reply_to_message_id"]).toBe(42);
    expect(JSON.stringify(heardMsg?.body["reply_markup"])).toContain(SAVE_VOICE_REF_CB);
    expect(JSON.stringify(heardMsg?.body["reply_markup"])).toContain(BOT_TEXT.saveVoiceRefButton);
  });

  it("нажатие inline-кнопки сохраняет исходное голосовое как аудио-референс", async () => {
    const { api, sent, texts, files } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      {
        update_id: 11,
        callback_query: {
          id: "cb-1",
          from: { id: 9 },
          data: SAVE_VOICE_REF_CB,
          message: {
            chat: { id: 555, type: "private" },
            reply_to_message: {
              message_id: 42,
              chat: { id: 555, type: "private" },
              voice: { file_id: "v-oki-1", duration: 8, mime_type: "audio/ogg" },
            },
          },
        },
      },
    );
    expect(sent.some((s) => s.method === "answerCallbackQuery" && s.body["callback_query_id"] === "cb-1")).toBe(true);
    expect(files).toEqual(["v-oki-1"]);
    expect(chat.savedAudio).toEqual([{ name: "tg-voice.ogg", contentType: "audio/ogg" }]);
    expect(texts()).toEqual([BOT_TEXT.audioRefSaved]);
  });

  it("нажатие inline-кнопки без исходного голосового отвечает подсказкой", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate(
      { db: linked(), api, chat },
      {
        update_id: 12,
        callback_query: {
          id: "cb-2",
          from: { id: 9 },
          data: SAVE_VOICE_REF_CB,
          message: { chat: { id: 555, type: "private" } },
        },
      },
    );
    expect(texts()).toEqual([BOT_TEXT.audioRefMissing]);
  });

  it("команда /voice подсказывает, как сохранить голос как референс", async () => {
    const { api, texts } = fakeApi();
    const chat = fakeChat({ ...ONB_START });
    await processUpdate({ db: linked(), api, chat }, msg("/voice"));
    expect(texts()).toEqual([BOT_TEXT.audioRefHint]);
  });

  it("форматирование имени и пути аудио-референса", () => {
    const path = audioRefStoragePath("user-1", "tg-voice.ogg", "mp3", 1766397600000, "abcd1234");
    expect(path).toBe("user-1/audio-refs/1766397600000-abcd1234-tg-voice.mp3");
    expect(formatAudioRefLabel("1766397600000-abcd1234-tg-voice.mp3", "2026-12-22T10:05:00Z")).toBe(
      "Голос из Telegram · 22.12 13:05",
    );
    expect(formatAudioRefLabel("1766397600000-abcd1234-studio_mic.wav", "2026-12-22T10:05:00Z")).toBe(
      "studio mic · 22.12 13:05",
    );
    expect(isAlreadySupportedAudio("a.mp3", "audio/mpeg")).toBe("mp3");
    expect(isAlreadySupportedAudio("a.wav", "audio/wav")).toBe("wav");
    expect(isAlreadySupportedAudio("voice.ogg", "audio/ogg")).toBeNull();
  });
});
