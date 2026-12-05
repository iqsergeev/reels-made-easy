import { describe, expect, it } from "vitest";
import {
  WORKSHOP_RECENT_MS,
  batchStep,
  recentApprovedCount,
  outputStage,
  stageCounts,
  workshopReels,
} from "@/lib/workshop-stages";
import type { WorkshopDraft } from "@/lib/workshop-drafts";

const NOW = Date.parse("2026-12-05T10:00:00.000Z");
const ago = (h: number) => new Date(NOW - h * 3600_000).toISOString();

const draft = (p: Partial<WorkshopDraft> = {}): WorkshopDraft => ({
  id: "d1",
  path: "u/a.mp4",
  name: "a.mp4",
  size: 1,
  contentType: "video/mp4",
  hookText: "Хук",
  caption: "",
  codeWord: "",
  reward: "",
  status: "draft",
  batchId: null,
  failed: false,
  builtAt: null,
  createdAt: ago(1),
  autofillPending: false,
  ...p,
});

const item = (
  p: Partial<{
    id: string;
    kind: "regular" | "reach" | "expert" | "cuts";
    publishStatus: string;
    url: string;
    createdAt: string;
    publications: { status: string }[];
    approved: boolean;
    scheduledFor: string;
  }> = {},
) => ({
  id: "o1",
  kind: "regular" as const,
  publishStatus: "none",
  url: "https://x/o1.mp4",
  createdAt: ago(2),
  scheduledFor: ago(-5),
  ...p,
});

describe("workshop stages", () => {
  it("maps publish status to «Готов к подтверждению» / «Подтверждён»", () => {
    expect(outputStage({ publishStatus: "none" })).toBe("ready");
    expect(outputStage({ publishStatus: "failed" })).toBe("ready");
    expect(outputStage({ publishStatus: "scheduled" })).toBe("approved");
    expect(outputStage({ publishStatus: "publishing" })).toBe("approved");
    expect(outputStage({ publishStatus: "published" })).toBe("approved");
    // Хотя бы одна сеть в очереди или уже вышла - подтверждён.
    expect(
      outputStage({
        publishStatus: "none",
        publications: [{ status: "none" }, { status: "scheduled" }],
      }),
    ).toBe("approved");
    expect(outputStage({ publishStatus: "none", publications: [{ status: "failed" }] })).toBe(
      "ready",
    );
  });

  it("maps batch status to an honest step without numbers", () => {
    expect(batchStep("processing")).toBe("montage");
    expect(batchStep("queued")).toBe("queued");
    expect(batchStep(undefined)).toBe("queued");
  });

  it("orders producing, then ready, then approved and skips non-workshop kinds and old reels", () => {
    const reels = workshopReels({
      drafts: [
        draft({ id: "build", status: "building", batchId: "b1" }),
        draft({ id: "plain", status: "draft" }),
        draft({ id: "done", status: "built", batchId: "b0" }),
      ],
      batches: [
        { id: "b1", status: "processing", kind: "regular", createdAt: ago(0.1) },
        { id: "b2", status: "queued", kind: "regular", createdAt: ago(0.05) },
        { id: "b3", status: "queued", kind: "reach", createdAt: ago(0.05) },
      ],
      items: [
        item({ id: "approved", publishStatus: "scheduled", createdAt: ago(1) }),
        item({ id: "ready", createdAt: ago(3) }),
        item({ id: "old", createdAt: new Date(NOW - WORKSHOP_RECENT_MS - 1000).toISOString() }),
        item({ id: "reach", kind: "reach" }),
        item({ id: "cut", kind: "cuts" }),
        item({ id: "nofile", url: "" }),
      ],
      nowMs: NOW,
    });
    expect(reels.map((r) => [r.key, r.stage])).toEqual([
      ["draft-build", "producing"],
      ["batch-b2", "producing"],
      ["out-ready", "ready"],
      ["out-approved", "approved"],
    ]);
    const first = reels[0]!;
    expect(first.stage === "producing" && first.step).toBe("montage");
    const second = reels[1]!;
    expect(second.stage === "producing" && second.step).toBe("queued");
    expect(stageCounts(reels)).toEqual({ producing: 2, ready: 1, approved: 1 });
  });

  it("a batch already shown by its building draft is not duplicated", () => {
    const reels = workshopReels({
      drafts: [
        draft({ id: "a", status: "building", batchId: "b1" }),
        draft({ id: "b", path: "u/b.mp4", status: "building", batchId: "b1" }),
      ],
      batches: [{ id: "b1", status: "queued", kind: "regular", createdAt: ago(0.1) }],
      items: [],
      nowMs: NOW,
    });
    expect(reels.map((r) => r.key)).toEqual(["draft-a", "draft-b"]);
  });

  it("approval (0061) beats publish status: «Ждёт проверки» until «Подтвердить»", () => {
    expect(outputStage({ publishStatus: "none", approved: false })).toBe("ready");
    expect(outputStage({ publishStatus: "none", approved: true })).toBe("approved");
  });

  it("unapproved reels stay in Цех without the 72h limit, approved ones leave unless just approved", () => {
    const old = new Date(NOW - WORKSHOP_RECENT_MS * 3).toISOString();
    const reels = workshopReels({
      drafts: [],
      batches: [],
      items: [
        item({ id: "wait-old", approved: false, scheduledFor: "", createdAt: old }),
        item({ id: "wait", approved: false, scheduledFor: "", createdAt: ago(1) }),
        item({ id: "lib", approved: true, createdAt: ago(1) }),
        item({ id: "just", approved: true, createdAt: ago(2) }),
      ],
      nowMs: NOW,
      justApproved: new Set(["just"]),
    });
    expect(reels.map((r) => [r.key, r.stage])).toEqual([
      ["out-wait", "ready"],
      ["out-wait-old", "ready"],
      ["out-just", "approved"],
    ]);
    expect(
      recentApprovedCount(
        [
          item({ id: "a", approved: true, createdAt: ago(1) }),
          item({ id: "b", approved: true, createdAt: old }),
          item({ id: "c", approved: false, createdAt: ago(1) }),
          item({ id: "d", approved: true, kind: "reach", createdAt: ago(1) }),
        ],
        NOW,
      ),
    ).toBe(1);
  });
});
