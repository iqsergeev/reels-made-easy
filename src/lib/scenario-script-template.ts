/**
 * Шаблон сценарного ролика (по разбору 40 видео) + валидатор и генератор промпта для OKI.
 * Формат:
 * - Видео-подложка: 5-7 сек (медиана 6.2 сек), спокойный лайфстайл-фон без речи.
 * - Текст на видео: 200-300 знаков (38-52 слова), 4 шага с клиффхэнгером («...» или «:»).
 * - Описание под видео: 1 400 - 1 950 знаков, 6 блоков:
 *   1) ЗАГОЛОВОК КАПСОМ,
 *   2) 5 актов 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ с плот-твистом на 180° в 4-м акте,
 *   3) МОРАЛЬ КАПСОМ в одну строку,
 *   4) короткий личный вопрос для комментариев,
 *   5) CTA в описании под цель клиента,
 *   6) без хэштегов.
 * Копирайт-правила xReels: обращение на «ты», только короткое тире «-», без длинного «—».
 */

export const SCENARIO_ON_SCREEN_MIN = 200;
export const SCENARIO_ON_SCREEN_MAX = 300;
export const SCENARIO_CAPTION_MIN = 1400;
export const SCENARIO_CAPTION_MAX = 1950;
export const SCENARIO_BACKING_IDEAL_MIN_SEC = 5;
export const SCENARIO_BACKING_IDEAL_MAX_SEC = 7;

export const SCENARIO_ACT_MARKERS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"] as const;

export type ScenarioAuthorContext = {
  niche?: string | null;
  subtype?: string | null;
  product?: string | null;
  audience?: string | null;
  toneOfVoice?: string | null;
  memoryFacts?: string | null;
  ctaGoal?: string | null;
  gender?: "male" | "female" | "neutral" | null;
};

export type ScenarioScriptPackage = {
  hook: string;
  onScreen: string;
  caption: string;
};

export type ScenarioValidationCode =
  | "on_screen_too_short"
  | "on_screen_too_long"
  | "on_screen_no_cliffhanger"
  | "on_screen_em_dash"
  | "on_screen_hashtag"
  | "caption_too_short"
  | "caption_too_long"
  | "caption_missing_caps_title"
  | "caption_missing_acts"
  | "caption_missing_caps_moral"
  | "caption_missing_question"
  | "caption_has_hashtags"
  | "caption_em_dash";

export type ScenarioValidationResult = {
  ok: boolean;
  errors: ScenarioValidationCode[];
  stats: {
    onScreenChars: number;
    onScreenWords: number;
    captionChars: number;
    actsCount: number;
  };
};

/** Заменяет длинное/среднее тире на короткое «-» и схлопывает лишние переносы. */
export function normalizeScenarioDashes(text: string): string {
  return text.replace(/[—–]/g, "-").replace(/\r\n/g, "\n").trim();
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function isCapsLine(line: string): boolean {
  const letters = line.replace(/[^A-Za-zА-Яа-яЁё]/g, "");
  if (letters.length < 8) return false;
  return letters === letters.toUpperCase();
}

/** Валидатор сценарного ролика по всем правилам 40-видео формата. */
export function validateScenarioScript(script: {
  hook?: string;
  onScreen: string;
  caption: string;
}): ScenarioValidationResult {
  const onScreen = script.onScreen.trim();
  const caption = script.caption.trim();
  const errors: ScenarioValidationCode[] = [];

  const onScreenChars = onScreen.length;
  const onScreenWords = countWords(onScreen);
  const captionChars = caption.length;

  if (onScreenChars < SCENARIO_ON_SCREEN_MIN) errors.push("on_screen_too_short");
  if (onScreenChars > SCENARIO_ON_SCREEN_MAX) errors.push("on_screen_too_long");
  if (!/(?:\.\.\.|…|:)\s*$/.test(onScreen)) errors.push("on_screen_no_cliffhanger");
  if (/[—–]/.test(onScreen)) errors.push("on_screen_em_dash");
  if (/#[\p{L}\p{N}_-]+/u.test(onScreen)) errors.push("on_screen_hashtag");

  if (captionChars < SCENARIO_CAPTION_MIN) errors.push("caption_too_short");
  if (captionChars > SCENARIO_CAPTION_MAX) errors.push("caption_too_long");

  const lines = caption.split("\n").map((l) => l.trim()).filter(Boolean);
  const firstLine = lines[0] ?? "";
  if (!isCapsLine(firstLine)) errors.push("caption_missing_caps_title");

  const actsCount = SCENARIO_ACT_MARKERS.filter((m) => caption.includes(m)).length;
  if (actsCount < SCENARIO_ACT_MARKERS.length) errors.push("caption_missing_acts");

  const fifthIdx = caption.indexOf("5️⃣");
  const afterFifthLines = fifthIdx >= 0
    ? caption.slice(fifthIdx).split("\n").map((l) => l.trim()).filter(Boolean).slice(1)
    : [];
  if (!afterFifthLines.some(isCapsLine)) errors.push("caption_missing_caps_moral");

  if (!caption.includes("?")) errors.push("caption_missing_question");
  if (/#[\p{L}\p{N}_-]+/u.test(caption)) errors.push("caption_has_hashtags");
  if (/[—–]/.test(caption)) errors.push("caption_em_dash");

  return {
    ok: errors.length === 0,
    errors,
    stats: { onScreenChars, onScreenWords, captionChars, actsCount },
  };
}

/** Промпт для генерации сценарного комплекта через OKI с учётом памяти аккаунта и вариативности. */
export function buildScenarioScriptPrompt(opts: {
  topic?: string | undefined;
  author?: ScenarioAuthorContext | undefined;
  variationSeed?: number | undefined;
  retryErrors?: ScenarioValidationCode[] | undefined;
  lang?: "ru" | "en" | undefined;
}): { instructions: string; input: string } {
  const a = opts.author ?? {};
  const niche = [a.niche, a.subtype].filter(Boolean).join(" / ") || "личный блог и бизнес";
  const tone = a.toneOfVoice?.trim() || "живой, разговорный, честный, обращение на ты";
  const cta = a.ctaGoal?.trim() || "подписка на профиль и переход в Telegram по ссылке в шапке профиля";
  const mod = Math.abs(opts.variationSeed ?? 0) % 3;
  const variationAngle =
    mod === 0
      ? "сцена в офисе или на рабочей встрече при команде"
      : mod === 1
        ? "сцена за ужином или на семейном празднике при гостях"
        : "сцена с клиентом или партнёром перед важной сделкой";

  const instructions = [
    "Ты OKI - сценарист коротких вертикальных Reels. Собери один готовый сценарный комплект строго по формату:",
    "Верни ТОЛЬКО валидный JSON с полями: hook (до 90 знаков), onScreen (200-300 знаков), caption (1400-1950 знаков).",
    "Правила для onScreen (текст на видео, 200-300 знаков, 38-52 слова):",
    "1) Конкретная завязка с цифрами, сроком и эффектом «при всех».",
    "2) Короткая острая прямая речь героя в кавычках.",
    "3) Холодная реакция второй стороны (желательно через «молча»).",
    "4) Клиффхэнгер с обрывом строго на «...» или «:» - событие на следующий день без разгадки.",
    "Правила для caption (описание под видео, 1400-1950 знаков, короткие рубленые фразы, бытовые детали):",
    "1) Первая строка: ЗАГОЛОВОК КАПСОМ (1-2 предложения, хлёсткий пересказ завязки).",
    "2) Пять актов строго с маркерами 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣: 1️⃣ сцена и детали, 2️⃣ эскалация конфликта, 3️⃣ поворотная точка (звонок/документ/встреча), 4️⃣ плот-твист на 180 градусов (скрытая правда или спасение), 5️⃣ тёплая или ироничная развязка с живой деталью.",
    "3) Отдельная строка после 5️⃣: МОРАЛЬ КАПСОМ в одну строку.",
    "4) Короткий личный вопрос для комментариев (со знаком «?»).",
    "5) Призыв к действию (CTA) в описании под цель клиента.",
    "6) НИ ОДНОГО ХЭШТЕГА. Обращение на «ты». Используй ТОЛЬКО короткое тире «-», НИКОГДА не используй длинное тире «—».",
    "Вариации приветствуются внутри этого каркаса: меняй бытовые детали, диалоги и угол истории под нишу и стиль автора.",
  ].join("\n");

  const retryNote = opts.retryErrors?.length
    ? "Исправь ошибки прошлой попытки: " + opts.retryErrors.join(", ") + ". Строго соблюди длину onScreen (200-300 знаков) и caption (1400-1950 знаков)."
    : "";

  const input = [
    "Ниша / род деятельности: " + niche,
    "Продукт / фокус: " + (a.product?.trim() || "экспертность и клиенты"),
    "Аудитория: " + (a.audience?.trim() || "взрослая платёжеспособная аудитория 25-44"),
    "Tone of voice из памяти аккаунта: " + tone,
    a.memoryFacts?.trim() ? "Факты из памяти аккаунта: " + a.memoryFacts.trim().slice(0, 400) : "",
    "Тема ролика: " + (opts.topic?.trim() || "рабочая или жизненная ситуация с неожиданным разворотом"),
    "Угол сцены для вариации: " + variationAngle,
    "CTA в описании: " + cta,
    retryNote,
  ].filter(Boolean).join("\n");

  if (opts.lang === "en") {
    return {
      instructions: instructions + "\nLANGUAGE: write hook, onScreen and caption entirely in natural spoken English (address the viewer as you). Keep the same structure, the same JSON keys and the same character lengths.",
      input,
    };
  }
  return { instructions, input };
}

/** Извлекает JSON-пакет из ответа модели. */
export function parseScenarioScriptJson(raw: string): ScenarioScriptPackage | null {
  const cleaned = raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    const hook = normalizeScenarioDashes(String(parsed["hook"] ?? ""));
    const onScreen = normalizeScenarioDashes(String(parsed["onScreen"] ?? ""));
    const caption = normalizeScenarioDashes(String(parsed["caption"] ?? ""));
    if (!onScreen || !caption) return null;
    return { hook: hook || onScreen.slice(0, 80), onScreen, caption };
  } catch {
    return null;
  }
}

/** Детерминированный запасной сценарный комплект, гарантированно проходящий validateScenarioScript. */
export function buildFallbackScenarioScript(opts: {
  topic?: string | undefined;
  author?: ScenarioAuthorContext | undefined;
  variationSeed?: number | undefined;
}): ScenarioScriptPackage {
  const niche = [opts.author?.niche, opts.author?.subtype].filter(Boolean).join(", ").trim() || "наш проект";
  const topicLabel = (opts.topic?.trim() || niche).slice(0, 45);
  const cta =
    opts.author?.ctaGoal?.trim() ||
    "Подпишись на профиль и забирай разборы таких ситуаций в моём Telegram по ссылке в шапке профиля.";
  const variant = Math.abs(opts.variationSeed ?? 0) % 3;

  if (variant === 1) {
    const hook = "Он отменил нашу сделку на 2 миллиона прямо при всей команде";
    const onScreen = normalizeScenarioDashes(
      "После 4 лет работы он при всём отделе закрыл мой проект на 2 миллиона и убрал моё имя из списка. Я спросил: «Ты серьёзно меня просто вычеркнул?!» Он молча сложил папку и вышел из зала. А на следующий день утром мне прислали его черновик договора...",
    );
    const caption = normalizeScenarioDashes([
      "ОН ВЫЧЕРКНУЛ МОЁ ИМЯ ИЗ ПРОЕКТА НА 2 МИЛЛИОНА ПРИ ВСЁМ ОТДЕЛЕ. Я ДУМАЛ, ЭТО ПРЕДАТЕЛЬСТВО.",
      "",
      "1️⃣ Мы вели направление «" + topicLabel + "» вместе четыре года. Во вторник на общем созвоне сидели двенадцать человек. Он спокойно открыл презентацию, долистал до сметы и сказал: «С сегодняшнего дня мы снимаем тебя с этой ветки». В комнате стало тихо, кто-то даже перестал печатать. Я не выдержал и спросил прямо: «Ты понимаешь, что ты сейчас сделал при всех?!»",
      "",
      "2️⃣ Он не поднял глаз. Просто молча закрыл ноутбук, собрал маркеры со стола и вышел в коридор. Вечером я уже собирал вещи из кабинета и писал коллегам, чтобы передали дела. В голове крутилась одна мысль: четыре года впустую, и человек даже не объяснил причину.",
      "",
      "3️⃣ На следующее утро в 08:15 мне позвонил наш юрист. Голос у него был странный, почти шёпотом: «Не увольняйся сегодня. Открой почту и посмотри файл с пометкой «черновик», который он отправил вчера за час до планерки».",
      "",
      "4️⃣ Я открыл документ и перечитал три раза. Оказалось, вечером накануне по старой ветке пришла жёсткая проверка и убыточный контракт, который мог повесить долг на руководителя направления. Он специально снял меня с проекта при свидетелях и переписал всю ответственность на себя, чтобы меня не задело проверкой, а мою долю уже перевёл в новую чистую ветку.",
      "",
      "5️⃣ В обед он зашёл в кофейню, молча поставил передо мной два американо и сказал: «Извини за спектакль. Если бы я предупредил заранее, ты бы точно не согласился уйти в сторону». Смеялись оба, а кофе так и остыл.",
      "",
      "ИНОГДА ХОЛОДНЫЙ ОТКАЗ НА ПУБЛИКЕ ОКАЗЫВАЕТСЯ ЕДИНСТВЕННЫМ СПОСОБОМ ТЕБЯ ПРИКРЫТЬ.",
      "",
      "А у тебя было так, что сначала злился на человека, а потом узнавал правду и хотел его обнять?",
      "",
      cta,
    ].join("\n"));
    return { hook, onScreen, caption };
  }

  if (variant === 2) {
    const hook = "Клиент разорвал контракт на 900 тысяч прямо на юбилее компании";
    const onScreen = normalizeScenarioDashes(
      "На юбилее компании при 30 гостях мой главный клиент разорвал контракт на 900 тысяч прямо за столом. Я спросил: «Вы правда решили устроить сцену здесь?!» Он молча положил бокал и ушёл. А на следующее утро его помощница привезла мне конверт...",
    );
    const caption = normalizeScenarioDashes([
      "ГЛАВНЫЙ КЛИЕНТ РАЗОРВАЛ КОНТРАКТ НА 900 ТЫСЯЧ ПРИ 30 ГОСТЯХ. НА УТРО Я ПОНЯЛ ЗАЧЕМ.",
      "",
      "1️⃣ Мы закрывали задачи по теме «" + topicLabel + "» почти три года без единого срыва. На пятилетии нашей студии зал был полный: партнёры, команда, тридцать человек за длинным столом. В разгар тостов он встал, достал из пиджака распечатку нашего договора и аккуратно порвал её пополам. Я замер и тихо спросил: «Вы правда решили устроить это прямо сейчас?»",
      "",
      "2️⃣ Он молча поставил бокал на скатерть, кивнул охране и вышел из ресторана. Гости сразу зашумели, кто-то начал шептаться про провал в работе. Домой я ехал в полной тишине и уже считал, как закрывать зарплаты команде в следующем месяце.",
      "",
      "3️⃣ В десять утра в офис зашла его помощница. Без лишних слов она положила на стол плотный серый конверт и сказала: «Шеф просил передать лично в руки и прочитать до того, как вы ответите на вчерашние звонки».",
      "",
      "4️⃣ Внутри лежал новый годовой контракт на 3,2 миллиона и короткая записка от руки. Оказалось, за соседним столиком сидел его конкурент, который три недели пытался перекупить нашу студию и выведать условия старого договора. Он специально разыграл громкий разрыв на публике, чтобы конкурент отстал, а нам заранее подготовил эксклюзив на весь следующий год.",
      "",
      "5️⃣ Вечером он прислал короткое сообщение: «Надеюсь, нервные клетки восстановятся. Торт вчера был отличный, кстати». Подписали договор за пять минут, а ту половину старого листа я до сих пор храню в ящике стола.",
      "",
      "НЕ ВСЕГДА ТО, ЧТО ВЫГЛЯДИТ КАК ПОТЕРЯ ПРИ ВСЕХ, НА САМОМ ДЕЛЕ ЯВЛЯЕТСЯ ПОТЕРЕЙ.",
      "",
      "Как бы ты отреагировал на месте героя в ту минуту за столом?",
      "",
      cta,
    ].join("\n"));
    return { hook, onScreen, caption };
  }

  const hook = "Партнёр забрал ключи от офиса при всей команде после 5 лет работы";
  const onScreen = normalizeScenarioDashes(
    "После 5 лет совместной работы партнёр при всей команде забрал у меня ключи от офиса и сменил доступ. Я спросил: «Ты меня просто выбросил из дела?!» Он молча закрыл дверь изнутри. А на следующий день мой юрист позвонил и попросил сесть...",
  );
  const caption = normalizeScenarioDashes([
    "ПАРТНЁР ЗАБРАЛ КЛЮЧИ ОТ ОФИСА ПРИ ВСЕЙ КОМАНДЕ ПОСЛЕ 5 ЛЕТ. НА УТРО ПОЗВОНИЛ ЮРИСТ.",
    "",
    "1️⃣ Пять лет мы вместе строили дело в сфере «" + topicLabel + "». В четверг вечером, когда в офисе оставалась почти вся команда, он подошёл к моему столу, забрал связку ключей и сказал, что с утра мой пропуск заблокируют. Коллеги отвели глаза. Я встал и спросил при всех: «Ты меня просто выбросил из общего дела?!»",
    "",
    "2️⃣ Он молча развернулся, дошёл до переговорной и закрыл дверь изнутри. Я вышел на улицу без куртки, постоял пять минут на холодном ветру и решил, что с утра подаю на раздел компании. Ночь прошла без сна, телефон разрывался от сообщений знакомых.",
    "",
    "3️⃣ В девять утра позвонил мой юрист. Первая фраза заставила замереть: «Сядь, пожалуйста. Только что пришёл ответ из реестра по вашему старому помещению и новому договору аренды».",
    "",
    "4️⃣ Выяснилось, что владелец здания задним числом продал корпус, и старый договор аренды грозил нам штрафом почти в два миллиона за досрочный съезд. Партнёр узнал об этом в обед, не стал поднимать панику в чатах, закрыл старую точку на себя, вывез всю нашу технику ночью и к утру уже оформил новый светлый офис на два квартала ближе, где моё имя стояло первым в списке совладельцев.",
    "",
    "5️⃣ Через час он прислал геолокацию нового адреса и фото кружки с моим именем на подоконнике: «Ключи новые, старые всё равно заедали. Заезжай к двенадцати, кофе с меня». Заехали, обнялись и больше без объяснений двери не закрывали.",
    "",
    "САМЫЕ СИЛЬНЫЕ РЕШЕНИЯ ЧАСТО ВЫГЛЯДЯТ РЕЗКО, ПОКА ТЫ НЕ ВИДИШЬ ВТОРУЮ ПОЛОВИНУ КАРТИНЫ.",
    "",
    "Доверяешь партнёрам в сложный момент или сразу готовишь план Б?",
    "",
    cta,
  ].join("\n"));
  return { hook, onScreen, caption };
}
