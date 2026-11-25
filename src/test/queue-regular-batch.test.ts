import { describe, expect, it, vi, beforeEach } from "vitest";
import { queueRegularReelBatch } from "@/lib/reel-batches.functions";

const uid = "bf3afc63-afc2-436d-8a5d-2e20f56694ba";
const asset = {
  path: `${uid}/clip.mp4`,
  name: "clip.mp4",
  size: 7389203,
  contentType: "video/mp4",
  hookText: "Короткий хук",
};

const discarded: string[] = [];

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const result = { data: table === "reel_batches" ? [{ id: "batch-1" }] : [], error: null };
      const api: Record<string, unknown> = {
        delete: () => api,
        eq: () => api,
        select: () => {
          if (table === "reel_batches") discarded.push("batch-1");
          return Promise.resolve(result);
        },
      };
      return api;
    },
  },
}));

type Opts = {
  usedPaths?: string[];
  copyFail?: boolean;
  assetsError?: { code?: string; message?: string } | null;
};

function thenable<T extends object>(obj: T, result: () => Promise<{ data: unknown; error: unknown }>) {
  return Object.assign(obj, {
    then(
      resolve?: (value: { data: unknown; error: unknown }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) {
      return result().then(resolve, reject);
    },
  });
}

function makeDb(log: string[], opts: Opts = {}) {
  const copies: string[] = [];
  const removed: string[][] = [];
  let copyCalls = 0;

  const from = (table: string) => {
    let inserted: unknown = null;
    const result = async () => {
      if (table === "profiles") {
        return {
          data: { subscription_status: "active", subscription_expires_at: "2099-01-01T00:00:00Z" },
          error: null,
        };
      }
      if (table === "reel_batch_assets" && last === "select") {
        return { data: (opts.usedPaths ?? []).map((object_path) => ({ object_path })), error: null };
      }
      if (table === "reel_batches" && last === "insert") {
        return { data: { id: "batch-1" }, error: null };
      }
      if (table === "reel_batch_assets" && last === "insert") {
        return { data: inserted, error: opts.assetsError ?? null };
      }
      return { data: null, error: null };
    };
    let last = "from";
    const api: Record<string, unknown> = {
      select: () => {
        if (last !== "insert") last = "select";
        return thenable(api, result);
      },
      eq: () => api,
      in: () => thenable(api, result),
      insert: (row: unknown) => {
        last = "insert";
        log.push(`insert:${table}`);
        inserted = row;
        return thenable(api, result);
      },
      single: () => result(),
      maybeSingle: () => result(),
    };
    return thenable(api, result);
  };

  return {
    copies,
    removed,
    from,
    storage: {
      from: () => ({
        copy: async (_from: string, to: string) => {
          copyCalls += 1;
          log.push("copy");
          if (opts.copyFail) return { error: { message: "not found" } };
          copies.push(to);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          log.push("remove");
          removed.push(paths);
          return { error: null };
        },
      }),
    },
  };
}

const baseArgs = {
  userId: uid,
  assets: [asset],
  niche: "blog" as const,
  lang: "ru" as const,
  remember: false as const,
};

describe("queueRegularReelBatch: копии до записи партии", () => {
  beforeEach(() => {
    discarded.length = 0;
  });

  it("копирует уже использованную подложку до вставки reel_batches", async () => {
    const log: string[] = [];
    const db = makeDb(log, { usedPaths: [asset.path] });
    const res = await queueRegularReelBatch({ supabase: db as never, ...baseArgs });
    expect(res).toEqual({ ok: true, id: "batch-1" });
    expect(log.indexOf("copy")).toBeGreaterThanOrEqual(0);
    expect(log.indexOf("copy")).toBeLessThan(log.indexOf("insert:reel_batches"));
    expect(log.indexOf("insert:reel_batches")).toBeLessThan(log.indexOf("insert:reel_batch_assets"));
    expect(discarded).toEqual([]);
  });

  it("при ошибке копирования не создаёт queued-партию", async () => {
    const log: string[] = [];
    const db = makeDb(log, { usedPaths: [asset.path], copyFail: true });
    const res = await queueRegularReelBatch({ supabase: db as never, ...baseArgs });
    expect(res.ok).toBe(false);
    expect(log).not.toContain("insert:reel_batches");
    expect(discarded).toEqual([]);
  });

  it("если assets не записались, удаляет только что созданную партию", async () => {
    const log: string[] = [];
    const db = makeDb(log, { usedPaths: [asset.path], assetsError: { message: "insert failed" } });
    const res = await queueRegularReelBatch({ supabase: db as never, ...baseArgs });
    expect(res.ok).toBe(false);
    expect(log).toContain("insert:reel_batches");
    expect(discarded).toEqual(["batch-1"]);
    expect(log).toContain("remove");
  });
});
