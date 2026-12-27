import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import {
  LONG_HAPPYONE_WAIT_MS,
  MAX_WAIT_MS,
  generationMaxWaitMs,
  refreshGeneration,
} from "@/lib/content-generation.server";
import { generationFingerprint, runLiveContentGeneration } from "@/lib/content.functions";
import { contentModel } from "@/lib/content-models";
import { mcpGenerationError } from "@/lib/mcp.server";
import { buildGenerationHistory } from "@/lib/generation-history";
import { GenerationHistoryView } from "@/components/cabinet/GenerationHistoryScreen";

describe("Happy One long generation timeout & polling", () => {
  it("gives 60 minutes to long Happy One generations (25+ sec) and 45 minutes to others", () => {
    expect(generationMaxWaitMs({ model: "happywan", params: { duration: 30 } })).toBe(LONG_HAPPYONE_WAIT_MS);
    expect(generationMaxWaitMs({ model: "happywan-prime", params: { duration: 30 } })).toBe(LONG_HAPPYONE_WAIT_MS);
    expect(generationMaxWaitMs({ model: "happywan", params: { duration: 15 } })).toBe(MAX_WAIT_MS);
    expect(generationMaxWaitMs({ model: "muse-video-2", params: { duration: 30 } })).toBe(MAX_WAIT_MS);
  });

  it("keeps polling a 30s Happy One task at 46 min and closes it with timeout at 61 min", async () => {
    const createdAt = "2026-12-27T17:00:00.000Z";
    const row = {
      id: "hw-30s-1",
      user_id: "u1",
      kind: "video",
      model: "happywan",
      params: { duration: 30, quality: "720p" },
      task_id: "task-1",
      status: "processing",
      created_at: createdAt,
    };
    const markFailed = vi.fn(async () => ({ failed: true, refunded: 600 }));
    const fakeDb = {} as never;

    const at46m = await refreshGeneration(row, {
      getTask: async () => ({ state: "pending" }),
      getDb: async () => fakeDb,
      now: () => Date.parse(createdAt) + 46 * 60_000,
      markFailed,
    });
    expect(at46m).toBe(false);
    expect(markFailed).not.toHaveBeenCalled();

    const at61m = await refreshGeneration(row, {
      getTask: async () => ({ state: "pending" }),
      getDb: async () => fakeDb,
      now: () => Date.parse(createdAt) + 61 * 60_000,
      markFailed,
    });
    expect(at61m).toBe(true);
    expect(markFailed).toHaveBeenCalledTimes(1);
    expect(markFailed).toHaveBeenCalledWith(fakeDb, row, "timeout");
  });

  it("times out standard models after 45 min", async () => {
    const createdAt = "2026-12-27T17:00:00.000Z";
    const row = {
      id: "muse-1",
      user_id: "u1",
      kind: "video",
      model: "muse-video-2",
      params: { duration: 15 },
      task_id: "task-2",
      status: "processing",
      created_at: createdAt,
    };
    const markFailed = vi.fn(async () => ({ failed: true, refunded: 180 }));
    const done = await refreshGeneration(row, {
      getTask: async () => ({ state: "pending" }),
      getDb: async () => ({}) as never,
      now: () => Date.parse(createdAt) + 46 * 60_000,
      markFailed,
    });
    expect(done).toBe(true);
    expect(markFailed).toHaveBeenCalledWith(expect.anything(), row, "timeout");
  });
});

describe("Generation history timeout & refund status", () => {
  it("builds timeout and refundedCredits from generation error and from deleted 45m-refunded ledger pair", () => {
    const items = buildGenerationHistory(
      [
        { id: 1, delta: -600, reason: "content:happywan:1", created_at: "2026-12-27T17:01:32.000Z" },
        { id: 2, delta: 600, reason: "content_refund:171d08d0-fb0c-4ff2-97e3-b45cfd3418c5", created_at: "2026-12-27T17:46:33.000Z" },
        { id: 3, delta: -18, reason: "content:nano-banana-2:1", created_at: "2026-12-27T17:08:10.000Z" },
        { id: 4, delta: 18, reason: "content_refund:41455a17-2b46-4a78-92a5-4d5122e1f01b", created_at: "2026-12-27T17:13:33.000Z" },
      ],
      [],
    );
    const hw = items.find((i) => i.model === "happywan");
    const nb = items.find((i) => i.model === "nano-banana-2");
    expect(hw).toMatchObject({ status: "failed", credits: null, failReason: "timeout", refundedCredits: 600 });
    expect(nb).toMatchObject({ status: "failed", credits: null, failReason: "error", refundedCredits: 18 });
  });

  it("renders clear Russian and English timeout/refund statuses in GenerationHistoryView", () => {
    const items = buildGenerationHistory(
      [
        { id: 10, delta: -600, reason: "content:happywan:1", created_at: "2026-12-27T17:01:32.000Z" },
        { id: 11, delta: 600, reason: "content_refund:g-timeout", created_at: "2026-12-27T17:46:33.000Z" },
        { id: 12, delta: -18, reason: "content:nano-banana-2:1", created_at: "2026-12-27T17:08:10.000Z" },
        { id: 13, delta: 18, reason: "content_refund:g-fail", created_at: "2026-12-27T17:10:10.000Z" },
      ],
      [
        { id: "g-timeout", kind: "video", model: "happywan", status: "failed", error: "timeout", created_at: "2026-12-27T17:01:33.000Z" },
        { id: "g-fail", kind: "image", model: "nano-banana-2", status: "failed", error: "provider error", created_at: "2026-12-27T17:08:11.000Z" },
      ],
    );
    const month = { operations: 2, failed: 2, spent: 0, byOp: [] };

    const { unmount } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <GenerationHistoryView items={items} month={month} />
      </LangProvider>,
    );
    const rowsRu = screen.getAllByTestId("generation-history-row");
    expect(within(rowsRu[0]!).getByText("Не удалось, 18 кредитов возвращено")).toBeTruthy();
    expect(within(rowsRu[1]!).getByText("Таймаут, 600 кредитов возвращено")).toBeTruthy();
    unmount();

    render(
      <LangProvider initialLang="en" initialSource="saved">
        <GenerationHistoryView items={items} month={month} />
      </LangProvider>,
    );
    const rowsEn = screen.getAllByTestId("generation-history-row");
    expect(within(rowsEn[0]!).getByText("Failed, 18 credits refunded")).toBeTruthy();
    expect(within(rowsEn[1]!).getByText("Timeout, 600 credits refunded")).toBeTruthy();
  });
});

describe("Duplicate active generation protection", () => {
  it("computes stable generationFingerprint ignoring internal _credits_* fields and key order", () => {
    const a = generationFingerprint({
      model: "happywan",
      prompt: "  Aurora 30s  ",
      aspect: "9:16",
      params: { duration: 30, quality: "720p", _credits_charged: 600 },
    });
    const b = generationFingerprint({
      model: "happywan",
      prompt: "Aurora 30s",
      aspect: "9:16",
      params: { quality: "720p", duration: 30, _credits_refunded: false },
    });
    const c = generationFingerprint({
      model: "happywan",
      prompt: "Aurora 30s",
      aspect: "9:16",
      params: { quality: "720p", duration: 15 },
    });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("blocks duplicate launch while identical generation is still active without debiting credits", async () => {
    const debit = vi.fn();
    const createTask = vi.fn();
    const res = await runLiveContentGeneration(
      {
        userId: "u1",
        model: contentModel("happywan"),
        prompt: "Aurora 30s",
        aspect: "9:16",
        params: { duration: 30, quality: "720p", sound: true },
        want: 1,
      },
      {
        findActiveDuplicate: async () => ({ id: "active-gen-1" }),
        debit,
        refund: vi.fn(),
        createTask,
        insertRow: vi.fn(),
        poll: vi.fn(),
      },
    );
    expect(res).toEqual({ ok: false, error: "already_in_progress", activeId: "active-gen-1" });
    expect(debit).not.toHaveBeenCalled();
    expect(createTask).not.toHaveBeenCalled();
    expect(mcpGenerationError({ error: "already_in_progress" }, "Happy One")).toContain("уже в работе");
  });
});
