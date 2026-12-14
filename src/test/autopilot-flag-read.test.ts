import { describe, expect, it } from "vitest";
import { loadAutopilotFlag } from "@/lib/gallery-autopilot.server";

// Реальный loadAutopilotFlag: planOnly читается из profiles.autopilot_plan_only, без колонки - false.
function db(opts: { row?: Record<string, unknown>; bothMissing?: boolean; unlocked?: boolean }) {
  return {
    from: () => ({
      select: (cols: string) => ({
        eq: () => ({
          maybeSingle: async () =>
            opts.bothMissing && cols.includes("autopilot_plan_only")
              ? { data: null, error: { code: "42703", message: 'column "autopilot_plan_only" does not exist' } }
              : { data: opts.row ?? null, error: null },
        }),
      }),
    }),
    rpc: async () => ({ data: opts.unlocked !== false, error: null }),
  } as never;
}

describe("loadAutopilotFlag и режим «только в медиаплан»", () => {
  it("читает planOnly", async () => {
    expect(await loadAutopilotFlag(db({ row: { gallery_autopilot: true, autopilot_plan_only: true } }), "u")).toMatchObject({
      available: true,
      enabled: true,
      planOnly: true,
    });
    expect(await loadAutopilotFlag(db({ row: { gallery_autopilot: true, autopilot_plan_only: false } }), "u")).toMatchObject({
      enabled: true,
      planOnly: false,
    });
  });
  it("нет колонки (миграция не применена) - режима нет, автопилот работает как раньше", async () => {
    expect(await loadAutopilotFlag(db({ bothMissing: true, row: { gallery_autopilot: true } }), "u")).toMatchObject({
      available: true,
      enabled: true,
      planOnly: false,
    });
  });
  it("закрытый автопилот не включён даже с planOnly", async () => {
    expect(
      await loadAutopilotFlag(db({ unlocked: false, row: { gallery_autopilot: true, autopilot_plan_only: true } }), "u"),
    ).toMatchObject({ enabled: false, planOnly: true });
  });
});
