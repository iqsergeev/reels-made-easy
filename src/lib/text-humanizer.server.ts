/**
 * Серверная очистка и выравнивание русскоязычных ответов чатов xReels
 * (ассистент OKI и техподдержка на сайте):
 * - защищает ссылки, markdown-ссылки кабинета, код, пути, email, @упоминания, числа и маркеры;
 * - убирает машинные штампы, канцеляризмы, пустые вступления и невидимые символы;
 * - приводит длинные и средние тире к короткому «-» по правилу xReels;
 * - сохраняет структуру абзацев и списков.
 */

export const HUMANIZER_SYSTEM_PROMPT_RU = [
  "Правила живой речи (обязательно для ответов на русском; ориентир - Wikipedia «Signs of AI writing»):",
  "- Убирай сами структурные шаблоны ИИ-текста, а не меняй слова механически. Запрещены: раздувание значимости («меняет правила игры», «ключевой фактор»), общие красивые фразы, тройные списки ради ритма, повторы одной мысли, конструкция «не X, а Y», академический тон, канцелярит и шаблонные вступления/финалы («в современном мире», «давай разберёмся», «важно отметить», «подводя итог», «отличный вопрос», «с радостью помогу»).",
  "- Пиши простыми словами и короткими фразами с разным ритмом, с живыми разговорными оборотами и лёгкой иронией без искусственных опечаток; называй действия прямо («выгрузить», «чтобы», «сейчас»).",
  "- Начинай сразу с сути, сохраняй факты точно и не выдумывай детали; перед ответом проверь, мог ли так написать живой человек.",
  "- Всегда обращайся на «ты» и используй только короткое тире «-» (никогда длинное или среднее тире).",
].join("\n");

/** Невидимые и управляющие символы, которых не бывает в живом тексте. */
const INVISIBLE_CHARS =
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFEFF\uFFA0\uFFF9-\uFFFB]/g;

/** Нестандартные пробелы -> обычный пробел. */
const ODD_SPACES = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;

/** Все длинные и средние тире + знак минуса. */
const LONG_DASHES = /[\u2012\u2013\u2014\u2015\u2212]/g;

const PLACEHOLDER_PREFIX = "\uE000XR_KEEP_";
const PLACEHOLDER_SUFFIX = "\uE001";
const PLACEHOLDER_RE = /\uE000XR_KEEP_(\d+)\uE001/g;

/**
 * Шаблоны защищаемых фрагментов (в порядке приоритета):
 * fenced code, inline code, markdown-ссылки (включая cabinet:id), маркеры [[...]]/{{...}},
 * URL, email, @упоминания и файловые/API пути.
 */
const PROTECTED_PATTERNS: readonly RegExp[] = [
  /```[\s\S]*?```/g,
  /`[^`\n]+`/g,
  /\[[^\]\n]+\]\([^)\s]+\)/g,
  /\[\[[^\]\n]+\]\]/g,
  /\{\{[^}\n]+\}\}/g,
  /https?:\/\/[^\s<>"')\]]+/gi,
  /\bwww\.[^\s<>"')\]]+/gi,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /(?<![A-Za-z0-9_])@[A-Za-z0-9_]{2,}/g,
  /(?<![A-Za-z0-9_])\/(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+/g,
  /(?<![A-Za-z0-9_])(?:src|api|app|lib|routes|components|public)\/[A-Za-z0-9._/-]+/g,
];

function protectSpans(input: string): { text: string; spans: string[] } {
  const spans: string[] = [];
  let text = input;
  for (const pattern of PROTECTED_PATTERNS) {
    text = text.replace(pattern, (match) => {
      const idx = spans.length;
      spans.push(match);
      return `${PLACEHOLDER_PREFIX}${idx}${PLACEHOLDER_SUFFIX}`;
    });
  }
  return { text, spans };
}

function restoreSpans(input: string, spans: readonly string[]): string {
  if (!spans.length) return input;
  return input.replace(PLACEHOLDER_RE, (_, rawIdx: string) => {
    const idx = Number(rawIdx);
    return Number.isInteger(idx) && idx >= 0 && idx < spans.length ? spans[idx]! : "";
  });
}

function normalizeTypography(input: string): string {
  let out = input
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE_CHARS, "")
    .replace(ODD_SPACES, " ")
    // Диапазоны чисел через длинное/среднее тире -> плотный дефис (10–20 -> 10-20)
    .replace(/(\d)[ \t]*[\u2012\u2013\u2014\u2015\u2212][ \t]*(\d)/g, "$1-$2")
    // Остальные длинные/средние тире -> короткое тире с пробелами
    .replace(LONG_DASHES, " - ")
    // Многоточие -> три точки
    .replace(/\u2026/g, "...")
    .replace(/\.{4,}/g, "...");

  // Сохраняем маркер списка «- » в начале строки, а внутри строки выравниваем « - »
  out = out
    .split("\n")
    .map((line) => {
      const listMatch = /^([ \t]*[-*]\s+)(.*)$/.exec(line);
      if (listMatch) {
        const prefix = listMatch[1]!;
        const rest = listMatch[2]!
          .replace(/[ \t]+-[ \t]+/g, " - ")
          .replace(/[ \t]{2,}/g, " ")
          .trimEnd();
        return `${prefix}${rest}`;
      }
      return line
        .replace(/[ \t]+-[ \t]+/g, " - ")
        .replace(/[ \t]{2,}/g, " ")
        .trimEnd();
    })
    .join("\n");

  return out;
}

function matchCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  const first = source[0]!;
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement[0]!.toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function capitalizeSentenceStart(segment: string): string {
  return segment.replace(
    /^([\s"«„(]*)([а-яёa-z])/,
    (_, lead: string, ch: string) => `${lead}${ch.toUpperCase()}`,
  );
}

/**
 * Шаблонные пустые вступления в начале строки или предложения.
 * Удаляются только если после них есть продолжение текста.
 */
const EMPTY_OPENERS: readonly RegExp[] = [
  /(?:отличный|замечательный|прекрасный|хороший|классный)\s+вопрос[!.,:;\-\s]+/iu,
  /спасибо\s+за\s+(?:отличный|хороший|подробный)?\s*вопрос[!.,:;\-\s]+/iu,
  /(?:конечно,\s*)?(?:с\s+радостью|с\s+удовольствием)\s+помогу[!.,:;\-\s]+/iu,
  /в\s+современном\s+мире[,:;]?\s+/iu,
  /на\s+сегодняшний\s+день[,:;]?\s+/iu,
  /ни\s+для\s+кого\s+не\s+секрет,?\s+что\s+/iu,
  /(?:важно|стоит|следует|хотелось\s+бы)\s+отметить,?\s+что\s+/iu,
  /необходимо\s+подчеркнуть,?\s+что\s+/iu,
  /важно\s+понимать,?\s+что\s+/iu,
  /давайте\s+разбер[её]мся(?:\s+(?:подробнее|детальнее|по\s+порядку|на\s+конкретном\s+примере))?[!.,:;\-\s]+/iu,
  /сегодня\s+мы\s+(?:с\s+вами\s+)?(?:подробно\s+)?(?:разбер[её]м|поговорим\s+о\s+том)[,:;\s]+/iu,
  /а\s+теперь\s+самое\s+интересное[!.,:;\-\s]+/iu,
  /и\s+вот\s+что\s+произошло\s+дальше[!.,:;\-\s]+/iu,
  /таким\s+образом[,:;]?\s+/iu,
  /в\s+заключение[,:;]?\s+/iu,
  /подводя\s+итог(?:и)?[,:;]?\s+/iu,
  /подвед[её]м\s+итоги[!.,:;\-\s]+/iu,
  /в\s+конечном\s+сч[её]те[,:;]?\s+/iu,
  /безусловно,\s+/iu,
  /несомненно,\s+/iu,
];

function stripEmptyOpeners(input: string): string {
  // Работаем построчно, чтобы не задеть структуру абзацев и списков
  return input
    .split("\n")
    .map((line) => {
      let current = line;
      // Повторяем до 3 раз на случай сцепленных вступлений вроде «Отличный вопрос! Важно отметить, что ...»
      for (let pass = 0; pass < 3; pass++) {
        let changed = false;
        for (const opener of EMPTY_OPENERS) {
          // 1) В начале строки (с учётом маркера списка)
          const lineStartRe = new RegExp(
            `^([ \\t]*(?:[-*]\\s+|\\d+\\.\\s+)?)${opener.source}(.+)`,
            "iu",
          );
          const m = lineStartRe.exec(current);
          if (m && m[2]!.trim().length > 0) {
            current = `${m[1]!}${capitalizeSentenceStart(m[2]!)}`;
            changed = true;
            break;
          }
          // 2) После конца предыдущего предложения (. ! ?)
          const midRe = new RegExp(`([.!?]\\s+)${opener.source}(.+)`, "iu");
          const m2 = midRe.exec(current);
          if (m2 && m2[2]!.trim().length > 0) {
            const idx = m2.index;
            const before = current.slice(0, idx);
            current = `${before}${m2[1]!}${capitalizeSentenceStart(m2[2]!)}`;
            changed = true;
            break;
          }
        }
        if (!changed) break;
      }
      return current;
    })
    .join("\n");
}

type PhraseRule = readonly [RegExp, string | ((...args: string[]) => string)];

/**
 * Канцеляризмы и кальки -> живой русский с сохранением грамматики и смысла.
 * Используем (?<![а-яёА-ЯЁ]) / (?![а-яёА-ЯЁ]) вместо \b, так как \b в JS не работает с кириллицей.
 */
const PHRASE_RULES: readonly PhraseRule[] = [
  [/(?<![а-яёА-ЯЁ])осуществляется\s+отправка(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "отправляется")],
  [/(?<![а-яёА-ЯЁ])осуществить\s+выгрузку(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "выгрузить")],
  [/(?<![а-яёА-ЯЁ])осуществить\s+загрузку(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "загрузить")],
  [/(?<![а-яёА-ЯЁ])осуществить\s+проверку(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "проверить")],
  [/(?<![а-яёА-ЯЁ])осуществить\s+настройку(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "настроить")],
  [/(?<![а-яёА-ЯЁ])осуществить\s+переход(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "перейти")],
  [/(?<![а-яёА-ЯЁ])осуществлять\s+управление(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "управлять")],
  [/(?<![а-яёА-ЯЁ])в\s+целях\s+предотвращения(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "чтобы избежать")],
  [/(?<![а-яёА-ЯЁ])в\s+целях\s+повышения(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "чтобы повысить")],
  [/(?<![а-яёА-ЯЁ])в\s+целях\s+обеспечения(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "чтобы обеспечить")],
  [/(?<![а-яёА-ЯЁ])в\s+целях\s+экономии(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "чтобы сэкономить")],
  [/(?<![а-яёА-ЯЁ])данный\s+функционал(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "эта функция")],
  [/(?<![а-яёА-ЯЁ])данная\s+функция\s+позволяет\s+пользователям(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "здесь можно")],
  [/(?<![а-яёА-ЯЁ])позволяет\s+пользователям(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "позволяет")],
  [/(?<![а-яёА-ЯЁ])да[её]т\s+возможность\s+понять(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "поможет понять")],
  [/(?<![а-яёА-ЯЁ])имеет\s+возможность\s+вносить\s+изменения(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "может менять")],
  [/(?<![а-яёА-ЯЁ])у\s+(?:тебя|вас)\s+есть\s+возможность(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "ты можешь")],
  [/(?<![а-яёА-ЯЁ])у\s+него\s+есть\s+возможность(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "он может")],
  [/(?<![а-яёА-ЯЁ])проанализировать\s+внес[её]нные\s+изменения(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "сравнить правки")],
  [/(?<![а-яёА-ЯЁ])выявить\s+закономерности(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "найти закономерности")],
  [/(?<![а-яёА-ЯЁ])в\s+считанн?ые\s+секунды(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "за пару секунд")],
  [
    /(?<![а-яёА-ЯЁ])бесшовн(ый|ая|ое|ые|о|ого|ому|ым|ом|ую|ой|ых|ыми)(?![а-яёА-ЯЁ])/gi,
    (m, end) => matchCase(m, `плавн${end}`),
  ],
  [
    /(?<![а-яёА-ЯЁ])максимально\s+эффективн(ый|ая|ое|ые|о|ого|ому|ым|ом|ую|ой|ых|ыми)(?![а-яёА-ЯЁ])/gi,
    (m, end) => matchCase(m, `эффективн${end}`),
  ],
  [/(?<![а-яёА-ЯЁ])выйти\s+на\s+новый\s+уровень(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "вырасти")],
  [/(?<![а-яёА-ЯЁ])изменит\s+правила\s+игры(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "сильно поможет")],
  [/(?<![а-яёА-ЯЁ])меняет\s+правила\s+игры(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "сильно меняет дело")],
  [/(?<![а-яёА-ЯЁ])является\s+ключевым\s+фактором(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "главное")],
  [/(?<![а-яёА-ЯЁ])ключевой\s+фактор(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "главное")],
  [/(?<![а-яёА-ЯЁ])в\s+рамках\s+данного(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "в этом")],
  [/(?<![а-яёА-ЯЁ])в\s+рамках\s+данной(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "в этой")],
  [/(?<![а-яёА-ЯЁ])в\s+случае\s+возникновения(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "если появятся")],
  [/(?<![а-яёА-ЯЁ])при\s+возникновении(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "если появятся")],
  [/(?<![а-яёА-ЯЁ])на\s+постоянной\s+основе(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "постоянно")],
  [/(?<![а-яёА-ЯЁ])в\s+автоматическом\s+режиме(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "автоматически")],
  [/(?<![а-яёА-ЯЁ])в\s+ручном\s+режиме(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "вручную")],
  [/(?<![а-яёА-ЯЁ])на\s+данный\s+момент(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "сейчас")],
  [/(?<![а-яёА-ЯЁ])для\s+того,?\s+чтобы(?![а-яёА-ЯЁ])/gi, (m) => matchCase(m, "чтобы")],
  [
    /(?<![а-яёА-ЯЁ])с\s+целью\s+(помочь|ускорить|упростить|проверить|исправить|улучшить|сохранить|получить)(?![а-яёА-ЯЁ])/gi,
    (m, verb) => matchCase(m, `чтобы ${verb}`),
  ],
];

function applyPhraseRules(input: string): string {
  let out = input;
  for (const [re, replacement] of PHRASE_RULES) {
    out = typeof replacement === "string" ? out.replace(re, replacement) : out.replace(re, replacement);
  }
  return out;
}

function polishWhitespace(input: string): string {
  return input
    .split("\n")
    .map((line) => {
      const listMatch = /^([ \t]*(?:[-*]\s+|\d+\.\s+))(.*)$/.exec(line);
      const prefix = listMatch ? listMatch[1]! : "";
      const body = listMatch ? listMatch[2]! : line;
      const cleanedBody = body
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/([(\[«])\s+/g, "$1")
        .replace(/\s+([)\]»])/g, "$1")
        .trimEnd();
      return `${prefix}${cleanedBody}`;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Пропускает исходящий текст ответа через правила живой речи xReels.
 * Безопасно сохраняет URL, markdown-ссылки, код, пути, email, @упоминания, числа и списки.
 */
export function humanizeRussianText(text: string): string {
  if (!text) return "";
  const { text: protectedText, spans } = protectSpans(text);
  const typoClean = normalizeTypography(protectedText);

  const hasCyrillic = /[а-яё]/i.test(typoClean);
  const processed = hasCyrillic
    ? polishWhitespace(applyPhraseRules(stripEmptyOpeners(typoClean)))
    : polishWhitespace(typoClean);

  const restored = restoreSpans(processed, spans);
  if (!restored.trim()) {
    return restoreSpans(polishWhitespace(typoClean), spans);
  }
  return restored;
}
