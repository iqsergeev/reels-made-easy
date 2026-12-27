import { describe, expect, it, vi } from "vitest";
import { unscheduleReel, type UnscheduleDeps } from "@/lib/reel-unschedule.server";
import { unscheduleReelForMcp } from "@/lib/mcp-unschedule-reel";
import { MCP_TOOLS, handleRpc, toolList } from "@/lib/mcp.server";
import type { PlatformPublication } from "@/lib/publish-status";

const USER = "user-1";
const REEL = "91793ea0-d820-4f66-acff-14dbcf9ea969";

function pub(over: Partial<PlatformPublication> = {}): PlatformPublication {
  return {
    platform: "instagram",
    status: "scheduled",
    zernioPostId: "post-raw",
    scheduledFor: "2027-01-31T05:00:00.000Z",
    accountId: "acc-1",
    ...over,
  };
}

function deps(over: Partial<UnscheduleDeps> = {}) {
  const calls: string[] = [];
  const d: UnscheduleDeps = {
    loadOutput: vi.fn(async () => ({
      id: REEL,
      publish_status: "scheduled",
      scheduled_for: "2027-01-31T05:00:00.000Z",
      zernio_post_id: "post-raw",
    })),
    loadPublications: vi.fn(async () => [pub()]),
    loadGenerated: vi.fn(async () => null),
    loadKey: vi.fn(async () => "key"),
    deletePost: vi.fn(async (_k, id) => {
      calls.push("delete:" + id);
      return "ok" as const;
    }),
    clearScheduledPublications: vi.fn(async () => {
      calls.push("clear-pubs");
      return true;
    }),
    clearOutputPlan: vi.fn(async () => {
      calls.push("clear-plan");
      return true;
    }),
    saveGeneratedParams: vi.fn(async () => true),
    ...over,
  };
  return { d, calls };
}

describe("unscheduleReel", () => {
  it("отменяет внешнюю отложенную публикацию и снимает MP4 с плана, файл не трогает", async () => {
    const { d, calls } = deps();
    const res = await unscheduleReel({ userId: USER, reelId: REEL }, d);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.planStatus).toBe("unplanned");
    expect(res.externalCancelled).toBe(true);
    expect(res.cancelledPostIds).toEqual(["post-raw"]);
    expect(res.fileKept).toBe(true);
    expect(res.publishStatus).toBe("none");
    expect(calls).toEqual(["delete:post-raw", "clear-pubs", "clear-plan"]);
  });

  it("если внешнюю публикацию снять не удалось, план не очищается", async () => {
    const { d } = deps({ deletePost: vi.fn(async () => "rejected" as const) });
    const res = await unscheduleReel({ userId: USER, reelId: REEL }, d);
    expect(res).toEqual({ ok: false, error: "publish" });
    expect(d.clearOutputPlan).not.toHaveBeenCalled();
    expect(d.clearScheduledPublications).not.toHaveBeenCalled();
  });

  it("уже опубликованный ролик снять нельзя", async () => {
    const { d } = deps({
      loadOutput: vi.fn(async () => ({
        id: REEL,
        publish_status: "published",
        scheduled_for: "2026-12-20T05:00:00.000Z",
        zernio_post_id: "post-raw",
      })),
      loadPublications: vi.fn(async () => [pub({ status: "published" })]),
    });
    const res = await unscheduleReel({ userId: USER, reelId: REEL }, d);
    expect(res).toEqual({ ok: false, error: "locked" });
    expect(d.deletePost).not.toHaveBeenCalled();
  });

  it("чужой или неизвестный ролик - notFound", async () => {
    const { d } = deps({
      loadOutput: vi.fn(async () => null),
      loadGenerated: vi.fn(async () => null),
    });
    const res = await unscheduleReel({ userId: USER, reelId: REEL }, d);
    expect(res).toEqual({ ok: false, error: "notFound" });
  });

  it("ролик в плане без внешней публикации просто снимается с плана", async () => {
    const { d } = deps({
      loadOutput: vi.fn(async () => ({
        id: REEL,
        publish_status: "none",
        scheduled_for: "2026-12-30T05:00:00.000Z",
        zernio_post_id: null,
      })),
      loadPublications: vi.fn(async () => []),
    });
    const res = await unscheduleReel({ userId: USER, reelId: REEL }, d);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.externalScheduled).toBe(false);
    expect(d.deletePost).not.toHaveBeenCalled();
    expect(d.clearOutputPlan).toHaveBeenCalledWith(REEL);
  });

  it("AI-ролик снимается с плана очисткой mediaplan_at", async () => {
    const saved: Record<string, unknown>[] = [];
    const { d } = deps({
      loadOutput: vi.fn(async () => null),
      loadGenerated: vi.fn(async () => ({
        id: REEL,
        kind: "video",
        params: { mediaplan_at: "2026-12-28T10:00:00.000Z", caption: "текст" },
      })),
      saveGeneratedParams: vi.fn(async (_u, _id, params) => {
        saved.push(params);
        return true;
      }),
    });
    const res = await unscheduleReel({ userId: USER, reelId: REEL }, d);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.source).toBe("ai");
    expect(saved[0]).toEqual({ caption: "текст" });
    expect(d.deletePost).not.toHaveBeenCalled();
  });
});

describe("MCP unschedule_reel / cancel_reel", () => {
  it("инструмент зарегистрирован, cancel_reel - его второе имя", () => {
    expect(MCP_TOOLS.some((t) => t.name === "unschedule_reel")).toBe(true);
    const names = toolList().map((t) => t.name);
    expect(names).toContain("unschedule_reel");
    expect(names).toContain("cancel_reel");
  });

  it("возвращает подтверждение отмены и статус «не в плане»", async () => {
    const res = await unscheduleReelForMcp(
      USER,
      { reelId: REEL },
      {
        unschedule: async () => ({
          ok: true,
          reelId: REEL,
          source: "reel",
          alreadyUnplanned: false,
          externalScheduled: true,
          externalCancelled: true,
          cancelledPostIds: ["post-raw"],
          planStatus: "unplanned",
          publishStatus: "none",
          previousScheduledFor: "2027-01-31T05:00:00.000Z",
          fileKept: true,
        }),
      },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payload["planStatus"]).toBe("unplanned");
    expect(res.payload["externalCancelled"]).toBe(true);
    expect(String(res.payload["message"])).toContain("Моём контенте");
  });

  it("вызов cancel_reel не считается неизвестным инструментом", async () => {
    const res = await handleRpc(
      { userId: USER, scopes: undefined, actionsEnabled: false } as never,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "cancel_reel", arguments: { reelId: REEL } },
      },
    );
    expect(res).not.toMatchObject({ error: { code: -32602 } });
  });
});
