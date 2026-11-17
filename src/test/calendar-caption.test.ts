import { describe, expect, it } from "vitest";
import {
  calendarEditBlock,
  captionNeedsExpand,
  displayReelCaption,
  groupAssetsByBatch,
  isCalendarReelEditable,
  storedCaptionValue,
  syncCaptionWord,
  assetWordAt,
  assetRewardAt,
} from "@/lib/calendar-caption";
import { reelCaption } from "@/lib/hook-text";

const now = new Date("2026-11-16T12:00:00+03:00");
const future = "2026-11-16T18:00:00+03:00";
const past = "2026-11-16T09:00:00+03:00";

describe("calendarEditBlock", () => {
  it("allows a future reel that has not been sent to Zernio", () => {
    expect(calendarEditBlock({ scheduledFor: future, publishStatus: "none" }, now)).toBeNull();
    expect(isCalendarReelEditable({ scheduledFor: future, publishStatus: "none" }, now)).toBe(true);
  });
  it("blocks published, scheduled and past reels", () => {
    expect(calendarEditBlock({ scheduledFor: future, publishStatus: "published" }, now)).toBe("published");
    expect(calendarEditBlock({ scheduledFor: future, publishStatus: "scheduled" }, now)).toBe("scheduled");
    expect(calendarEditBlock({ scheduledFor: past, publishStatus: "none" }, now)).toBe("past");
    expect(isCalendarReelEditable({ scheduledFor: past, publishStatus: "none" }, now)).toBe(false);
  });
});

describe("display and stored caption", () => {
  const hook = "Клиенту не нужна твоя консультация — ему нужно решение";
  it("falls back to the offer and the code-word call, without the hook", () => {
    expect(displayReelCaption(hook, "ГАЙД", null)).toBe(reelCaption(hook, "ГАЙД"));
    expect(displayReelCaption(hook, "ГАЙД", null)).toBe("Напиши «ГАЙД» в комментариях");
    expect(displayReelCaption(hook, "ГАЙД", null, "ru", "ty", "прайс-лист")).toBe(
      "Напиши «ГАЙД» в комментарии - пришлю прайс-лист",
    );
    expect(displayReelCaption(hook, "", "  ")).toBe("");
  });
  it("prefers a stored custom caption and strips a leading hook", () => {
    expect(displayReelCaption(hook, "ГАЙД", "Свой текст\n\nНапиши «ГАЙД» в комментариях")).toBe(
      "Свой текст\n\nНапиши «ГАЙД» в комментариях",
    );
    expect(displayReelCaption(hook, "ГАЙД", `${hook}\n\nНапиши «ГАЙД» в комментариях`)).toBe(
      "Напиши «ГАЙД» в комментариях",
    );
  });
  it("stores null when the draft matches the computed caption", () => {
    expect(storedCaptionValue(reelCaption(hook, "ГАЙД"), hook, "ГАЙД")).toBeNull();
    expect(storedCaptionValue("   ", hook, "ГАЙД")).toBeNull();
    expect(storedCaptionValue("Свой текст", hook, "ГАЙД")).toBe("Свой текст");
  });
});

describe("syncCaptionWord", () => {
  const hook = "Клиенту не нужна твоя консультация — ему нужно решение";
  it("rebuilds a computed caption when the code word changes", () => {
    expect(syncCaptionWord(reelCaption(hook, "ГАЙД"), hook, "ГАЙД", "УРОК")).toBe(reelCaption(hook, "УРОК"));
    expect(syncCaptionWord(reelCaption(hook, "ГАЙД"), hook, "ГАЙД", "")).toBe("");
    expect(syncCaptionWord(reelCaption(hook, "ГАЙД", "ru", "ty", "прайс-лист"), hook, "ГАЙД", "ГАЙД", "ru", "ty", "прайс-лист", "чек-лист")).toBe(
      "Напиши «ГАЙД» в комментарии - пришлю чек-лист",
    );
  });
  it("replaces the call inside a custom caption and leaves other text alone", () => {
    const custom = "Свой текст\n\nНапиши «ГАЙД» в комментариях";
    expect(syncCaptionWord(custom, hook, "ГАЙД", "УРОК")).toBe("Свой текст\n\nНапиши «УРОК» в комментариях");
    expect(syncCaptionWord("Просто описание без призыва", hook, "ГАЙД", "УРОК")).toBe(
      "Просто описание без призыва",
    );
  });
});

describe("captionNeedsExpand and assets", () => {
  it("asks to expand long or many-line captions", () => {
    expect(captionNeedsExpand("коротко")).toBe(false);
    expect(captionNeedsExpand("одна\nдве\nтри\nчетыре")).toBe(true);
    expect(captionNeedsExpand("а".repeat(181))).toBe(true);
  });
  it("groups assets by batch and reads the word by sequence", () => {
    const groups = groupAssetsByBatch([
      { batch_id: "a", code_word: "ГАЙД" },
      { batch_id: "b", code_word: "УРОК" },
      { batch_id: "a", code_word: "ЧЕК" },
    ]);
    expect(assetWordAt(groups.get("a"), 1)).toBe("ГАЙД");
    expect(assetWordAt(groups.get("a"), 2)).toBe("ЧЕК");
    expect(assetWordAt(groups.get("b"), 1)).toBe("УРОК");
  });
  it("reads the reward by sequence", () => {
    expect(assetRewardAt([{ code_word_reward: "прайс-лист" }, { code_word_reward: "чек-лист" }], 2)).toBe("чек-лист");
    expect(assetRewardAt([], 1)).toBe("");
  });
});

describe("captions do not repeat the on-video hook", () => {
  it("does not fall back to the hook, even for reach reels without a code word", async () => {
    const { displayReelCaption, reelCaptionFallback } = await import("@/lib/calendar-caption");
    const hook = "на каком языке говорит этот мужчина?";
    expect(reelCaptionFallback("reach", hook)).toBeUndefined();
    expect(displayReelCaption(hook, "", null, "ru", "ty", "", reelCaptionFallback("reach", hook))).toBe("");
    expect(displayReelCaption(hook, "", null, "ru", "ty", "", reelCaptionFallback("regular", hook))).toBe("");
    expect(displayReelCaption(hook, "ГАЙД", null, "ru", "ty", "", reelCaptionFallback("reach", hook))).toBe("Напиши «ГАЙД» в комментариях");
    expect(displayReelCaption(hook, "", hook, "ru", "ty", "")).toBe("");
  });
});
