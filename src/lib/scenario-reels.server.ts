import { nichePrompt, type HookLang } from "./cabinet-content";
import {
  SCENARIO_CAPTION_TARGET,
  SCENARIO_HOOK_TARGET_MAX,
  SCENARIO_HOOK_TARGET_MIN,
  finalizeScenarioCaption,
  finalizeScenarioHook,
  isScenarioCaptionUsable,
  isScenarioHookUsable,
  scenarioArchetype,
  scenarioPersonalArchetype,
} from "./scenario-reels";

export type ScenarioBrief = {
  niche: string | null;
  /** Подтип направления: id (realtor, personal…) или свой текст. */
  nicheSubtype?: string | null;
  product: string;
  audience: string;
  tone: "ty" | "vy";
  notes: string[];
  about?: string;
  lang: HookLang;
  /** Ник Instagram для «❤️ Подпишись @…», если подключён. */
  handle?: string | null;
};

export type ScenarioItem = { hook: string; caption: string };

/** Пример формулы из разбора охватных Reels (другое направление - чтобы модель не копировала сюжет). */
const EXAMPLE_HOOK =
  "Курьер привёз в Москва-Сити пиццу за 2 300 рублей. Клиент перевёл ему 230 ТЫСЯЧ и написал: «Не возвращай» (а утром позвонила его ЖЕНА и потребовала вернуть всё до рубля):";

function instructions(lang: HookLang, personal = false): string {
  const language = lang === "en" ? "English" : "Russian";
  return [
    `You write "scenario" Instagram Reels for a small creator. Language: ${language}.`,
    personal
      ? "This is a personal blog. Each reel is ONE plausible story from the author's own everyday life (family, friends, travel, home, work, money, choices): a character, a situation with a concrete detail or number, a twist, and a takeaway. Never turn it into a story about clients, consultations, contracts, deals or selling a service."
      : "Each reel is ONE invented but plausible story about a fictional client or person from the creator's field: a character, a situation with concrete numbers (money, days, percent), a twist, and a result.",
    "Never use real people, celebrities, known brands, real company names, or anything that identifies a real person or company. Use only first names (or none).",
    "Tell the story as a plain first-hand story. Never say or hint that it is invented, fictional, made up, a composite, or 'based on real events'; no disclaimers like 'Это вымышленная история', 'имена изменены', 'все совпадения случайны'.",
    "Never promise a sequel or continuation (no 'скоро продолжение', 'part 2', 'продолжение следует').",
    "Never ask to comment a code word. No links.",
    "Never use an em dash or en dash (U+2013, U+2014); use a hyphen-minus '-' only.",
    "No emoji in the hook.",
  ].join(" ");
}

function prompt(brief: ScenarioBrief, archetype: string, avoid: string[]): string {
  const { label, personal } = nichePrompt(brief.niche, brief.nicheSubtype);
  const ru = brief.lang !== "en";
  const address = brief.tone === "vy" ? "на «вы»" : "на «ты»";
  const handle = (brief.handle ?? "").replace(/^@+/, "").trim();
  const subscribe = handle
    ? `«❤️ Подпишись @${handle}, здесь …» (одна строка: о чём аккаунт, по теме автора)`
    : "«❤️ Подпишись, здесь …» (одна строка: о чём аккаунт, по теме автора; без @)";
  const context = [
    `Направление автора: ${label}.`,
    personal ? "Это личный блог: история из жизни автора, без клиентов, договоров, консультаций и продаж." : "",
    brief.about && `Автор о себе: ${brief.about}.`,
    brief.product && `Что продаёт автор: ${brief.product}.`,
    brief.audience && `Кому это нужно: ${brief.audience}.`,
    brief.notes.length ? `Наблюдения по профилю: ${brief.notes.join("; ")}.` : "",
    `Обращение к зрителю в подписи: ${address}.`,
    `Герой истории: ${archetype}.`,
    avoid.length ? `Не повторяй сюжеты: ${avoid.join(" | ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const rules = ru
    ? [
        "Напиши одну историю: поле hook и поле caption.",
        `hook - текст на видео, ${SCENARIO_HOOK_TARGET_MIN}-${SCENARIO_HOOK_TARGET_MAX} знаков, одна сплошная строка. Формула: [персонаж] [сделал/получил что-то необычное, связанное с деньгами или результатом по теме автора] [точная сумма или цифра]. [деталь-контраст] ([поворот без ответа: «а потом узнала почему», «но с одним условием», «его ответ обсуждают до сих пор»]):`,
        "В hook 1-3 ключевых слова КАПСОМ (сумма, СЧЁТ, ОТКАЗАЛСЯ и т.п.), поворот обязательно в круглых скобках, hook заканчивается ровно на «):».",
        `Пример формулы (другая тема, сюжет не копируй): ${EXAMPLE_HOOK}`,
        `caption - подпись к посту, около ${SCENARIO_CAPTION_TARGET} знаков (не больше 2100). Структура по абзацам через пустую строку:`,
        "1) драматичный лид в 2-3 предложения: та же история, но сильнее, с деталью и цифрой;",
        "2) пять абзацев «1️⃣ …», «2️⃣ …», «3️⃣ …», «4️⃣ …», «5️⃣ …» - развитие истории с цифрами, сроками, короткими диалогами в «ёлочках», в 5️⃣ развязка и результат;",
        "3) абзац «Кто прав: X или Y?» - две стороны спора, одним-двумя предложениями каждая;",
        "4) абзац «Напиши …. Перешли тому, кто …. Сохрани, …» - три коротких призыва по теме истории;",
        `5) строка ${subscribe};`,
        "6) последняя строка - 2-4 хэштега по теме автора.",
        "Без обещаний продолжения, без кодового слова, без реальных имён брендов и компаний.",
        "Не пиши, что история вымышленная или придуманная, и не добавляй оговорок вроде «имена изменены» или «все совпадения случайны»: просто рассказывай историю.",
      ].join("\n")
    : [
        "Write one story: fields hook and caption.",
        `hook - on-screen text, ${SCENARIO_HOOK_TARGET_MIN}-${SCENARIO_HOOK_TARGET_MAX} characters, one line: [character] [did/got something unusual about money or results] [exact number]. [contrast detail] ([unresolved twist]):`,
        "1-3 key words in CAPS, the twist in parentheses, the hook ends exactly with \"):\".",
        `caption - about ${SCENARIO_CAPTION_TARGET} characters (max 2100): dramatic lead; paragraphs 1️⃣-5️⃣ with numbers and short quotes, 5️⃣ is the resolution; "Who is right: X or Y?"; "Comment ... Share with someone who ... Save ..."; ${handle ? `"❤️ Follow @${handle} for ..."` : '"❤️ Follow for ..." (no @)'}; last line 2-4 hashtags. Never say the story is fictional or made up and add no disclaimers.`,
      ].join("\n");
  return `${context}\n\n${rules}\nReturn JSON.`;
}

async function askOne(brief: ScenarioBrief, archetype: string, avoid: string[]): Promise<ScenarioItem> {
  const { generateResponse } = await import("@lovable.dev/ai-gateway");
  const res = await generateResponse({
    model: "openai/gpt-6-astra",
    instructions: instructions(brief.lang, nichePrompt(brief.niche, brief.nicheSubtype).personal),
    input: prompt(brief, archetype, avoid),
    text: {
      format: {
        type: "json_schema",
        name: "scenario_reel",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["hook", "caption"],
          properties: { hook: { type: "string" }, caption: { type: "string" } },
        },
      },
    },
  });
  const r = res as unknown as { output_text?: string; output?: Array<{ content?: Array<{ type: string; text?: string }> }> };
  const text = r.output_text ?? r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ?? "";
  const parsed = JSON.parse(text) as { hook?: unknown; caption?: unknown };
  return {
    hook: finalizeScenarioHook(parsed.hook),
    caption: finalizeScenarioCaption(parsed.caption, { handle: brief.handle ?? null, lang: brief.lang }),
  };
}

/** Одна история с повтором, если модель не попала в формулу. Бросает ошибку при сбое. */
export async function generateScenarioItem(brief: ScenarioBrief, index: number, avoid: string[] = [], offset = 0): Promise<ScenarioItem> {
  const archetype = nichePrompt(brief.niche, brief.nicheSubtype).personal
    ? scenarioPersonalArchetype(index, brief.lang, offset)
    : scenarioArchetype(index, brief.lang, offset);
  let last: ScenarioItem | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const item = await askOne(brief, archetype, avoid);
      last = item;
      if (isScenarioHookUsable(item.hook) && isScenarioCaptionUsable(item.caption)) return item;
    } catch (e) {
      if (attempt === 1 && !last) throw e;
    }
  }
  if (last && last.hook && last.caption) return last;
  throw new Error("Scenario generation failed");
}

/** Истории для партии: по одной на подложку, параллельно, разные герои. */
export async function generateScenarioItems(brief: ScenarioBrief, count: number, offset = Math.floor(Math.random() * 10)): Promise<ScenarioItem[]> {
  return Promise.all(Array.from({ length: count }, (_, i) => generateScenarioItem(brief, i, [], offset)));
}
