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
