import { describe, expect, it } from "vitest";
import {
  applyCodeWords,
  parseCodeWordMode,
  resolveCodeWords,
  retargetHook,
} from "@/lib/code-words";
import { DEFAULT_CODE_WORD, hasCodeWord } from "@/lib/hook-text";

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
  it("without any word falls back to the default word", () => {
    expect(resolveCodeWords("per_reel", "", [], 2)).toEqual([DEFAULT_CODE_WORD, DEFAULT_CODE_WORD]);
  });
  it("unknown or missing stored mode is the backward-compatible single mode", () => {
    expect(parseCodeWordMode(null)).toBe("single");
    expect(parseCodeWordMode("weird")).toBe("single");
    expect(parseCodeWordMode("per_reel")).toBe("per_reel");
  });
});

describe("retargeting hooks to another code word", () => {
  it("swaps the old word for the new one in place", () => {
    expect(retargetHook("Хочешь меню? Напиши «ГАЙД» в комментариях", "ГАЙД", "меню")).toBe(
      "Хочешь меню? Напиши «МЕНЮ» в комментариях",
    );
  });
  it("does not touch the same word written in lowercase or inside another word", () => {
    expect(retargetHook("Секретное меню и МЕНЮШКА. Напиши «МЕНЮ» в комментариях", "МЕНЮ", "секрет")).toBe(
      "Секретное меню и МЕНЮШКА. Напиши «СЕКРЕТ» в комментариях",
    );
  });
  it("appends a call when the hook had no word at all", () => {
    expect(retargetHook("Просто хук", "ГАЙД", "план")).toBe("Просто хук. Напиши «ПЛАН» в комментариях");
  });
  it("applyCodeWords moves hooks written for one word to per-reel words", () => {
    const hooks = ["А? Напиши «ГАЙД» в комментариях", "Б? Напиши «ГАЙД» в комментариях"];
    const out = applyCodeWords(hooks, "ГАЙД", ["ПЛАН", "ГАЙД"], "ru", "ty");
    expect(out[0]).toBe("А? Напиши «ПЛАН» в комментариях");
    expect(out[1]).toBe(hooks[1]);
    expect(out.every((h, i) => hasCodeWord(h, ["ПЛАН", "ГАЙД"][i]!))).toBe(true);
  });
  it("applyCodeWords without per-reel words keeps the hooks", () => {
    expect(applyCodeWords(["x ГАЙД"], "ГАЙД", undefined)).toEqual(["x ГАЙД"]);
  });
});
