/**
 * Текст для карусели «с продолжением» (1.487). Модель пишет только текст: заголовок, тело (код или мысль), вывод.
 * Раскладку по слайдам делает carousel-flow.ts без модели. Без модели (нет подписки, сбой) - честная заготовка.
 */
import { sanitizeDashes } from "./hook-text";
import {
  FLOW_BODY_MAX,
  FLOW_PAGES_MAX,
  FLOW_PAGES_MIN,
  normalizeCode,
  normalizeFlow,
  type FlowMode,
  type FlowSpec,
  type FlowStyleId,
} from "./carousel-flow";

export type FlowAnswers = {
  mode: FlowMode;
  topic: string;
  /** Свой код или текст: если есть, модель не зовём и раскладываем его как есть. */
  own: string;
  notes: string;
  /** Всего слайдов вместе с обложкой и финалом. */
  slidesCount: number;
  style: FlowStyleId;
};

export type FlowText = {
  title: string;
  subtitle: string;
  body: string;
  lang: string;
  file: string;
  outro: string;
  cta: string;
  caption: string;
};

export const FLOW_TEXT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "subtitle", "body", "lang", "file", "outro", "cta", "caption"],
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    body: { type: "string" },
    lang: { type: "string" },
    file: { type: "string" },
    outro: { type: "string" },
    cta: { type: "string" },
    caption: { type: "string" },
  },
} as const;

/** Вызов модели: инструкции и вопрос -> строка JSON. В тестах подменяется. */
export type FlowModelCall = (p: { instructions: string; input: string }) => Promise<string>;

export function flowInstructions(a: FlowAnswers): string {
  const bodyPages = Math.max(FLOW_PAGES_MIN, a.slidesCount - 2);
  const common = [
    "Ты пишешь текст для карусели в Instagram на русском языке. Обращение на «ты». Пиши живо, как человек, а не как шаблон.",
    "Только короткое тире «-», никогда длинное. Не выдумывай цифры и исследования.",
    "title - заголовок обложки до 9 слов, цепляет и обещает пользу. subtitle - одна короткая фраза под ним.",
    "outro - вывод на последнем слайде, 1-2 коротких предложения. cta - кнопка, 1-2 слова, например «Сохрани».",
    "caption - подпись к посту: 2-3 абзаца и призыв сохранить или написать в комментариях.",
    "Ответ - только JSON по схеме.",
  ];
  if (a.mode === "code")
    return [
      ...common,
      "body - фрагмент кода на " +
        (bodyPages * 14 + 6) +
        "-" +
        (bodyPages * 17 + 6) +
        " строк, он будет разложен на " +
        bodyPages +
        " слайда подряд, и строки перетекают со слайда на слайд.",
      "Код рабочий и понятный, комментарии на русском, строки не длиннее 42 символов, отступ 2 пробела. Без markdown-ограждений.",
      "lang - язык кода коротко (js, ts, py, sql). file - имя файла латиницей, например plan.js.",
    ].join("\n");
  return [
    ...common,
    "body - одна длинная мысль на " +
      bodyPages * 55 +
      "-" +
      bodyPages * 75 +
      " слов, она перетекает со слайда на слайд, поэтому пиши связно, без списков и заголовков.",
    "2-4 абзаца. Выдели 2-4 ключевых слова или коротких фразы звёздочками: *так*.",
    "lang и file - пустые строки.",
  ].join("\n");
}

const clip = (s: unknown, max: number) =>
  sanitizeDashes(typeof s === "string" ? s : "")
    .trim()
    .slice(0, max);

export function normalizeFlowText(raw: unknown, mode: FlowMode): FlowText | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const rawBody = typeof r["body"] === "string" ? r["body"] : "";
  const body =
    mode === "code"
      ? normalizeCode(rawBody.replace(/^\u0060{3}[\w-]*\n?|\u0060{3}\s*$/g, "")).join("\n")
      : clip(rawBody, FLOW_BODY_MAX);
  const title = clip(r["title"], 140);
  if (!title || body.trim().length < 40) return null;
  return {
    title,
    subtitle: clip(r["subtitle"], 200),
    body: body.slice(0, FLOW_BODY_MAX),
    lang: clip(r["lang"], 12).toLowerCase(),
    file: clip(r["file"], 40),
    outro: clip(r["outro"], 220),
    cta: clip(r["cta"], 40),
    caption: clip(r["caption"], 2200),
  };
}

/** Заготовка без модели: тема подставляется, остальное человек правит сам. */
export function fallbackFlowText(a: FlowAnswers): FlowText {
  const topic = clip(a.topic, 80) || "твоя тема";
  if (a.mode === "code") {
    const body = [
      "// " + topic + ": контент на неделю",
      'const дни = ["пн", "ср", "пт"];',
      "",
      "// одна мысль - один пост",
      "function идея(день, номер) {",
      "  return {",
      "    день,",
      '    тема: "' + topic.slice(0, 24).replace(/"/g, "'") + '",',
      '    формат: номер % 2 ? "карусель" : "рилс",',
      "  };",
      "}",
      "",
      "// хук - первые 3 секунды",
      "function хук(идея) {",
      "  const боль = спроси(идея.тема);",
      '  return "Ты тоже " + боль + "?";',
      "}",
      "",
      "// собираем план",
      "const план = дни.map((день, i) => {",
      "  const и = идея(день, i);",
      "  return { ...и, хук: хук(и) };",
      "});",
      "",
      "// проверяем перед публикацией",
      "for (const пост of план) {",
      "  if (!пост.хук) continue;",
      "  проверь(пост, {",
      '    призыв: "сохрани",',
      '    длина: "до 7 слайдов",',
      "  });",
      "  опубликуй(пост);",
      "}",
      "",
      "// через неделю смотрим, что зашло",
      "const итог = статистика(план);",
      "console.log(итог.лучший);",
    ].join("\n");
    return {
      title: topic + ": план в коде",
      subtitle: "Листай - код продолжается на каждом слайде",
      body,
      lang: "js",
      file: "plan.js",
      outro: "Скопируй логику и подставь свои темы. Работает и без кода.",
      cta: "Сохрани",
      caption:
        topic +
        ": план контента на неделю в виде кода.\n\nЛистай и сохрани, чтобы вернуться. Что добавишь в свой план? Пиши в комментариях.",
    };
  }
  const body = [
    "Большинство думает, что про *" +
      topic +
      "* нужно рассказывать громко и сложно. Но люди сохраняют не умные слова, а ощущение, что их поняли.",
    "Начни с одной честной мысли. Не с пяти советов и не с громкого обещания, а с того, что ты сам однажды понял на своём опыте и о чём раньше никто не сказал тебе прямо.",
    "Потом покажи, *как это выглядит в жизни*: одна ситуация, один пример, одна деталь, в которой человек узнает себя. Тогда текст перестаёт быть контентом и становится разговором.",
    "И в конце не дави. Просто оставь *шаг*, который можно сделать сегодня, и дай человеку самому решить, когда его сделать.",
  ].join("\n\n");
  return {
    title: "Что на самом деле работает в теме «" + topic + "»",
    subtitle: "Длинная мысль - листай до конца",
    body,
    lang: "",
    file: "",
    outro: "Сохрани, чтобы вернуться к этой мысли, когда понадобится.",
    cta: "Сохрани",
    caption:
      "Одна мысль про «" +
      topic +
      "» в нескольких слайдах.\n\nСохрани и напиши в комментариях, что откликнулось.",
  };
}

/** Текст карусели: свой текст человека, ответ модели или заготовка. Модель зовётся только если передана. */
export async function buildFlowText(
  a: FlowAnswers,
  call?: FlowModelCall | null,
): Promise<{ text: FlowText; ai: boolean }> {
  const fb = fallbackFlowText(a);
  const own = a.own.trim();
  if (own) {
    const body = a.mode === "code" ? normalizeCode(own).join("\n") : clip(own, FLOW_BODY_MAX);
    const topic = clip(a.topic, 120);
    return {
      text: {
        ...fb,
        body,
        title:
          topic ||
          (a.mode === "code" ? "Код, который стоит сохранить" : "Мысль, которую стоит дочитать"),
      },
      ai: false,
    };
  }
  if (!call) return { text: fb, ai: false };
  const input = [
    "Тема: " + (clip(a.topic, 600) || "тема автора"),
    a.notes ? "Пожелания: " + clip(a.notes, 1000) : "",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const raw = await call({ instructions: flowInstructions(a), input });
    const text = normalizeFlowText(JSON.parse(raw), a.mode);
    return text ? { text, ai: true } : { text: fb, ai: false };
  } catch {
    return { text: fb, ai: false };
  }
}

/** Ответы + текст -> что хранится в карусели. */
export function flowSpecFrom(a: FlowAnswers, t: FlowText): FlowSpec {
  const pages = Math.min(FLOW_PAGES_MAX, Math.max(FLOW_PAGES_MIN, Math.round(a.slidesCount) - 2));
  return normalizeFlow({
    mode: a.mode,
    style: a.style,
    title: t.title,
    subtitle: t.subtitle,
    body: t.body,
    lang: t.lang,
    file: t.file,
    outro: t.outro,
    cta: t.cta,
    pages,
  })!;
}
