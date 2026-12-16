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
  demo?: boolean;
  usedPaths?: string[];
  copyFail?: boolean;
  assetsError?: { code?: string; message?: string } | null;
  /** Ошибка только на первую вставку reel_batch_assets (дальше успех) - для проверки повтора без колонки. */
  assetsErrorOnce?: { code?: string; message?: string } | null;
  /** Сюда складываем то, что вставили в reel_batch_assets. */
  assetRows?: Record<string, unknown>[][];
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
          data: opts.demo
            ? { subscription_status: "demo", subscription_expires_at: null }
            : { subscription_status: "active", subscription_expires_at: "2099-01-01T00:00:00Z" },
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
        opts.assetRows?.push(inserted as Record<string, unknown>[]);
        if (opts.assetsErrorOnce && opts.assetRows?.length === 1) return { data: inserted, error: opts.assetsErrorOnce };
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

  it("вид текста («Цех», 0083) уходит в reel_batch_assets.text_style; прежний вид колонку не пишет", async () => {
    const assetRows: Record<string, unknown>[][] = [];
    const db = makeDb([], { assetRows });
    const style = { background: "none", align: "right" };
    const res = await queueRegularReelBatch({
      supabase: db as never,
      ...baseArgs,
      assets: [{ ...asset, textStyle: style }],
    });
    expect(res.ok).toBe(true);
    expect(assetRows[0]![0]!["text_style"]).toEqual(style);

    const plain: Record<string, unknown>[][] = [];
    await queueRegularReelBatch({
      supabase: makeDb([], { assetRows: plain }) as never,
      ...baseArgs,
      assets: [{ ...asset, textStyle: { background: "solid", align: "center" } }],
    });
    expect("text_style" in plain[0]![0]!).toBe(false);
    const none: Record<string, unknown>[][] = [];
    await queueRegularReelBatch({
      supabase: makeDb([], { assetRows: none }) as never,
      ...baseArgs,
      assets: [{ ...asset, textStyle: null }],
    });
    expect("text_style" in none[0]![0]!).toBe(false);
  });

  it("сценарный ролик: left у сценарного - прежний вид, колонка не пишется", async () => {
    const rows: Record<string, unknown>[][] = [];
    await queueRegularReelBatch({
      supabase: makeDb([], { assetRows: rows }) as never,
      ...baseArgs,
      style: "scenario",
      assets: [
        {
          ...asset,
          hookText: "Первый абзац.\n\nВторой абзац.\n\nТретий абзац.",
          scenarioCaption: "Описание",
          textStyle: { background: "solid", align: "left" },
        },
      ],
    });
    expect("text_style" in rows[0]![0]!).toBe(false);
  });

  it("queues the exact reviewed Workshop story and caption, without adding a CTA", async () => {
    const assetRows: Record<string, unknown>[][] = [];
    const hookText = "Первый блок — точный.\n\nВторой блок.\n\nТретья часть.";
    const scenarioCaption = "Обновлённое описание — выбрано мной.\n\nВторая строка.";
    const res = await queueRegularReelBatch({
      supabase: makeDb([], { assetRows }) as never, ...baseArgs, style: "scenario", reviewedWorkshopScenario: true,
      assets: [{ ...asset, hookText, scenarioCaption }],
    });
    expect(res.ok).toBe(true);
    expect(assetRows[0]![0]).toMatchObject({ hook_text: hookText, scenario_caption: scenarioCaption });
    expect(assetRows[0]![0]).not.toHaveProperty("code_word");
  });

  it("миграции 0083 ещё нет: партия всё равно создаётся, без text_style", async () => {
    const assetRows: Record<string, unknown>[][] = [];
    const db = makeDb([], {
      assetRows,
      assetsErrorOnce: { code: "PGRST204", message: "Could not find the 'text_style' column" },
    });
    const res = await queueRegularReelBatch({
      supabase: db as never,
      ...baseArgs,
      assets: [{ ...asset, textStyle: { background: "semi", align: "left" } }],
    });
    expect(res.ok).toBe(true);
    expect(assetRows).toHaveLength(2);
    expect("text_style" in assetRows[1]![0]!).toBe(false);
  });
});

it("queues the demo's first simple or story Reel using only supplied text", async () => {
  const hookText = "Проверь, что изменилось.\n\nПосмотри, с чего начать.";
  const scenarioCaption = "Мой пример: маленькое изменение, которое помогло начать.";
  for (const style of ["simple", "scenario"] as const) {
    const assetRows: Record<string, unknown>[][] = [];
    const db = makeDb([], { demo: true, assetRows });
    const res = await queueRegularReelBatch({
      supabase: db as never,
      ...baseArgs,
      style,
      assets: [{ ...asset, hookText, ...(style === "scenario" ? { scenarioCaption } : {}) }],
    });
    expect(res.ok).toBe(true);
    expect(assetRows[0]![0]!["hook_text"]).toContain("Проверь, что изменилось.");
    expect(assetRows[0]![0]!["scenario_caption"]).toBe(style === "scenario" ? scenarioCaption : undefined);
  }
  const rejected = await queueRegularReelBatch({
    supabase: makeDb([], { demo: true }) as never,
    ...baseArgs,
    style: "scenario",
    assets: [{ ...asset, hookText }],
  });
  expect(rejected).toMatchObject({ ok: false, error: expect.stringContaining("заголовок и описание") });
});
