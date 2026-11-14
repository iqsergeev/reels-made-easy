import { describe, expect, it } from "vitest";
import {
  DEFAULT_CODE_WORD,
  HOOK_TEXT_MAX,
  finalizeHooks,
  hasCodeWord,
  normalizeCodeWord,
  templateHooks,
  withCodeWord,
} from "@/lib/hook-text";

describe("code word", () => {
  it("normalizes to one uppercase word and defaults to ГАЙД", () => {
    expect(normalizeCodeWord(" гайд! ")).toBe("ГАЙД");
    expect(normalizeCodeWord("план 2026")).toBe("ПЛАН2026");
    expect(normalizeCodeWord("")).toBe(DEFAULT_CODE_WORD);
    expect(normalizeCodeWord("«»!!")).toBe(DEFAULT_CODE_WORD);
  });
  it("appends the comment call when the hook has no code word", () => {
    expect(withCodeWord("Эта ошибка старит на пять лет", "уход")).toBe(
      "Эта ошибка старит на пять лет. Напиши «УХОД» в комментариях",
    );
    expect(withCodeWord("Ошибка", "уход", "ru", "vy")).toContain("Напишите «УХОД»");
  });
  it("keeps hooks that already contain the code word", () => {
    expect(withCodeWord("Пиши ГАЙД — пришлю чек-лист", "гайд")).toBe("Пиши ГАЙД — пришлю чек-лист");
  });
  it("never exceeds the length limit and keeps the code word", () => {
    const hook = withCodeWord("а".repeat(300), "СЕКРЕТ");
    expect(hook.length).toBeLessThanOrEqual(HOOK_TEXT_MAX);
    expect(hasCodeWord(hook, "СЕКРЕТ")).toBe(true);
  });
});

describe("hook fallback", () => {
  it("template hooks follow the niche and all contain the code word", () => {
    const hooks = templateHooks("auto", "тачка", 3);
    expect(hooks).toHaveLength(3);
    expect(hooks[0]).toContain("Не бери этот пробег");
    expect(hooks.every((h) => hasCodeWord(h, "ТАЧКА"))).toBe(true);
  });
  it("unknown niche falls back to expert presets", () => {
    expect(templateHooks(null, "гайд", 1)[0]).toContain("Клиенты платят не за час");
  });
  it("fills missing or empty model answers with templates and fixes the code word", () => {
    const hooks = finalizeHooks(["«Ты делаешь это неправильно»", "", 42], {
      niche: "fitness",
      codeWord: "план",
      count: 3,
    });
    expect(hooks[0]).toBe("Ты делаешь это неправильно. Напиши «ПЛАН» в комментариях");
    expect(hooks[1]).toContain("Почему вес возвращается");
    expect(hooks.every((h) => hasCodeWord(h, "ПЛАН"))).toBe(true);
  });
});
