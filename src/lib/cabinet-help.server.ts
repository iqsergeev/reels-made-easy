import { moscowDateKey, shiftMoscowDateKey } from "./calendar-slots";
import { sanitizeDashes } from "./hook-text";
import { appGuideRu, type HelpAnswer, type HelpCardItem, type HelpContext, type HelpIntent } from "./cabinet-help";

const MODEL = "openai/gpt-6-astra";

async function askJson(instructions: string, input: string): Promise<{ intent: HelpIntent; day: string | null; period: "today" | "tomorrow" | "week" | null; answer: string | null }> {
  const { generateResponse } = await import("@lovable.dev/ai-gateway");
  const res = await generateResponse({
    model: MODEL,
    instructions,
    input,
    text: {
      format: {
        type: "json_schema",
        name: "cabinet_help",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            intent: { type: "string", enum: ["help", "hooks", "schedule", "published", "library"] },
            day: { type: ["string", "null"] },
            period: { type: ["string", "null"], enum: ["today", "tomorrow", "week", null] },
            answer: { type: ["string", "null"] },
          },
          required: ["intent", "day", "period", "answer"],
        },
      },
    },
  });
  const r = res as unknown as { output_text?: string; output?: Array<{ content?: Array<{ type: string; text?: string }> }> };
  const text = r.output_text ?? r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ?? "";
  const parsed = JSON.parse(text) as { intent?: HelpIntent; day?: string | null; period?: "today" | "tomorrow" | "week" | null; answer?: string | null };
  return {
    intent: parsed.intent === "hooks" || parsed.intent === "schedule" || parsed.intent === "published" || parsed.intent === "library" ? parsed.intent : "help",
    day: typeof parsed.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.day) ? parsed.day : null,
    period: parsed.period === "today" || parsed.period === "tomorrow" || parsed.period === "week" ? parsed.period : null,
    answer: typeof parsed.answer === "string" && parsed.answer.trim() ? sanitizeDashes(parsed.answer.trim()) : null,
  };
}

export async function classifyHelp(question: string, ctx: HelpContext, accountState?: string | null): Promise<{ intent: HelpIntent; day: string | null; period: "today" | "tomorrow" | "week" | null; answer: string | null }> {
  const today = moscowDateKey(new Date());
  const instructions = [
    appGuideRu(),
    `Сегодня по Москве: ${today}. Завтра: ${shiftMoscowDateKey(today, 1)}.`,
    `Человек пишет из раздела «${ctx.section}». Контекст раздела: ${JSON.stringify(ctx)}.`,
    ...(accountState ? [`Состояние аккаунта сейчас: ${accountState}. Опирайся на него, когда советуешь, что делать дальше, но не перечисляй эти цифры без запроса.`] : []),
    "Классифицируй вопрос. intent=schedule - какие ролики запланированы на день или период; published - что уже вышло; library - сколько роликов в библиотеке или архиве; hooks - просит новые хуки; help - как пользоваться кабинетом или другой вопрос без запроса списка роликов.",
    "Если intent=help, напиши короткий ответ в поле answer (на «ты», короткое тире). Если направляешь в раздел меню, вставь ссылку [Название](cabinet:id) только когда это уместно по запросу, без перечня всех разделов. Если нужны данные из базы (список роликов), answer оставь null - список подставит сервер, не выдумывай ролики.",
  ].join("\n");
  return askJson(instructions, question);
}

export function resolveDay(period: "today" | "tomorrow" | "week" | null, day: string | null, now = new Date()): { from: string; to: string; label: string; calendarDay: string } {
  const today = moscowDateKey(now);
  if (day) return { from: day, to: day, label: day, calendarDay: day };
  if (period === "today") return { from: today, to: today, label: "сегодня", calendarDay: today };
  if (period === "week") return { from: today, to: shiftMoscowDateKey(today, 6), label: "на этой неделе", calendarDay: today };
  const tomorrow = shiftMoscowDateKey(today, 1);
  // По умолчанию для schedule без даты - завтра, как в типичном вопросе «что выйдет завтра».
  return { from: tomorrow, to: tomorrow, label: "завтра", calendarDay: tomorrow };
}

export function buildScheduleAnswer(items: HelpCardItem[], label: string, calendarDay: string): HelpAnswer {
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
  const summary = n === 0 ? "Недавно опубликованных роликов пока нет." : `Недавно вышли ${n} ${reelWord(n)}.`;
  return { kind: "cards", summary, items: shown, more: Math.max(0, n - shown.length), calendarDay: null };
}

function reelWord(n: number): string {
  const m = Math.abs(n) % 100;
  const d = m % 10;
  if (m > 10 && m < 20) return "роликов";
  if (d === 1) return "ролик";
  if (d >= 2 && d <= 4) return "ролика";
  return "роликов";
}

