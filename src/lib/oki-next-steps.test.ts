import { describe, expect, it } from "vitest";
import { appGuideRu } from "./cabinet-help";
import {
  auditAskHandle,
  connectAccountGuide,
  fallbackOkiNextIds,
  okiChatSuggestionChips,
  okiChipGuideAnswer,
  okiNextPromptRule,
  parseInstagramHandle,
  parseOkiNextMarkup,
  resolveOkiNextChips,
  stripOkiNextMarkup,
  type OkiNextContext,
} from "./oki-next-steps";

const base: OkiNextContext = {
  lang: "ru",
  socials: 0,
  hasInstagram: false,
  paid: true,
  hasKnowledge: true,
};

describe("parseOkiNextMarkup", () => {
  it("reads a tag block and strips it from the visible text", () => {
    const parsed = parseOkiNextMarkup("Давай я сам соберу идеи.\n[[oki-next:neural,carousel,images]]");
    expect(parsed.text).toBe("Давай я сам соберу идеи.");
    expect(parsed.ids).toEqual(["neural", "carousel", "images"]);
  });

  it("reads a JSON block and ignores unknown ids", () => {
    const parsed = parseOkiNextMarkup('Готово. {"oki_next":["connect","nope","audit"]}');
    expect(parsed.text).toBe("Готово.");
    expect(parsed.ids).toEqual(["connect", "audit"]);
  });

  it("hides an unfinished tag so it never flashes while streaming", () => {
    expect(stripOkiNextMarkup("Сейчас сделаю. [[oki-next:conn")).toBe("Сейчас сделаю.");
    expect(stripOkiNextMarkup('Сейчас сделаю. {"oki_next":["neu')).toBe("Сейчас сделаю.");
  });
});

describe("fallbackOkiNextIds", () => {
  it("always returns 2-4 stage-aware actions", () => {
    const start = fallbackOkiNextIds(base);
    expect(start.length).toBeGreaterThanOrEqual(2);
    expect(start.length).toBeLessThanOrEqual(4);
    expect(start[0]).toBe("connect");

    const afterConnect = fallbackOkiNextIds({ ...base, lastUser: "Подключить аккаунт", socials: 1, hasInstagram: true });
    expect(afterConnect).toEqual(["audit", "neural", "carousel", "images"]);

    const afterAudit = fallbackOkiNextIds({ ...base, lastUser: "Сделать разбор аккаунта", socials: 1, hasInstagram: true });
    expect(afterAudit.slice(0, 3)).toEqual(["neural", "carousel", "images"]);

    const afterContent = fallbackOkiNextIds({ ...base, lastUser: "Создать видео нейросетями", socials: 1, hasInstagram: true });
    expect(afterContent[0]).toBe("mediaplan");
    expect(afterContent).toContain("variant");
  });

  it("keeps free users on backing and express unpack", () => {
    const ids = fallbackOkiNextIds({ ...base, paid: false, capabilitiesReply: true });
    expect(ids).toContain("backing");
    expect(ids).toContain("unpack");
    expect(ids.length).toBeLessThanOrEqual(4);
  });

  it("uses model ids when there are at least two, otherwise the fallback", () => {
    const fromModel = resolveOkiNextChips("Ок.\n[[oki-next:images,carousel]]", { ...base, socials: 1, hasInstagram: true });
    expect(fromModel.chips.map((c) => c.id)).toEqual(["images", "carousel"]);
    const fallback = resolveOkiNextChips("Ок.", base);
    expect(fallback.chips.length).toBeGreaterThanOrEqual(2);
    expect(fallback.chips[0]?.label).toBe("Подключить аккаунт");
  });

  it("не предлагает медиаплан без видеофайла и оставляет его, если видео есть", () => {
    const answer =
      "Скажи, что хочешь сделать: разобрать аккаунт, придумать Reels про продукт или найти нужную функцию. Начнём прямо в чате.\n\nСледующее задание: открой Статистику, посмотри охваты вышедших роликов и напиши мне, какие зашли лучше - подскажу, что снять дальше.";
    const textOnly = resolveOkiNextChips(answer, {
      ...base,
      socials: 1,
      hasInstagram: true,
      lastUser: "Сделай рилс",
      lastAnswer: answer,
    });
    expect(textOnly.chips.map((chip) => chip.id)).not.toContain("mediaplan");
    expect(textOnly.chips.length).toBeGreaterThanOrEqual(2);
    const withVideo = resolveOkiNextChips(answer, {
      ...base,
      socials: 1,
      hasInstagram: true,
      lastUser: "Сделай рилс\nВложение: ролик.mp4 [video]: storage://chat-attachments/u/ролик.mp4",
      lastAnswer: answer,
      hasVideo: true,
    });
    expect(withVideo.chips.map((chip) => chip.id)).toContain("mediaplan");
  });
});

describe("chip guides", () => {
  it("explains how to connect and includes the cabinet link", () => {
    const ru = connectAccountGuide("ru", false);
    expect(ru).toMatch(/\[Подключить аккаунт\]\(cabinet:socials\)/);
    expect(ru).toMatch(/Instagram или TikTok/);
    expect(ru).toMatch(/YouTube/);
    expect(ru).not.toMatch(/[—–]|тариф|Цех|\bвы\b/);
    const answer = okiChipGuideAnswer("Подключить аккаунт", null);
    expect(answer?.text).toContain("cabinet:socials");
  });

  it("asks only for a handle when no Instagram is connected", () => {
    const ask = okiChipGuideAnswer("Разобрать аккаунт", null);
    expect(ask?.text).toBe(auditAskHandle("ru"));
    expect(ask?.text).toMatch(/хватит ссылки/);
    expect(ask?.text).not.toMatch(/Got @|To run the full analysis/);
    expect(ask?.cta).toBeUndefined();
    const urlLang = okiChipGuideAnswer("https://www.instagram.com/demo.brand/", null, "ru");
    expect(urlLang).toBeNull();
    const ready = okiChipGuideAnswer("Разобрать аккаунт", { platform: "instagram" });
    expect(ready?.cta).toBe("analyze_account");
  });

  it("parses @handles and Instagram links", () => {
    expect(parseInstagramHandle("@demo.brand")).toBe("demo.brand");
    expect(parseInstagramHandle("https://instagram.com/demo.brand/")).toBe("demo.brand");
    expect(parseInstagramHandle("просто текст")).toBeNull();
  });
});

describe("кнопки макета чата OKI", () => {
  it("под ответом три шага, медиаплан только если в сообщении было видео", () => {
    expect(okiChatSuggestionChips("ru").map((c) => c.label)).toEqual([
      "Подключить аккаунт",
      "Разобрать аккаунт",
      "Придумать Reels",
    ]);
    expect(okiChatSuggestionChips("ru", "Сделай рилс").map((c) => c.id)).not.toContain("mediaplan");
    expect(okiChatSuggestionChips("ru", "Вложение: clip.mp4 [video]").map((c) => c.id)).toEqual([
      "connect",
      "audit",
      "ideas",
      "mediaplan",
    ]);
  });
});

describe("prompt rule", () => {
  it("is proactive, short-dash, and present in the system guide", () => {
    const rule = okiNextPromptRule();
    expect(rule).toMatch(/Давай я сам соберу/);
    expect(rule).toMatch(/\[\[oki-next:/);
    expect(rule).not.toMatch(/[—–]/);
    expect(appGuideRu()).toContain("[[oki-next:");
    expect(appGuideRu()).toMatch(/Давай я сам соберу/);
  });
});
