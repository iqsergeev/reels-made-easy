import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WORKSHOP_BUILT_SHOW_MS,
  buildChunks,
  cleanCaption,
  cleanDraftPatch,
  cleanHookText,
  draftAfterBatch,
  draftFromRow,
  draftReady,
  visibleDrafts,
  type WorkshopDraft,
} from "@/lib/workshop-drafts";

const draft = (p: Partial<WorkshopDraft> = {}): WorkshopDraft => ({
  id: "d1",
  path: "u/a.mp4",
  name: "a.mp4",
  size: 10,
  contentType: "video/mp4",
  hookText: "Хук",
  caption: "",
  codeWord: "ГАЙД",
  reward: "",
  status: "draft",
  batchId: null,
  failed: false,
  builtAt: null,
  createdAt: "2026-11-30T00:00:00.000Z",
  autofillPending: false,
  ...p,
});

describe("workshop drafts rules", () => {
  it("cleans fields: short dash, upper-case word, empty word allowed", () => {
    expect(cleanHookText("  Три  ошибки — и всё ")).toBe("Три ошибки - и всё");
    expect(cleanHookText("x".repeat(500)).length).toBe(140);
    expect(cleanCaption("a\r\n\n\n\nb")).toBe("a\n\nb");
    expect(cleanDraftPatch({ codeWord: " гайд! ", reward: "прайс — лист" })).toEqual({
      code_word: "ГАЙД",
      code_word_reward: "прайс - лист",
    });
    expect(cleanDraftPatch({ codeWord: "" })).toEqual({ code_word: "" });
    expect(cleanDraftPatch({})).toEqual({});
  });

  it("maps batch status to draft status", () => {
    expect(draftAfterBatch("ready")).toBe("built");
    expect(draftAfterBatch("failed")).toBe("draft");
    expect(draftAfterBatch(null)).toBe("draft");
    expect(draftAfterBatch("queued")).toBe("building");
    expect(draftAfterBatch("processing")).toBe("building");
  });

  it("builds only drafts with on-screen text", () => {
    expect(draftReady(draft())).toBe(true);
    expect(draftReady(draft({ hookText: "  " }))).toBe(false);
    expect(draftReady(draft({ status: "building" }))).toBe(false);
  });

  it("shows built drafts only for a day", () => {
    const now = Date.parse("2026-12-01T12:00:00.000Z");
    const fresh = draft({ id: "f", status: "built", builtAt: new Date(now - 1000).toISOString() });
    const old = draft({
      id: "o",
      status: "built",
      builtAt: new Date(now - WORKSHOP_BUILT_SHOW_MS - 1).toISOString(),
    });
    expect(visibleDrafts([draft(), fresh, old], now).map((d) => d.id)).toEqual(["d1", "f"]);
  });

  it("splits builds into queue-sized chunks", () => {
    expect(buildChunks([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
  });

  it("reads rows", () => {
    const d = draftFromRow({
      id: "x",
      object_path: "u/a.mp4",
      file_name: "a.mp4",
      file_size: "42",
      content_type: "video/mp4",
      hook_text: null,
      caption: null,
      code_word: "ДОСТУП",
      code_word_reward: null,
      status: "weird",
      batch_id: null,
      last_error: "build_failed",
      built_at: null,
      created_at: "2026-11-30T00:00:00.000Z",
    });
    expect(d).toMatchObject({
      size: 42,
      hookText: "",
      status: "draft",
      failed: true,
      codeWord: "ДОСТУП",
    });
  });
});

describe("workshop drafts wiring", () => {
  const fns = readFileSync("src/lib/workshop-drafts.functions.ts", "utf8");
  it("builds through the regular queue with unpack check, not a parallel pipeline", () => {
    expect(fns).toContain("queueRegularReelBatch");
    expect(fns).toContain("requireUnpack");
    expect(fns).not.toMatch(/from\("reel_batches"\)\s*\.insert/);
  });
  it("migration is owner-read-only", () => {
    const sql = readFileSync("drizzle/migrations/0054_workshop_drafts.sql", "utf8");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("GRANT SELECT ON public.workshop_drafts TO authenticated");
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*TO authenticated/);
  });
  it("does not touch autopilot or payment gate", () => {
    const ui = readFileSync("src/components/cabinet/WorkshopDrafts.tsx", "utf8");
    expect(ui).not.toMatch(/setGalleryAutopilot|changeAutopilot|refillAutopilot/);
    expect(fns).not.toMatch(/gallery_autopilot|refillAutopilot|autoScheduleFreshOutputs/);
  });
});

describe("composeDraftExtras / retargetCaption", async () => {
  const { composeDraftExtras, retargetCaption } = await import("@/lib/workshop-drafts");
  it("keeps the user's word, adds the CTA with the offer to the caption", () => {
    const x = composeDraftExtras(
      { codeWord: "доступ", reward: "чек-лист.", caption: "Три шага к заявкам" },
      { lang: "ru", tone: "ty", keepWord: "" },
    );
    expect(x.codeWord).toBe("ДОСТУП");
    expect(x.reward).toBe("чек-лист");
    expect(x.caption).toContain("Три шага к заявкам");
    expect(x.caption).toContain("«ДОСТУП»");
    expect(x.caption).toContain("чек-лист");
    const kept = composeDraftExtras(
      { codeWord: "ДОСТУП" },
      { lang: "ru", tone: "ty", keepWord: "СХЕМА" },
    );
    expect(kept.codeWord).toBe("СХЕМА");
    expect(kept.reward.length).toBeGreaterThan(0);
  });
  it("retargets the word and the offer in the caption", () => {
    const c = "Текст\n\nНапиши «ДОСТУП» в комментарии - пришлю чек-лист";
    expect(
      retargetCaption(c, { word: "ДОСТУП", reward: "чек-лист" }, { word: "СХЕМА", reward: "гайд" }),
    ).toBe("Текст\n\nНапиши «СХЕМА» в комментарии - пришлю гайд");
  });
});

describe("splitHookVariants", async () => {
  const { splitHookVariants, HOOK_VARIANTS_PER_BACKING } = await import("@/lib/workshop-drafts");
  it("is 3 options per backing and keeps hooks unique", () => {
    expect(HOOK_VARIANTS_PER_BACKING).toBe(3);
    const hooks = [
      "Первый хук",
      "Второй хук",
      "Третий хук",
      "Четвёртый хук",
      "Пятый хук",
      "Шестой хук",
      "Седьмой хук",
      "Восьмой хук",
      "Девятый хук",
    ];
    const groups = splitHookVariants(hooks, 3);
    expect(groups).toHaveLength(3);
    expect(groups.every((g) => g.length === 3)).toBe(true);
    expect(groups[0]).toEqual(["Первый хук", "Четвёртый хук", "Седьмой хук"]);
    expect(groups[1]).toEqual(["Второй хук", "Пятый хук", "Восьмой хук"]);
    expect(groups[2]).toEqual(["Третий хук", "Шестой хук", "Девятый хук"]);
    expect(new Set(groups.flat()).size).toBe(9);
  });
  it("drops duplicates and empty lines, then deals leftover hooks evenly", () => {
    const groups = splitHookVariants(
      ["Один", "один", "  ", "Два", "Три", "Два", "Четыре"],
      3,
    );
    expect(groups).toEqual([["Один", "Четыре"], ["Два"], ["Три"]]);
  });
  it("gives every backing a hook before a second variant, if there are not enough", () => {
    expect(splitHookVariants(["А", "Б"], 3)).toEqual([["А"], ["Б"], []]);
    expect(splitHookVariants([], 2)).toEqual([[], []]);
    expect(splitHookVariants(["Только один"], 1)).toEqual([["Только один"]]);
  });
});
