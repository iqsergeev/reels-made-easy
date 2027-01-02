import { OKI_INTRO_POSITIONING_RU, OKI_ASK_NEEDS_RULE_RU, OKI_AUTONOMOUS_AGENT_RULE_RU, OKI_LIVE_DIALOGUE_RULE_RU, OKI_NO_FALSE_CONNECT_RULE_RU, OKI_PARAGRAPHS_RULE, formatOkiParagraphs } from "./cabinet-help";
import { OKI_NO_INVENTED_FACTS_RULE_EN, OKI_NO_INVENTED_FACTS_RULE_RU } from "./oki-video-analysis";
import { OKI_APPROVED_DIALOGUE_RULES_EN, OKI_APPROVED_DIALOGUE_RULES_RU } from "./oki-approved-rules";
import { moscowDateKey, shiftMoscowDateKey } from "./calendar-slots";
import { HUMANIZER_SYSTEM_PROMPT_RU, humanizeRussianText } from "./text-humanizer.server";
import { OKI_DASH_RULE_EN, OKI_DASH_RULE_RU } from "./oki-dashes";
import { buildOkiHumanWritingPrompt } from "./oki-human-writing";
import {
  appGuideRu,
  type HelpAnswer,
  type HelpCardItem,
  type HelpContext,
  type HelpIntent,
} from "./cabinet-help";
import { resolveGatewayCall, type GatewayCall } from "./ai-models";
import { parseOkiNextMarkup, stripOkiNextMarkup } from "./oki-next-steps";
import { callAiModelText, callAiModelTextStream } from "./ai-model-call.server";
import { createHelpJsonAnswerStreamer } from "./oki-stream-json";
export { stripJsonFence } from "./ai-model-call.server";

const MODEL = "openai/gpt-6-astra";
/** Для голоса: быстрее astra, качество короткого ответа держится. */
export const OKI_VOICE_HELP_MODEL = "openai/gpt-5.4-mini" as const;
export const OKI_VOICE_MAX_OUTPUT_TOKENS = 160;
/** Потолок длины ответа текстового чата: короткий ответ - 100-300 токенов, 2400 хватает и для многосоставных задач (например, 3 публикации + заголовки). */
export const OKI_CHAT_MAX_OUTPUT_TOKENS = 3600;

const HELP_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    intent: { type: "string", enum: ["help", "hooks", "schedule", "published", "library"] },
    day: { type: ["string", "null"] },
    period: { type: ["string", "null"], enum: ["today", "tomorrow", "week", null] },
    answer: { type: ["string", "null"] },
  },
  required: ["intent", "day", "period", "answer"],
};

/** Длинный ответ (контент-план на 30 роликов и т.п.): больше токенов и дольше ждём модель. */
export const OKI_CHAT_LONG_MAX_OUTPUT_TOKENS = 14_000;
export const OKI_CHAT_LONG_TIMEOUT_MS = 230_000;

async function askJson(
  instructions: string,
  input: string,
  call: GatewayCall = { surface: "responses", model: MODEL },
  userId?: string | null,
  images?: string[],
  signal?: AbortSignal,
  long = false,
  stream?: { onAnswerDelta: (delta: string, full: string) => void; forceHelp?: boolean },
): Promise<{
  intent: HelpIntent;
  day: string | null;
  period: "today" | "tomorrow" | "week" | null;
  answer: string | null;
}> {
  const common = {
    call,
    instructions,
    input,
    ...(images?.length ? { images } : {}),
    ...(signal ? { signal } : {}),
    json: { name: "cabinet_help", schema: HELP_JSON_SCHEMA },
    maxOutputTokens: long ? OKI_CHAT_LONG_MAX_OUTPUT_TOKENS : OKI_CHAT_MAX_OUTPUT_TOKENS,
    userId,
    kind: "chat-help",
    preferOpenAi: true,
    // Текстовый чат OKI открыт демо-доступу (oki-gate.ts: decideOkiBlock). Доступ уже проверили
    // checkOkiAccess, кредиты и лимит демо-вопросов в cabinet-help.functions.ts - второй гейт
    // по платной подписке здесь отказывал любому демо-сообщению (в т.ч. «Видео с подложкой»).
    requirePaid: false,
  };
  const text = stream
    ? await (() => {
        const extractor = createHelpJsonAnswerStreamer({ forceHelp: stream.forceHelp });
        return callAiModelTextStream({
          ...common,
          timeoutMs: 90_000,
          onDelta: (chunk) => {
            const delta = extractor.push(chunk);
            if (delta) stream.onAnswerDelta(delta, extractor.visibleText());
          },
        });
      })()
    : await callAiModelText({
        ...common,
        ...(long ? { timeoutMs: OKI_CHAT_LONG_TIMEOUT_MS } : {}),
      });
  const parsed = JSON.parse(text) as {
    intent?: HelpIntent;
    day?: string | null;
    period?: "today" | "tomorrow" | "week" | null;
    answer?: string | null;
  };
  return {
    intent:
      parsed.intent === "hooks" ||
      parsed.intent === "schedule" ||
      parsed.intent === "published" ||
      parsed.intent === "library"
        ? parsed.intent
        : "help",
    day:
      typeof parsed.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.day) ? parsed.day : null,
    period:
      parsed.period === "today" || parsed.period === "tomorrow" || parsed.period === "week"
        ? parsed.period
        : null,
    answer:
      typeof parsed.answer === "string" && parsed.answer.trim()
        ? humanizeRussianText(formatOkiParagraphs(parseOkiNextMarkup(parsed.answer.trim()).text))
        : null,
  };
}

export async function classifyHelp(
  question: string,
  ctx: HelpContext,
  accountState?: string | null,
  modelChoice?: string | null,
  userId?: string | null,
  /** Долгосрочная память OKI о человеке (oki-memory.ts), уже сжатая. */
  memory?: string | null,
  /** Картинки из вложений чата (data-URL): модель их видит. */
  images?: string[],
  lang: "ru" | "en" = "ru",
  extraRule?: string | null,
  signal?: AbortSignal,
  long = false,
  stream?: { onAnswerDelta: (delta: string, full: string) => void; forceHelp?: boolean },
): Promise<{
  intent: HelpIntent;
  day: string | null;
  period: "today" | "tomorrow" | "week" | null;
  answer: string | null;
}> {
  const today = moscowDateKey(new Date());
  const instructions = [
    appGuideRu(),
    `Сегодня по Москве: ${today}. Завтра: ${shiftMoscowDateKey(today, 1)}.`,
    `Человек пишет из раздела «${ctx.section}». Контекст раздела: ${JSON.stringify({ ...ctx, history: undefined })}.`,
    ...(accountState
      ? [
          `Состояние аккаунта сейчас: ${accountState}. Опирайся на него, когда советуешь, что делать дальше, но не перечисляй эти цифры без запроса.`,
        ]
      : []),
    ...(memory ? [memory] : []),
    ...(images?.length
      ? ["К сообщению приложены картинки или кадры из видео: внимательно посмотри на КАЖДОЕ и отвечай строго по тому, что на них реально видно (intent=help). Если детали не разобрать - скажи об этом честно, не выдумывай."]
      : []),
    "Классифицируй вопрос. intent=schedule - какие ролики запланированы на день или период; published - что уже вышло; library - сколько роликов в библиотеке или архиве; hooks - ТОЛЬКО короткий отдельный запрос «придумай хуки / дай 3 хука» без просьбы написать публикации, посты, тексты, статьи, сценарии, карусели, многосоставную задачу и без запрета «не запускай создание контента»; help - любой другой вопрос, все запросы на публикации/посты/тексты/сценарии, многосоставные задачи (например, публикации + заголовки для обложки Reels к каждой) и все запросы с запретом запуска создания контента.",
    "Если intent=help, напиши ответ в поле answer (на «ты», короткое тире). Если задача многосоставная (например, 3 публикации разных типов + заголовки к каждой), выполни ВСЕ части целиком в одном ответе строго по темам и типам контента пользователя - не сокращай до общих заготовок и не подменяй на «Боль / Миф / История». Названную задачу выполни сразу, не спрашивай снова что сделать и не добавляй чужое «Следующее задание». Бесплатно только текст, голос в платной подписке; без подписки доступны 5 видео с хуками. Сначала дай пользу сейчас. Новичку сначала выбор: анализ аккаунта или несколько вопросов. Никуда не уводи из чата: ссылки на разделы кабинета не ставь. Если нужны данные из базы (список роликов), answer оставь null - список подставит сервер, не выдумывай ролики. В конце answer добавь [[oki-next:id,id]] с 2-4 следующими шагами - КРОМЕ случаев, когда пользователь запретил запускать создание контента или просит ответить только текстом без кнопок.",
    OKI_PARAGRAPHS_RULE,
    OKI_INTRO_POSITIONING_RU,
    OKI_ASK_NEEDS_RULE_RU,
    OKI_AUTONOMOUS_AGENT_RULE_RU,
    OKI_LIVE_DIALOGUE_RULE_RU,
    OKI_NO_FALSE_CONNECT_RULE_RU,
    lang === "en" ? OKI_NO_INVENTED_FACTS_RULE_EN : OKI_NO_INVENTED_FACTS_RULE_RU,
    lang === "en" ? OKI_DASH_RULE_EN : OKI_DASH_RULE_RU,
    lang === "en" ? OKI_APPROVED_DIALOGUE_RULES_EN : OKI_APPROVED_DIALOGUE_RULES_RU,
    "ЖЁСТКОЕ ПРАВИЛО: никогда не отправляй пользователя на другие страницы и разделы кабинета (Мой контент, Медиаплан, В тренде, Статистика, Модули, Аккаунты и т.д.), не пиши «открой/зайди в раздел» и не ставь ссылки [Название](cabinet:id) - всё делаем прямо в этом чате: задай вопрос, предложи прикрепить видео через «+», напиши сценарий или хуки здесь. Исключение - ссылка [Подписка](cabinet:subscription), когда кончились кредиты или человек сам спросил про оплату.",
    ...(extraRule ? [extraRule] : []),
    lang === "en"
      ? "Always reply in English. A link, @handle, email, numbers or a short Latin message is not a reason to switch language. Switch only if the user explicitly asks."
      : "Всегда отвечай по-русски. Ссылка, @ник, почта, числа или короткое латинское сообщение - не повод переходить на английский. Меняй язык только если человек явно попросил.",
    HUMANIZER_SYSTEM_PROMPT_RU,
    buildOkiHumanWritingPrompt({ lang }),
  ].join("\n");
  return askJson(instructions, question, resolveGatewayCall(modelChoice, question), userId, images, signal, long, stream);
}

export function resolveDay(
  period: "today" | "tomorrow" | "week" | null,
  day: string | null,
  now = new Date(),
): { from: string; to: string; label: string; calendarDay: string } {
  const today = moscowDateKey(now);
  if (day) return { from: day, to: day, label: day, calendarDay: day };
  if (period === "today") return { from: today, to: today, label: "сегодня", calendarDay: today };
  if (period === "week")
    return {
      from: today,
      to: shiftMoscowDateKey(today, 6),
      label: "на этой неделе",
      calendarDay: today,
    };
  const tomorrow = shiftMoscowDateKey(today, 1);
  // По умолчанию для schedule без даты - завтра, как в типичном вопросе «что выйдет завтра».
  return { from: tomorrow, to: tomorrow, label: "завтра", calendarDay: tomorrow };
}

export function buildScheduleAnswer(
  items: HelpCardItem[],
  label: string,
  calendarDay: string,
): HelpAnswer {
  const n = items.length;
  const shown = items.slice(0, 3);
  const more = Math.max(0, n - shown.length);
  const summary =
    n === 0
      ? label === "сегодня"
        ? "Сегодня публикаций нет."
        : label === "завтра"
          ? "Завтра публикаций нет."
          : `На выбранные дни публикаций нет.`
      : label === "завтра"
        ? `Завтра выйдут ${n} ${reelWord(n)}.`
        : label === "сегодня"
          ? `Сегодня выйдут ${n} ${reelWord(n)}.`
          : `За эти дни запланировано ${n} ${reelWord(n)}.`;
  return { kind: "cards", summary, items: shown, more, calendarDay };
}

export function buildPublishedAnswer(items: HelpCardItem[]): HelpAnswer {
  const n = items.length;
  const shown = items.slice(0, 3);
  const summary =
    n === 0 ? "Недавно опубликованных роликов пока нет." : `Недавно вышли ${n} ${reelWord(n)}.`;
  return {
    kind: "cards",
    summary,
    items: shown,
    more: Math.max(0, n - shown.length),
    calendarDay: null,
  };
}

function reelWord(n: number): string {
  const m = Math.abs(n) % 100;
  const d = m % 10;
  if (m > 10 && m < 20) return "роликов";
  if (d === 1) return "ролик";
  if (d >= 2 && d <= 4) return "ролика";
  return "роликов";
}

/** Короткий промпт для голосового ответа: без полного гида кабинета, чтобы модель начала писать раньше. */
export function voiceGuideRu(accountState?: string | null, nextTask?: string | null, memory?: string | null): string {
  return [
    "Ты агент OKI в xReels. Отвечай как вслух: 1-2 коротких предложения, на «ты», только короткое тире. Всегда отвечай по-русски: ссылка, @ник, почта или короткое латинское сообщение не повод переходить на английский.",
    "Первое предложение - сразу ответ по делу, короткое (до 12 слов), законченное и полезное само по себе: его сразу озвучат.",
    "Без списков, маркеров «-», нумерации и выделения **звёздочками** - только обычные предложения.",
    "Раздел про человека и его дело называй «База знаний о тебе», не «Ниша» и не «Направление». Не обещай фиксированное число роликов за сборку.",
    "База знаний о тебе бывает быстрой («Быстро, ~5 мин»: 5 коротких вопросов, 6 у подписчика; сразу хуки-заголовки с описанием, текст на подложку из слов человека и призыв к действию; профиль - черновик без полной привязки к нише) и подробной. После базы знаний о тебе уточни, есть ли у человека свои видео: если есть - предложи прикрепить их прямо здесь через «+», если нет - начни со сценария в чате. Из быстрой можно дойти до полной, ответы сохраняются. Если человек спешит - предложи быструю.",
    "ЖЁСТКОЕ ПРАВИЛО: никогда не отправляй пользователя на другие страницы и разделы кабинета (Мой контент, Медиаплан, В тренде, Статистика, Модули, Аккаунты и т.д.), не пиши «открой/зайди в раздел» и не ставь ссылки [Название](cabinet:id) - всё делаем прямо в этом чате: задай вопрос, предложи прикрепить видео через «+», напиши сценарий или хуки здесь. Исключение - ссылка [Подписка](cabinet:subscription), когда кончились кредиты или человек сам спросил про оплату.",
    OKI_INTRO_POSITIONING_RU,
    OKI_ASK_NEEDS_RULE_RU,
    OKI_NO_FALSE_CONNECT_RULE_RU,
    "Не заканчивай вопросом о том, чего хочет человек, и не называй сторонние сервисы и модели. Сам предложи следующий шаг и сделай работу за человека.",
    HUMANIZER_SYSTEM_PROMPT_RU,
    accountState
      ? `Состояние аккаунта сейчас: ${accountState}. Опирайся на него, когда советуешь, что делать дальше, но не перечисляй эти цифры без запроса.`
      : "",
    memory ?? "",
    nextTask
      ? `В конце одной короткой фразой назови следующее конкретное действие: ${nextTask}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function textFromStreamEvent(ev: unknown): string {
  if (!ev || typeof ev !== "object") return "";
  const e = ev as { type?: unknown; delta?: unknown };
  if (e.type === "response.output_text.delta" && typeof e.delta === "string") return e.delta;
  return "";
}

export async function streamVoiceHelpText(
  question: string,
  instructions: string,
  onDelta: (delta: string, full: string) => void | Promise<void>,
  userId?: string | null,
): Promise<string> {
  const ai = await import("./ai-client.server");
  if (ai.useXai()) {
    const full = await ai.xaiChatStream({
      userId,
      kind: "voice-stream",
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: question },
      ],
      maxTokens: OKI_VOICE_MAX_OUTPUT_TOKENS,
      onDelta: (delta, full) => onDelta(delta, stripOkiNextMarkup(full)),
    });
    return humanizeRussianText(stripOkiNextMarkup(full).replace(/\s+/g, " ").trim());
  }
  const { streamResponse } = await import("./ai-gateway.server");
  const stream = await streamResponse({
    model: OKI_VOICE_HELP_MODEL,
    instructions,
    input: question,
    max_output_tokens: OKI_VOICE_MAX_OUTPUT_TOKENS,
    // Без «размышлений»: для короткого ответа вслух они только задерживают первый токен.
    reasoning: { effort: "none" },
  });
  let full = "";
  for await (const ev of stream) {
    const delta = textFromStreamEvent(ev);
    if (!delta) continue;
    full += delta;
    await onDelta(delta, stripOkiNextMarkup(full));
  }
  return humanizeRussianText(stripOkiNextMarkup(full).replace(/\s+/g, " ").trim());
}

export async function generateVoiceHelpText(
  question: string,
  instructions: string,
  userId?: string | null,
): Promise<string> {
  const ai = await import("./ai-client.server");
  if (ai.useXai()) {
    const text = await ai.xaiChatText({
      userId,
      kind: "voice",
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: question },
      ],
      maxTokens: OKI_VOICE_MAX_OUTPUT_TOKENS,
    });
    return humanizeRussianText(stripOkiNextMarkup(text).replace(/\s+/g, " ").trim());
  }
  const { generateResponse } = await import("./ai-gateway.server");
  const res = await generateResponse({
    model: OKI_VOICE_HELP_MODEL,
    instructions,
    input: question,
    max_output_tokens: OKI_VOICE_MAX_OUTPUT_TOKENS,
  });
  const r = res as unknown as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
  };
  const text =
    r.output_text ??
    r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
    "";
  return humanizeRussianText(stripOkiNextMarkup(text).replace(/\s+/g, " ").trim());
}
