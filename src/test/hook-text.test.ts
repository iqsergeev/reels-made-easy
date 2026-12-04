import { describe, expect, it } from "vitest";
import {
  DEFAULT_CODE_WORD,
  HOOK_TEXT_MAX,
  captionWord,
  codeWordCall,
  extractTrailingCallWord,
  finalizeHooks,
  hookForVideo,
  normalizeCodeWord,
  optionalCodeWord,
  optionalReward,
  reelCaption,
  sanitizeDashes,
  stripCodeWordCall,
  stripLeadingHook,
  templateHooks,
} from "@/lib/hook-text";

describe("code word", () => {
  it("normalizes to one uppercase word and defaults to ГАЙД", () => {
    expect(normalizeCodeWord(" гайд! ")).toBe("ГАЙД");
    expect(normalizeCodeWord("план 2026")).toBe("ПЛАН2026");
    expect(normalizeCodeWord("")).toBe(DEFAULT_CODE_WORD);
    expect(normalizeCodeWord("«»!!")).toBe(DEFAULT_CODE_WORD);
  });
  it("optionalCodeWord leaves an empty value empty", () => {
    expect(optionalCodeWord("")).toBe("");
    expect(optionalCodeWord("  ")).toBe("");
    expect(optionalCodeWord("гайд")).toBe("ГАЙД");
  });
});

describe("hook for video and caption", () => {
  it("strips a trailing Russian or English comment call from the hook", () => {
    expect(
      stripCodeWordCall("Ты продаёшь часы консультаций, а клиент ищет решение. Напиши «ГАЙД» в комментариях"),
    ).toBe("Ты продаёшь часы консультаций, а клиент ищет решение.");
    expect(stripCodeWordCall("Ошибка. Напишите «УХОД» в комментариях.")).toBe("Ошибка.");
    expect(stripCodeWordCall("This is the hook. Comment “GUIDE”")).toBe("This is the hook.");
    expect(stripCodeWordCall("Напиши «ГАЙД» в комментариях")).toBe("");
  });
  it("does not strip an ordinary sentence that is not the comment call", () => {
    expect(hookForVideo("Пиши ГАЙД — пришлю чек-лист")).toBe("Пиши ГАЙД - пришлю чек-лист");
    expect(hookForVideo("Напиши мне в директ")).toBe("Напиши мне в директ");
  });
  it("builds a caption from the offer and call, without repeating the hook", () => {
    expect(reelCaption("Эта ошибка старит на пять лет", "уход")).toBe("Напиши «УХОД» в комментариях");
    expect(reelCaption("Ошибка", "уход", "ru", "vy")).toBe("Напишите «УХОД» в комментариях");
    expect(reelCaption("Fresh hook", "guide", "en")).toBe("Comment “GUIDE”");
    expect(reelCaption("Просто хук", "")).toBe("");
    expect(reelCaption("Хук. Напиши «ГАЙД» в комментариях", "")).toBe("");
    expect(reelCaption("Хук", "гайд", "ru", "ty", "прайс-лист")).toBe(
      "Напиши «ГАЙД» в комментарии - пришлю прайс-лист",
    );
    expect(reelCaption("Hook", "guide", "en", "ty", "the price list")).toBe(
      "Comment “GUIDE” - I'll send the price list",
    );
  });
  it("takes the word for the caption from the asset or from an old hook that still has the call", () => {
    expect(captionWord("Хук", "план")).toBe("ПЛАН");
    expect(captionWord("Хук. Напиши «МЕНЮ» в комментариях", "")).toBe("МЕНЮ");
    expect(extractTrailingCallWord("Comment “SECRET”")).toBe("SECRET");
    expect(captionWord("Просто хук", "")).toBe("");
  });
  it("truncates a long hook without appending a call", () => {
    const hook = hookForVideo("а".repeat(300));
    expect(hook.length).toBeLessThanOrEqual(HOOK_TEXT_MAX);
    expect(hook.endsWith("...")).toBe(true);
    expect(hook.endsWith("....")).toBe(false);
    expect(hook).not.toContain("комментариях");
  });
  it("codeWordCall wording follows language and tone", () => {
    expect(codeWordCall("гайд")).toBe("Напиши «ГАЙД» в комментариях");
    expect(codeWordCall("гайд", "ru", "vy")).toBe("Напишите «ГАЙД» в комментариях");
    expect(codeWordCall("guide", "en")).toBe("Comment “GUIDE”");
    expect(codeWordCall("гайд", "ru", "ty", "прайс-лист")).toBe(
      "Напиши «ГАЙД» в комментарии - пришлю прайс-лист",
    );
  });
  it("replaces em and en dashes but keeps a hyphen inside a word", () => {
    expect(sanitizeDashes("клиенту — решение")).toBe("клиенту - решение");
    expect(sanitizeDashes("wait–see")).toBe("wait - see");
    expect(sanitizeDashes("прайс-лист")).toBe("прайс-лист");
    expect(optionalReward("  прайс-лист — чек  ")).toBe("прайс-лист - чек");
  });
  it("strips a leading hook from a stored caption", () => {
    const hook = "Клиенту не нужна твоя консультация — ему нужно решение";
    expect(stripLeadingHook(`${hook}\n\nНапиши «ГАЙД» в комментариях`, hook)).toBe(
      "Напиши «ГАЙД» в комментариях",
    );
    expect(stripLeadingHook("Напиши «ГАЙД» в комментариях", hook)).toBe("Напиши «ГАЙД» в комментариях");
  });
});

describe("hook fallback", () => {
  it("template hooks follow the niche and do not append a comment call", () => {
    const hooks = templateHooks("realty", "квартира", 3);
    expect(hooks).toHaveLength(3);
    expect(hooks[0]).toContain("Эту квартиру смотрели");
    expect(hooks.every((h) => !h.includes("комментариях"))).toBe(true);
  });
  it("unknown or old niche falls back to personal blog / expert presets", () => {
    expect(templateHooks(null, "гайд", 1)[0]).toContain("Я долго молчал об этом");
    expect(templateHooks("fitness", "гайд", 1)[0]).toContain("Я долго молчал об этом");
  });
  it("fills missing answers with templates and strips a call the model added", () => {
    const hooks = finalizeHooks(
      ["«Ты делаешь это неправильно. Напиши «ПЛАН» в комментариях»", "", 42],
      { niche: "mlm", codeWord: "план", count: 3 },
    );
    expect(hooks[0]).toBe("Ты делаешь это неправильно.");
    expect(hooks[1]).toContain("Почему моя команда растёт");
    expect(hooks.every((h) => !h.includes("комментариях"))).toBe(true);
  });
});
