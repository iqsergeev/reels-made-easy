import { describe, expect, it, vi } from "vitest";
import { scheduleReelForMcp, mcpScheduleReelArgs, type McpScheduleReelDeps, type McpReelRow } from "@/lib/mcp-reel";
import { MCP_TOOLS } from "@/lib/mcp.server";

const NOW = Date.parse("2026-12-26T10:00:00Z");
const REEL = "11111111-1111-4111-8111-111111111111";

function deps(row: Partial<McpReelRow> | null = {}, over: Partial<McpScheduleReelDeps> = {}) {
  const saved: unknown[] = [];
  const base: McpReelRow = {
    id: REEL,
    batchId: "b1",
    scheduledFor: null,
    publishStatus: "none",
    approvedAt: "2026-12-25T10:00:00Z",
    videoOptions: null,
  };
  const d: McpScheduleReelDeps = {
    loadReel: vi.fn(async () => (row === null ? null : { ...base, ...row })),
    isGenerated: vi.fn(async () => false),
    loadAccounts: vi.fn(async () => [{ id: "ig1", platform: "instagram", username: "avrora.broker", covered: true }]),
    slotTaken: vi.fn(async () => false),
    save: vi.fn(async (_id, patch) => {
      saved.push(patch);
      return true;
    }),
    accountGraduation: vi.fn(async () => "SS_PERFORMANCE" as const),
    autoPublish: vi.fn(async () => undefined),
    publishStatus: vi.fn(async () => "none"),
    nowMs: () => NOW,
    ...over,
  };
  return { d, saved };
}

describe("MCP schedule_reel", () => {
  it("больше не заглушка и принимает reelsMode trial | feed", () => {
    const tool = MCP_TOOLS.find((t) => t.name === "schedule_reel")!;
    expect(tool.stub).toBeUndefined();
    const schema = tool.inputSchema as { properties: { reelsMode?: { enum?: string[] } } };
    expect(schema.properties.reelsMode?.enum).toEqual(["trial", "feed"]);
    expect(tool.description).not.toContain("выключено");
    expect(mcpScheduleReelArgs.safeParse({ reelId: REEL, date: "2026-12-27", time: "18:00", reelsMode: "trial" }).success).toBe(true);
    expect(mcpScheduleReelArgs.safeParse({ reelId: REEL, reelsMode: "reels" }).success).toBe(false);
  });

  it("ставит ролик в медиаплан по московским date + time и пишет пробный режим", async () => {
    const { d, saved } = deps();
    const res = await scheduleReelForMcp("u1", { reelId: REEL, date: "2026-12-27", time: "18:00", reelsMode: "trial" }, d);
    expect(res.ok).toBe(true);
    expect(saved[0]).toEqual({
      scheduledFor: "2026-12-27T15:00:00.000Z",
      videoOptions: { mode: "trial", graduation: "SS_PERFORMANCE" },
    });
    if (res.ok) expect(res.payload["reelsMode"]).toBe("trial");
  });

  it("feed снимает перенос пробного ролика, at в ISO тоже работает", async () => {
    const { d, saved } = deps({ videoOptions: { mode: "trial", graduation: "MANUAL", music: "none" } });
    const res = await scheduleReelForMcp("u1", { reelId: REEL, at: "2026-12-28T09:00:00+03:00", reelsMode: "feed" }, d);
    expect(res.ok).toBe(true);
    expect(saved[0]).toEqual({ scheduledFor: "2026-12-28T06:00:00.000Z", videoOptions: { mode: "feed", music: "none" } });
  });

  it("без reelsMode режим ролика не трогаем", async () => {
    const { d, saved } = deps();
    const res = await scheduleReelForMcp("u1", { reelId: REEL, scheduledFor: "2026-12-28T09:00:00+03:00" }, d);
    expect(res.ok).toBe(true);
    expect(saved[0]).toEqual({ scheduledFor: "2026-12-28T06:00:00.000Z" });
  });

  it("понятные отказы: прошлое время, чужой ролик, уже опубликован, занятое время", async () => {
    expect((await scheduleReelForMcp("u1", { reelId: REEL, at: "2026-12-20T09:00:00+03:00" }, deps().d)).ok).toBe(false);
    const missing = await scheduleReelForMcp("u1", { reelId: REEL, date: "2026-12-27", time: "18:00" }, deps(null).d);
    expect(missing.ok).toBe(false);
    const published = await scheduleReelForMcp("u1", { reelId: REEL, date: "2026-12-27", time: "18:00" }, deps({ publishStatus: "published" }).d);
    expect(published.ok).toBe(false);
    const busy = deps({}, { slotTaken: vi.fn(async () => true) });
    const taken = await scheduleReelForMcp("u1", { reelId: REEL, date: "2026-12-27", time: "18:00" }, busy.d);
    expect(taken.ok).toBe(false);
    expect(busy.saved).toEqual([]);
  });
});

const rescheduleMock = vi.fn(
  async (_p: { userId: string; outputId: string; scheduledFor: string }) => ({
    ok: true as const,
    scheduledFor: "2026-12-27T12:30:00.000Z",
    publishStatus: "scheduled",
  }),
);
vi.mock("@/lib/reel-reschedule.server", () => ({
  rescheduleReelOutput: (p: { userId: string; outputId: string; scheduledFor: string }) =>
    rescheduleMock(p),
}));

describe("MCP schedule_reel: перенос уже запланированного ролика", () => {
  it("переносит ролик из отложенной публикации на новое время и не трогает параметры без аргументов", async () => {
    rescheduleMock.mockClear();
    const saveParams = vi.fn(async () => true);
    const { d } = deps(
      {
        publishStatus: "scheduled",
        scheduledFor: "2026-12-28T10:00:00.000Z",
        videoOptions: { mode: "trial", music: "none", originalSound: true },
      },
      { saveParams },
    );
    const res = await scheduleReelForMcp(
      "u1",
      { reelId: REEL, date: "2026-12-27", time: "15:30" },
      d,
    );
    expect(res.ok).toBe(true);
    expect(rescheduleMock).toHaveBeenCalledWith({
      userId: "u1",
      outputId: REEL,
      scheduledFor: "2026-12-27T12:30:00.000Z",
    });
    expect(saveParams).not.toHaveBeenCalled();
    if (res.ok) {
      expect(res.payload["moved"]).toBe(true);
      expect(res.payload["reelsMode"]).toBe("trial");
    }
  });

  it("занятое время: понятный отказ, ролик остаётся на месте", async () => {
    rescheduleMock.mockResolvedValueOnce({ ok: false as const, error: "busy" } as never);
    const { d } = deps({ publishStatus: "scheduled", scheduledFor: "2026-12-28T10:00:00.000Z" });
    const res = await scheduleReelForMcp(
      "u1",
      { reelId: REEL, date: "2026-12-27", time: "13:00" },
      d,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.text).toContain("занято");
  });
});
