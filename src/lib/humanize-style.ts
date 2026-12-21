/** Правила «живого» стиля для промптов генерации и проверка на штампы.
 *
 *  Рандомизацию делаем вариативностью промпта, а не перестановкой слов в готовом тексте: так смысл не портится.
 *  Температуру не трогаем: у модели, на которой идёт генерация, шлюз её не принимает (тип параметра never). Структуру сценарного шаблона (3 абзаца, блоки 1️⃣-5️⃣, длины) правила не трогают.
 */
import type { HookLang } from "./cabinet-content";

/** Штампы, по которым текст читается как «написанный нейросетью». Список для мягкой проверки и для промпта. */
export const STOCK_PHRASES_RU: readonly RegExp[] = [
  /в\s+мире,?\s+где/iu,
  /в\s+(современном|нашем)\s+мире/iu,
  /в\s+наше\s+время/iu,
  /давай(те)?\s+(вместе\s+)?(разбер\p{L}*|погрузим\p{L}*|поговорим\s+о)/iu,
  /не\s+просто\s+[^,.!?\n]{1,50},\s*а(?!\p{L})/iu,
  /ни\s+для\s+кого\s+не\s+секрет/iu,
  /не\s+секрет,?\s+что/iu,
  /важно\s+(помнить|отметить|понимать|осознавать)/iu,
  /стоит\s+(отметить|помнить)/iu,
  /ключ\s+к\s+успеху/iu,
  /подводя\s+итог/iu,
  /в\s+заключение/iu,
  /как\s+показывает\s+практика/iu,
  /является\s+ключевым/iu,
  /меняет\s+правила\s+игры/iu,
  /ключевой\s+фактор/iu,
];

export const STOCK_PHRASES_EN: readonly RegExp[] = [
  /in\s+a\s+world\s+where/i,
  /in\s+today'?s\s+(fast-paced|digital|modern)/i,
  /let'?s\s+(dive|unpack|break\s+it\s+down)/i,
  /it'?s\s+not\s+just\s+[^,.!?\n]{1,50},\s*it'?s/i,
  /game[- ]changer/i,
  /\bdelve\b/i,
  /unlock\s+the\s+(power|secret)/i,
  /it'?s\s+important\s+to\s+(note|remember)/i,
];

/** Какие штампы нашлись в тексте (пусто - чисто). */
export function findStockPhrases(text: string): string[] {
  const out: string[] = [];
  for (const re of [...STOCK_PHRASES_RU, ...STOCK_PHRASES_EN]) {
    const m = re.exec(text);
    if (m) out.push(m[0].replace(/\s+/g, " ").toLowerCase());
  }
  return out;
}

/** Постоянные правила стиля - в инструкции каждой генерации текста. */
export function liveStyleRules(lang: HookLang | "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return [
      "Follow Wikipedia 'Signs of AI writing': remove structural AI patterns instead of swapping single words.",
      "Write like a real person, not a press release or lecture: sentences of uneven length, from 2-3 words to 25, conversational turns, light grounded wit without fake typos.",
      "No significance inflation, no repeating the same thought in different words, no stock phrases: 'in a world where', 'let's dive in', 'it's not just X, it's Y', 'game-changer', 'key factor', 'it's important to note'.",
      "Do not default to lists of three and do not end every paragraph with the same construction; use two or four items, or no list.",
      "Never start two sentences in a row the same way; vary openings and endings.",
      "Use emoji only where the template asks for them, and not the same set in every text.",
    ].join(" ");
  }
  return [
    "Ориентир - Wikipedia «Signs of AI writing»: убирай сами структурные шаблоны ИИ-текста, а не механически подменяй слова.",
    "Пиши как живой человек, а не как пресс-релиз или учебник: простые слова, фразы разной длины, от 2-3 слов до 25, местами неровно и по-разговорному («вообще», «ну», «кстати», «как-то»), уместная лёгкая ирония без искусственных опечаток.",
    "Без раздувания значимости, повторов одной мысли разными словами и штампов: «в мире, где…», «давай разберёмся», «не просто X, а Y», «не X, а Y», «меняет правила игры», «ключевой фактор», «важно помнить», «ключ к успеху», «в наше время», «ни для кого не секрет».",
    "Не строй всё списками из трёх пунктов и не заканчивай каждый абзац одной и той же конструкцией: бери два или четыре пункта, а можно без перечисления.",
    "Не начинай два предложения подряд одинаково, зачины и концовки каждый раз разные.",
    "Эмодзи только там, где их требует шаблон, и не один и тот же набор в каждом тексте.",
  ].join(" ");
}

const RHYTHM_RU = [
  "После длинной фразы дай совсем короткую (2-4 слова), потом снова развёрнутую.",
  "Две короткие реплики подряд, затем одна длинная фраза с живой деталью.",
  "Одно предложение сделай неровным: с вводным словом или уточнением в скобках.",
  "Пусть одна фраза будет обрывистой, без подлежащего, как в устной речи.",
  "Чередуй: средняя фраза, короткая, длинная, короткая.",
];
const RHYTHM_EN = [
  "After a long sentence put a very short one (2-4 words), then a longer one again.",
  "Two short lines in a row, then one long sentence with a vivid detail.",
  "Make one sentence a little uneven: an aside or a clarification in parentheses.",
  "Let one sentence be clipped, like in speech.",
  "Alternate: medium, short, long, short.",
];
const LEXICON_RU = [
  "В речи героев допускай разговорные слова и недоговорённость.",
  "Используй одну бытовую деталь вместо абстрактного слова.",
  "Одну мысль скажи прямо и просто, без красивой формулировки.",
  "Допусти одно простое слово вместо канцелярского («сказал» вместо «сообщил»).",
];
const LEXICON_EN = [
  "Let characters speak plainly, with a little understatement.",
  "Use one everyday detail instead of an abstract word.",
  "Say one thought directly, with no polished phrasing.",
  "Prefer a simple word to a formal one ('said' not 'stated').",
];
/** Наборы эмодзи для строки подписки в старом сценарном шаблоне: каждый раз другой. */
export const SUBSCRIBE_EMOJI = ["❤️", "🔥", "👉", "✨", "🙌", "💬"] as const;

export type StyleVariant = {
  /** Строка для блока правил промпта: ритм и лексика этой генерации. */
  line: string;
  /** Эмодзи для строки подписки (только там, где шаблон разрешает эмодзи). */
  emoji: string;
};

function pick<T>(list: readonly T[], rng: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!;
}

/** Вариант стиля для одной генерации. rng подменяется в тестах. */
export function styleVariant(lang: HookLang | "ru" | "en" = "ru", rng: () => number = Math.random): StyleVariant {
  const en = lang === "en";
  const rhythm = pick(en ? RHYTHM_EN : RHYTHM_RU, rng);
  const lexicon = pick(en ? LEXICON_EN : LEXICON_RU, rng);
  return {
    line: `${en ? "Style for this text" : "Стиль именно этого текста"}: ${rhythm} ${lexicon}`,
    emoji: pick(SUBSCRIBE_EMOJI, rng),
  };
}
