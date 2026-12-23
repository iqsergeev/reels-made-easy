import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { isAutopilotScriptedBatch, isAutopilotScriptedOutput } from "@/lib/gallery-autopilot";
import { loadTomorrowBuffer } from "@/lib/gallery-autopilot.server";

afterEach(cleanup);

function makeBufferDb(opts: {
  batches: { id: string; source_count: number; status: string; kind?: string | null; reel_style?: string | null }[];
  outputs: { id: string; batch_id: string; scheduled_for: string | null; approved_at: string | null; caption?: string | null }[];
}) {
  return {
    from(table: string) {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { posting_slots: ["09:00", "13:00", "18:00"] }, error: null }),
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

describe("Автопилот: только сценарные ролики", () => {
  it("isAutopilotScriptedBatch и isAutopilotScriptedOutput отсекают простые, нарезку и ролики без описания", () => {
    expect(isAutopilotScriptedBatch({ kind: "standard", reel_style: "scenario" })).toBe(true);
    expect(isAutopilotScriptedBatch({ kind: "standard", reel_style: "simple" })).toBe(false);
    expect(isAutopilotScriptedBatch({ kind: "standard", reel_style: null })).toBe(false);
    expect(isAutopilotScriptedBatch({ kind: "cuts", reel_style: "scenario" })).toBe(false);

    expect(isAutopilotScriptedOutput({ kind: "standard", reelStyle: "scenario", caption: "Полная история" })).toBe(true);
    expect(isAutopilotScriptedOutput({ kind: "standard", reelStyle: "scenario", caption: "   " })).toBe(false);
    expect(isAutopilotScriptedOutput({ kind: "standard", reelStyle: "scenario", caption: null })).toBe(false);
    expect(isAutopilotScriptedOutput({ kind: "standard", reelStyle: "simple", caption: "Текст" })).toBe(false);
    expect(isAutopilotScriptedOutput({ kind: "cuts", reelStyle: "scenario", caption: "Текст" })).toBe(false);
  });

  it("loadTomorrowBuffer игнорирует простые (simple) партии и ролики без описания", async () => {
    const db = makeBufferDb({
      batches: [
        { id: "b-simple-work", source_count: 3, status: "processing", kind: "standard", reel_style: "simple" },
        { id: "b-simple-ready", source_count: 3, status: "ready", kind: "standard", reel_style: "simple" },
        { id: "b-scenario-empty", source_count: 2, status: "ready", kind: "standard", reel_style: "scenario" },
      ],
      outputs: [
        { id: "s1", batch_id: "b-simple-ready", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: "" },
        { id: "s2", batch_id: "b-simple-ready", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: null },
        { id: "e1", batch_id: "b-scenario-empty", scheduled_for: null, approved_at: "2026-12-23T01:00:00Z", caption: "   " },
      ],
    });
    const buf = await loadTomorrowBuffer(db as never, "u1", ["09:00", "13:00", "18:00"]);
    expect(buf.tomorrowReady).toBe(0);
    expect(buf.assemble).toBeGreaterThan(0);
  });

  it("runGalleryAutopilot всегда собирает только scenario и не откатывается на simple", () => {
    const src = readFileSync("src/lib/gallery-autopilot.server.ts", "utf8");
    expect(src).toContain('const style: ReelStyle = "scenario"');
    expect(src).not.toContain('if (!assets) style = "simple"');
  });

  it("placeAutopilotReadyOutputs, planUserCalendar и autoScheduleFreshOutputs фильтруют только сценарные ролики", () => {
    expect(readFileSync("src/lib/autopilot-refill.server.ts", "utf8")).toContain("isAutopilotScriptedOutput");
    expect(readFileSync("src/lib/cabinet-plan.server.ts", "utf8")).toContain("isAutopilotScriptedOutput");
    expect(readFileSync("src/lib/auto-schedule.server.ts", "utf8")).toContain("isAutopilotScriptedOutput");
  });

  it("AutopilotPanel показывает подпись «В автопилот идут только сценарные ролики» (RU) и EN", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotPanel
          state={{ enabled: true, available: true, tomorrowReady: 3, tomorrowNeeded: 3, shortage: false }}
          onToggle={vi.fn()}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("autopilot-scripted-only-note")).toHaveTextContent(
      "В автопилот идут только сценарные ролики",
    );
    expect(ru.backings.autopilotScriptedOnly).toBe("В автопилот идут только сценарные ролики");
    cleanup();

    render(
      <LangProvider initialLang="en" initialSource="saved">
        <AutopilotPanel
          state={{ enabled: false, available: true, tomorrowReady: 0, tomorrowNeeded: 3, shortage: false }}
          onToggle={vi.fn()}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("autopilot-scripted-only-note")).toHaveTextContent(
      "Autopilot publishes scripted reels only",
    );
    expect(en.backings.autopilotScriptedOnly).toBe("Autopilot publishes scripted reels only");
  });
});
