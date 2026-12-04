import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanCaption, cleanHookText } from "@/lib/workshop-drafts";
import { hookForVideo } from "@/lib/hook-text";
import { finalizeScenarioCaption, finalizeScenarioHook } from "@/lib/scenario-reels";
import { cleanScenarioCaption, cleanScenarioText } from "@/lib/scenario-samples";
import { countSuspectChars } from "@/lib/humanize-text";
import { styleVariant } from "@/lib/humanize-style";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

const DIRTY = "Привет\u200B,\u00A0мир \u2014 вот так\u2026 “да”\u200D\u2060";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("санитайзер на выходе генерации и перед публикацией", () => {
  it("публикация: в Zernio уходит чистое описание", async () => {
    const { createVideoPost } = await import("@/lib/zernio.server");
    const fn = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ post: { _id: "p1", status: "scheduled", platforms: [] } }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fn);
    await createVideoPost("k", {
      accounts: [{ id: "ig1", platform: "instagram" }],
      videoUrl: "https://example.com/v.mp4",
      caption: `1\uFE0F\u20E3 ${DIRTY}`,
      idempotencyKey: "x",
    });
    const body = JSON.parse(String(fn.mock.calls[0]![1]!.body)) as { content: string };
    expect(body.content).toBe("1\uFE0F\u20E3 Привет, мир - вот так... «да»");
    expect(Object.keys(countSuspectChars(body.content))).toEqual([]);
  });

  it("хук на видео: чистый и укладывается в лимит, обрезка тремя точками", () => {
    expect(hookForVideo(DIRTY)).toBe("Привет, мир - вот так... «да»");
    const long = hookForVideo(`${"слово ".repeat(60)}\u200B`);
    expect(long.endsWith("...")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(140);
  });

  it("заготовки «Цеха»: хук и описание чистятся при сохранении", () => {
    expect(cleanHookText(DIRTY)).toBe("Привет, мир - вот так... «да»");
    expect(cleanCaption(`${DIRTY}\n\n\n\n2\uFE0F\u20E3 Дальше`)).toBe("Привет, мир - вот так... «да»\n\n2\uFE0F\u20E3 Дальше");
  });

  it("сценарные ролики: абзацы, текст и описание чистятся, блоки 1️⃣-5️⃣ целы", () => {
    expect(cleanScenarioText(`А утром\u200B позвонил брат…\n\nОна молча — вышла…`)).toBe("А утром позвонил брат...\n\nОна молча - вышла...");
    const caption = ["1\uFE0F\u20E3 Раз", "2\uFE0F\u20E3 Два", "3\uFE0F\u20E3 Три", "4\uFE0F\u20E3 Четыре", "5\uFE0F\u20E3 Пять"].join("\n\n");
    expect(cleanScenarioCaption(`${caption}\u200B #тег`)).toBe(caption);
  });

  it("старый формат сценария: хук кончается «):», описание без мусора", () => {
    const hook = finalizeScenarioHook("Курьер привёз пиццу\u200B за 2 300 рублей. Клиент написал: “Не возвращай” (а утром позвонила ЖЕНА)…");
    expect(hook.endsWith("):")).toBe(true);
    expect(hook).toContain("«Не возвращай»");
    expect(Object.keys(countSuspectChars(hook))).toEqual([]);
    const caption = finalizeScenarioCaption("1\uFE0F\u20E3 Раз — два…\u200B", { handle: null });
    expect(caption).toBe("1\uFE0F\u20E3 Раз - два...");
  });
});

describe("промпты генерации", () => {
  it("сценарный промпт по образцам: правила живого стиля, вариант, три точки вместо «…»", async () => {
    const { sampleScenarioPrompt } = await import("@/lib/scenario-samples.server");
    const variant = styleVariant("ru", () => 0);
    const prompt = sampleScenarioPrompt(
      { niche: null, product: "маркетинг", audience: "", tone: "ty", notes: [], lang: "ru" },
      [{ code: "a", paragraphs: ["Раз.", "Два.", "Три..."], caption: "Описание", tags: [] }],
      variant,
    );
    expect(prompt).toContain(variant.line);
    expect(prompt).toContain("РОВНО 3 АБЗАЦА");
    expect(prompt).toContain("тремя точками «...»");
    expect(prompt).toContain("1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣");
    expect(prompt).not.toContain("многоточием");
  });

  it("повторный запрос, если в тексте штампы, а на последней попытке берёт как есть", async () => {
    const { generateSampleScenario } = await import("@/lib/scenario-samples.server");
    const caption =
      "ЗАГОЛОВОК ИСТОРИИ ПРО ЗАПУСК.\n\n" +
      ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"].map((b) => `${b} ${"Короткий абзац про запуск и команду. ".repeat(6)}`).join("\n\n") +
      "\n\nМОРАЛЬ ПРО ДОВЕРИЕ.\n\nА у тебя было такое?\n\n❤️ Подписывайся - здесь про маркетинг.";
    const P1 = "На планёрке при всей команде я сказала Ане, что она завалила запуск. Три года вместе, а тут минус двести заявок. «Хватит оправданий».";
    const P2 = "Она спокойно закрыла ноутбук и вышла.";
    const P3 = "А вечером позвонил подрядчик: оказывается, Аня трижды переносила дедлайн ради меня…";
    const answers = [
      JSON.stringify({ paragraphs: [P1, P2, P3], caption: `В мире, где всё быстро, давай разберёмся. ${caption}` }),
      JSON.stringify({ paragraphs: [P1, P2, P3], caption }),
    ];
    const prompts: string[] = [];
    const ask = vi.fn(async (_i: string, input: string) => {
      prompts.push(input);
      return answers.shift()!;
    });
    const item = await generateSampleScenario(
      { niche: null, product: "маркетинг", audience: "", tone: "ty", notes: [], lang: "ru" },
      [],
      new Set(),
      { ask, attempts: 3 },
    );
    expect(ask).toHaveBeenCalledTimes(2);
    expect(prompts[1]).toContain("штампы");
    expect(item.caption).not.toMatch(/в мире, где/i);
    expect(item.paragraphs[2]!.endsWith("...")).toBe(true);
  });

  it("запрос на хуки и подписи получает правила стиля", async () => {
    const sent: { instructions: string }[] = [];
    vi.doMock("@lovable.dev/ai-gateway", () => ({
      generateResponse: vi.fn(async (req: { instructions: string }) => {
        sent.push(req);
        return { output_text: JSON.stringify({ hooks: ["Я больше не снимаю\u200B…", "Хук два — тоже"], items: [] }) };
      }),
    }));
    const { generateBriefHooks } = await import("@/lib/niche-hooks.server");
    const hooks = await generateBriefHooks(
      { niche: null, codeWord: "ГАЙД", product: "", audience: "", tone: "ty", notes: [], lang: "ru" },
      2,
    );
    expect(hooks).toEqual(["Я больше не снимаю...", "Хук два - тоже"]);
    expect(sent[0]!.instructions).toContain("Стиль именно этого текста");
    expect(sent[0]!.instructions).toContain("давай разберёмся");
    expect(sent[0]!.instructions).not.toContain("temperature");
    vi.doUnmock("@lovable.dev/ai-gateway");
  });
});
