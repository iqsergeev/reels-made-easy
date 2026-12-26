import { describe, expect, it, vi } from "vitest";
import {
  generatedCalendarEntries,
  generatedCaption,
  withGeneratedCaption,
} from "@/lib/generated-caption";
import { generatedToCalendarItem } from "@/lib/mediaplan-generated-item";
import { scheduleReelForMcp, type McpGeneratedRow, type McpScheduleReelDeps } from "@/lib/mcp-reel";
import type { GeneratedItem } from "@/lib/content.functions";

const AI = "4555e177-007a-41e2-b56f-50bd69007b48";
const CAPTION =
  "Хочешь, чтобы твои ролики цепляли с первых секунд? Попробуй создавать контент с xReels бесплатно - ссылка в шапке профиля";

const aiRow = {
  id: AI,
  kind: "video",
  model: "muse-video-2",
  prompt: "Создай вертикальное фотореалистичное кинематографическое видео",
  params: { sound: true, duration: 20, mediaplan_at: "2026-12-27T10:00:00.000Z" },
  status: "ready",
  hidden: false,
  created_at: "2026-12-25T18:35:49Z",
};

describe("MCP get_calendar: AI-ролики", () => {
  it("возвращает AI-ролик с id, датой, статусом, режимом, звуком и описанием", () => {
    const [e] = generatedCalendarEntries([aiRow], { accountMode: "trial" });
    expect(e).toMatchObject({
      id: AI,
      source: "ai",
      scheduledFor: "2026-12-27T10:00:00.000Z",
      dayMoscow: "2026-12-27",
      publishStatus: "none",
      reelsMode: "trial",
      sound: "original",
      caption: null,
    });
    const [withCap] = generatedCalendarEntries(
      [{ ...aiRow, params: { ...aiRow.params, publish_caption: CAPTION } }],
      { accountMode: "trial" },
    );
    expect(withCap!.caption).toBe(CAPTION);
  });

  it("фильтрует по датам, пропускает скрытые, неготовые, картинки и без слота", () => {
    const rows = [
      aiRow,
      { ...aiRow, id: "h", hidden: true },
      { ...aiRow, id: "p", status: "processing" },
      { ...aiRow, id: "i", kind: "image" },
      { ...aiRow, id: "n", params: {} },
    ];
    expect(generatedCalendarEntries(rows, { accountMode: "feed" }).map((e) => e.id)).toEqual([AI]);
    expect(generatedCalendarEntries(rows, { accountMode: "feed", from: "2026-12-28" })).toEqual([]);
    expect(generatedCalendarEntries(rows, { accountMode: "feed", to: "2026-12-27" })).toHaveLength(1);
  });
});

describe("Карточка AI-ролика в медиаплане: описание", () => {
  it("описание AI-ролика берётся из params.publish_caption", () => {
    const g = {
      ...aiRow,
      url: "",
      live: true,
      aspect: "9:16",
      params: { ...aiRow.params, publish_caption: CAPTION },
    } as unknown as GeneratedItem;
    expect(generatedToCalendarItem(g)?.caption).toBe(CAPTION);
    const plain = { ...g, params: aiRow.params } as unknown as GeneratedItem;
    expect(generatedToCalendarItem(plain)?.caption).toBe(aiRow.prompt);
  });

  it("запись описания меняет только publish_caption", () => {
    const next = withGeneratedCaption(aiRow.params, CAPTION);
    expect(next).toEqual({ ...aiRow.params, publish_caption: CAPTION });
    expect(generatedCaption(next)).toBe(CAPTION);
    expect(generatedCaption(withGeneratedCaption(next, "  "))).toBeNull();
  });
});

function genDeps(row: Partial<McpGeneratedRow> = {}) {
  const saved: Record<string, unknown>[] = [];
  const gen: McpGeneratedRow = {
    id: AI,
    kind: "video",
    status: "ready",
    hidden: false,
    params: { sound: true, duration: 20, mediaplan_at: "2026-12-27T10:00:00.000Z" },
    ...row,
  };
  const d = {
    loadReel: vi.fn(async () => null),
    isGenerated: vi.fn(async () => true),
    loadGenerated: vi.fn(async () => gen),
    saveGeneratedParams: vi.fn(async (_u: string, _id: string, p: Record<string, unknown>) => {
      saved.push(p);
      return true;
    }),
    accountMode: vi.fn(async () => "trial"),
    loadAccounts: vi.fn(async () => []),
    slotTaken: vi.fn(async () => false),
    save: vi.fn(async () => true),
    accountGraduation: vi.fn(async () => "SS_PERFORMANCE" as const),
    autoPublish: vi.fn(async () => undefined),
    publishStatus: vi.fn(async () => "none"),
    nowMs: () => Date.parse("2026-12-26T10:00:00Z"),
  } as unknown as McpScheduleReelDeps;
  return { d, saved };
}

describe("MCP schedule_reel: описание AI-ролика", () => {
  it("меняет только caption, слот, звук и режим сохраняются", async () => {
    const { d, saved } = genDeps();
    const res = await scheduleReelForMcp("u1", { reelId: AI, caption: CAPTION }, d);
    expect(res.ok).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toEqual({
      sound: true,
      duration: 20,
      mediaplan_at: "2026-12-27T10:00:00.000Z",
      publish_caption: CAPTION,
    });
    if (res.ok) {
      expect(res.payload).toMatchObject({
        reelId: AI,
        source: "ai",
        scheduledFor: "2026-12-27T10:00:00.000Z",
        captionOnly: true,
        reelsMode: "trial",
        sound: "original",
        caption: CAPTION,
      });
      expect(String(res.payload["scheduledMoscow"])).toContain("13:00");
    }
  });

  it("переносит AI-ролик на новое время, сохраняя описание", async () => {
    const { d, saved } = genDeps({ params: { sound: true, mediaplan_at: "2026-12-27T10:00:00.000Z", publish_caption: CAPTION } });
    const res = await scheduleReelForMcp("u1", { reelId: AI, date: "2026-12-28", time: "15:30" }, d);
    expect(res.ok).toBe(true);
    expect(saved[0]).toMatchObject({ mediaplan_at: "2026-12-28T12:30:00.000Z", publish_caption: CAPTION, sound: true });
  });

  it("без описания и времени просит caption", async () => {
    const { d, saved } = genDeps();
    const res = await scheduleReelForMcp("u1", { reelId: AI }, d);
    expect(res.ok).toBe(false);
    expect(saved).toHaveLength(0);
  });
});
