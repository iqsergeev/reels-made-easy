/**
 * Входящие из Telegram: привязка (/start <код>), отвязка (/stop), сообщения и кнопки.
 * Текст идёт в тот же чат кабинета и обрабатывается той же логикой (runOnboardingAct, answerHelp),
 * поэтому история общая: что написал в боте - видно во вкладке «Чат», и наоборот.
 */
import { ru } from "../cabinet-i18n/ru";
import type { HelpAnswer } from "../cabinet-help";
import type { OnbState } from "../onboarding-chat";
import { createTelegramApi, sendTgMessage, type TelegramApi } from "./api.server";
import type { TelegramConfig } from "./config.server";
import { cabinetUrl, stepChips, stepMessage, stepQuestion, type TgMessage } from "./format";
import { isLinkCode, parseCommand } from "./link";
import { answerAction, resultsInput, routeChatText } from "./route";
import {
  adminDb,
  claimLinkCode,
  linkByChat,
  setBlocked,
  unlinkChat,
  type TgDb,
} from "./store.server";
import { TG_TURN_PREFIX } from "./notify.server";

const C = ru.onboardingChat;

export type TgUpdate = {
  update_id: number;
  message?: TgIncomingMessage;
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: { chat: { id: number; type: string } };
  };
};

type TgIncomingMessage = {
  message_id: number;
  from?: { id: number; is_bot?: boolean; username?: string; first_name?: string };
  chat: { id: number; type: string };
  text?: string;
};

export const BOT_TEXT = {
  linked:
    "Готово, Telegram подключён к твоему аккаунту в Хитрых Reels. Теперь всё из чата кабинета приходит сюда - отвечать можно прямо здесь.",
  badCode:
    "Ссылка для подключения устарела или уже использована. Открой кабинет и нажми «Подключить Telegram» ещё раз.",
  connect: "Чтобы подключить бота, открой кабинет, раздел «Чат», и нажми «Подключить Telegram».",
  stopped:
    "Отключил. Сообщения из кабинета сюда больше не приходят. Подключить снова можно в разделе «Чат».",
  textOnly: "Пока понимаю только текст. Ролики и подложки загружай в кабинете.",
  help: "Пиши сюда так же, как в чат кабинета - отвечу здесь и там. /stop - отключить бота.",
  stale: "Этот вопрос уже пройден.",
  ready: "Напиши, чем помочь.",
};

const openCabinet = (text = "Открыть кабинет") => [[{ text, url: cabinetUrl("chat") }]];

export type BotDeps = {
  db: TgDb;
  api: TelegramApi;
  /** Общая логика чата кабинета (подменяется в тестах). */
  chat: ChatLogic;
};

export type ChatLogic = {
  loadState(userId: string): Promise<OnbState | null>;
  act(
    userId: string,
    action: import("../onboarding-chat.functions").OnboardingChatAction,
  ): Promise<{ ok: true; state: OnbState } | { ok: false; error: string; state?: OnbState }>;
  help(
    userId: string,
    question: string,
  ): Promise<
    { ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string }
  >;
  saveTurn(
    userId: string,
    turn: { id: string; at: number; user: string; answer?: HelpAnswer },
  ): Promise<boolean>;
};

export async function realChatLogic(): Promise<ChatLogic> {
  const onb = await import("../onboarding-chat.functions");
  const help = await import("../cabinet-help.functions");
  return {
    loadState: (userId) => onb.loadOnboardingStateFor(userId),
    act: async (userId, action) => {
      const res = await onb.runOnboardingAct(
        { userId, supabase: onb.profileRpcAs(userId) },
        { action, lang: "ru" },
        "tg",
      );
      return res.ok
        ? { ok: true, state: res.state }
        : { ok: false, error: res.error, ...(res.state ? { state: res.state } : {}) };
    },
    help: (userId, question) =>
      help.answerHelp({ question: question.slice(0, 500), context: { section: "chat" } }, userId),
    saveTurn: (userId, turn) => onb.saveHelpTurnFor(userId, turn),
  };
}

export async function createBotDeps(cfg: TelegramConfig): Promise<BotDeps> {
  return { db: await adminDb(), api: createTelegramApi(cfg.token), chat: await realChatLogic() };
}

function say(deps: BotDeps, chatId: number, msg: TgMessage) {
  return sendTgMessage(deps.api, chatId, msg);
}

/** После хода - автоматические шаги вкладки «Чат»: подготовить тексты и сохранить распаковку. */
async function autoSteps(
  deps: BotDeps,
  userId: string,
  chatId: number,
  state: OnbState,
): Promise<void> {
  let s = state;
  for (let i = 0; i < 2; i++) {
    if (s.step === "results" && s.direction?.confirmed && !s.results) {
      await say(deps, chatId, { text: s.tier === "free" ? C.q.generatingFree : C.q.generating });
      await deps.api.call("sendChatAction", { chat_id: chatId, action: "typing" });
      const r = await deps.chat.act(userId, { type: "generate" });
      if (!r.ok) return void (await say(deps, chatId, { text: r.error }));
      s = r.state;
      continue;
    }
    if (s.results && s.direction?.confirmed && !s.completedAt) {
      const r = await deps.chat.act(userId, { type: "complete" });
      if (!r.ok) await say(deps, chatId, { text: r.error });
      return;
    }
    return;
  }
}

async function runAction(
  deps: BotDeps,
  userId: string,
  chatId: number,
  action: import("../onboarding-chat.functions").OnboardingChatAction,
): Promise<void> {
  const r = await deps.chat.act(userId, action);
  if (!r.ok) {
    await say(deps, chatId, { text: r.error });
    return;
  }
  await autoSteps(deps, userId, chatId, r.state);
}

function withFollowUp(answer: HelpAnswer, followUp: string): HelpAnswer {
  return followUp && answer.kind === "text" && !answer.text.includes(followUp)
    ? { kind: "text", text: `${answer.text}\n\n${followUp}` }
    : answer;
}

/** Сообщение человека - как поле ввода во вкладке «Чат». */
export async function handleChatText(
  deps: BotDeps,
  userId: string,
  chatId: number,
  text: string,
  now = Date.now(),
): Promise<void> {
  const state = await deps.chat.loadState(userId);
  if (!state) {
    await say(deps, chatId, { text: C.unavailable });
    return;
  }
  const route = routeChatText(state, text);
  if (route.kind === "none") {
    await say(deps, chatId, { text: BOT_TEXT.ready, buttons: openCabinet() });
    return;
  }
  if (route.kind === "act") {
    await runAction(deps, userId, chatId, route.action);
    return;
  }
  const v = text.trim();
  const id = `${TG_TURN_PREFIX}${now}-${Math.random().toString(36).slice(2, 8)}`;
  const base = { id, at: now, user: v.slice(0, 500) };
  if (route.keep) await deps.chat.saveTurn(userId, base);
  const followUp =
    route.notAnAnswer && !route.afterResults
      ? state.step === "refine"
        ? C.q.refineAsk
        : stepQuestion(ru, state)
      : "";
  const res = await deps.chat.help(userId, v);
  if (!res.ok) {
    await deps.chat.saveTurn(userId, {
      ...base,
      answer: withFollowUp({ kind: "text", text: C.casualReply }, followUp),
    });
    return;
  }
  if (res.intent === "hooks" && !route.notAnAnswer && route.afterResults) {
    // Переписать хуки после итогов: ответ сервер сам допишет в этот ход (и он уйдёт сюда).
    const r = await deps.chat.act(userId, {
      type: "rewrite",
      text: v.slice(0, 600),
      turn: { id, at: now },
    });
    if (!r.ok)
      await deps.chat.saveTurn(userId, { ...base, answer: { kind: "text", text: r.error } });
    return;
  }
  if (res.intent === "hooks" && !route.notAnAnswer) {
    const action = answerAction(state, v);
    if (action) await runAction(deps, userId, chatId, action);
    return;
  }
  const answer =
    res.intent === "hooks" && route.notAnAnswer
      ? { kind: "text" as const, text: C.casualReply }
      : res.answer;
  await deps.chat.saveTurn(userId, { ...base, answer: withFollowUp(answer, followUp) });
}

async function sendCurrentStep(deps: BotDeps, userId: string, chatId: number): Promise<void> {
  const state = await deps.chat.loadState(userId);
  if (!state || state.completedAt || resultsInput(state) || state.step === "results") {
    await say(deps, chatId, { text: BOT_TEXT.ready });
    return;
  }
  if (!history(state))
    await say(deps, chatId, { text: state.tier === "free" ? C.leadFree : C.lead });
  await say(deps, chatId, stepMessage(ru, state));
}

function history(state: OnbState): boolean {
  return Object.keys(state.answers).length > 0 || state.skipped.length > 0;
}

async function onMessage(deps: BotDeps, m: TgIncomingMessage): Promise<void> {
  if (m.chat.type !== "private" || !m.from || m.from.is_bot) return;
  const chatId = m.chat.id;
  const text = (m.text ?? "").trim();
  const cmd = text.startsWith("/") ? parseCommand(text) : null;
  if (cmd?.command === "start") {
    if (cmd.arg && isLinkCode(cmd.arg)) {
      const userId = await claimLinkCode(deps.db, cmd.arg, {
        chatId,
        userId: m.from.id,
        username: m.from.username ?? null,
        firstName: m.from.first_name ?? null,
      });
      if (!userId) {
        await say(deps, chatId, { text: BOT_TEXT.badCode, buttons: openCabinet() });
        return;
      }
      await say(deps, chatId, { text: BOT_TEXT.linked });
      await sendCurrentStep(deps, userId, chatId);
      return;
    }
    const link = await linkByChat(deps.db, chatId);
    if (!link) {
      await say(deps, chatId, { text: BOT_TEXT.connect, buttons: openCabinet() });
      return;
    }
    if (link.blocked) await setBlocked(deps.db, link.userId, false);
    await sendCurrentStep(deps, link.userId, chatId);
    return;
  }
  if (cmd?.command === "stop") {
    const link = await linkByChat(deps.db, chatId);
    if (link) await unlinkChat(deps.db, chatId);
    await say(deps, chatId, {
      text: link ? BOT_TEXT.stopped : BOT_TEXT.connect,
      ...(link ? {} : { buttons: openCabinet() }),
    });
    return;
  }
  const link = await linkByChat(deps.db, chatId);
  if (!link) {
    await say(deps, chatId, { text: BOT_TEXT.connect, buttons: openCabinet() });
    return;
  }
  if (link.blocked) await setBlocked(deps.db, link.userId, false);
  if (cmd?.command === "help") {
    await say(deps, chatId, { text: BOT_TEXT.help });
    return;
  }
  if (!text || cmd) {
    await say(deps, chatId, {
      text: text ? BOT_TEXT.help : BOT_TEXT.textOnly,
      buttons: openCabinet(),
    });
    return;
  }
  await deps.api.call("sendChatAction", { chat_id: chatId, action: "typing" });
  await handleChatText(deps, link.userId, chatId, text);
}

async function onCallback(
  deps: BotDeps,
  q: NonNullable<TgUpdate["callback_query"]>,
): Promise<void> {
  await deps.api.call("answerCallbackQuery", { callback_query_id: q.id });
  const chat = q.message?.chat;
  if (!chat || chat.type !== "private") return;
  const link = await linkByChat(deps.db, chat.id);
  if (!link) {
    await say(deps, chat.id, { text: BOT_TEXT.connect, buttons: openCabinet() });
    return;
  }
  const data = q.data ?? "";
  const state = await deps.chat.loadState(link.userId);
  if (!state) return;
  const chip = /^c:([a-z_]+):(\d{1,2})$/.exec(data);
  if (chip) {
    if (chip[1] !== state.step) return void (await say(deps, chat.id, { text: BOT_TEXT.stale }));
    const text = stepChips(ru, state)[Number(chip[2])];
    if (!text) return;
    await say(deps, chat.id, { text: `Ты: ${text}` });
    // Кнопка - это ответ на шаг (как чип во вкладке «Чат»), без проверки «не по теме».
    const action = answerAction(state, text);
    if (action) await runAction(deps, link.userId, chat.id, action);
    return;
  }
  const skip = /^s:([a-z_]+)$/.exec(data);
  if (skip) {
    if (skip[1] !== state.step) return void (await say(deps, chat.id, { text: BOT_TEXT.stale }));
    await runAction(deps, link.userId, chat.id, { type: "skip", step: state.step });
  }
}

export async function processUpdate(deps: BotDeps, update: TgUpdate): Promise<void> {
  try {
    if (update.message) await onMessage(deps, update.message);
    else if (update.callback_query) await onCallback(deps, update.callback_query);
  } catch (e) {
    console.error("telegram update failed", e instanceof Error ? e.name : "error");
  }
}
