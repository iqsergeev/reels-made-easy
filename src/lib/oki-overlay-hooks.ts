/**
 * Библиотека механик успешных хуков и контроль качества заголовков для «Видео с подложкой» в OKI.
 * Чистый модуль (без сети и React):
 * - использует существующие залетевшие механики xReels (NICHE_HOOKS, MEME_LINES + проверенные формулы удержания);
 * - жёстко отсекает шаблонные пустые клише («Главная деталь в этом видео…», «Короткий разбор…», «Один простой шаг…»);
 * - разделяет основной заголовок и короткий дополнительный текст;
 * - следит за коротким тире (-) и отсутствием выдуманных фактов.
 */
import { MEME_LINES, NICHE_HOOKS } from "./cabinet-content";
import { sanitizeDashes } from "./hook-text";

export type OverlayHookMechanicId =
  | "expectation-reality"
  | "relatable-when"
  | "sharp-contrast"
  | "curiosity-twist"
  | "honest-confession"
  | "ironic-punch"
  | "anti-myth";

export type OverlayHookMechanic = {
  id: OverlayHookMechanicId;
  nameRu: string;
  nameEn: string;
  formulaRu: string;
  formulaEn: string;
  examplesRu: readonly string[];
  examplesEn: readonly string[];
  moods: readonly ("humor" | "lifestyle" | "expert" | "personal" | "general")[];
};

/**
 * Проверенные механики на базе библиотеки успешных хуков xReels (NICHE_HOOKS, MEME_LINES)
 * и реальных форматов удержания в Reels/Shorts.
 */
export const SUCCESSFUL_HOOK_MECHANICS: readonly OverlayHookMechanic[] = [
  {
    id: "expectation-reality",
    nameRu: "Ожидание / реальность",
    nameEn: "Expectation vs reality",
    formulaRu: "Короткий план в первой фразе - резкий поворот к реальности во второй",
    formulaEn: "Short plan in the first phrase - sharp turn to reality in the second",
    examplesRu: [
      "Планы на этот день были одни. Реальность - вот она",
      "Думал, всё пройдёт спокойно. Пошло не по плану",
      "Ожидал обычную историю, а вышло вот так",
    ],
    examplesEn: [
      "The plan was one thing. Reality had other ideas",
      "Thought this would stay calm. It did not",
      "Expected a normal day - got this instead",
    ],
    moods: ["humor", "lifestyle", "personal", "general"],
  },
  {
    id: "relatable-when",
    nameRu: "Узнаваемая ситуация «Когда…»",
    nameEn: "Relatable moment",
    formulaRu: "Точный живой момент из жизни, в котором зритель сразу узнаёт себя",
    formulaEn: "A relatable everyday situation viewers instantly recognize",
    examplesRu: [
      ...MEME_LINES,
      "Когда решил сделать всё по-быстрому",
      "Тот самый момент, когда слова уже лишние",
    ],
    examplesEn: [
      "When you promised yourself to keep it simple",
      "That exact moment when no explanation helps",
    ],
    moods: ["humor", "lifestyle", "general"],
  },
  {
    id: "curiosity-twist",
    nameRu: "Неожиданный поворот",
    nameEn: "Curiosity twist",
    formulaRu: "Заход с интригой без кликбейта: конкретная ситуация + вопрос или развязка",
    formulaEn: "Specific setup with natural curiosity and no fake clickbait",
    examplesRu: [
      ...NICHE_HOOKS.realty.ru,
      "Сначала казалось мелочью, а потом всё перевернулось",
      "Вот почему в последний момент всё пошло иначе",
    ],
    examplesEn: [
      ...NICHE_HOOKS.realty.en,
      "Looked small at first - then changed the whole outcome",
    ],
    moods: ["expert", "personal", "general"],
  },
  {
    id: "honest-confession",
    nameRu: "Честное признание",
    nameEn: "Honest confession",
    formulaRu: "Прямая разговорная фраза от первого лица без официоза",
    formulaEn: "Direct conversational first-person confession",
    examplesRu: [
      ...NICHE_HOOKS.blog.ru,
      "Честно: раньше я вообще не верил, что так бывает",
      "Решил больше не делать вид, что всё идеально",
    ],
    examplesEn: [
      ...NICHE_HOOKS.blog.en,
      "Honestly, I used to think this would never happen",
    ],
    moods: ["personal", "lifestyle", "general"],
  },
  {
    id: "anti-myth",
    nameRu: "Слом привычного мнения",
    nameEn: "Myth breaker",
    formulaRu: "Короткое несогласие со стереотипом - сразу цепляет и вызывает реакцию",
    formulaEn: "Short challenge to a common belief that sparks immediate interest",
    examplesRu: [
      ...NICHE_HOOKS.mlm.ru,
      "Все советуют делать иначе - а работает наоборот",
      "Перестал слушать чужие советы, и стало проще",
    ],
    examplesEn: [
      ...NICHE_HOOKS.mlm.en,
      "Everyone says do it one way - the opposite worked better",
    ],
    moods: ["expert", "personal"],
  },
  {
    id: "ironic-punch",
    nameRu: "Лёгкая самоирония",
    nameEn: "Light self-irony",
    formulaRu: "Короткая ироничная подача без натянутых шуток",
    formulaEn: "Short self-ironic line that sounds natural",
    examplesRu: [
      "Хотел как лучше - получилось как обычно",
      "Официально объявляю этот план проваленным",
      "Спокойный вариант? Нет, не слышали",
    ],
    examplesEn: [
      "Tried to play it smart - ended up right here",
      "Officially calling this plan a plot twist",
    ],
    moods: ["humor", "lifestyle"],
  },
];

export const OVERLAY_HEADLINE_MAX = 90;
export const OVERLAY_EXTRA_TEXT_MAX = 50;

/**
 * Запрещённые универсальные шаблоны-заглушки, которые не вызывают любопытства
 * и подходят к тысяче чужих роликов (включая точные плохие примеры из теста Кости).
 */
export const BANNED_OVERLAY_CLICHE_PATTERNS: readonly RegExp[] = [
  /главная\s+деталь\s+в\s+этом\s+видео/iu,
  /главная\s+деталь(?:,|\s+про|\s+которую)/iu,
  /на\s+которую\s+стоит\s+обратить\s+внимание/iu,
  /короткий\s+разбор\s*:/iu,
  /что\s+здесь\s+работает\s+лучше\s+всего/iu,
  /один\s+простой\s+шаг/iu,
  /с\s+которого\s+стоит\s+начать/iu,
  /то,\s*что\s+многие\s+упускают/iu,
  /которую\s+часто\s+упускают/iu,
  /что\s+важно\s+знать\s+про/iu,
  /как\s+проще\s+подойти\s+к\s+теме/iu,
  /если\s+разбираешься\s+с\s+темой/iu,
  /что\s+здесь\s+происходит\s+в\s+кадре/iu,
  /показываю\s+главную\s+деталь/iu,
  /вс[её],\s*что\s+нужно\s+знать/iu,
  /главный\s+секрет\s+успеха/iu,
  /сохрани,\s*чтобы\s+не\s+потерять/iu,
  /the\s+main\s+detail\s+in\s+this\s+video/iu,
  /one\s+simple\s+step\s+to\s+start/iu,
  /short\s+breakdown\s*:/iu,
];

export function isGenericOverlayCliche(text: string): boolean {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return true;
  return BANNED_OVERLAY_CLICHE_PATTERNS.some((re) => re.test(clean));
}

export function sanitizeOverlayHeadline(raw: string): string {
  return sanitizeDashes(
    (raw ?? "")
      .replace(/\r\n?/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[0-9]+[.)]\s*/u, "")
      .replace(/^[«"“”'•\-*]+\s*/u, "")
      .replace(/\s*[»"“”']+$/u, "")
      .trim(),
  ).slice(0, OVERLAY_HEADLINE_MAX);
}

export function sanitizeOverlayExtraText(raw: string): string {
  return sanitizeDashes(
    (raw ?? "")
      .replace(/\r\n?/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[«"“”'•\-*]+\s*/u, "")
      .replace(/\s*[»"“”']+$/u, "")
      .trim(),
  ).slice(0, OVERLAY_EXTRA_TEXT_MAX);
}

/** Собирает текст на видео из двух раздельных полей: основной заголовок + опциональный короткий доп. текст. */
export function composeOverlayHookText(headline: string, extraText?: string | null): string {
  const main = sanitizeOverlayHeadline(headline);
  const extra = extraText ? sanitizeOverlayExtraText(extraText) : "";
  if (!main) return extra;
  return extra ? main + "\n\n" + extra : main;
}

/** Разделяет сохранённый текст обратно на основной заголовок и короткий доп. текст. */
export function splitOverlayHookText(raw: string): { headline: string; extraText: string | null } {
  const parts = (raw ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      headline: sanitizeOverlayHeadline(parts[0]!),
      extraText: sanitizeOverlayExtraText(parts[1]!) || null,
    };
  }
  return {
    headline: sanitizeOverlayHeadline(parts[0] ?? ""),
    extraText: null,
  };
}

/** Извлекает содержательную тему из запроса пользователя, убирая служебные слова «сделай подложку на это видео». */
export function extractOverlayTopic(request: string): string {
  const clean = sanitizeDashes(request.replace(/\s+/g, " ").trim());
  if (!clean) return "";
  const explicit = /(?:хук\p{L}*\s+|подложк\p{L}*\s+|видео\s+|ролик\p{L}*\s+)?(?:про|на\s+тему|о\s+том,\s*как|об|о)\s+(.+)$/iu.exec(clean);
  if (explicit?.[1]) {
    const candidate = explicit[1]
      .replace(/\b(?:на\s+это\s+видео|на\s+видео|поверх\s+видео|с\s+подложкой)\b/giu, "")
      .replace(/[.!?]+$/u, "")
      .trim();
    if (candidate.length >= 3) return candidate.slice(0, 80);
  }
  const stripped = clean
    .replace(/^(?:сделай|создай|собери|добавь|придумай|подбери|напиши|наложи)\s+(?:мне\s+)?/iu, "")
    .replace(/\b(?:вовлекающ\p{L}*|крут\p{L}*|цепляющ\p{L}*|текстов\p{L}*)?\s*(?:подложк\p{L}*|хук\p{L}*|заголов\p{L}*|надпис\p{L}*|текст\p{L}*|ролик\p{L}*|видео)\b/giu, "")
    .replace(/\b(?:на\s+это|на\s+него|поверх|сверху|сюда|для\s+этого|пожалуйста)\b/giu, "")
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.length >= 4 ? stripped.slice(0, 80) : "";
}

type OverlayMood = "humor" | "lifestyle" | "expert" | "personal" | "general";

export type OverlaySimpleDelivery = "niche" | "anecdote" | "thought";

function detectOverlayMood(request: string, feedback?: string, delivery?: OverlaySimpleDelivery): OverlayMood {
  if (delivery === "anecdote") return "humor";
  const combined = (request + " " + (feedback ?? "")).toLowerCase();
  if (/смешн|юмор|мем|прикол|ирон|шут|анекдот|анек|угар|поржат|весел|отдых|отпуск|вечерин|шампан|выходн|funny|meme|humor|joke/u.test(combined)) {
    return "humor";
  }
  if (/эксперт|разбор|ошибк|продаж|бизнес|клиент|квартир|недвиж|доход|маркетинг|сетев|business|expert/u.test(combined)) {
    return "expert";
  }
  if (/личн|истори|признан|опыт|отношен|семья|утро|день|путешеств|поездк|story|personal/u.test(combined)) {
    return "personal";
  }
  if (/лайф|жизн|дом|кофе|спорт|прогулк|lifestyle/u.test(combined)) {
    return "lifestyle";
  }
  return "general";
}

/** Подбирает 4 наиболее подходящие механики из библиотеки успешных хуков под запрос и правку пользователя. */
export function selectLibraryMechanics(
  request: string,
  feedback?: string,
  delivery?: OverlaySimpleDelivery,
): OverlayHookMechanic[] {
  const mood = detectOverlayMood(request, feedback, delivery);
  const matching = SUCCESSFUL_HOOK_MECHANICS.filter((m) => m.moods.includes(mood));
  const rest = SUCCESSFUL_HOOK_MECHANICS.filter((m) => !m.moods.includes(mood));
  return [...matching, ...rest].slice(0, 4);
}

/**
 * Адаптация механик из библиотеки без сети (и как строгий fallback, если ИИ недоступен).
 * Никогда не возвращает шаблонные пустые клише и не выдумывает факты.
 */
export function adaptLibraryHooksFallback(
  request: string,
  lang: "ru" | "en" = "ru",
  feedback?: string,
  exclude: readonly string[] = [],
  delivery?: OverlaySimpleDelivery,
): string[] {
  const topic = extractOverlayTopic(request);
  const mood = detectOverlayMood(request, feedback, delivery);
  const shorter = /короч|кратк|2-3|shorter|short/iu.test(feedback ?? "");
  const funnier =
    delivery === "anecdote" ||
    /смешн|весел|ирон|мем|анекдот|шут|funn|humor|joke/iu.test((feedback ?? "") + " " + request);
  const excludeNorm = new Set(exclude.map((x) => sanitizeOverlayHeadline(x).toLowerCase().replace(/ё/g, "е")));

  const pool: string[] = [];
  if (lang === "en") {
    if (topic) {
      pool.push(
        "The plan for " + topic + " was one thing. Reality - this",
        "When you thought " + topic + " would be simple",
        "Wait until you see how " + topic + " actually went",
        "Honestly, " + topic + " never goes as planned",
        "Everyone talks about " + topic + " - nobody shows this part",
      );
    } else if (funnier || mood === "humor") {
      pool.push(
        "The plan was calm. Reality had other ideas",
        "When you promised yourself to keep it chill",
        "Tried to act normal - lasted five seconds",
        "Expectation: peaceful. Reality: right here",
      );
    } else {
      pool.push(
        "The plan was one thing. Reality - look at this",
        "That exact moment when everything shifts",
        "Thought it would go smoothly - then this happened",
        "Wait until you catch the second half",
      );
    }
  } else {
    if (topic) {
      if (funnier || mood === "humor") {
        pool.push(
          "Планы про " + topic + " были одни. Реальность - вот она",
          "Когда решил, что " + topic + " пройдёт спокойно",
          "Хотел нормально про " + topic + " - получилось как обычно",
          "Ожидание про " + topic + " и то, что вышло на деле",
          "Тот момент, когда " + topic + " идёт вообще не по плану",
        );
      } else if (shorter) {
        pool.push(
          topic + ": ожидание и реальность",
          "Когда " + topic + " идёт не по плану",
          "Вот что на самом деле с " + topic,
          "Честно про " + topic + " - без прикрас",
        );
      } else if (mood === "expert") {
        pool.push(
          "Все советуют одно про " + topic + " - а работает наоборот",
          "Я долго делал " + topic + " не так. Вот где был сбой",
          "Почему " + topic + " буксует, хотя вроде делаешь всё правильно",
          "То, что про " + topic + " обычно замалчивают",
        );
      } else {
        pool.push(
          "Планы про " + topic + " были одни. Реальность - вот она",
          "Когда думал, что " + topic + " - это просто",
          "Честно про " + topic + ": сначала казалось иначе",
          "Вот как " + topic + " выглядит на самом деле",
          "Один момент про " + topic + ", который всё меняет",
        );
      }
    } else if (funnier || mood === "humor") {
      pool.push(
        "Планы были одни. Реальность - вот она",
        "Когда пообещал себе провести день спокойно",
        "Хотел как лучше - получилось как обычно",
        "Официально: всё пошло вообще не по плану",
        "Спокойный сценарий? Нет, не сегодня",
      );
    } else if (shorter) {
      pool.push(
        "Ожидание и реальность",
        "Когда всё пошло не по плану",
        "Сначала не поверил, а потом вот",
        "Тот самый момент",
      );
    } else if (mood === "expert") {
      pool.push(
        "Все советуют делать так - а работает наоборот",
        "Я долго молчал об этом, но пора сказать прямо",
        "Чему меня научила самая обидная ошибка",
        "Почему результат не растёт, хотя ты стараешься",
      );
    } else {
      pool.push(
        "Планы были одни. Реальность - вот она",
        "Когда всё пошло совсем не по сценарию",
        "Тот самый момент, который хочется пересмотреть",
        "Сначала казалось мелочью, а вышло вот так",
        "Честно: я сам такого не ожидал",
      );
    }
  }

  const result: string[] = [];
  const seen = new Set<string>(excludeNorm);
  for (const raw of pool) {
    const clean = sanitizeOverlayHeadline(raw);
    const key = clean.toLowerCase().replace(/ё/g, "е");
    if (!clean || isGenericOverlayCliche(clean) || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length === 3) break;
  }
  if (result.length < 3) {
    const mechanics = selectLibraryMechanics(request, feedback, delivery);
    for (const mech of mechanics) {
      const examples = lang === "en" ? mech.examplesEn : mech.examplesRu;
      for (const ex of examples) {
        const clean = sanitizeOverlayHeadline(ex);
        const key = clean.toLowerCase().replace(/ё/g, "е");
        if (!clean || isGenericOverlayCliche(clean) || seen.has(key)) continue;
        seen.add(key);
        result.push(clean);
        if (result.length === 3) break;
      }
      if (result.length === 3) break;
    }
  }
  return result.slice(0, 3);
}

/**
 * Программная валидация и очистка кандидатов:
 * - отбрасывает любые шаблонные пустые фразы;
 * - убирает длинное тире и дубли;
 * - гарантирует ровно 3 сильных варианта.
 */
export function filterAndNormalizeOverlayHooks(
  candidates: readonly string[],
  request: string,
  lang: "ru" | "en" = "ru",
  feedback?: string,
  exclude: readonly string[] = [],
  delivery?: OverlaySimpleDelivery,
): string[] {
  const seen = new Set(exclude.map((x) => sanitizeOverlayHeadline(x).toLowerCase().replace(/ё/g, "е")));
  const out: string[] = [];
  for (const raw of candidates) {
    const clean = sanitizeOverlayHeadline(raw);
    const key = clean.toLowerCase().replace(/ё/g, "е");
    if (!clean || clean.length < 6 || isGenericOverlayCliche(clean) || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length === 3) return out;
  }
  const fallback = adaptLibraryHooksFallback(request, lang, feedback, [...exclude, ...out], delivery);
  for (const item of fallback) {
    const key = item.toLowerCase().replace(/ё/g, "е");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length === 3) break;
  }
  return out.slice(0, 3);
}

/** Промпт для ИИ-адаптации хуков из библиотеки успешных механик под запрос пользователя. */
export function buildOverlayHooksPrompt(opts: {
  request: string;
  lang: "ru" | "en";
  feedback?: string | undefined;
  exclude?: readonly string[] | undefined;
  delivery?: "niche" | "anecdote" | "thought" | undefined;
}): { instructions: string; input: string } {
  const mood = detectOverlayMood(opts.request, opts.feedback, opts.delivery);
  const isHumor = opts.delivery === "anecdote" || mood === "humor";
  const mechanics = selectLibraryMechanics(opts.request, opts.feedback, opts.delivery);
  const libBlock = mechanics
    .map((m) => {
      const name = opts.lang === "en" ? m.nameEn : m.nameRu;
      const formula = opts.lang === "en" ? m.formulaEn : m.formulaRu;
      const ex = (opts.lang === "en" ? m.examplesEn : m.examplesRu).slice(0, 2).join(" | ");
      return "- " + name + ": " + formula + " (примеры: " + ex + ")";
    })
    .join("\n");

  const instructions =
    opts.lang === "en"
      ? [
          "You are a senior short-form video scriptwriter and creative editor for xReels.",
          "Generate exactly 3 distinct, natural, scroll-stopping MAIN HEADLINES for a text-overlay Reel.",
          "Use ONLY the proven hook mechanics from our successful hooks library below and adapt them to the user's request:",
          libBlock,
          "Rules:",
          "1. Specific to the user's request/topic, natural spoken language, concise (under 75 chars), curiosity or contrast.",
          "2. NEVER invent facts, events, numbers or details about what is inside the video that the user did not provide.",
          "3. STRICTLY FORBIDDEN generic empty lines like 'The main detail in this video', 'Short breakdown:', 'One simple step'.",
          "4. Use only short hyphen '-', never em-dash '—'. No hashtags, no CTA, no numbering.",
          ...(isHumor
            ? [
                "5. HUMOR / JOKE MODE (mandatory): all 3 options must be genuinely funny - a short relatable life joke, self-ironic meme, or punchline twist. Even on a serious topic (e.g. loneliness, burnout), sadness, drama, melancholy, or lyricism are STRICTLY FORBIDDEN. Keep the tone light, self-ironic, and funny.",
              ]
            : []),
          'Return JSON: {"hooks":["...","...","..."]}.',
        ].join("\n")
      : [
          "Ты профессиональный сценарист и креативный редактор коротких видео для xReels.",
          "Придумай ровно 3 РАЗНЫХ живых ОСНОВНЫХ ЗАГОЛОВКА для видео с текстовой подложкой.",
          "Опирайся на нашу библиотеку успешных хуков и адаптируй механики под запрос пользователя:",
          libBlock,
          "Обязательные принципы сильного заголовка:",
          "1. Конкретность: заголовок относится к теме и ситуации пользователя, а не подходит к тысяче чужих роликов.",
          "2. Любопытство, контраст (ожидание / реальность) или живая эмоция (юмор, удивление, узнавание) - естественно, без натянутой провокации.",
          "3. Краткость и живой разговорный язык на «ты» (до 75 символов, чтобы не закрывал пол-экрана).",
          "4. ЖЁСТКИЙ ЗАПРЕТ НА ВЫДУМКИ: нельзя придумывать события, цифры, детали кадра или факты, которых пользователь не давал.",
          "5. ЖЁСТКИЙ ЗАПРЕТ НА ШАБЛОННЫЕ ПУСТЫШКИ: никогда не пиши «Главная деталь в этом видео…», «Короткий разбор:…», «Один простой шаг…», «То, что многие упускают…», «Что важно знать про…».",
          "6. Только короткое тире (-), НИКОГДА длинное (—). Без хештегов, без CTA, без нумерации и кавычек.",
          ...(isHumor
            ? [
                "7. РЕЖИМ ЮМОР / АНЕКДОТ (обязательно): каждый из 3 вариантов обязан быть реально смешным - короткий жизненный анекдот, самоироничный мем или узнаваемая шутка с неожиданным поворотом. Даже если тема серьёзная (например, «Одиночество», выгорание, возраст), СТРОГО ЗАПРЕЩЕНЫ грусть, драма, тоска, меланхолия, пустота и философская лирика. Тон только лёгкий, самоироничный и смешной.",
              ]
            : []),
          'Верни строго JSON: {"hooks":["...","...","..."]}.',
        ].join("\n");

  const input = [
    "Запрос пользователя: " + (opts.request || "вовлекающая подложка на видео"),
    opts.feedback ? "Пожелание / правка пользователя: " + opts.feedback : "",
    opts.exclude?.length ? "Не повторяй эти варианты: " + opts.exclude.join(" | ") : "",
    opts.delivery ? overlayDeliveryLine(opts.delivery, opts.lang) : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { instructions, input };
}

/** Подача «Простых» роликов: строка для промпта генерации хуков и описания. */
export function overlayDeliveryLine(delivery: "niche" | "anecdote" | "thought", lang: "ru" | "en"): string {
  if (lang === "en") {
    if (delivery === "anecdote") return "Delivery: a genuinely funny short relatable life anecdote, self-ironic meme, or joke with a punchline. Even on a serious topic - light humor only, strictly no sadness, drama, or lyricism.";
    if (delivery === "thought") return "Delivery: a simple light life observation or thought, calm and human, no selling.";
    return "Delivery: simple hooks tied to the user's niche and audience.";
  }
  if (delivery === "anecdote") return "Подача: короткий смешной жизненный анекдот, самоироничный мем или шутка с неожиданной концовкой. Даже на серьёзную тему - только лёгкий самоироничный юмор, строго без грусти, драмы и лирики.";
  if (delivery === "thought") return "Подача: простая лёгкая жизненная мысль или наблюдение, спокойно и по-человечески, без продажи.";
  return "Подача: простые хуки по нише и аудитории пользователя.";
}
