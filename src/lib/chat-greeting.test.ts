import { describe, expect, it } from "vitest";
import {
  acceptGeneratedGreeting,
  cleanFirstName,
  fallbackGreeting,
  greetingPrompt,
  greetingStep,
  moscowDayPart,
  type GreetingContext,
  type GreetingFacts,
} from "./chat-greeting";
import { mentionsProvider } from "./cabinet-help";
import { isChatSectionId } from "./cabinet-chat-links";

const base: GreetingFacts = {
  unpack: false,
  unpackStarted: false,
  backings: 0,
  reels: 0,
  toApprove: 0,
  socials: 0,
  planned: 0,
  published: 0,
  keywordBots: 0,
};

const ctx = (over: Partial<GreetingContext> = {}): GreetingContext => ({
  lang: "ru",
  kind: "greeting",
  question: "Тут?",
  dayPart: "night",
  moscowTime: "23:50",
  name: null,
  facts: base,
  nextPost: null,
  previous: [],
  ...over,
});

describe("живое приветствие", () => {
  it("шаг по состоянию аккаунта", () => {
    expect(greetingStep(base)).toBe("backings");
    expect(greetingStep({ ...base, backings: 3 })).toBe("build");
    expect(greetingStep({ ...base, backings: 3, reels: 4 })).toBe("socials");
    expect(greetingStep({ ...base, backings: 3, reels: 4, toApprove: 2 })).toBe("approve");
    expect(greetingStep({ ...base, backings: 3, reels: 4, socials: 1 })).toBe("schedule");
    expect(greetingStep({ ...base, backings: 3, reels: 4, socials: 1, planned: 2 })).toBe(
      "next_post",
    );
  });

  it("время суток по Москве", () => {
    expect(moscowDayPart(new Date("2026-12-07T20:50:00Z")).dayPart).toBe("night"); // 23:50 МСК
    expect(moscowDayPart(new Date("2026-12-07T05:00:00Z")).dayPart).toBe("morning"); // 08:00 МСК
    expect(moscowDayPart(new Date("2026-12-07T11:00:00Z")).dayPart).toBe("day");
    expect(moscowDayPart(new Date("2026-12-07T16:00:00Z")).dayPart).toBe("evening");
  });

  it("запасные варианты разные, под шаг, со ссылкой на раздел, без старой заготовки", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++)
      seen.add(fallbackGreeting(ctx({ facts: { ...base, backings: 2 } })));
    expect(seen.size).toBeGreaterThanOrEqual(3);
    for (const t of seen) {
      expect(t).not.toContain("Спрашивай что угодно про платформу");
      expect(t).not.toMatch(/[—–]/);
      expect(t).toMatch(/\(cabinet:[a-z]+\)/);
      expect(mentionsProvider(t)).toBe(false);
      for (const m of t.matchAll(/\(cabinet:([a-z]+)\)/g)) expect(isChatSectionId(m[1])).toBe(true);
      expect(t).not.toMatch(/\{[a-z]+\}/);
    }
  });

  it("не повторяет прошлый ответ", () => {
    const first = fallbackGreeting(ctx());
    for (let i = 0; i < 30; i++)
      expect(fallbackGreeting(ctx({ previous: [first] }))).not.toBe(first);
  });

  it("имя подставляется, мусор - нет", () => {
    expect(cleanFirstName("александр сергеев")).toBe("Александр");
    expect(cleanFirstName("dh1fcy9x@mail")).toBeNull();
    expect(cleanFirstName("")).toBeNull();
    const t = fallbackGreeting(ctx({ name: "Александр" }));
    expect(t).toContain("Александр");
  });

  it("проверка ответа модели", () => {
    const c = ctx();
    expect(
      acceptGeneratedGreeting(
        "Тут! Вечер добрый. Подложек пока нет - загрузи пару видео в [Цех](cabinet:studio).",
        c,
      ),
    ).toBeTruthy();
    expect(acceptGeneratedGreeting("Тут! Чем могу помочь?", c)).toBeNull();
    expect(acceptGeneratedGreeting("Тут — я здесь, смотри [Цех](cabinet:studio).", c)).toBe(
      "Тут - я здесь, смотри [Цех](cabinet:studio).",
    );
    expect(acceptGeneratedGreeting("Я тут, открой [сайт](https://example.com).", c)).toBeNull();
    expect(acceptGeneratedGreeting("Я тут, всё хорошо.", c)).toBeNull();
    const prev = "Тут! Загрузи видео в [Цех](cabinet:studio).";
    expect(acceptGeneratedGreeting(prev, ctx({ previous: [prev] }))).toBeNull();
  });

  it("промпт содержит контекст", () => {
    const p = greetingPrompt(
      ctx({ name: "Александр", nextPost: "завтра, 8 дек., 19:00", previous: ["Привет!"] }),
      "бодро",
    );
    expect(p.input).toContain("23:50");
    expect(p.input).toContain("Александр");
    expect(p.input).toContain("завтра, 8 дек., 19:00");
    expect(p.input).toContain("Привет!");
  });
});

describe("приветствие v2: ссылки и разнообразие", () => {
  it("чинит варианты ссылок модели до формата [Название](cabinet:id)", async () => {
    const { normalizeSectionLinks, linkBareSections } = await import("./chat-greeting");
    const { splitChatSectionLinks } = await import("./cabinet-chat-links");
    const cases = [
      "Открой [Цех](https://xreels.one/cabinet?section=studio).",
      "Открой [Цех](/cabinet?section=studio).",
      'Открой [Цех](cabinet:studio "Цех").',
      "Открой [Цех](cabinet: studio).",
      "Открой [**Цех**](cabinet:studio).",
      "Открой 【Цех】(cabinet:studio).",
      "Открой [Медиаплан](cabinet:calendar).",
    ];
    for (const c of cases) {
      const out = normalizeSectionLinks(c);
      expect(
        splitChatSectionLinks(out).some((p) => p.type === "link"),
        c + " -> " + out,
      ).toBe(true);
      expect(out).not.toContain("**");
    }
    expect(linkBareSections("Загрузи видео в Цех, и начнём.", "ru")).toBe(
      "Загрузи видео в [Цех](cabinet:studio), и начнём.",
    );
    expect(linkBareSections("Загляни в «Медиаплан».", "ru")).toContain(
      "[Медиаплан](cabinet:mediaplan)",
    );
    const already = "Открой [Цех](cabinet:studio) и Медиаплан.";
    expect(linkBareSections(already, "ru")).toBe(already);
  });

  it("рендер чата делает ссылку кнопкой раздела", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { ChatSectionText } = await import("@/components/cabinet/ChatSectionText");
    const { fallbackGreeting } = await import("./chat-greeting");
    for (let i = 0; i < 20; i++) {
      const t = fallbackGreeting(ctx({ facts: { ...base, backings: 2 } }));
      const html = renderToStaticMarkup(
        createElement(ChatSectionText, { text: t, onOpen: () => {} }),
      );
      expect(html, t).toContain('data-testid="chat-section-link"');
    }
  });

  it("не повторяет зачин прошлых ответов", async () => {
    const { fallbackGreeting, openingKey, repeatsOpening } = await import("./chat-greeting");
    const previous = [
      "Я тут! Загрузи видео в [Цех](cabinet:studio).",
      "На связи! Открой [Цех](cabinet:studio).",
    ];
    for (let i = 0; i < 40; i++) {
      const t = fallbackGreeting(ctx({ previous }));
      expect(repeatsOpening(t, previous), t).toBe(false);
    }
    expect(openingKey("Да, я тут - ночью.")).toBe("да я тут");
  });

  it("время суток - только иногда и не подряд", async () => {
    const { fallbackGreeting, mentionsDayPart } = await import("./chat-greeting");
    let withTime = 0;
    for (let i = 0; i < 200; i++) if (mentionsDayPart(fallbackGreeting(ctx()))) withTime++;
    expect(withTime).toBeLessThan(90);
    for (let i = 0; i < 40; i++) {
      const t = fallbackGreeting(
        ctx({ previous: ["Доброй ночи! Я на месте, открой [Цех](cabinet:studio)."] }),
      );
      expect(mentionsDayPart(t), t).toBe(false);
    }
  });
});
