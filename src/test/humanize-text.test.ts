import { describe, expect, it } from "vitest";
import {
  countSuspectChars,
  detectLang,
  humanizeCaption,
  humanizeHook,
  humanizeText,
  markInvisible,
} from "@/lib/humanize-text";
import { findStockPhrases, liveStyleRules, styleVariant, SUBSCRIBE_EMOJI } from "@/lib/humanize-style";

const ZW = ["\u200B", "\u200C", "\u200E", "\u200F", "\u2060", "\u2061", "\u2062", "\u2063", "\u2064", "\uFEFF", "\u00AD", "\u180E", "\u202E", "\u2066"];

describe("humanizeText: невидимые символы", () => {
  it("убирает zero-width и родственные символы", () => {
    for (const ch of ZW) {
      expect(humanizeText(`при${ch}вет мир`)).toBe("привет мир");
    }
  });

  it("убирает теговые символы U+E0000-E007F и вариационные селекторы вне эмодзи", () => {
    const tag = String.fromCodePoint(0xe0041, 0xe0042, 0xe007f);
    const vs = String.fromCodePoint(0xe0100);
    expect(humanizeText(`текст${tag}${vs} дальше`)).toBe("текст дальше");
    expect(humanizeText("слово\uFE0F и\uFE0E ещё\uFE00")).toBe("слово и ещё");
  });

  it("убирает управляющие символы, но оставляет переносы строк", () => {
    expect(humanizeText("а\u0000б\u0007в\r\nг\u2028д")).toBe("абв\nг\nд");
  });

  it("ZWJ и VS16 внутри эмодзи сохраняются, лишние убираются", () => {
    const family = "👨\u200D👩\u200D👧";
    const heart = "❤\uFE0F";
    const fire = "❤\uFE0F\u200D🔥";
    expect(humanizeText(family)).toBe(family);
    expect(humanizeText(heart)).toBe(heart);
    expect(humanizeText(fire)).toBe(fire);
    expect(humanizeText("слово\u200Dслово")).toBe("словослово");
    expect(humanizeText("👨\u200D слово")).toBe("👨 слово");
  });

  it("keycap 1️⃣-5️⃣ не ломается", () => {
    const keycaps = ["1\uFE0F\u20E3", "2\uFE0F\u20E3", "3\uFE0F\u20E3", "4\uFE0F\u20E3", "5\uFE0F\u20E3"];
    const text = keycaps.map((k, i) => `${k} Блок ${i + 1}`).join("\n\n");
    expect(humanizeText(text)).toBe(text);
    // Невидимка рядом с keycap уходит, сам keycap остаётся.
    expect(humanizeText("1\uFE0F\u20E3\u200B Первое")).toBe("1\uFE0F\u20E3 Первое");
  });
});

describe("humanizeText: пробелы", () => {
  it("неразрывные и тонкие пробелы становятся обычными, двойные схлопываются", () => {
    expect(humanizeText("в\u00A02026\u202Fгоду\u2009было  много    людей\u3000тут")).toBe("в 2026 году было много людей тут");
  });

  it("убирает пробелы перед знаками и внутри скобок и ёлочек", () => {
    expect(humanizeText("Привет , мир ! Как дела ? ( да ) « так » ;")).toBe("Привет, мир! Как дела? (да) «так»;");
  });

  it("не трогает смайлик :) и сохраняет абзацы", () => {
    expect(humanizeText("Ну вот :)\n\n\n\nИ всё.  ")).toBe("Ну вот :)\n\nИ всё.");
  });
});

describe("humanizeText: тире и многоточие", () => {
  it("длинное и среднее тире становятся коротким", () => {
    expect(humanizeText("Он сказал — нет, а она – да")).toBe("Он сказал - нет, а она - да");
    expect(humanizeText("слово—слово")).toBe("слово - слово");
  });

  it("реплика в начале строки и диапазон цифр", () => {
    expect(humanizeText("— Привет\n— Пока")).toBe("- Привет\n- Пока");
    expect(humanizeText("за 10–20 минут, 5 — 7 дней")).toBe("за 10-20 минут, 5 - 7 дней");
  });

  it("дефис в словах не трогаем", () => {
    expect(humanizeText("прайс-лист и кто-то")).toBe("прайс-лист и кто-то");
  });

  it("символ многоточия и длинные цепочки точек - три точки", () => {
    expect(humanizeText("А утром… позвонил брат…")).toBe("А утром... позвонил брат...");
    expect(humanizeText("ну..... ладно. . . и всё")).toBe("ну... ладно... и всё");
  });
});

describe("humanizeText: кавычки", () => {
  it("в русском тексте ставит ёлочки вместо фигурных и прямых", () => {
    expect(humanizeText("Он сказал “нет” и \"ушёл\" , „молча“")).toBe("Он сказал «нет» и «ушёл», «молча»");
    expect(humanizeText("\"Это решаю я\", - сказала она")).toBe("«Это решаю я», - сказала она");
  });

  it("в английском тексте оставляет прямые кавычки и апострофы", () => {
    expect(humanizeText("Comment “GUIDE” and don’t wait")).toBe('Comment "GUIDE" and don\'t wait');
  });

  it("английский хук с русским кодовым словом остаётся английским", () => {
    expect(humanizeText("Free advice can grow your blog. Comment “ГАЙД”")).toBe('Free advice can grow your blog. Comment "ГАЙД"');
  });

  it("уже готовые ёлочки не меняются", () => {
    expect(humanizeText("Я бросил: «Ты мне рот закрываешь?»")).toBe("Я бросил: «Ты мне рот закрываешь?»");
  });

  it("определяет язык по буквам", () => {
    expect(detectLang("Привет world")).toBe("ru");
    expect(detectLang("Hello мир мир")).toBe("ru");
    expect(detectLang("Hello world")).toBe("en");
  });
});

describe("humanizeText: общие свойства", () => {
  it("идемпотентна", () => {
    const messy = "Привет\u200B , мир … “так” — вот\u00A0так...\u200D 1\uFE0F\u20E3 ok\n\n\n\n- “Ага”";
    const once = humanizeText(messy);
    expect(humanizeText(once)).toBe(once);
  });

  it("пустые значения дают пустую строку", () => {
    expect(humanizeText(null)).toBe("");
    expect(humanizeText(undefined)).toBe("");
    expect(humanizeText("  \u200B ")).toBe("");
  });

  it("не оставляет подозрительных символов", () => {
    const dirty = ZW.join("") + "а\u00A0б\u202Fв" + String.fromCodePoint(0xe0041);
    expect(Object.keys(countSuspectChars(humanizeText(dirty)))).toEqual([]);
  });

  it("markInvisible показывает метки, а keycap и ❤️ не считает мусором", () => {
    expect(markInvisible("а\u200Bб\u00A0в")).toBe("а[U+200B]б[U+00A0]в");
    expect(markInvisible("1\uFE0F\u20E3 ❤\uFE0F")).toBe("1\uFE0F\u20E3 ❤\uFE0F");
    expect(countSuspectChars("а\u200Bб\u200Bв\u00A0")).toEqual({ "U+200B": 2, "U+00A0": 1 });
  });

  it("humanizeHook и humanizeCaption дают тот же результат", () => {
    const t = "Он — молча…";
    expect(humanizeHook(t)).toBe(humanizeText(t));
    expect(humanizeCaption(t)).toBe(humanizeText(t));
  });

  it("сохраняет структуру сценарного описания: заголовок, блоки 1️⃣-5️⃣, мораль, вопрос", () => {
    const caption = [
      "Я РЕШИЛА, ЧТО ДОЧЬ КАПРИЗНИЧАЕТ.",
      "1\uFE0F\u20E3 Мы отмечали день рождения.\n«Ты опять всё портишь!»",
      "2\uFE0F\u20E3 Она молча отошла.",
      "5\uFE0F\u20E3 Вот чем всё кончилось.",
      "МОРАЛЬ: СНАЧАЛА СПРОСИ.",
      "А у тебя было такое?",
    ].join("\n\n");
    expect(humanizeCaption(`${caption}\u200B`)).toBe(caption);
  });
});

describe("правила стиля", () => {
  it("находит штампы", () => {
    expect(findStockPhrases("В мире, где всё быстро, давай разберёмся.")).toEqual(
      expect.arrayContaining(["в мире, где", "давай разберёмся"]),
    );
    expect(findStockPhrases("Это не просто совет, а система.")).toHaveLength(1);
    expect(findStockPhrases("Let's dive in: it's not just a tip, it's a game-changer")).toHaveLength(3);
    expect(findStockPhrases("Жена молча взяла телефон и вышла на балкон.")).toEqual([]);
  });

  it("правила стиля содержат запреты и не ломают шаблон", () => {
    const ru = liveStyleRules("ru");
    expect(ru).toContain("в мире, где");
    expect(ru).toContain("давай разберёмся");
    expect(ru).toContain("не просто X, а Y");
    expect(ru).toContain("списками из трёх");
    expect(ru).not.toMatch(/[\u2013\u2014]/);
    expect(liveStyleRules("en")).toContain("in a world where");
  });

  it("вариант стиля зависит от rng и всегда из заданных наборов", () => {
    const low = styleVariant("ru", () => 0);
    const high = styleVariant("ru", () => 0.999);
    expect(low.line).not.toBe(high.line);
    expect(SUBSCRIBE_EMOJI).toContain(low.emoji);
    expect(SUBSCRIBE_EMOJI).toContain(high.emoji);
    expect(low.line).not.toMatch(/[\u2013\u2014]/);
    const seen = new Set(Array.from({ length: 60 }, () => styleVariant("ru").line));
    expect(seen.size).toBeGreaterThan(3);
    expect(styleVariant("en", () => 0).line).toMatch(/^Style for this text/);
  });
});
