import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  SCENARIO_SAMPLES_MIN,
  cleanScenarioText,
  collectedStatus,
  copiedRun,
  fitParagraph,
  hasBannedWords,
  joinScenarioText,
  normalizeScenarioParagraphs,
  pickScenarioSamples,
  planSheetSync,
  reelCodeFromUrl,
  sampleTags,
  samplesRuns,
  scenarioParagraphProblems,
  sheetReelCodes,
  splitCaption,
  splitScenarioText,
  usableSample,
  type ScenarioSample,
} from "@/lib/scenario-samples";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

const SQL = readFileSync("drizzle/migrations/0057_scenario_samples.sql", "utf8");

/** Образцы из сида миграции: настоящие тексты из таблицы владельца. */
function seedSamples(): ScenarioSample[] {
  const out: ScenarioSample[] = [];
  const re =
    /\(\s*'([A-Za-z0-9_-]+)', '[^']+', ARRAY\[((?:'(?:[^']|'')*'(?:, )?)+)\]::text\[\], '((?:[^']|'')*)'/g;
  for (const m of SQL.matchAll(re)) {
    const paragraphs = [...m[2]!.matchAll(/'((?:[^']|'')*)'/g)].map((x) =>
      x[1]!.replace(/''/g, "'"),
    );
    const caption = m[3]!.replace(/''/g, "'");
    out.push({ code: m[1]!, paragraphs, caption, tags: sampleTags(paragraphs, caption) });
  }
  return out;
}

const P1 =
  "На планёрке при всей команде я сказала Ане, что она завалила запуск. Три года вместе работаем, а тут - минус двести заявок. «Хватит оправданий».";
const P2 = "Она спокойно закрыла ноутбук и вышла из переговорной.";
const P3 = "А вечером позвонил подрядчик: оказывается, Аня трижды переносила дедлайн ради меня…";
/** Санитайзер пишет три точки вместо символа «…»: в базе и на видео - вид P3_DOTS. */
const P3_DOTS = P3.replace("…", "...");

describe("sheet", () => {
  it("reads reel codes from column A, drops ?lqvp tails and repeats", () => {
    const csv = [
      '"https://www.instagram.com/reel/DVWKgDpjD9X/?lqvp=MWw1cjl1ZG5jMGwyZQ=="',
      '"https://www.instagram.com/reel/DW6aij9sCRm/?fqnt=MTZ3YzFwMnh5eGlsMg==","x"',
      "",
      "not a link",
      "https://instagram.com/reels/DVWKgDpjD9X/",
      "https://www.instagram.com/yurilevitas/reel/DgYejytNw7b/",
    ].join("\n");
    expect(sheetReelCodes(csv)).toEqual([
      { code: "DVWKgDpjD9X", url: "https://www.instagram.com/reel/DVWKgDpjD9X/" },
      { code: "DW6aij9sCRm", url: "https://www.instagram.com/reel/DW6aij9sCRm/" },
      { code: "DgYejytNw7b", url: "https://www.instagram.com/reel/DgYejytNw7b/" },
    ]);
    expect(reelCodeFromUrl("https://example.com/x")).toBeNull();
  });

  it("new links go to pending, removed ones become inactive, returning ones come back", () => {
    const plan = planSheetSync(
      [
        { code: "AAAAA1", url: "u1" },
        { code: "BBBBB2", url: "u2" },
        { code: "CCCCC3", url: "u3" },
      ],
      [
        { reel_code: "AAAAA1", status: "active", paragraphs: ["a"] },
        { reel_code: "CCCCC3", status: "inactive", paragraphs: ["c"] },
        { reel_code: "DDDDD4", status: "active", paragraphs: ["d"] },
        { reel_code: "EEEEE5", status: "inactive", paragraphs: [] },
      ],
    );
    expect(plan.add.map((a) => a.code)).toEqual(["BBBBB2"]);
    expect(plan.reactivate).toEqual([{ code: "CCCCC3", status: "active" }]);
    expect(plan.deactivate).toEqual(["DDDDD4"]);
  });

  it("collected sample without text on the frame or caption needs review", () => {
    expect(collectedStatus(["a"], "b")).toBe("active");
    expect(collectedStatus([], "b")).toBe("review");
    expect(collectedStatus(["a"], " ")).toBe("review");
  });

  it("splits hashtags off the caption", () => {
    expect(splitCaption("Текст\n\n#один #два_три")).toEqual({
      caption: "Текст",
      hashtags: ["#один", "#два_три"],
    });
  });
});

describe("seeded samples", () => {
  const samples = seedSamples();
  it("all 34 reels from the sheet are in the migration, 32 of them usable (3 paragraphs)", () => {
    expect(samples).toHaveLength(34);
    expect(samples.filter(usableSample).length).toBe(32);
    expect(samples.filter(usableSample).length).toBeGreaterThanOrEqual(SCENARIO_SAMPLES_MIN);
  });

  it("picks 5-8 samples, closer to the client's themes first, at most two with one ending", () => {
    const picked = pickScenarioSamples(
      samples,
      "Семейный психолог для родителей подростков",
      6,
      () => 0.5,
    );
    expect(picked.length).toBe(6);
    expect(picked.every(usableSample)).toBe(true);
    expect(picked.every((s) => s.tags.includes("family"))).toBe(true);
    expect(pickScenarioSamples(samples, "x", 20).length).toBe(8);
    expect(pickScenarioSamples(samples, "x", 1).length).toBe(5);
  });

  it("4 words in a row from a sample count as a copy", () => {
    const runs = samplesRuns(samples);
    const sample = samples.find(usableSample)!;
    const copied = `Совсем новая история. ${sample.paragraphs[1]}`;
    expect(copiedRun(copied, runs)).not.toBeNull();
    expect(copiedRun([P1, P2, P3].join(" "), runs)).toBeNull();
    // Одни служебные слова - не копия.
    expect(copiedRun("и я понял что", new Set(["и я понял что"]))).toBeNull();
    // Ходовой маркер времени из третьего абзаца - не копия (из-за него «Цех» отвечал «Не получилось написать сценарии»).
    expect(
      copiedRun("А на следующий день он не пришёл...", new Set(["а на следующий день"])),
    ).toBeNull();
    expect(copiedRun("а 3 весь день я молчал", new Set(["3 весь день я"]))).toBeNull();
    expect(copiedRun("он молча положил ключи на стол", new Set(["он молча положил ключи"]))).toBe(
      "он молча положил ключи",
    );
  });
});

describe("fitParagraph", () => {
  it("drops trailing sentences until it fits and keeps the first one", () => {
    const p = "Первое предложение про дело. Второе предложение про другое. Третье предложение тоже длинное.";
    expect(fitParagraph(p, 200)).toBe(p);
    expect(fitParagraph(p, 62)).toBe("Первое предложение про дело. Второе предложение про другое.");
    expect(fitParagraph(p, 10)).toBe(p);
    expect(fitParagraph("Раз. Два. Потом он ушёл...", 11)).toBe("Раз. Два...");
  });
});

describe("paragraphs", () => {
  it("three paragraphs within limits, the third ends with an ellipsis", () => {
    const ps = normalizeScenarioParagraphs([P1, P2, "А вечером позвонил подрядчик..."]);
    expect(ps[2]!.endsWith("...")).toBe(true);
    expect(ps[2]!.endsWith("....")).toBe(false);
    expect(ps[2]!.endsWith("......")).toBe(false);
    expect(scenarioParagraphProblems(normalizeScenarioParagraphs([P1, P2, P3]))).toEqual([]);
    // Валидатор принимает оба вида: «…» и три точки.
    expect(scenarioParagraphProblems([P1, P2, P3])).toEqual([]);
    expect(scenarioParagraphProblems([P1, P2, P3_DOTS])).toEqual([]);
    expect(scenarioParagraphProblems([P1, P2, "А вечером позвонил подрядчик."])).toContain("p3_ellipsis");
    expect(scenarioParagraphProblems([P1, P2])).toEqual(["count"]);
    expect(scenarioParagraphProblems([P1 + P1, P2, P3])).toContain("p1_long");
  });

  it("long dashes become short ones", () => {
    expect(normalizeScenarioParagraphs(["а — б", "в – г", "д"])).toEqual(["а - б", "в - г", "д..."]);
  });

  it("paragraphs are stored with a blank line between them and survive cleaning", () => {
    const text = joinScenarioText([P1, P2, P3]);
    expect(splitScenarioText(cleanScenarioText(text))).toEqual([P1, P2, P3_DOTS]);
  });

  it("no «ниша» and no third-party names", () => {
    expect(hasBannedWords("моя ниша - фитнес")).toBe(true);
    expect(hasBannedWords("я спросил у ChatGPT")).toBe(true);
    expect(hasBannedWords("моё направление - фитнес")).toBe(false);
  });
});

describe("generation", () => {
  const samples = seedSamples().filter(usableSample);
  const caption =
    "ПОДЧИНЁННАЯ ЗАВАЛИЛА ЗАПУСК, А ПОТОМ ВЫЯСНИЛОСЬ, КТО ЕГО СПАС.\n\n" +
    ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"]
      .map(
        (b) => `${b} ${"Короткий абзац истории про запуск и команду, без лишних слов. ".repeat(4)}`,
      )
      .join("\n\n") +
    "\n\nДОВЕРЯЙ ЛЮДЯМ, КОТОРЫЕ МОЛЧА ДЕЛАЮТ РАБОТУ.\n\nА у тебя было такое?\n\n❤️ Подписывайся - здесь про маркетинг без воды.";

  it("writes again when the answer copies a sample, then returns 3 paragraphs and the caption", async () => {
    const { generateSampleScenario } = await import("@/lib/scenario-samples.server");
    const copy = samples[0]!.paragraphs;
    const answers = [
      JSON.stringify({ paragraphs: copy, caption }),
      JSON.stringify({ paragraphs: [P1, P2, P3], caption: `${caption} #маркетинг` }),
    ];
    const prompts: string[] = [];
    const ask = vi.fn(async (_i: string, input: string) => {
      prompts.push(input);
      return answers.shift()!;
    });
    const item = await generateSampleScenario(
      { niche: null, product: "маркетинг", audience: "", tone: "ty", notes: [], lang: "ru" },
      samples.slice(0, 6),
      samplesRuns(samples),
      { ask, attempts: 3 },
    );
    expect(ask).toHaveBeenCalledTimes(2);
    expect(prompts[1]).toContain("совпадение с образцом");
    expect(item.paragraphs).toEqual([P1, P2, P3_DOTS]);
    expect(item.caption).not.toContain("#");
    expect(prompts[0]).toContain("РОВНО 3 АБЗАЦА");
    expect(prompts[0]).toContain("Образец 6");
  });

  it("gives up after the attempts when the limits are never met", async () => {
    const { generateSampleScenario } = await import("@/lib/scenario-samples.server");
    const ask = vi.fn(async () => JSON.stringify({ paragraphs: [P1], caption }));
    await expect(
      generateSampleScenario(
        { niche: null, product: "", audience: "", tone: "ty", notes: [], lang: "ru" },
        samples.slice(0, 5),
        new Set(),
        { ask, attempts: 2 },
      ),
    ).rejects.toThrow();
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
