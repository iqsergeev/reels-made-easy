import { accountAnalysisPrompt, ACCOUNT_ANALYSIS_DATA_RULE } from "./production-text-source";
import type { ResponsesModels } from "@lovable.dev/ai-gateway";
import { liveStyleRules, styleVariant, type StyleVariant } from "./humanize-style";
import type { HookLang } from "./cabinet-content";
import { nicheForPrompt } from "./niche-profile";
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
import { unpackPromptBlock, type UnpackProfile } from "./unpack";
import { hasIllustrativeScenarioStart, ILLUSTRATIVE_SCENARIO_RULE } from "./scenario-example";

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
  /**
   * Прошёл онбординг-чат: не выдаём историю за реальный случай автора или клиента,
   * пишем явно условный пример без выдуманных результатов и цифр (правила «AI-контент-старта»).
   */
  honest?: boolean;
  /** Manual production preview: reject drafts without explicit hypothetical framing. */
  productionExample?: boolean;
  /** Полная распаковка: боли, язык аудитории, отличия, тон - история и подпись под человека. */
  unpack?: UnpackProfile | null;
  promptContext?: string;
  /** Хуки, которые у человека уже были: сюжеты не повторяем. */
  history?: string[];
};

export type ScenarioItem = { hook: string; caption: string };

/** Параметры одного вызова генерации истории. По умолчанию - как в Студии. */
export type ScenarioGenerateOptions = {
  model?: ResponsesModels;
  /** Сколько попыток, если формула не сошлась. По умолчанию 2. */
  attempts?: number;
  /** Повторы в шлюзе AI. 0 - не тратить бюджет автопилота на ретраи. */
  maxRetries?: number;
  signal?: AbortSignal;
};

/** Пример формулы из разбора охватных Reels (другое направление - чтобы модель не копировала сюжет). */
const EXAMPLE_HOOK =
  "Курьер привёз в Москва-Сити пиццу за 2 300 рублей. Клиент перевёл ему 230 ТЫСЯЧ и написал: «Не возвращай» (а утром позвонила его ЖЕНА и потребовала вернуть всё до рубля):";

/** Правила «честного» режима: условный пример вместо выдуманного случая. */
const HONEST_RULES_RU = [
  "Это явно условный пример, а не реальный случай автора или его клиента: hook начинается со слов «Представь:» или «Допустим,».",
  "Не придумывай опыт автора, результаты клиентов, отзывы и кейсы. Цифры бери только из того, что рассказал автор; если их нет - пиши без точных сумм или явно условно («например, пара сотен тысяч»).",
  "В 5️⃣ вместо «результата клиента» - вывод и полезный шаг для зрителя.",
].join("\n");

function instructions(lang: HookLang, personal = false, honest = false): string {
  const language = lang === "en" ? "English" : "Russian";
  if (honest) {
    return [
      `You write "scenario" Instagram Reels for a small creator. Language: ${language}.`,
      "Each reel is ONE clearly hypothetical example from the creator's field (start the hook with 'Представь:' / 'Допустим,' or 'Imagine:'), with a situation, a twist and a practical takeaway for the viewer.",
      "Never present it as a real case of the author or a real client. Never invent the author's experience, client results, testimonials or exact amounts; use numbers only if the author gave them, otherwise stay general or mark them as an example.",
      "Never use real people, celebrities, known brands, real company names.",
      "Never promise a sequel or continuation. Never ask to comment a code word. No links.",
      "Never use an em dash or en dash (U+2013, U+2014); use a hyphen-minus '-' only.",
      "No emoji in the hook.",
      liveStyleRules(lang),
    ].join(" ");
  }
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
    liveStyleRules(lang),
  ].join(" ");
}

export function scenarioPrompt(brief: ScenarioBrief, archetype: string, avoid: string[], variant?: StyleVariant): string {
  return prompt(brief, archetype, avoid, variant);
}

function prompt(brief: ScenarioBrief, archetype: string, avoid: string[], variant?: StyleVariant): string {
  const { label, personal } = nicheForPrompt(brief.niche, brief.nicheSubtype, brief);
  const ru = brief.lang !== "en";
  const honest = Boolean(brief.honest || brief.productionExample);
  const address = brief.tone === "vy" ? "на «вы»" : "на «ты»";
  const handle = (brief.handle ?? "").replace(/^@+/, "").trim();
  const mark = variant?.emoji ?? "❤️";
  const subscribe = handle
    ? `«${mark} Подпишись @${handle}, здесь …» (одна строка: о чём аккаунт, по теме автора)`
    : `«${mark} Подпишись, здесь …» (одна строка: о чём аккаунт, по теме автора; без @)`;
  const context = [
    `Направление автора: ${label}.`,
    personal
      ? honest
        ? "Это личный блог: условная повседневная ситуация, не история из жизни автора; без клиентов, договоров и продаж."
        : "Это личный блог: история из жизни автора, без клиентов, договоров, консультаций и продаж."
      : "",
    brief.about && `Автор о себе: ${brief.about}.`,
    brief.product && `Что продаёт автор: ${brief.product}.`,
    brief.audience && `Кому это нужно: ${brief.audience}.`,
    brief.notes.length ? `Наблюдения по профилю: ${brief.notes.join("; ")}.` : "",
    `Обращение к зрителю в подписи: ${address}.`,
    `Герой истории: ${archetype}.`,
    unpackPromptBlock(brief.unpack, brief.lang),
    accountAnalysisPrompt(brief.promptContext),
    brief.unpack
      ? "Ситуация истории - про одну конкретную боль, желание или сомнение из памяти; в подписи говори словами аудитории и покажи, чем автор отличается от других."
      : "",
    honest ? HONEST_RULES_RU : "",
    brief.productionExample ? ILLUSTRATIVE_SCENARIO_RULE : "",
    [...avoid, ...(brief.history ?? []).slice(0, 20)].length
      ? `Не повторяй сюжеты и хуки: ${[...avoid, ...(brief.history ?? []).slice(0, 20)].join(" | ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  const rules = ru
    ? [
        "Напиши одну историю: поле hook и поле caption.",
        honest
          ? `hook - текст на видео, ${SCENARIO_HOOK_TARGET_MIN}-${SCENARIO_HOOK_TARGET_MAX} знаков, одна сплошная строка. Формула: «Представь:» или «Допустим,» [персонаж] [типичная ситуация по теме автора]. [деталь-контраст] ([поворот без ответа: «а потом выяснилось почему», «но с одним условием»]):`
          : `hook - текст на видео, ${SCENARIO_HOOK_TARGET_MIN}-${SCENARIO_HOOK_TARGET_MAX} знаков, одна сплошная строка. Формула: [персонаж] [сделал/получил что-то необычное, связанное с деньгами или результатом по теме автора] [точная сумма или цифра]. [деталь-контраст] ([поворот без ответа: «а потом узнала почему», «но с одним условием», «его ответ обсуждают до сих пор»]):`,
        "В hook 1-3 ключевых слова КАПСОМ (сумма, СЧЁТ, ОТКАЗАЛСЯ и т.п.), поворот обязательно в круглых скобках, hook заканчивается ровно на «):».",
        honest ? "" : `Пример формулы (другая тема, сюжет не копируй): ${EXAMPLE_HOOK}`,
        `caption - подпись к посту, около ${SCENARIO_CAPTION_TARGET} знаков (не больше 2100). Структура по абзацам через пустую строку:`,
        honest
          ? "1) лид в 2-3 предложения: та же условная ситуация, с живой деталью. Начни подпись с «Представь:» или «Допустим,»; не выдавай её за историю автора;"
          : "1) драматичный лид в 2-3 предложения: та же история, но сильнее, с деталью и цифрой;",
        honest
          ? "2) пять абзацев «1️⃣ …», «2️⃣ …», «3️⃣ …», «4️⃣ …», «5️⃣ …» - развитие примера, короткие диалоги в «ёлочках», в 5️⃣ вывод и полезный шаг для зрителя;"
          : "2) пять абзацев «1️⃣ …», «2️⃣ …», «3️⃣ …», «4️⃣ …», «5️⃣ …» - развитие истории с цифрами, сроками, короткими диалогами в «ёлочках», в 5️⃣ развязка и результат;",
        "3) абзац «Кто прав: X или Y?» - две стороны спора, одним-двумя предложениями каждая;",
        "4) абзац «Напиши …. Перешли тому, кто …. Сохрани, …» - три коротких призыва по теме истории;",
        `5) строка ${subscribe};`,
        "6) последняя строка - 2-4 хэштега по теме автора.",
        "Без обещаний продолжения, без кодового слова, без реальных имён брендов и компаний.",
        honest
          ? "Не выдавай пример за реальный случай и не добавляй оговорок вроде «имена изменены»."
          : "Не пиши, что история вымышленная или придуманная, и не добавляй оговорок вроде «имена изменены» или «все совпадения случайны»: просто рассказывай историю.",
      ]
        .filter(Boolean)
        .join("\n")
    : [
        "Write one story: fields hook and caption.",
        honest
          ? `hook - on-screen text, ${SCENARIO_HOOK_TARGET_MIN}-${SCENARIO_HOOK_TARGET_MAX} characters, one line: "Imagine:" [character] [typical situation in the author's field]. [contrast detail] ([unresolved twist]):`
          : `hook - on-screen text, ${SCENARIO_HOOK_TARGET_MIN}-${SCENARIO_HOOK_TARGET_MAX} characters, one line: [character] [did/got something unusual about money or results] [exact number]. [contrast detail] ([unresolved twist]):`,
        "1-3 key words in CAPS, the twist in parentheses, the hook ends exactly with \"):\".",
        honest
          ? `caption - about ${SCENARIO_CAPTION_TARGET} characters (max 2100). Start with "Imagine:" or "Suppose,"; keep the same illustrative situation. Paragraphs 1️⃣-5️⃣, with a practical next step in 5️⃣. Do not invent exact amounts, personal experiences, or results. ${handle ? `"${mark} Follow @${handle} for ..."` : `"${mark} Follow for ..." (no @)`}; last line 2-4 hashtags.`
          : `caption - about ${SCENARIO_CAPTION_TARGET} characters (max 2100): dramatic lead; paragraphs 1️⃣-5️⃣ with numbers and short quotes, 5️⃣ is the resolution; "Who is right: X or Y?"; "Comment ... Share with someone who ... Save ..."; ${handle ? `"${mark} Follow @${handle} for ..."` : `"${mark} Follow for ..." (no @)`}; last line 2-4 hashtags. Never say the story is fictional or made up and add no disclaimers.`,
      ].join("\n");
  return `${context}\n\n${rules}${variant ? `\n${variant.line}` : ""}\nReturn JSON.`;
}

async function askOne(brief: ScenarioBrief, archetype: string, avoid: string[], options?: ScenarioGenerateOptions): Promise<ScenarioItem> {
  const { generateResponse } = await import("./ai-gateway.server");
  const res = await generateResponse({
    model: options?.model ?? "openai/gpt-6-astra",
    instructions: [
      instructions(brief.lang, nicheForPrompt(brief.niche, brief.nicheSubtype, brief).personal, Boolean(brief.honest || brief.productionExample)),
      brief.productionExample ? ILLUSTRATIVE_SCENARIO_RULE : "",
      brief.promptContext ? ACCOUNT_ANALYSIS_DATA_RULE : "",
    ].filter(Boolean).join(" "),
    input: prompt(brief, archetype, avoid, styleVariant(brief.lang)),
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
    ...(options?.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
    ...(options?.signal ? { signal: options.signal } : {}),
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
export async function generateScenarioItem(
  brief: ScenarioBrief,
  index: number,
  avoid: string[] = [],
  offset = 0,
  options?: ScenarioGenerateOptions,
): Promise<ScenarioItem> {
  const archetype = nicheForPrompt(brief.niche, brief.nicheSubtype, brief).personal
    ? scenarioPersonalArchetype(index, brief.lang, offset)
    : scenarioArchetype(index, brief.lang, offset);
  const attempts = Math.max(1, options?.attempts ?? 2);
  let last: ScenarioItem | null = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const item = await askOne(brief, archetype, avoid, options);
      const usable = isScenarioHookUsable(item.hook) && isScenarioCaptionUsable(item.caption);
      if (brief.productionExample) {
        if (usable && hasIllustrativeScenarioStart(item.hook, brief.lang) &&
            hasIllustrativeScenarioStart(item.caption, brief.lang)) return item;
        continue;
      }
      last = item;
      if (usable) return item;
    } catch (e) {
      if (options?.signal?.aborted) {
        if (last && last.hook && last.caption) return last;
        throw e;
      }
      if (attempt === attempts - 1 && !last) throw e;
    }
  }
  if (last && last.hook && last.caption) return last;
  throw new Error("Scenario generation failed");
}

/** Истории для партии: по одной на подложку, параллельно, разные герои. */
export async function generateScenarioItems(
  brief: ScenarioBrief,
  count: number,
  offset = Math.floor(Math.random() * 10),
  options?: ScenarioGenerateOptions,
): Promise<ScenarioItem[]> {
  return Promise.all(Array.from({ length: count }, (_, i) => generateScenarioItem(brief, i, [], offset, options)));
}
