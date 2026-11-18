import { describe, expect, it } from "vitest";
import {
  applyCodeWords,
  CODE_WORD_MODES,
  parseCodeWordMode,
  resolveCodeWords,
  resolveRewards,
  retargetHook,
} from "@/lib/code-words";
import { DEFAULT_CODE_WORD } from "@/lib/hook-text";

describe("code word modes", () => {
  it("single mode gives every reel the shared word", () => {
    expect(resolveCodeWords("single", "план", ["меню", "x"], 3)).toEqual(["ПЛАН", "ПЛАН", "ПЛАН"]);
  });
  it("per-reel mode uses each reel's word and falls back to the shared one", () => {
    expect(resolveCodeWords("per_reel", "план", ["меню", "", "  ", "сет!"], 5)).toEqual([
      "МЕНЮ",
      "ПЛАН",
      "ПЛАН",
      "СЕТ",
      "ПЛАН",
    ]);
  });
  it("none mode gives every reel an empty word and does not default to ГАЙД", () => {
    expect(resolveCodeWords("none", "план", ["меню"], 3)).toEqual(["", "", ""]);
    expect(resolveCodeWords("none", "", [], 2)).toEqual(["", ""]);
  });
  it("without any word in single or per-reel falls back to the default word", () => {
    expect(resolveCodeWords("per_reel", "", [], 2)).toEqual([DEFAULT_CODE_WORD, DEFAULT_CODE_WORD]);
    expect(resolveCodeWords("single", "", [], 1)).toEqual([DEFAULT_CODE_WORD]);
  });
  it("unknown or missing stored mode defaults to no code word", () => {
    expect(parseCodeWordMode(null)).toBe("none");
    expect(parseCodeWordMode("weird")).toBe("none");
    expect(parseCodeWordMode("per_reel")).toBe("per_reel");
    expect(parseCodeWordMode("single")).toBe("single");
    expect(parseCodeWordMode("none")).toBe("none");
  });
  it("lists «Без кодового слова» first", () => {
    expect(CODE_WORD_MODES).toEqual(["none", "single", "per_reel"]);
  });
});

describe("retargeting hooks to another code word", () => {
  it("swaps the old word in the hook and strips a trailing comment call", () => {
    expect(retargetHook("Пиши ГАЙД — пришлю чек-лист. Напиши «ГАЙД» в комментариях", "ГАЙД", "меню")).toBe(
      "Пиши МЕНЮ - пришлю чек-лист.",
    );
  });
  it("does not touch the same word written in lowercase or inside another word", () => {
    expect(retargetHook("Секретное меню и МЕНЮШКА. Напиши «МЕНЮ» в комментариях", "МЕНЮ", "секрет")).toBe(
      "Секретное меню и МЕНЮШКА.",
    );
  });
  it("does not append a call when the hook had no word", () => {
    expect(retargetHook("Просто хук", "ГАЙД", "план")).toBe("Просто хук");
  });
  it("switching to no code word only strips the call", () => {
    expect(retargetHook("Хук. Напиши «ГАЙД» в комментариях", "ГАЙД", "")).toBe("Хук.");
  });
  it("applyCodeWords moves a word that is already in the hook and strips the call", () => {
    const hooks = ["Пиши ГАЙД. Напиши «ГАЙД» в комментариях", "Без слова. Напиши «ГАЙД» в комментариях"];
    const out = applyCodeWords(hooks, "ГАЙД", ["ПЛАН", "ГАЙД"], "ru", "ty");
    expect(out[0]).toBe("Пиши ПЛАН.");
    expect(out[1]).toBe("Без слова.");
  });
  it("applyCodeWords without per-reel words only sanitizes hooks", () => {
    expect(applyCodeWords(["x ГАЙД. Напиши «ГАЙД» в комментариях"], "ГАЙД", undefined)).toEqual(["x ГАЙД."]);
  });
});

describe("resolveRewards", () => {
  it("uses the shared offer, a per-reel fallback, or nothing in none mode", () => {
    expect(resolveRewards("single", "прайс-лист", ["чек", "x"], 3)).toEqual([
      "прайс-лист",
      "прайс-лист",
      "прайс-лист",
    ]);
    expect(resolveRewards("per_reel", "прайс-лист", ["чек-лист", "", "  "], 3)).toEqual([
      "чек-лист",
      "прайс-лист",
      "прайс-лист",
    ]);
    expect(resolveRewards("none", "прайс-лист", ["чек"], 2)).toEqual(["", ""]);
  });
});
