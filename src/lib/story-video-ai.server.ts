/** Бриф и сценарий сюжетного ролика. Контекст профиля сюда не подмешивается. */
import {
  cleanStoryText,
  ensureStoryCta,
  estimateSceneDurations,
  normalizeStoryBrief,
  storyCtaKeyword,
  storySceneCount,
  storyScript,
  storySpeechBudget,
  type StoryBrief,
  type StoryScene,
} from "./story-video";

async function askJson(
  userId: string,
  name: string,
  instructions: string,
  input: string,
  properties: Record<string, unknown>,
  images?: string[],
) {
  const { callAiModelText } = await import("./ai-model-call.server");
  const { SMART_FAST } = await import("./ai-models");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await callAiModelText({
        call: SMART_FAST,
        instructions,
        input,
        ...(images?.length ? { images } : {}),
        json: {
          name,
          schema: {
            type: "object",
            additionalProperties: false,
            properties,
            required: Object.keys(properties),
          },
        },
        maxOutputTokens: 3500,
        timeoutMs: name === "script" ? 40_000 : 25_000,
        signal: AbortSignal.timeout(name === "script" ? 40_000 : 25_000),
        userId,
        kind: "story-video-" + name,
        preferOpenAi: attempt === 0,
        requirePaid: false,
      });
      return JSON.parse(text) as Record<string, unknown>;
    } catch (e) {
      console.warn(
        "[story-video] ai attempt failed",
        name,
        e instanceof Error ? e.message.slice(0, 160) : "error",
      );
    }
  }
  return null;
}

const S = { type: "string" };

export async function parseStoryBrief(
  userId: string,
  text: string,
  prev?: StoryBrief | null,
): Promise<StoryBrief | null> {
  const res = await askJson(
    userId,
    "brief",
    [
      "Разбери запрос пользователя на сюжетный вертикальный ролик в бриф.",
      "Используй только то, что сказано в запросе. Ничего не выдумывай и не добавляй другую нишу.",
      "niche - сфера бизнеса; product - продукт и факты; audience - аудитория; pain - боль аудитории; topic - тема ролика; goal - цель ролика; cta - призыв к действию в конце; style - стиль подачи.",
      "Если поля нет в запросе и его нельзя прямо вывести из сказанного, оставь пустую строку.",
      "goal - цель бизнеса или автора (заявки, подписки, узнаваемость), а не создание ролика. style - тон подачи, а не технические требования к монтажу.",
      "duration - длительность в секундах числом (30, 40, 60 или 90). Если указан диапазон, бери верхнюю границу. Если не указана - 40.",
      "Пиши по-русски, только короткий дефис.",
    ].join("\n"),
    (prev ? "Уже известный бриф: " + JSON.stringify(prev) + "\nДополнение: " : "Запрос: ") + text,
    {
      niche: S,
      product: S,
      audience: S,
      pain: S,
      topic: S,
      goal: S,
      duration: { type: "number" },
      cta: S,
      style: S,
    },
  );
  return res ? normalizeStoryBrief(res) : null;
}

type StoryScript = { hook: string; caption: string; theme: string; scenes: StoryScene[] };

export async function writeStoryScript(
  userId: string,
  brief: StoryBrief,
  ownScenes?: string[],
): Promise<StoryScript | null> {
  const budget = storySpeechBudget(brief.duration);
  const off = (s: StoryScript) => Math.abs(storyScript(s.scenes).length - budget) / budget;
  let ask = Math.round(budget * (brief.duration >= 60 ? 1.05 : 0.9));
  let best: StoryScript | null = null;
  for (let i = 0; i < 3; i++) {
    const next = await writeStoryScriptOnce(userId, brief, ownScenes, ask);
    if (!next) break;
    if (!best || off(next) < off(best)) best = next;
    if (off(best) <= 0.12) break;
    const len = Math.max(1, storyScript(next.scenes).length);
    ask = Math.round(Math.min(budget * 2, Math.max(budget * 0.5, (ask * budget) / len)));
  }
  return best;
}

async function writeStoryScriptOnce(
  userId: string,
  brief: StoryBrief,
  ownScenes: string[] | undefined,
  budget: number,
): Promise<StoryScript | null> {
  const count = storySceneCount(brief.duration);
  const key = storyCtaKeyword(brief.cta);
  const res = await askJson(
    userId,
    "script",
    [
      "Напиши сценарий закадровой озвучки для вертикального сюжетного ролика на русском языке.",
      "Опирайся только на бриф. Не выдумывай цены, скидки, адреса, цифры, отзывы и события, которых нет в брифе. Не добавляй другую нишу.",
      "hook - крупный заголовок на экране с первого кадра, до 6 слов.",
      `scenes - ровно ${count} сцен. voice каждой сцены - ${budget / count > 85 ? "2-3 предложения" : "1-2 предложения"} живой разговорной речи. Вместе сцены читаются как один связный рассказ.`,
      `Общий объём всей озвучки - около ${budget} знаков, не больше ${Math.round(budget * 1.05)} и не меньше ${Math.round(budget * 0.9)}. В каждой сцене около ${Math.round(budget / count)} знаков (${Math.round(budget / count / 6.5)} слов).`,
      "Первая сцена цепляет, середина раскрывает тему полезно и конкретно, последняя сцена - конкретный призыв из брифа" +
        (key
          ? `, в ней обязательно звучит действие со словом «${key}» в кавычках, например: напиши «${key}»`
          : "") +
        ".",
      "plate - короткая плашка на экране до 4 слов или пустая строка. В последней сцене plate - короткий призыв" +
        (key ? ` «${key.toUpperCase()}»` : "") +
        ".",
      "query - 1-2 простых английских существительных для поиска фото к сцене (например bouquet, florist, coffee, office). Каждый запрос - конкретный предмет или место из ниши брифа, без абстракций. Запросы сцен должны различаться.",
      "theme - одно простое английское существительное, главное для ниши (например flowers, coffee, car).",
      "Числа пиши словами. Без эмодзи, хештегов и скобок. Только короткий дефис.",
      "caption - готовое описание к публикации для зрителей до 500 знаков, без слов «в ролике». Обращайся на «ты».",
      ownScenes?.length
        ? "Есть исходники пользователя. Строй сцены так, чтобы они подходили к этим кадрам: " +
          ownScenes.join("; ")
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    JSON.stringify(brief),
    {
      hook: S,
      caption: S,
      theme: S,
      scenes: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: { voice: S, plate: S, query: S },
          required: ["voice", "plate", "query"],
        },
      },
    },
  );
  if (!res || !Array.isArray(res["scenes"])) return null;
  let scenes: StoryScene[] = (res["scenes"] as Record<string, unknown>[])
    .slice(0, 12)
    .map((s, i) => ({
      id: "s" + (i + 1),
      voice: cleanStoryText(s["voice"], 400),
      plate: cleanStoryText(s["plate"], 40),
      query: String(s["query"] ?? "")
        .replace(/[^a-zA-Z ]/g, " ")
        .trim()
        .slice(0, 40),
      assetId: "",
      crop: "center" as const,
      duration: 0,
    }))
    .filter((s) => s.voice);
  if (scenes.length < 6) return null;
  scenes = ensureStoryCta(scenes, brief.cta);
  const last = scenes[scenes.length - 1]!;
  if (!last.plate) last.plate = (key || brief.cta).slice(0, 40);
  return {
    hook: cleanStoryText(res["hook"], 80),
    caption: cleanStoryText(res["caption"], 800),
    theme: String(res["theme"] ?? "")
      .replace(/[^a-zA-Z ]/g, " ")
      .trim()
      .slice(0, 30),
    scenes: estimateSceneDurations(scenes, brief.duration),
  };
}

/** Выбирает из кандидатов подходящие кадры по контактному листу. */
export async function pickStockFrames(
  userId: string,
  sheet: string,
  count: number,
  scenes: readonly StoryScene[],
  brief: StoryBrief,
): Promise<number[] | null> {
  const res = await askJson(
    userId,
    "frames",
    `На картинке сетка пронумерованных кадров от 0 до ${count - 1}. Для каждой сцены выбери номер самого подходящего кадра. Старайся не повторять кадры. Выбирай только кадры, где виден предмет ниши. Не выбирай тёмные, размытые, игрушки, посторонние предметы и кадры не по теме. Верни массив picks той же длины, что и список сцен.`,
    `Тема: ${brief.niche}. ${brief.topic}\n` + scenes.map((s, i) => `${i}: ${s.voice}`).join("\n"),
    { picks: { type: "array", items: { type: "integer" } } },
    [sheet],
  );
  const picks = res?.["picks"];
  return Array.isArray(picks) && picks.length === scenes.length ? picks.map(Number) : null;
}

export async function describeOwnFrames(userId: string, images: string[]): Promise<string[]> {
  if (!images.length) return [];
  const res = await askJson(
    userId,
    "describe",
    "Коротко по-русски опиши, что видно на каждом изображении, по одному предложению на изображение в том же порядке.",
    "Изображений: " + images.length,
    {
      items: { type: "array", items: S },
    },
    images,
  );
  return Array.isArray(res?.["items"])
    ? (res["items"] as unknown[]).map((x) => cleanStoryText(x, 160))
    : [];
}
