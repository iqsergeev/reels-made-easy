import { describe, expect, it, vi } from "vitest";
import { loadTomorrowBuffer } from "@/lib/gallery-autopilot.server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function makeDb(opts: {
  slots?: string[] | null;
  batches: { id: string; source_count: number; status: string; kind?: string | null; reel_style?: string | null }[];
  outputs: { id: string; batch_id: string; scheduled_for: string | null; approved_at: string | null; caption?: string | null }[];
}) {
  return {
    from(table: string) {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { posting_slots: opts.slots ?? null }, error: null }),
            }),
          }),
        };
      }
      if (table === "reel_batches") {
        return {
          select: () => ({
            eq: async () => ({ data: opts.batches, error: null }),
          }),
        };
      }
      if (table === "reel_batch_outputs") {
        return {
          select: (cols: string) => ({
            in: async (_col: string, ids: string[]) => {
              const idSet = new Set(ids);
              if (cols.includes("approved_at")) {
                return {
                  data: opts.outputs
                    .filter((o) => idSet.has(o.id))
                    .map((o) => ({ id: o.id, approved_at: o.approved_at, scheduled_for: o.scheduled_for })),
                  error: null,
                };
              }
              return {
                data: opts.outputs
                  .filter((o) => idSet.has(o.batch_id))
                  .map((o) => ({ id: o.id, batch_id: o.batch_id, scheduled_for: o.scheduled_for, caption: o.caption ?? null })),
                error: null,
              };
            },
          }),
        };
      }
      throw new Error("Unexpected table: " + table);
    },
  };
}

describe("loadTomorrowBuffer: неподтверждённые ролики и нарезка не блокируют автопилот", () => {
  it("игнорирует неподтверждённые (approved_at = null) ролики без слота, чтобы assemble > 0", async () => {
    const db = makeDb({
      batches: [
        { id: "b1", source_count: 3, status: "ready", kind: "standard" },
        { id: "b2", source_count: 3, status: "ready", kind: "standard" },
      ],
      outputs: [
        { id: "o1", batch_id: "b1", scheduled_for: null, approved_at: null },
        { id: "o2", batch_id: "b1", scheduled_for: null, approved_at: null },
        { id: "o3", batch_id: "b1", scheduled_for: null, approved_at: null },
        { id: "o4", batch_id: "b2", scheduled_for: null, approved_at: null },
        { id: "o5", batch_id: "b2", scheduled_for: null, approved_at: null },
        { id: "o6", batch_id: "b2", scheduled_for: null, approved_at: null },
      ],
    });
    const buf = await loadTomorrowBuffer(db as never, "u1");
    expect(buf.assemble).toBeGreaterThan(0);
    expect(buf.tomorrowReady).toBe(0);
  });

  it("учитывает подтверждённые готовые сценарные ролики без слота в буфере", async () => {
    const db = makeDb({
      slots: ["12:00", "18:00"],
      batches: [{ id: "b1", source_count: 4, status: "ready", kind: "standard", reel_style: "scenario" }],
      outputs: [
        { id: "o1", batch_id: "b1", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: "История 1" },
        { id: "o2", batch_id: "b1", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: "История 2" },
        { id: "o3", batch_id: "b1", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: "История 3" },
        { id: "o4", batch_id: "b1", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: "История 4" },
      ],
    });
    const buf = await loadTomorrowBuffer(db as never, "u1", ["12:00", "18:00"]);
    expect(buf.assemble).toBe(0);
  });

  it("игнорирует клипы «Нарезки» (kind = cuts) в буфере автопилота", async () => {
    const db = makeDb({
      batches: [{ id: "b-cuts", source_count: 5, status: "ready", kind: "cuts" }],
      outputs: [
        { id: "c1", batch_id: "b-cuts", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z" },
        { id: "c2", batch_id: "b-cuts", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z" },
        { id: "c3", batch_id: "b-cuts", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z" },
        { id: "c4", batch_id: "b-cuts", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z" },
      ],
    });
    const buf = await loadTomorrowBuffer(db as never, "u1");
    expect(buf.assemble).toBeGreaterThan(0);
  });
});

describe("Автопилот: связка confirmOverlayUpload и approveAutopilotBatch", () => {
  it("confirmOverlayUpload вызывает runGalleryAutopilot после syncOverlaysToAutopilot", () => {
    const src = readFileSync(resolve(process.cwd(), "src/lib/overlays.functions.ts"), "utf8");
    const syncIdx = src.indexOf("syncOverlaysToAutopilot(userId, [data.overlayId])");
    const runIdx = src.indexOf("runGalleryAutopilot({ db: db as never, userId, items");
    expect(syncIdx).toBeGreaterThan(-1);
    expect(runIdx).toBeGreaterThan(syncIdx);
  });

  it("render-worker подтверждает партию автопилота до placeAutopilotReadyOutputs", () => {
    const src = readFileSync(resolve(process.cwd(), "src/lib/render-worker.server.ts"), "utf8");
    const approveIdx = src.indexOf("store.approveAutopilotBatch(batch.id)");
    const placeIdx = src.indexOf("placeAutopilotReadyOutputs(batch.user_id)");
    expect(approveIdx).toBeGreaterThan(-1);
    expect(placeIdx).toBeGreaterThan(approveIdx);
  });
});
