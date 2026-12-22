/**
 * Стандарт естественного человеческого письма OKI и xReels.
 *
 * 6 опор стандарта:
 * 1. Ориентир на Wikipedia «Signs of AI writing» - убираем сами структурные шаблоны ИИ-текста, а не меняем слова механически.
 * 2. Жёсткие запреты на раздувание значимости, пустые красивые фразы, тройные перечисления ради ритма,
 *    повторы одной мысли, конструкцию «не X, а Y», шаблонные вступления/финалы, канцелярит и клише.
 * 3. Живой стиль OKI: простые слова, разный ритм фраз, разговорные обороты, лёгкая ирония без искусственных опечаток,
 *    обращение на «ты», короткие абзацы, только короткое тире «-».
 * 4. Отдельный модуль хуков для обложек Reels с опорой на 4 точки: тема, аудитория, цель ролика, фактическое содержание видео.
 * 5. Жёсткое разделение 3 типов контента (мемный / личный / полезный - не смешивать!).
 * 6. 7-пунктовый чеклист самопроверки перед выдачей ответа, хука или сценария.
 */

import {
  buildOkiStorytellingPrompt,
  type OkiStoryFormat,
} from "./oki-storytelling";

export {
  OKI_STORYTELLING_CORE_RU,
  OKI_STORYTELLING_CORE_EN,
  OKI_STORY_FORMATS_RU,
  OKI_STORY_FORMATS_EN,
  OKI_EDITOR_SELF_CHECK_RU,
  OKI_EDITOR_SELF_CHECK_EN,
  OKI_NO_CLICKBAIT_RULE_RU,
  OKI_NO_CLICKBAIT_RULE_EN,
  OKI_STORYTELLING_COMPACT_RU,
  OKI_STORYTELLING_COMPACT_EN,
  detectOkiStoryFormat,
  okiStoryFormatGuidance,
  buildOkiStorytellingPrompt,
  type OkiStoryFormat,
} from "./oki-storytelling";

export type OkiContentType = "meme" | "personal" | "useful";

export type ReelCoverHookPillars = {
  /** Тема ролика или ниша. */
  topic?: string | null;
  /** Целевая аудитория и её живая боль. */
  audience?: string | null;
  /** Цель ролика (охваты, узнаваемость, доверие, лиды). */
  goal?: string | null;
  /** Что реально происходит на кадрах видео (без додумывания). */
  videoContent?: string | null;
  /** Тип контента, если уже определён (мемный / личный / полезный). */
  contentType?: OkiContentType | null;
};

/** 1-3. Стандарт живого человеческого письма (ориентир: Wikipedia «Signs of AI writing»). */
export const OKI_HUMAN_WRITING_STANDARD_RU = [
  "СТАНДАРТ ЕСТЕСТВЕННОГО ЧЕЛОВЕЧЕСКОГО ПИСЬМА (ориентир - Wikipedia «Signs of AI writing»):",
  "- Убирай сами структурные шаблоны ИИ-текста, а не просто подменяй отдельные слова синонимами.",
  "- ЖЁСТКИЕ ЗАПРЕТЫ:",
  "  1) Раздувание значимости и пафос («меняет правила игры», «ключевой фактор», «настоящий прорыв», «фундаментально важно», «вывести на новый уровень»).",
  "  2) Общие красивые фразы ни о чём и вода без конкретики.",
  "  3) Тройные перечисления ради ритма («X, Y и Z» в каждом абзаце) - лучше 1-2 конкретных пункта или без списка.",
  "  4) Повторы одной и той же мысли разными словами в соседних предложениях.",
  "  5) Конструкция-паразит «не X, а Y» и «не просто X, а Y».",
  "  6) Шаблонные вступления и финалы («в современном мире», «давай разберёмся», «важно отметить», «подводя итог», «в заключение», «отличный вопрос», «с радостью помогу»).",
  "  7) Академический, учебниковый и канцелярский тон («осуществить», «данный функционал», «в рамках», «на сегодняшний день»).",
  "- СТИЛЬ OKI: простые слова, короткие фразы с разным ритмом (чередуй 3-6 слов и 10-16 слов), живые разговорные обороты, уместные эмоции и лёгкая ирония без искусственных опечаток; всегда обращение на «ты»; короткие абзацы; только короткое тире «-» (никогда длинное или среднее тире).",
  "- РЕЧЬ В ПРОМПТАХ ДЛЯ ВИДЕО (Muse Video, Seedance, HappyWan): в репликах на русском всегда пиши «ё» вместо «е»; бренды и англицизмы пиши по-русски, как они звучат («икс рилс», «Оки», «рилс»); в словах, где модель может ошибиться с ударением, выделяй ударную гласную заглавной («красИвее», «звонИт») или ставь «+» перед ней («звон+ит»). Если нужен точный голос и ударения 1-в-1 - предложи записать или загрузить аудио и выбрать Kling Avatar.",
].join("\n");

export const OKI_HUMAN_WRITING_STANDARD_EN = [
  "NATURAL HUMAN WRITING STANDARD (grounded in Wikipedia 'Signs of AI writing'):",
  "- Eliminate structural AI writing patterns themselves instead of mechanically swapping individual words.",
  "- STRICT PROHIBITIONS: significance inflation ('game-changer', 'key factor', 'pivotal'), generic filler, forced rule-of-three lists ('X, Y, and Z' for rhythm), repeating the same idea in different words, 'not just X, but Y' / 'not X, it's Y' constructions, boilerplate intros/outros ('in today's world', 'let's dive in', 'in conclusion'), and stiff academic/corporate tone.",
  "- OKI STYLE: plain words, varied sentence rhythm, natural conversational turns, light grounded wit without fake typos, short paragraphs, and only hyphen-minus '-' (never em/en dashes).",
].join("\n");

/** 5. Три типа контента (НЕ смешивать!). */
export const OKI_CONTENT_TYPE_RULES_RU = [
  "ТРИ ТИПА КОНТЕНТА (НЕ СМЕШИВАТЬ в одном ролике или хуке):",
  "- МЕМНЫЙ (цель - охваты): узнаваемая жизненная ситуация, лёгкая ирония или абсурд, короткий панч. НИКОГДА не превращай мем в экспертный пост, лекцию, мотивацию или морализаторство.",
  "- ЛИЧНЫЙ (цель - узнаваемость и близость): живой опыт, конкретная бытовая деталь или сцена от первого лица. Только реальные факты из видео, профиля или памяти - без выдуманной биографии.",
  "- ПОЛЕЗНЫЙ (цель - доверие): один конкретный приём, ошибка или короткий разбор без воды, общих советов и учебникового тона.",
  "Если предлагаешь несколько идей или вариантов, чётко держи каждый вариант в своём типе и не смешивай форматы внутри одного ролика.",
].join("\n");

export const OKI_CONTENT_TYPE_RULES_EN = [
  "THREE CONTENT TYPES (NEVER MIX inside one Reel or hook):",
  "- MEME (goal: reach): relatable everyday situation, light irony or absurdity, punchy delivery. NEVER turn a meme into an expert lecture, tutorial, or motivational speech.",
  "- PERSONAL (goal: connection & recognition): real lived detail or first-person moment grounded strictly in the user's video, profile, or memory - never fabricated.",
  "- USEFUL (goal: trust): one concrete takeaway, mistake, or practical breakdown with zero fluff or textbook tone.",
].join("\n");

const MEME_RE =
  /(?:^|[^а-яёa-z])(мем(?:ный|ные|чик|ов|ы)?|юмор(?:ной|истич)?|смешн\p{L}*|ирони\p{L}*|абсурд\p{L}*|прикол\p{L}*|шутк\p{L}*|на\s+охват\p{L}*|для\s+охват\p{L}*|meme|funny|humor|absurd)(?:$|[^а-яёa-z])/iu;

const PERSONAL_RE =
  /(?:^|[^а-яёa-z])(личн\p{L}*|про\s+себя|моя\s+истори\p{L}*|жизненн\p{L}*\s+истори\p{L}*|свой\s+опыт|от\s+первого\s+лица|узнаваемост\p{L}*|лайфстайл|lifestyle|personal\s+(?:story|reel|video))(?:$|[^а-яёa-z])/iu;

const USEFUL_RE =
  /(?:^|[^а-яёa-z])(полезн\p{L}*|экспертн\p{L}*|разбор\p{L}*|инструкц\p{L}*|чеклист\p{L}*|чек-лист\p{L}*|туториал|обучающ\p{L}*|на\s+довери\p{L}*|для\s+довери\p{L}*|пошагов\p{L}*|useful|educational|tutorial|how-to|breakdown)(?:$|[^а-яёa-z])/iu;

/**
 * Определяет явно запрошенный тип контента по тексту запроса.
 * Если тип явно не задан или запрос смешанный/общий - возвращает null.
 */
export function detectOkiContentType(text: string): OkiContentType | null {
  const clean = text.trim();
  if (!clean) return null;
  const isMeme = MEME_RE.test(clean);
  const isPersonal = PERSONAL_RE.test(clean);
  const isUseful = USEFUL_RE.test(clean);
  const matches = [isMeme, isPersonal, isUseful].filter(Boolean).length;
  if (matches !== 1) return null;
  if (isMeme) return "meme";
  if (isPersonal) return "personal";
  return "useful";
}

/** Таргетная подсказка по выбранному типу контента или правило разделения всех трёх. */
export function okiContentTypeGuidance(type: OkiContentType | null, lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    if (type === "meme") {
      return "CONTENT TYPE LOCKED - MEME (reach): keep it relatable, ironic or absurd, short and punchy. Do NOT turn it into an expert post, tip list, or lecture.";
    }
    if (type === "personal") {
      return "CONTENT TYPE LOCKED - PERSONAL (recognition): anchor in one real personal detail or scene from the user's confirmed context/video. No invented backstory, no corporate polish.";
    }
    if (type === "useful") {
      return "CONTENT TYPE LOCKED - USEFUL (trust): give one concrete technique, mistake, or practical breakdown with zero fluff and no textbook lecture tone.";
    }
    return OKI_CONTENT_TYPE_RULES_EN;
  }
  if (type === "meme") {
    return "ТИП КОНТЕНТА ЗАФИКСИРОВАН - МЕМНЫЙ (охваты): узнаваемая ситуация, ирония или абсурд, короткий панч. ЗАПРЕЩЕНО превращать мем в экспертный пост, советы, мотивацию или лекцию.";
  }
  if (type === "personal") {
    return "ТИП КОНТЕНТА ЗАФИКСИРОВАН - ЛИЧНЫЙ (узнаваемость): живой опыт, конкретная реальная деталь от автора из видео/профиля/памяти. Без выдуманных фактов и без менторского тона.";
  }
  if (type === "useful") {
    return "ТИП КОНТЕНТА ЗАФИКСИРОВАН - ПОЛЕЗНЫЙ (доверие): один конкретный рабочий приём, ошибка или разбор без воды, общих фраз и академической подачи.";
  }
  return OKI_CONTENT_TYPE_RULES_RU;
}

/** 4. Отдельный модуль хуков для обложек Reels (4 опоры + привязка к конкретному видео). */
export const OKI_REEL_HOOKS_MODULE_RU = [
  "МОДУЛЬ ХУКОВ ДЛЯ ОБЛОЖЕК REELS:",
  "- Хук - короткая цепляющая строка под конкретную боль или узнаваемую ситуацию зрителя, которую можно прочитать за 1-2 секунды.",
  "- Строго под КОНКРЕТНОЕ видео (под то, что реально происходит в кадре) и без выдуманных фактов, сроков, цифр или биографии.",
  "- ОБЯЗАТЕЛЬНЫЕ 4 ОПОРЫ для каждого хука: (1) тема, (2) аудитория, (3) цель ролика (охваты/мем, узнаваемость/личный, доверие/полезный), (4) фактическое содержание видео.",
  "- Без пустых шаблонов («то, что я делаю каждый день», «секрет успеха»), без «не X, а Y», без тройных списков и длинного тире - только короткое тире «-».",
].join("\n");

export const OKI_REEL_HOOKS_MODULE_EN = [
  "REELS COVER HOOKS MODULE:",
  "- Write a short, scroll-stopping cover hook aimed at a specific pain point or relatable moment, readable in 1-2 seconds.",
  "- Ground strictly in the SPECIFIC video (what actually happens on screen) with zero invented facts, timelines, or claims.",
  "- MANDATORY 4 PILLARS for every hook: (1) topic, (2) audience, (3) video goal (reach/meme, recognition/personal, trust/useful), (4) actual video content.",
  "- No generic templates, no 'not X, but Y', no rule-of-three padding, and hyphen-minus '-' only.",
].join("\n");

/** Собирает переиспользуемый блок правил для генерации хуков обложек Reels с учётом 4 опор. */
export function buildReelCoverHookPromptBlock(
  pillars?: ReelCoverHookPillars,
  lang: "ru" | "en" = "ru",
): string {
  const lines: string[] = [lang === "en" ? OKI_REEL_HOOKS_MODULE_EN : OKI_REEL_HOOKS_MODULE_RU];
  if (pillars) {
    const details: string[] = [];
    if (pillars.topic?.trim()) {
      details.push((lang === "en" ? "1. Topic: " : "1. Тема: ") + pillars.topic.trim());
    }
    if (pillars.audience?.trim()) {
      details.push((lang === "en" ? "2. Audience: " : "2. Аудитория: ") + pillars.audience.trim());
    }
    if (pillars.goal?.trim()) {
      details.push((lang === "en" ? "3. Goal: " : "3. Цель ролика: ") + pillars.goal.trim());
    }
    if (pillars.videoContent?.trim()) {
      details.push(
        (lang === "en" ? "4. Actual video content: " : "4. Фактическое содержание видео: ") +
          pillars.videoContent.trim(),
      );
    }
    if (details.length > 0) {
      lines.push(
        (lang === "en" ? "Confirmed hook pillars:\n" : "Подтверждённые опоры для хука:\n") +
          details.join("\n"),
      );
    }
    if (pillars.contentType) {
      lines.push(okiContentTypeGuidance(pillars.contentType, lang));
    }
  }
  return lines.join("\n");
}

/** 6. Чеклист самопроверки перед выдачей ответа, хука или сценария. */
export const OKI_SELF_CHECK_CHECKLIST_RU = [
  "САМОПРОВЕРКА ПЕРЕД ВЫДАЧЕЙ (проверь мысленно и перепиши до отправки, если хоть один пункт провален; сам список пользователю не показывай):",
  "1) Не звучит как доклад, пресс-релиз или учебник.",
  "2) Нет общих красивых фраз, воды и повторов одной мысли разными словами.",
  "3) Текст не слишком «гладкий» по-роботически - разный ритм фраз, живой разговорный язык.",
  "4) Есть реальные конкретные детали из контекста пользователя.",
  "5) Хук подходит именно к этому видео (учтены тема, аудитория, цель и кадр), а не к любому ролику.",
  "6) Нет выдуманных фактов, цифр, сроков, экспериментов и чужих мнений.",
  "7) Мог ли так реально написать живой человек в переписке.",
].join("\n");

export const OKI_SELF_CHECK_CHECKLIST_EN = [
  "SELF-CHECK BEFORE OUTPUT (verify silently and rewrite if any item fails; never print this checklist to the user):",
  "1) Does not sound like a report, press release, or textbook.",
  "2) Zero generic filler or repeating the same point in different words.",
  "3) Not robotically smooth - varied sentence rhythm and natural voice.",
  "4) Includes real, concrete details from the user's context.",
  "5) The hook fits this specific video (topic, audience, goal, actual footage), not any generic clip.",
  "6) Zero invented facts, numbers, timelines, experiments, or quotes.",
  "7) Could a real human plausibly write this in chat.",
].join("\n");

/** 6. Жёсткое правило выполнения многосоставной задачи целиком. */
export const OKI_FULL_TASK_EXECUTION_RULE_RU = [
  "ВЫПОЛНЕНИЕ ЗАДАЧИ ЦЕЛИКОМ (ОБЯЗАТЕЛЬНЫЙ ПОРЯДОК):",
  "1) Сначала мысленно разбери запрос пользователя на ВСЕ части: сколько публикаций/элементов нужно, какие точные темы заданы, какие типы контента указаны (мемный / личный / полезный), какие заголовки или хуки для обложки Reels нужны к каждой части, и есть ли запреты.",
  "2) Выполни ВСЕ части задачи целиком в одном ответе строго по заданным темам и типам контента пользователя. Не пропускай ни одну часть, не обрывай список и НЕ подменяй запрос готовыми шаблонами «Боль / Миф / История».",
  "3) Уважай запреты («не запускай создание контента», «без сборки», «просто напиши текстом», «без кнопок/виджетов»): не запускай производство и не навязывай сборку.",
  "4) Только после полного выполнения всех частей задачи - и только если это уместно и нет запрета - можешь в конце коротко предложить следующий шаг прямо здесь, в чате OKI (никогда не уводи на другие страницы кабинета).",
].join("\n");

export const OKI_FULL_TASK_EXECUTION_RULE_EN = [
  "COMPLETE TASK EXECUTION (MANDATORY ORDER):",
  "1) First break down the user's request into ALL parts: how many publications/items, exact topics, exact content types (meme / personal / useful), what cover headlines/hooks are requested for each part, and any explicit prohibitions.",
  "2) Complete ALL parts in one response strictly matching the user's topics and content types. Never drop parts, never truncate, and NEVER substitute generic 'Pain / Myth / Story' templates.",
  "3) Respect explicit prohibitions ('do not start content creation', 'text only', 'no buttons/widgets'): do not trigger assembly or push creation buttons.",
  "4) Only after finishing every part - and only if appropriate and not prohibited - briefly suggest a next step right inside the OKI chat (never redirect to other cabinet pages).",
].join("\n");

/** Собирает полный или модульный блок стандарта естественного письма для промптов OKI. */
export function buildOkiHumanWritingPrompt(opts?: {
  lang?: "ru" | "en";
  includeHooksModule?: boolean;
  includeContentTypes?: boolean;
  includeStorytelling?: boolean;
  storyFormat?: OkiStoryFormat | null;
  contentType?: OkiContentType | null;
  pillars?: ReelCoverHookPillars;
}): string {
  const lang = opts?.lang ?? "ru";
  const parts: string[] = [lang === "en" ? OKI_HUMAN_WRITING_STANDARD_EN : OKI_HUMAN_WRITING_STANDARD_RU];
  if (opts?.includeHooksModule !== false) {
    parts.push(buildReelCoverHookPromptBlock(opts?.pillars, lang));
  }
  if (opts?.includeContentTypes !== false) {
    const type = opts?.contentType ?? opts?.pillars?.contentType ?? null;
    parts.push(okiContentTypeGuidance(type, lang));
  }
  if (opts?.includeStorytelling !== false) {
    parts.push(buildOkiStorytellingPrompt({ lang, format: opts?.storyFormat ?? null }));
  }
  parts.push(lang === "en" ? OKI_FULL_TASK_EXECUTION_RULE_EN : OKI_FULL_TASK_EXECUTION_RULE_RU);
  parts.push(lang === "en" ? OKI_SELF_CHECK_CHECKLIST_EN : OKI_SELF_CHECK_CHECKLIST_RU);
  return parts.join("\n\n");
}
