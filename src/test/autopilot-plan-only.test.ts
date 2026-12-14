import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

// Режим «только в медиаплан» (0095): автопилот ставит ролики на слоты, но поста в Zernio не создаёт.
const flagMock = vi.hoisted(() => ({ planOnly: true, autoPublish: false }));
vi.mock("@/lib/zernio-key.server", () => ({
  zernioKeyOf: async () => process.env["ZERNIO_API_KEY"] || undefined,
  loadUserZernioKey: async () => process.env["ZERNIO_API_KEY"] || null,
}));
vi.mock("@/lib/gallery-autopilot.server", () => ({
  loadAutopilotFlag: vi.fn(async () => ({ available: true, enabled: true, unlocked: true, planOnly: flagMock.planOnly, autoPublish: flagMock.autoPublish })),
}));
vi.mock("@/lib/publish-status.server", () => ({
  loadPublications: vi.fn(async () => ({ byOutput: new Map() })),
  upsertPublications: vi.fn(async () => undefined),
  updateOutputPublishStatus: vi.fn(async () => undefined),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  flagMock.planOnly = true;
  flagMock.autoPublish = false;
});

const future = new Date(Date.now() + 3 * 3600_000).toISOString();

function fakeAdmin(tables: Record<string, unknown>) {
  const calls: string[] = [];
  const from = (table: string) => {
    calls.push(table);
    const data = tables[table];
    const builder: Record<string, unknown> = {};
    const self = () => builder;
    for (const m of ["select", "eq", "in", "order", "update", "gt", "is", "limit"]) builder[m] = self;
    builder["maybeSingle"] = async () => ({ data: Array.isArray(data) ? data[0] : data, error: null });
    builder["then"] = (resolve: (v: unknown) => unknown) =>
      resolve({ data: Array.isArray(data) ? data : data === undefined ? [] : [data], error: null });
    return builder;
  };
  return {
    calls,
    from,
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "https://example.com/s.mp4" } }) }) },
  };
}

const tables = () => ({
  profiles: {
    subscription_status: "active",
    subscription_expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    zernio_account_id: "ig1",
    zernio_tiktok_account_id: null,
    brief_tone: "ty",
    instagram_reels_mode: "feed",
    instagram_trial_graduation: "SS_PERFORMANCE",
    autopilot_music_mode: "none",
    autopilot_music_keep_video_sound: false,
  },
  reel_batch_outputs: [
    { id: "o1", batch_id: "b1", sequence: 1, hook_text: "Хук", object_path: "u/o1.mp4", publish_status: "none", scheduled_for: future, caption: null },
  ],
  reel_batches: [{ id: "b1", lang: "ru", kind: "regular" }],
  reel_batch_assets: [{ batch_id: "b1", code_word: null, code_word_reward: null }],
  app_settings: { value: { offer_id: null, enforce: false } },
});

function zernio() {
  const fn = vi.fn(
    async () => new Response(JSON.stringify({ post: { _id: "p1", status: "scheduled", platforms: [] } }), { status: 201 }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("автопилот «только в медиаплан»", () => {
  it("autopilotAllowsPublishing (1.470): без «Публиковать сам» - нельзя ни в каком режиме, с ним - можно", async () => {
    const { autopilotAllowsPublishing } = await import("@/lib/auto-schedule.server");
    flagMock.planOnly = true;
    expect(await autopilotAllowsPublishing(fakeAdmin({}) as never, "u1")).toBe(false);
    flagMock.planOnly = false;
    expect(await autopilotAllowsPublishing(fakeAdmin({}) as never, "u1")).toBe(false);
    flagMock.planOnly = true;
    flagMock.autoPublish = true;
    expect(await autopilotAllowsPublishing(fakeAdmin({}) as never, "u1")).toBe(true);
  });

  it("autoScheduleFreshOutputs: в Zernio ничего не уходит, ролик остаётся в календаре", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({ admin: fakeAdmin(tables()) as never, userId: "u1", outputIds: ["o1"] });
    expect(res.scheduled).toBe(0);
    expect(res.skipped).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("scheduleSlottedAutopilotOutputs (повторное включение, воркер): без запросов в базу и в Zernio", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    const admin = fakeAdmin(tables());
    const { scheduleSlottedAutopilotOutputs } = await import("@/lib/auto-schedule.server");
    const res = await scheduleSlottedAutopilotOutputs({ admin: admin as never, userId: "u1" });
    expect(res).toEqual({ scheduled: 0, skipped: 0 });
    expect(admin.calls).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("контроль: с «Публиковать сам» тот же ролик ставится в Zernio", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    flagMock.autoPublish = true;
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({ admin: fakeAdmin(tables()) as never, userId: "u1", outputIds: ["o1"] });
    expect(res.scheduled).toBe(1);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("воркер дозаправки не пропускает такого пользователя, а флаг пишется до включения", () => {
    const refill = readFileSync("src/lib/autopilot-refill.server.ts", "utf8");
    expect(refill).toContain("autopilot_plan_only");
    expect(refill).toMatch(/autopilot_auto_publish === false && row\.autopilot_plan_only !== true/);
    const fn = readFileSync("src/lib/gallery-autopilot.functions.ts", "utf8");
    expect(fn.indexOf("autopilot_plan_only: data.planOnly")).toBeGreaterThan(0);
    expect(fn.indexOf("autopilot_plan_only: data.planOnly")).toBeLessThan(fn.indexOf('rpc("set_profile_gallery_autopilot"'));
    expect(fn.indexOf('rpc("set_profile_gallery_autopilot"')).toBeLessThan(fn.indexOf("placeAutopilotReadyOutputs(context.userId)"));
  });
});
