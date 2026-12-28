/**
 * Фонетическая подготовка русского текста промпта для видео-моделей со встроенной речью.
 * Чистая функция без сети: ударения, буква «ё», бренды по-русски. Исходный промпт в БД не меняется.
 */

import { applyStressDictionary } from "./russian-stress";

const CYR = /[а-яёА-ЯЁ]/;
const VOWELS = "аеёиоуыэюяАЕЁИОУЫЭЮЯ";

/** Только однозначные слова: вариант с «е» не является другим словом. */
const YO_WORDS: Record<string, string> = {
  еще: "ещё",
  трех: "трёх",
  четырех: "четырёх",
  приведет: "приведёт",
  начнет: "начнёт",
  возьмет: "возьмёт",
  пойдет: "пойдёт",
  дает: "даёт",
  идет: "идёт",
  создает: "создаёт",
  продает: "продаёт",
  серьезный: "серьёзный",
  серьезная: "серьёзная",
  серьезное: "серьёзное",
  серьезные: "серьёзные",
  серьезно: "серьёзно",
  надежный: "надёжный",
  надежная: "надёжная",
  надежное: "надёжное",
  надежные: "надёжные",
  надежно: "надёжно",
  четкий: "чёткий",
  четкая: "чёткая",
  четкое: "чёткое",
  четкие: "чёткие",
  четко: "чётко",
  легкий: "лёгкий",
  легкая: "лёгкая",
  легкое: "лёгкое",
  легкие: "лёгкие",
  съемка: "съёмка",
  съемки: "съёмки",
  съемку: "съёмку",
  съемкой: "съёмкой",
  съемок: "съёмок",
  съемке: "съёмке",
};

const matchCase = (src: string, repl: string): string => {
  if (src === src.toUpperCase() && src.length > 1) return repl.toUpperCase();
  const f = src.charAt(0);
  if (f && f === f.toUpperCase()) return repl.charAt(0).toUpperCase() + repl.slice(1);
  return repl;
};

const transformText = (text: string): string => {
  // Словарь брендов и частых омографов: «xReels» -> «икс-р+илс», «звонит» -> «звон+ит» и т.д.
  let t = applyStressDictionary(text);
  // Комбинируемое ударение после гласной -> заглавная гласная.
  t = t.replace(new RegExp("([" + VOWELS + "])\\u0301", "g"), (_m, v: string) => v.toUpperCase());
  // «+» перед гласной внутри или в начале кириллического слова.
  t = t.replace(
    new RegExp("(^|[а-яёА-ЯЁ]|[^0-9A-Za-zа-яёА-ЯЁ+\\s]|\\s)\\+([" + VOWELS + "])", "g"),
    (m, pre: string, v: string) => {
      return pre + v.toUpperCase();
    },
  );
  // Бренды по-русски.
  t = t.replace(/(^|[^\w@./])xreels\.one\b/gi, "$1икс рилс");
  t = t.replace(/(^|[^\w@./])xReels\b\.?/gi, "$1икс рилс");
  t = t.replace(/(^|[^\wа-яёА-ЯЁ@])(OKI|ОКИ)(?![\wа-яёА-ЯЁ])/g, "$1Оки");
  // Однозначная «ё».
  t = t.replace(/[а-яёА-ЯЁ]+/g, (w) => {
    const r = YO_WORDS[w.toLowerCase()];
    return r ? matchCase(w, r) : w;
  });
  return t;
};

/** URL и упоминания вида @Image1 / Audio1 не трогаем. */
const PROTECTED = /(https?:\/\/\S+|@?(?:Image|Audio|Video)\d+\b)/g;

export function prepareVideoSpeechPrompt(
  prompt: string,
  opts?: { audioEnabled?: boolean },
): string {
  if (!prompt || opts?.audioEnabled === false || !CYR.test(prompt)) return prompt;
  let out = "";
  let last = 0;
  for (const m of prompt.matchAll(PROTECTED)) {
    const i = m.index ?? 0;
    out += transformText(prompt.slice(last, i)) + m[0];
    last = i + m[0].length;
  }
  out += transformText(prompt.slice(last));
  return out;
}
