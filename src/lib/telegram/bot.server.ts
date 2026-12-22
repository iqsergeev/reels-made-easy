/**
 * Входящие из Telegram: привязка (/start <код>), отвязка (/stop), сообщения, голос и видео.
 * Бот - тот же помощник, что раздел «Чат» в кабинете: свободный разговор без шагов и онбординга.
 * Ответы сохраняются в общую историю, поэтому что написал в боте - видно в «Чате», и наоборот.
 */
import type { HelpAnswer } from "../cabinet-help";
import { TG_FILE_MAX, createTelegramApi, sendTgMessage, type TelegramApi } from "./api.server";
import type { TelegramConfig } from "./config.server";
import { cabinetUrl, type TgMessage } from "./format";
import { isLinkCode, parseCommand } from "./link";
import {
  adminDb,
  claimLinkCode,
  linkByChat,
  setBlocked,
  unlinkChat,
  type TgDb,
} from "./store.server";
import { TG_TURN_PREFIX, nextTaskMessage } from "./notify.server";
import type { AudioRefSave, BackingSave, SttResult } from "./media.server";
import { FALLBACK_TASK, nextStep, type AccountFacts } from "../next-step";

export const SAVE_VOICE_REF_CB = "save_voice_ref";

export type TgUpdate = {
  update_id: number;
  message?: TgIncomingMessage;
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: {
      chat: { id: number; type: string };
      reply_to_message?: TgIncomingMessage;
    };
  };
};

type TgIncomingMessage = {
  message_id: number;
  from?: { id: number; is_bot?: boolean; username?: string; first_name?: string };
  chat: { id: number; type: string };
  text?: string;
  caption?: string;
  voice?: { file_id: string; duration?: number; file_size?: number; mime_type?: string };
  audio?: {
    file_id: string;
    duration?: number;
    file_size?: number;
    mime_type?: string;
    file_name?: string;
    title?: string;
  };
  video_note?: { file_id: string; duration?: number; file_size?: number };
  video?: {
    file_id: string;
    duration?: number;
    file_size?: number;
    mime_type?: string;
    file_name?: string;
  };
  document?: { file_id: string; file_size?: number; mime_type?: string; file_name?: string };
};

export const BOT_TEXT = {
  linked:
    "Готово, Telegram подключён к твоему аккаунту в xReels. Спрашивай здесь что угодно про платформу - отвечу тут и в разделе «Чат» кабинета.",
  badCode:
    "Ссылка для подключения устарела или уже использована. Открой кабинет и нажми «Подключить Telegram» ещё раз.",
  connect: "Чтобы подключить бота, открой кабинет, раздел «Чат», и нажми «Подключить Telegram».",
  stopped:
    "Отключил. Сообщения из кабинета сюда больше не приходят. Подключить снова можно в разделе «Чат».",
  textOnly:
    "Понимаю текст, голосовые, аудио и видео: пришли голосовое с подписью «референс» или аудиофайл - сохраню как аудио-референс, а видео - как подложку.",
  help: "Пиши сюда так же, как в чат кабинета - отвечу здесь и там. /stop - отключить бота.",
  heard: (text: string) => `🎤 Распознал: ${text}`,
  voiceTooLong: "Голосовое длиннее 3 минут - запиши покороче или напиши текстом.",
  voiceFailed: "Не получилось разобрать голосовое. Попробуй ещё раз или напиши текстом.",
  fileTooBig:
    "Видео больше 20 МБ - через Telegram такое не передать. Загрузи его в кабинете, в «Производстве».",
  backingFormat: "Это не похоже на видео. Пришли ролик файлом MP4 или MOV - сохраню как подложку.",
  backingFailed: "Не получилось сохранить подложку. Попробуй ещё раз или загрузи её в кабинете.",
  backingSaved: "Подложка сохранена - она уже в кабинете, в «Производстве».",
  audioRefSaved:
    "Голос сохранён как аудио-референс - теперь его можно выбрать через @ в «Моём контенте» на xreels.one.",
  audioRefFailed:
    "Не получилось сохранить голос как референс. Попробуй ещё раз или загрузи файл в кабинете.",
  audioRefTooBig:
    "Аудио больше 20 МБ - через Telegram такое не передать. Загрузи файл в «Моём контенте» на xreels.one.",
  audioRefMissing:
    "Не нашёл исходное голосовое - пришли его ещё раз с подписью «референс».",
  audioRefHint:
    "Пришли голосовое с подписью «референс» или аудиофайл (MP3, WAV, OGG) - сохраню его как аудио-референс для «Моего контента».",
  saveVoiceRefButton: "Сохранить голос как референс",
  failed: "Не получилось ответить. Попробуй ещё раз.",
};

const openCabinet = (text = "Открыть кабинет") => [[{ text, url: cabinetUrl("chat") }]];
const saveVoiceRefButtons = () => [[{ text: BOT_TEXT.saveVoiceRefButton, callback_data: SAVE_VOICE_REF_CB }]];

export function wantsAudioReference(caption?: string): boolean {
  if (!caption) return false;
  return /референс|голос|(?:^|\s)\/(?:voice|ref)(?:@[a-z0-9_]+)?(?:\s|$)/i.test(caption);
}

function isAudioDocument(doc?: TgIncomingMessage["document"]): boolean {
  if (!doc) return false;
  if (/^audio\//i.test(doc.mime_type ?? "")) return true;
  return /\.(mp3|wav|ogg|oga|m4a|aac|flac)$/i.test(doc.file_name ?? "");
}

export type BotDeps = {
  db: TgDb;
  api: TelegramApi;
  /** Общая логика помощника кабинета (подменяется в тестах). */
  chat: ChatLogic;
};

export type ChatLogic = {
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
  /** Состояние аккаунта для следующего задания (направление, подложки, ролики, соцсети…). */
  facts(userId: string): Promise<AccountFacts | null>;
  /** Речь из голосового или кружка - в текст. */
  transcribe(userId: string, audio: Blob, fileName: string): Promise<SttResult>;
  /** Видео - в подложки кабинета. */
  saveBacking(userId: string, video: Blob, name: string, contentType: string): Promise<BackingSave>;
  /** Голосовое или аудио - в аудио-референсы «Моего контента». */
  saveAudioRef?(userId: string, audio: Blob, name: string, contentType: string): Promise<AudioRefSave>;
};

export async function realChatLogic(): Promise<ChatLogic> {
  const onb = await import("../onboarding-chat.functions");
  const help = await import("../cabinet-help.functions");
  return {
    help: (userId, question) =>
      help.answerHelp({ question: question.slice(0, 500), context: { section: "chat" } }, userId),
    saveTurn: (userId, turn) => onb.saveHelpTurnFor(userId, turn),
    facts: async (userId) => (await import("../next-step.server")).loadAccountFacts(userId),
    transcribe: async (userId, audio, name) =>
      (await import("./media.server")).transcribeVoice(userId, audio, name),
    saveBacking: async (userId, video, name, type) =>
      (await import("./media.server")).saveTelegramBacking(userId, video, name, type),
    saveAudioRef: async (userId, audio, name, type) =>
      (await import("./media.server")).saveTelegramAudioRef(userId, audio, name, type),
  };
}

export async function createBotDeps(cfg: TelegramConfig): Promise<BotDeps> {
  return { db: await adminDb(), api: createTelegramApi(cfg.token), chat: await realChatLogic() };
}

function say(deps: BotDeps, chatId: number, msg: TgMessage) {
  return sendTgMessage(deps.api, chatId, msg);
}

/** Сообщение человека - вопрос помощнику, как в разделе «Чат». Ответ уходит сюда через общую историю. */
export async function handleChatText(
  deps: BotDeps,
  userId: string,
  chatId: number,
  text: string,
  now = Date.now(),
): Promise<void> {
  const v = text.trim();
  if (!v) return;
  const id = `${TG_TURN_PREFIX}${now}-${Math.random().toString(36).slice(2, 8)}`;
  const base = { id, at: now, user: v.slice(0, 500) };
  await deps.chat.saveTurn(userId, base);
  const res = await deps.chat.help(userId, v);
  const answer: HelpAnswer = res.ok ? res.answer : { kind: "text", text: res.error || BOT_TEXT.failed };
  const saved = await deps.chat.saveTurn(userId, { ...base, answer });
  if (!saved && answer.kind === "text") await say(deps, chatId, { text: answer.text });
}

/** Подсказка, что можно сделать дальше на платформе (без шагов онбординга). */
async function sendNextTask(deps: BotDeps, userId: string, chatId: number): Promise<void> {
  const facts = await deps.chat.facts(userId);
  const step = facts ? nextStep(facts) : null;
  await say(
    deps,
    chatId,
    step ? nextTaskMessage(step) : { text: FALLBACK_TASK, buttons: openCabinet() },
  );
}

const VOICE_MAX_SEC = 180;

/** Голосовое или аудиофайл -> аудио-референс в «Моём контенте». */
async function onAudioRef(
  deps: BotDeps,
  userId: string,
  chatId: number,
  media: { file_id: string; file_size?: number; mime_type?: string; file_name?: string; title?: string },
  defaultName: string,
  defaultMime: string,
): Promise<void> {
  if ((media.file_size ?? 0) > TG_FILE_MAX) {
    await say(deps, chatId, { text: BOT_TEXT.audioRefTooBig, buttons: openCabinet() });
    return;
  }
  await deps.api.call("sendChatAction", { chat_id: chatId, action: "upload_voice" });
  const file = await deps.api.file(media.file_id, media.file_size);
  if (!file.ok) {
    await say(deps, chatId, {
      text: file.reason === "too_big" ? BOT_TEXT.audioRefTooBig : BOT_TEXT.audioRefFailed,
    });
    return;
  }
  const saveFn = deps.chat.saveAudioRef;
  if (!saveFn) {
    await say(deps, chatId, { text: BOT_TEXT.audioRefFailed });
    return;
  }
  const rawName = media.file_name ?? (media.title ? `${media.title}.mp3` : defaultName);
  const saved = await saveFn(userId, file.blob, rawName, media.mime_type ?? defaultMime);
  if (!saved.ok) {
    await say(deps, chatId, { text: BOT_TEXT.audioRefFailed });
    return;
  }
  await say(deps, chatId, { text: BOT_TEXT.audioRefSaved });
}

/** Голосовое или кружок: распознаём и дальше - как обычный текст. Для голосового добавляем кнопку сохранения референса. */
async function onVoice(
  deps: BotDeps,
  userId: string,
  chatId: number,
  media: { file_id: string; duration?: number; file_size?: number; mime_type?: string },
  kind: "voice" | "video_note",
  messageId?: number,
): Promise<void> {
  if ((media.duration ?? 0) > VOICE_MAX_SEC) {
    await say(deps, chatId, { text: BOT_TEXT.voiceTooLong });
    return;
  }
  await deps.api.call("sendChatAction", { chat_id: chatId, action: "typing" });
  const file = await deps.api.file(media.file_id, media.file_size);
  if (!file.ok) {
    await say(deps, chatId, {
      text: file.reason === "too_big" ? BOT_TEXT.voiceTooLong : BOT_TEXT.voiceFailed,
    });
    return;
  }
  const name = kind === "voice" ? "voice.ogg" : "video-note.mp4";
  const res = await deps.chat.transcribe(userId, file.blob, name);
  if (!res.ok) {
    const quota = res.error !== "failed" && res.error !== "empty";
    await say(deps, chatId, {
      text: quota ? res.error : BOT_TEXT.voiceFailed,
      ...(kind === "voice" && messageId
        ? { replyToMessageId: messageId, buttons: saveVoiceRefButtons() }
        : {}),
    });
    return;
  }
  await say(deps, chatId, {
    text: BOT_TEXT.heard(res.text),
    ...(kind === "voice" && messageId
      ? { replyToMessageId: messageId, buttons: saveVoiceRefButtons() }
      : {}),
  });
  await handleChatText(deps, userId, chatId, res.text);
}

/** Видео (или файл video/*) - подложка в кабинет, тем же путём, что загрузка на сайте. */
async function onVideo(
  deps: BotDeps,
  userId: string,
  chatId: number,
  media: { file_id: string; file_size?: number; mime_type?: string; file_name?: string },
): Promise<void> {
  if ((media.file_size ?? 0) > TG_FILE_MAX) {
    await say(deps, chatId, { text: BOT_TEXT.fileTooBig, buttons: openCabinet() });
    return;
  }
  await deps.api.call("sendChatAction", { chat_id: chatId, action: "upload_video" });
  const file = await deps.api.file(media.file_id, media.file_size);
  if (!file.ok) {
    const big = file.reason === "too_big";
    await say(deps, chatId, {
      text: big ? BOT_TEXT.fileTooBig : BOT_TEXT.backingFailed,
      buttons: openCabinet(),
    });
    return;
  }
  const saved = await deps.chat.saveBacking(
    userId,
    file.blob,
    media.file_name ?? "telegram-video.mp4",
    media.mime_type ?? "video/mp4",
  );
  if (!saved.ok) {
    await say(deps, chatId, {
      text: saved.error === "format" ? BOT_TEXT.backingFormat : BOT_TEXT.backingFailed,
      buttons: openCabinet(),
    });
    return;
  }
  await say(deps, chatId, { text: BOT_TEXT.backingSaved });
  await sendNextTask(deps, userId, chatId);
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
      return;
    }
    const link = await linkByChat(deps.db, chatId);
    if (!link) {
      await say(deps, chatId, { text: BOT_TEXT.connect, buttons: openCabinet() });
      return;
    }
    if (link.blocked) await setBlocked(deps.db, link.userId, false);
    await say(deps, chatId, { text: BOT_TEXT.help, buttons: openCabinet() });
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
  if (cmd?.command === "voice" || cmd?.command === "ref") {
    await say(deps, chatId, { text: BOT_TEXT.audioRefHint });
    return;
  }
  if (m.voice) {
    if (wantsAudioReference(m.caption)) {
      return onAudioRef(deps, link.userId, chatId, m.voice, "tg-voice.ogg", m.voice.mime_type ?? "audio/ogg");
    }
    return onVoice(deps, link.userId, chatId, m.voice, "voice", m.message_id);
  }
  if (m.audio) {
    return onAudioRef(deps, link.userId, chatId, m.audio, "tg-audio.mp3", m.audio.mime_type ?? "audio/mpeg");
  }
  if (isAudioDocument(m.document)) {
    return onAudioRef(
      deps,
      link.userId,
      chatId,
      m.document!,
      m.document!.file_name ?? "tg-audio.mp3",
      m.document!.mime_type ?? "audio/mpeg",
    );
  }
  if (m.video_note) return onVoice(deps, link.userId, chatId, m.video_note, "video_note", m.message_id);
  const doc = m.document && /^video\//i.test(m.document.mime_type ?? "") ? m.document : null;
  const video = m.video ?? doc;
  if (video) return onVideo(deps, link.userId, chatId, video);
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

/** Обработка inline-кнопок: сохранение голосового как аудио-референса; старые кнопки онбординга просто гасят «часики». */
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
  if (q.data === SAVE_VOICE_REF_CB) {
    const orig = q.message?.reply_to_message;
    if (orig?.voice) {
      await onAudioRef(deps, link.userId, chat.id, orig.voice, "tg-voice.ogg", orig.voice.mime_type ?? "audio/ogg");
      return;
    }
    if (orig?.audio) {
      await onAudioRef(deps, link.userId, chat.id, orig.audio, "tg-audio.mp3", orig.audio.mime_type ?? "audio/mpeg");
      return;
    }
    if (orig?.video_note) {
      await onAudioRef(deps, link.userId, chat.id, orig.video_note, "tg-voice.mp4", "video/mp4");
      return;
    }
    await say(deps, chat.id, { text: BOT_TEXT.audioRefMissing });
    return;
  }
  await say(deps, chat.id, { text: BOT_TEXT.help, buttons: openCabinet() });
}

export async function processUpdate(deps: BotDeps, update: TgUpdate): Promise<void> {
  try {
    if (update.message) await onMessage(deps, update.message);
    else if (update.callback_query) await onCallback(deps, update.callback_query);
  } catch (e) {
    console.error("telegram update failed", e instanceof Error ? e.name : "error");
  }
}
