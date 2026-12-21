import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  OKI_EDITOR_SELF_CHECK_EN,
  OKI_EDITOR_SELF_CHECK_RU,
  OKI_NO_CLICKBAIT_RULE_EN,
  OKI_NO_CLICKBAIT_RULE_RU,
  OKI_STORY_FORMATS_EN,
  OKI_STORY_FORMATS_RU,
  OKI_STORYTELLING_COMPACT_EN,
  OKI_STORYTELLING_COMPACT_RU,
  OKI_STORYTELLING_CORE_EN,
  OKI_STORYTELLING_CORE_RU,
  buildOkiStorytellingPrompt,
  detectOkiStoryFormat,
  okiStoryFormatGuidance,
} from "@/lib/oki-storytelling";
import { buildOkiHumanWritingPrompt } from "@/lib/oki-human-writing";
import { reelIdeasPromptRule } from "@/lib/oki-reel-ideas";
import { okiVideoAnalysisPromptRule } from "@/lib/oki-video-analysis";

describe("Стандарт сценарного письма и сторителлинга OKI (7 пунктов + 5 форматов)", () => {
  it("включает все 7 пунктов стандарта в RU и EN промптах без длинных и средних тире", () => {
    const ru = buildOkiStorytellingPrompt({ lang: "ru" });
    const en = buildOkiStorytellingPrompt({ lang: "en" });

    expect(ru).toContain("1) СИЛЬНОЕ НАЧАЛО");
    expect(ru).toContain("2) РАЗВИТИЕ МЫСЛИ");
    expect(ru).toContain("3) СИЛЬНЫЙ ФИНАЛ");
    expect(ru).toContain("4) КОНФЛИКТ И ЛЮБОПЫТСТВО");
    expect(ru).toContain("5) РАЗНЫЕ СЦЕНАРНЫЕ ПОДХОДЫ ПО ФОРМАТАМ");
    expect(ru).toContain("6) РАБОТА КАК РЕДАКТОР");
    expect(ru).toContain("7) ВОВЛЕЧЕНИЕ НЕ РАВНО КЛИКБЕЙТ");
    expect(ru).not.toMatch(/[\u2013\u2014]/);

    expect(en).toContain("1) STRONG OPENING");
    expect(en).toContain("2) FORWARD MOTION");
    expect(en).toContain("3) STRONG ENDING");
    expect(en).toContain("4) CONFLICT & CURIOSITY");
    expect(en).toContain("5) DISTINCT DRAMATURGY BY FORMAT");
    expect(en).toContain("6) INTERNAL EDITOR PASS");
    expect(en).toContain("7) ENGAGEMENT IS NOT CLICKBAIT");
    expect(en).not.toMatch(/[\u2013\u2014]/);
  });

  it("описывает все 5 разных сценарных форматов (мем, личная история, полезный пост, экспертный разбор, сценарий Reels)", () => {
    for (const marker of ["Мем:", "Личная история:", "Полезный пост:", "Экспертный разбор:", "Сценарий Reels:"]) {
      expect(OKI_STORY_FORMATS_RU).toContain(marker);
    }
    for (const marker of ["Meme:", "Personal story:", "Useful post:", "Expert breakdown:", "Reels script:"]) {
      expect(OKI_STORY_FORMATS_EN).toContain(marker);
    }
  });

  it("корректно определяет формат запроса через detectOkiStoryFormat", () => {
    expect(detectOkiStoryFormat("Напиши сценарий Reels на 30 секунд")).toBe("reel_script");
    expect(detectOkiStoryFormat("Сделай экспертный разбор про ошибки в рекламе")).toBe("expert");
    expect(detectOkiStoryFormat("Придумай мемный пост про клиентов")).toBe("meme");
    expect(detectOkiStoryFormat("Напиши личную историю про выгорание")).toBe("personal");
    expect(detectOkiStoryFormat("Сделай полезный пост с чек-листом")).toBe("useful");
    expect(detectOkiStoryFormat("Привет, как дела")).toBeNull();
  });

  it("возвращает активную драматургию формата в okiStoryFormatGuidance и compact-режиме", () => {
    expect(okiStoryFormatGuidance("meme", "ru")).toContain("Активный формат - МЕМ");
    expect(okiStoryFormatGuidance("expert", "en")).toContain("Active format - EXPERT BREAKDOWN");
    const compactReel = buildOkiStorytellingPrompt({ lang: "ru", format: "reel_script", compact: true });
    expect(compactReel).toContain(OKI_STORYTELLING_COMPACT_RU);
    expect(compactReel).toContain("Активный формат - СЦЕНАРИЙ REELS");
    expect(compactReel).not.toMatch(/[\u2013\u2014]/);
  });

  it("поддерживает отключение блоков в buildOkiStorytellingPrompt", () => {
    const minimal = buildOkiStorytellingPrompt({
      lang: "ru",
      includeFormats: false,
      includeEditorCheck: false,
    });
    expect(minimal).toContain(OKI_STORYTELLING_CORE_RU);
    expect(minimal).toContain(OKI_NO_CLICKBAIT_RULE_RU);
    expect(minimal).not.toContain(OKI_STORY_FORMATS_RU);
    expect(minimal).not.toContain(OKI_EDITOR_SELF_CHECK_RU);
    expect(OKI_STORYTELLING_CORE_EN).not.toMatch(/[\u2013\u2014]/);
    expect(OKI_EDITOR_SELF_CHECK_EN).not.toMatch(/[\u2013\u2014]/);
    expect(OKI_NO_CLICKBAIT_RULE_EN).not.toMatch(/[\u2013\u2014]/);
    expect(OKI_STORYTELLING_COMPACT_EN).not.toMatch(/[\u2013\u2014]/);
  });

  it("вшивается в buildOkiHumanWritingPrompt по умолчанию и сохраняет остальные правила", () => {
    const fullRu = buildOkiHumanWritingPrompt({ lang: "ru" });
    expect(fullRu).toContain("СТАНДАРТ СЦЕНАРНОГО ПИСЬМА И СТОРИТЕЛЛИНГА");
    expect(fullRu).toContain("РАБОТА КАК РЕДАКТОР");
    expect(fullRu).toContain("ВОВЛЕЧЕНИЕ НЕ РАВНО КЛИКБЕЙТ");
    expect(fullRu).toContain("ВЫПОЛНЕНИЕ ЗАДАЧИ ЦЕЛИКОМ");
    expect(fullRu).not.toMatch(/[\u2013\u2014]/);

    const withoutStory = buildOkiHumanWritingPrompt({ lang: "ru", includeStorytelling: false });
    expect(withoutStory).not.toContain("СТАНДАРТ СЦЕНАРНОГО ПИСЬМА И СТОРИТЕЛЛИНГА");
  });

  it("подключён в генерацию идей Reels и анализ видео", () => {
    const ideasRu = reelIdeasPromptRule({ product: "кофейня", audience: "", about: "", portrait: "" }, "ru");
    const ideasEn = reelIdeasPromptRule({ product: "coffee shop", audience: "", about: "", portrait: "" }, "en");
    expect(ideasRu).toContain("СЦЕНАРНЫЙ СТАНДАРТ");
    expect(ideasEn).toContain("STORYTELLING STANDARD");

    const videoRule = okiVideoAnalysisPromptRule(1, true, "ru");
    expect(videoRule).toContain("СЦЕНАРНЫЙ СТАНДАРТ");
    expect(videoRule).toContain("СЦЕНАРИЙ REELS");
    expect(videoRule).not.toMatch(/[\u2013\u2014]/);
  });

  it("обучающий документ docs/oki-learning/screenwriting-storytelling-standard.md содержит все 7 пунктов и без длинных тире", () => {
    const doc = readFileSync(resolve(process.cwd(), "docs/oki-learning/screenwriting-storytelling-standard.md"), "utf8");
    expect(doc).toContain("1. Сильное начало");
    expect(doc).toContain("2. Развитие мысли");
    expect(doc).toContain("3. Сильный финал");
    expect(doc).toContain("4. Конфликт и любопытство");
    expect(doc).toContain("5. Разные сценарные подходы для 5 форматов");
    expect(doc).toContain("6. Работа как редактор");
    expect(doc).toContain("7. Вовлечение не равно кликбейт");
    expect(doc).not.toMatch(/[\u2013\u2014]/);
  });
});
