import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OKI_CONTENT_TYPE_RULES_EN,
  OKI_CONTENT_TYPE_RULES_RU,
  OKI_HUMAN_WRITING_STANDARD_EN,
  OKI_HUMAN_WRITING_STANDARD_RU,
  OKI_REEL_HOOKS_MODULE_EN,
  OKI_REEL_HOOKS_MODULE_RU,
  OKI_SELF_CHECK_CHECKLIST_EN,
  OKI_SELF_CHECK_CHECKLIST_RU,
  buildOkiHumanWritingPrompt,
  buildReelCoverHookPromptBlock,
  detectOkiContentType,
  okiContentTypeGuidance,
} from "@/lib/oki-human-writing";
import { HUMANIZER_SYSTEM_PROMPT_RU, humanizeRussianText } from "@/lib/text-humanizer.server";
import { findStockPhrases, liveStyleRules } from "@/lib/humanize-style";
import { okiVideoAnalysisPromptRule } from "@/lib/oki-video-analysis";
import { reelIdeasPromptRule } from "@/lib/oki-reel-ideas";
import { briefHooksInput } from "@/lib/niche-hooks.server";
import { formatOkiParagraphs } from "@/lib/cabinet-help";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Стандарт естественного человеческого письма OKI (6 пунктов)", () => {
  it("1-3: опирается на Signs of AI writing, содержит жёсткие запреты и стиль OKI без длинных тире", () => {
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("Signs of AI writing");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("меняет правила игры");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("ключевой фактор");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("не X, а Y");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("Тройные перечисления");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("Повторы одной и той же мысли");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("лёгкая ирония без искусственных опечаток");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).toContain("на «ты»");
    expect(OKI_HUMAN_WRITING_STANDARD_RU).not.toMatch(/[\u2013\u2014]/);

    expect(HUMANIZER_SYSTEM_PROMPT_RU).toContain("Signs of AI writing");
    expect(HUMANIZER_SYSTEM_PROMPT_RU).toContain("мог ли так написать живой человек");
    expect(HUMANIZER_SYSTEM_PROMPT_RU).not.toMatch(/[\u2013\u2014]/);

    expect(liveStyleRules("ru")).toContain("Signs of AI writing");
    expect(liveStyleRules("ru")).toContain("меняет правила игры");
    expect(liveStyleRules("ru")).toContain("ключевой фактор");
    expect(liveStyleRules("ru")).not.toMatch(/[\u2013\u2014]/);
  });

  it("2: детерминированно чистит новые клише и тире в humanizeRussianText и находит их в findStockPhrases", () => {
    const cleaned = humanizeRussianText("В современном мире этот приём меняет правила игры — это ключевой фактор для роста.");
    expect(cleaned).not.toContain("В современном мире");
    expect(cleaned).not.toContain("меняет правила игры");
    expect(cleaned).not.toContain("ключевой фактор");
    expect(cleaned).not.toContain("—");
    expect(cleaned).toContain(" - ");

    const stock = findStockPhrases("Это меняет правила игры и ключевой фактор успеха.");
    expect(stock).toEqual(expect.arrayContaining(["меняет правила игры", "ключевой фактор"]));
  });

  it("4: модуль хуков для обложек Reels фиксирует 4 опоры (тема, аудитория, цель, содержание видео)", () => {
    expect(OKI_REEL_HOOKS_MODULE_RU).toContain("4 ОПОРЫ");
    expect(OKI_REEL_HOOKS_MODULE_RU).toContain("тема");
    expect(OKI_REEL_HOOKS_MODULE_RU).toContain("аудитория");
    expect(OKI_REEL_HOOKS_MODULE_RU).toContain("цель ролика");
    expect(OKI_REEL_HOOKS_MODULE_RU).toContain("фактическое содержание видео");
    expect(OKI_REEL_HOOKS_MODULE_RU).not.toMatch(/[\u2013\u2014]/);

    const block = buildReelCoverHookPromptBlock({
      topic: "Кофейня у дома",
      audience: "офисные сотрудники утром",
      goal: "охваты",
      videoContent: "бариста сонно наливает эспрессо в 7 утра",
      contentType: "meme",
    }, "ru");
    expect(block).toContain("1. Тема: Кофейня у дома");
    expect(block).toContain("2. Аудитория: офисные сотрудники утром");
    expect(block).toContain("3. Цель ролика: охваты");
    expect(block).toContain("4. Фактическое содержание видео: бариста сонно наливает эспрессо в 7 утра");
    expect(block).toContain("ЗАПРЕЩЕНО превращать мем в экспертный пост");
  });

  it("5: детектор и правила чётко разделяют 3 типа контента (мемный / личный / полезный)", () => {
    expect(detectOkiContentType("Сделай мемный ролик на охваты про утро понедельника")).toBe("meme");
    expect(detectOkiContentType("Хочу личную историю про свой опыт переезда")).toBe("personal");
    expect(detectOkiContentType("Нужен полезный разбор частой ошибки в рекламе")).toBe("useful");
    expect(detectOkiContentType("Придумай мемный и полезный ролик вместе")).toBeNull();
    expect(detectOkiContentType("Помоги с Reels")).toBeNull();

    expect(OKI_CONTENT_TYPE_RULES_RU).toContain("НЕ СМЕШИВАТЬ");
    expect(OKI_CONTENT_TYPE_RULES_RU).toContain("МЕМНЫЙ");
    expect(OKI_CONTENT_TYPE_RULES_RU).toContain("ЛИЧНЫЙ");
    expect(OKI_CONTENT_TYPE_RULES_RU).toContain("ПОЛЕЗНЫЙ");
    expect(OKI_CONTENT_TYPE_RULES_RU).not.toMatch(/[\u2013\u2014]/);
    expect(okiContentTypeGuidance("meme", "ru")).toContain("ЗАПРЕЩЕНО превращать мем");
    expect(okiContentTypeGuidance("personal", "ru")).toContain("ЛИЧНЫЙ");
    expect(okiContentTypeGuidance("useful", "ru")).toContain("ПОЛЕЗНЫЙ");
    expect(okiContentTypeGuidance(null, "ru")).toBe(OKI_CONTENT_TYPE_RULES_RU);
  });

  it("6: 7-пунктовая самопроверка встроена в OKI, видео-анализ, идеи и генерацию хуков", async () => {
    for (const num of ['1)', '2)', '3)', '4)', '5)', '6)', '7)']) {
      expect(OKI_SELF_CHECK_CHECKLIST_RU).toContain(num);
      expect(OKI_SELF_CHECK_CHECKLIST_EN).toContain(num);
    }
    expect(OKI_SELF_CHECK_CHECKLIST_RU).not.toMatch(/[\u2013\u2014]/);

    const videoRule = okiVideoAnalysisPromptRule(3, true, "ru");
    expect(videoRule).toContain(OKI_REEL_HOOKS_MODULE_RU);
    expect(videoRule).toContain(OKI_CONTENT_TYPE_RULES_RU);
    expect(videoRule).toContain(OKI_SELF_CHECK_CHECKLIST_RU);

    const ideaRule = reelIdeasPromptRule({ product: "Онлайн-школа", audience: "новички", about: "", portrait: "" }, "ru");
    expect(ideaRule).toContain(OKI_REEL_HOOKS_MODULE_RU);
    expect(ideaRule).toContain(OKI_CONTENT_TYPE_RULES_RU);
    expect(ideaRule).toContain(OKI_SELF_CHECK_CHECKLIST_RU);

    const hookInput = briefHooksInput({
      niche: "business",
      codeWord: "",
      product: "Консультации",
      audience: "владельцы малого бизнеса",
      tone: "ty",
      notes: ["в кадре разговор в машине"],
      lang: "ru",
    }, 3);
    expect(hookInput).toContain("МОДУЛЬ ХУКОВ ДЛЯ ОБЛОЖЕК REELS");
    expect(hookInput).toContain("2. Аудитория: владельцы малого бизнеса");
    expect(hookInput).toContain("4. Фактическое содержание видео: в кадре разговор в машине");

    const aiCallMod = await import("@/lib/ai-model-call.server");
    const spy = vi.spyOn(aiCallMod, "callAiModelText").mockResolvedValueOnce(
      JSON.stringify({ intent: "help", day: null, period: null, answer: "Разберём твой ролик прямо здесь." }),
    );
    const { classifyHelp } = await import("@/lib/cabinet-help.server");
    await classifyHelp("Придумай хук", { section: "chat" });
    const instructions = spy.mock.calls[0]![0].instructions;
    expect(instructions).toContain(OKI_HUMAN_WRITING_STANDARD_RU);
    expect(instructions).toContain(OKI_REEL_HOOKS_MODULE_RU);
    expect(instructions).toContain(OKI_CONTENT_TYPE_RULES_RU);
    expect(instructions).toContain(OKI_SELF_CHECK_CHECKLIST_RU);
  });

  it("EN-варианты и formatOkiParagraphs работают без регрессий", () => {
    const enPrompt = buildOkiHumanWritingPrompt({ lang: "en" });
    expect(enPrompt).toContain(OKI_HUMAN_WRITING_STANDARD_EN);
    expect(enPrompt).toContain(OKI_REEL_HOOKS_MODULE_EN);
    expect(enPrompt).toContain(OKI_CONTENT_TYPE_RULES_EN);
    expect(enPrompt).toContain(OKI_SELF_CHECK_CHECKLIST_EN);

    const wall = "Первая фраза. Вторая фраза. Третья фраза. Четвёртая фраза.";
    expect(formatOkiParagraphs(wall)).toBe("Первая фраза. Вторая фраза.\n\nТретья фраза. Четвёртая фраза.");
  });
});
