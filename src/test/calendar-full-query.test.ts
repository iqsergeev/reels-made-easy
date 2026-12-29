import { beforeEach, describe, expect, it, vi } from "vitest";
import { calendarPage, loadScheduledOutputs, moscowRange } from "@/lib/calendar-query";
import { cabinetStateFor } from "@/lib/cabinet.functions";
import { handleMcpRequest } from "@/lib/mcp.server";

const holder = vi.hoisted(() => ({
  db: null as unknown as {
    from: (t: string) => unknown;
    rpc: () => unknown;
    storage: { from: () => unknown };
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (t: string) => holder.db.from(t),
    rpc: () => holder.db.rpc(),
    storage: { from: () => holder.db.storage.from() },
  },
}));

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

function value(row: Row, col: string): unknown {
  if (col.startsWith("reel_batches.")) {
    const b = (tables["reel_batches"] ?? []).find((x) => x["id"] === row["batch_id"]);
    return b?.[col.slice("reel_batches.".length)];
  }
  if (col.includes("->>")) {
    const [c, k] = col.split("->>");
    return ((row[c!] ?? {}) as Row)[k!] ?? null;
  }
  return row[col];
}

function builder(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const orders: [string, boolean][] = [];
  let from = 0;
  let to = 999;
  let single = false;
  const run = () => {
    let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    rows = [...rows].sort((a, b) => {
      for (const [c, asc] of orders) {
        const x = String(value(a, c) ?? "");
        const y = String(value(b, c) ?? "");
        if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
      }
      return 0;
    });
    rows = rows.slice(from, Math.min(to + 1, from + 1000));
    return { data: single ? (rows[0] ?? null) : rows, error: null, count: rows.length };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => value(r, c) === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => value(r, c) !== v), q),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(value(r, c))), q),
    is: (c: string, v: unknown) => (filters.push((r) => (value(r, c) ?? null) === v), q),
    not: (c: string, op: string, v: unknown) => (
      op === "is" && filters.push((r) => (value(r, c) ?? null) !== v),
      q
    ),
    gte: (c: string, v: string) => (filters.push((r) => String(value(r, c)) >= v), q),
    gt: (c: string, v: string) => (filters.push((r) => String(value(r, c)) > v), q),
    lt: (c: string, v: string) => (filters.push((r) => String(value(r, c)) < v), q),
    lte: (c: string, v: string) => (filters.push((r) => String(value(r, c)) <= v), q),
    or: () => q,
    order: (c: string, o?: { ascending?: boolean }) => (
      orders.push([c, o?.ascending !== false]),
      q
    ),
    limit: (n: number) => ((to = from + n - 1), q),
    range: (a: number, b: number) => ((from = a), (to = b), q),
    maybeSingle: async () => ((single = true), run()),
    single: async () => ((single = true), run()),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(res, rej),
  };
  return q;
}

const db = {
  from: builder,
  rpc: async () => ({ data: null, error: null }),
  storage: {
    from: () => ({
      createSignedUrls: async (paths: string[]) => ({
        data: paths.map((p) => ({ path: p, signedUrl: "https://files.example/" + p })),
        error: null,
      }),
      createSignedUrl: async (p: string) => ({
        data: { signedUrl: "https://files.example/" + p },
        error: null,
      }),
      list: async () => ({ data: [], error: null }),
    }),
  },
};

holder.db = db;

const USER = "11111111-1111-4111-8111-111111111111";

function addReel(i: number, scheduledFor: string | null, status = "scheduled", account = "acc-a") {
  const created = new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString();
  tables["reel_batches"]!.push({
    id: "b" + i,
    user_id: USER,
    status: "ready",
    created_at: created,
    source_count: 1,
    lang: "ru",
    kind: "regular",
  });
  tables["reel_batch_outputs"]!.push({
    id: "r" + i,
    batch_id: "b" + i,
    sequence: 1,
    hook_text: "хук " + i,
    object_path: USER + "/r" + i + ".mp4",
    publish_status: scheduledFor ? status : "none",
    scheduled_for: scheduledFor,
    zernio_post_id: scheduledFor ? "task" + i : null,
    caption: "описание " + i,
    created_at: created,
    approved_at: created,
  });
  if (scheduledFor) {
    tables["reel_output_publications"]!.push({
      output_id: "r" + i,
      platform: "instagram",
      status,
      zernio_post_id: "task" + i,
      post_url: status === "published" ? "https://www.instagram.com/reel/x" + i + "/" : null,
      error_message: null,
      scheduled_for: scheduledFor,
      published_at: null,
      account_id: account,
    });
  }
}

async function mcp(name: string, args: Record<string, unknown> = {}) {
  const res = await handleMcpRequest(
    new Request("https://xreels.one/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer xr_test" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
    {
      auth: async () => ({ ok: true as const, userId: USER }),
      scope: async (userId: string) => ({ supabase: db as never, userId }),
    },
  );
  const body = (await res.json()) as { result: { isError?: boolean; content: { text: string }[] } };
  expect(body.result.isError ?? false).toBe(false);
  return JSON.parse(body.result.content[0]!.text);
}

describe("медиаплан без потолка в 50 сборок", () => {
  beforeEach(() => {
    for (const k of Object.keys(tables)) delete tables[k];
    tables["reel_batches"] = [];
    tables["reel_batch_outputs"] = [];
    tables["reel_output_publications"] = [];
    tables["profiles"] = [
      {
        user_id: USER,
        subscription_status: "active",
        subscription_expires_at: "2099-01-01T00:00:00Z",
      },
    ];
    tables["social_accounts"] = [
      {
        id: "s1",
        user_id: USER,
        platform: "instagram",
        zernio_account_id: "acc-a",
        username: "avrora.content",
        autopilot: true,
        connected_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "s2",
        user_id: USER,
        platform: "instagram",
        zernio_account_id: "acc-b",
        username: "other",
        autopilot: true,
        connected_at: "2026-12-01T00:00:00Z",
      },
    ];
    addReel(0, "2026-12-30T09:00:00.000Z");
    addReel(1, "2026-12-28T09:00:00.000Z", "published");
    for (let i = 2; i < 122; i++)
      addReel(i, i < 70 ? "2027-01-05T09:00:00.000Z" : null, "scheduled", "acc-b");
  });

  it("старый запланированный ролик остаётся в кабинете после 120 новых", async () => {
    const state = await cabinetStateFor({ supabase: db as never, userId: USER });
    const old = state.calendar.find((r) => r.id === "r0");
    expect(old).toMatchObject({
      scheduledFor: "2026-12-30T09:00:00.000Z",
      accountId: "acc-a",
      taskId: "task0",
      status: "scheduled",
      postUrl: null,
    });
    expect(state.calendarTotal).toBe(70);
    expect(state.queue.ready).toBe(50);
  });

  it("get_calendar отдаёт старый ролик, полный счётчик, фильтры и страницы", async () => {
    const all = await mcp("get_calendar");
    expect(all.total).toBe(70);
    expect(all.planned).toHaveLength(70);
    expect(all.nextOffset).toBeNull();
    expect(all.planned.find((r: Row) => r["id"] === "r1")).toMatchObject({
      accountId: "acc-a",
      taskId: "task1",
      status: "published",
      postUrl: "https://www.instagram.com/reel/x1/",
    });
    const day = await mcp("get_calendar", { from: "2026-12-30", to: "2026-12-30" });
    expect(day.planned.map((r: Row) => r["id"])).toEqual(["r0"]);
    const acc = await mcp("get_calendar", { account: "acc-a", publishStatus: ["scheduled"] });
    expect(acc.planned.map((r: Row) => r["id"])).toEqual(["r0"]);
    const p1 = await mcp("get_calendar", { limit: 50 });
    const p2 = await mcp("get_calendar", { limit: 50, offset: p1.nextOffset });
    expect(p1.total).toBe(70);
    expect(p1.shown + p2.shown).toBe(70);
    expect(p2.nextOffset).toBeNull();
  });

  it("list_library листает все готовые ролики", async () => {
    const seen = new Set<string>();
    let offset: number | null = 0;
    while (offset !== null) {
      const page = await mcp("list_library", { type: "video", limit: 50, offset });
      expect(page.total).toBe(122);
      expect(page.reelsTotal).toBe(122);
      for (const r of page.reels) seen.add(r.id);
      offset = page.reelsNextOffset;
    }
    expect(seen.size).toBe(122);
    expect(seen.has("r0")).toBe(true);
  });

  it("выборка по дате выхода читает больше одной страницы базы", async () => {
    for (let i = 200; i < 1300; i++) addReel(i, "2027-02-01T09:00:00.000Z");
    const res = await loadScheduledOutputs(db as never, USER, {
      from: "2027-02-01",
      to: "2027-02-01",
    });
    expect(res.data).toHaveLength(1100);
  });

  it("границы дня по Москве и фильтр по имени аккаунта", () => {
    expect(moscowRange("2026-12-30", "2026-12-30")).toEqual({
      start: "2026-12-29T21:00:00.000Z",
      end: "2026-12-30T21:00:00.000Z",
    });
    const page = calendarPage(
      [
        {
          id: "a",
          scheduledFor: "2026-12-30T09:00:00Z",
          publishStatus: "scheduled",
          networks: [
            {
              platform: "instagram",
              status: "scheduled",
              accountId: "x",
              username: "Avrora.content",
            },
          ],
        },
      ],
      { account: "@avrora.content" },
    );
    expect(page.total).toBe(1);
  });
});
