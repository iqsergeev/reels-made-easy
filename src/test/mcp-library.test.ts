import { describe, expect, it, vi, beforeEach } from "vitest";
import { generatedEntry, libraryPage, reelEntry, type LibraryEntry } from "@/lib/mcp-library";
import { handleMcpRequest } from "@/lib/mcp.server";

// 46 видео + 70 картинок из генераций и 1 готовый ролик из сборки - как у аккаунта из обращения.
const generatedRows = [
  ...Array.from({ length: 46 }, (_, i) => ({
    id: "v" + i,
    kind: "video",
    model: "happywan",
    prompt: "видео " + i,
    status: "ready",
    aspect: "9:16",
    file_path: "u/v" + i + ".mp4",
    hidden: false,
    created_at: new Date(Date.UTC(2026, 11, 20, 0, i)).toISOString(),
  })),
  ...Array.from({ length: 70 }, (_, i) => ({
    id: "i" + i,
    kind: "image",
    model: "nano-banana-2",
    prompt: "картинка " + i,
    status: "ready",
    aspect: "1:1",
    file_path: "u/i" + i + ".png",
    hidden: false,
    created_at: new Date(Date.UTC(2026, 11, 21, 0, i)).toISOString(),
  })),
  {
    id: "hidden1",
    kind: "image",
    model: "nano-banana-2",
    prompt: "скрытая",
    status: "ready",
    aspect: "1:1",
    file_path: "u/h.png",
    hidden: true,
    created_at: "2026-12-22T00:00:00.000Z",
  },
];

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: async () => ({ data: generatedRows, error: null }),
          }),
        }),
      }),
    }),
  },
}));
vi.mock("@/lib/content-generation.server", () => ({
  signGenerated: async (paths: string[]) => new Map(paths.map((p) => [p, "https://files.example/" + p])),
}));
vi.mock("@/lib/cabinet.functions", () => ({
  cabinetStateFor: async () => ({
    readyReels: 1,
    calendar: [
      {
        id: "reel1",
        batchId: "b1",
        hook: "хук",
        caption: "описание",
        kind: "standard",
        scheduledFor: null,
        publishStatus: "none",
        approved: true,
        url: "https://files.example/reel1.mp4",
        createdAt: "2026-12-19T00:00:00.000Z",
      },
    ],
  }),
}));

type LibResult = {
  readyReels: number;
  shown: number;
  reels: { id: string }[];
  counts: { all: number; video: number; image: number; carousel: number };
  total: number;
  offset: number;
  itemsShown: number;
  nextOffset: number | null;
  items: LibraryEntry[];
};

async function listLibrary(args: Record<string, unknown> = {}): Promise<LibResult> {
  const res = await handleMcpRequest(
    new Request("https://xreels.one/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer xr_test" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_library", arguments: args } }),
    }),
    {
      auth: async () => ({ ok: true as const, userId: "u1" }),
      scope: async (userId: string) => ({ supabase: {} as never, userId }),
    },
  );
  const body = (await res.json()) as { result: { content: { text: string }[] } };
  return JSON.parse(body.result.content[0]!.text) as LibResult;
}

describe("MCP list_library - весь «Мой контент»", () => {
  beforeEach(() => vi.clearAllMocks());

  it("отдаёт все видео и изображения, счётчики как в кабинете, старое поле reels без изменений", async () => {
    const r = await listLibrary({ limit: 200 });
    expect(r.counts).toEqual({ all: 117, video: 47, image: 70, carousel: 0 });
    expect(r.total).toBe(117);
    expect(r.items).toHaveLength(117);
    expect(r.items.filter((i) => i.source === "generation")).toHaveLength(116);
    expect(r.items.some((i) => i.id === "hidden1")).toBe(false);
    expect(r.readyReels).toBe(1);
    expect(r.reels.map((x) => x.id)).toEqual(["reel1"]);
    expect(r.items.find((i) => i.id === "v0")?.["url"]).toBe("https://files.example/u/v0.mp4");
  });

  it("фильтры по типу и пагинация limit/offset", async () => {
    const v = await listLibrary({ type: "video", limit: 200 });
    expect(v.total).toBe(47);
    expect(v.items.every((i) => i.type === "video")).toBe(true);
    const img = await listLibrary({ type: "image", limit: 50 });
    expect(img.total).toBe(70);
    expect(img.itemsShown).toBe(50);
    expect(img.nextOffset).toBe(50);
    const img2 = await listLibrary({ type: "image", limit: 50, offset: 50 });
    expect(img2.itemsShown).toBe(20);
    expect(img2.nextOffset).toBeNull();
    const ids = new Set([...img.items, ...img2.items].map((i) => i.id));
    expect(ids.size).toBe(70);
    const c = await listLibrary({ type: "carousel" });
    expect(c.total).toBe(0);
  });

  it("вызов без аргументов остаётся совместимым: reels и shown как раньше", async () => {
    const r = await listLibrary();
    expect(r.shown).toBe(1);
    expect(r.reels).toHaveLength(1);
    expect(r.itemsShown).toBe(20);
    expect(r.nextOffset).toBe(20);
  });
});

describe("mcp-library helpers", () => {
  it("avatar считается видео, carousel - каруселью", () => {
    const base = { id: "a", model: "m", prompt: "", status: "ready", aspect: null, file_path: null, created_at: "2026-12-01T00:00:00Z" };
    expect(generatedEntry({ ...base, kind: "avatar" }, null).type).toBe("video");
    expect(generatedEntry({ ...base, kind: "carousel" }, null).type).toBe("carousel");
    const page = libraryPage([reelEntry({ id: "r", createdAt: null })], { type: "all", limit: 10, offset: 0 });
    expect(page.counts.video).toBe(1);
  });
});

describe("MCP tools/list и кэш", () => {
  const post = (body: unknown) =>
    new Request("https://xreels.one/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer xr_test" },
      body: JSON.stringify(body),
    });
  const scope = async (userId: string) => ({ supabase: {} as never, userId });

  it("при включённых действиях tools/list отдаёт все команды, включая generate_media, get_media_status и schedule_carousel", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), {
      auth: async () => ({ ok: true as const, userId: "u1", actionsEnabled: true }),
      scope,
    });
    const tools = ((await res.json()) as { result: { tools: { name: string; description: string }[] } }).result.tools;
    const names = tools.map((t) => t.name);
    expect(names).toHaveLength(22);
    for (const n of ["clone_voice", "delete_voice"]) expect(names).toContain(n);
    for (const n of ["generate_media", "get_media_status", "schedule_carousel", "generate_hooks", "start_reel_build"]) {
      expect(names).toContain(n);
      expect(tools.find((t) => t.name === n)!.description).not.toContain("Сейчас выключен");
    }
  });

  it("ответы MCP не кэшируются: Cache-Control no-store и Pragma no-cache", async () => {
    for (const method of ["initialize", "tools/list", "ping"]) {
      const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 1, method }), {
        auth: async () => ({ ok: true as const, userId: "u1", actionsEnabled: true }),
        scope,
      });
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(res.headers.get("cache-control")).toContain("no-cache");
      expect(res.headers.get("pragma")).toBe("no-cache");
    }
    const unauth = await handleMcpRequest(
      new Request("https://xreels.one/mcp", { method: "POST", body: "{}" }),
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toContain("no-store");
  });
});
