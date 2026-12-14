import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_REELS_SETTING, parseReelsSetting, trialParams } from "@/lib/instagram-trial";
import { publishErrorCode } from "@/lib/publish-status";
import { publishIdempotencyKey } from "@/lib/publish-targets";
import { createVideoPost } from "@/lib/zernio.server";

// Автопилот открыт и включён: эти тесты проверяют остальные условия автопостановки.
vi.mock("@/lib/zernio-key.server", () => ({
  // Выбор ключа покрыт в zernio-key.test.ts; здесь ключ - из окружения теста.
  zernioKeyOf: async () => process.env["ZERNIO_API_KEY"] || undefined,
  loadUserZernioKey: async () => process.env["ZERNIO_API_KEY"] || null,
}));
vi.mock("@/lib/gallery-autopilot.server", () => ({
  loadAutopilotFlag: vi.fn(async () => ({ available: true, enabled: true, unlocked: true, autoPublish: true })),
}));

vi.mock("@/lib/publish-status.server", () => ({
  loadPublications: vi.fn(async () => ({ byOutput: new Map() })),
  upsertPublications: vi.fn(async () => undefined),
  updateOutputPublishStatus: vi.fn(async () => undefined),
}));

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(
    async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("instagram reels mode helpers", () => {
  it("defaults to trial reels and auto graduation", () => {
    expect(DEFAULT_REELS_SETTING).toEqual({ mode: "trial", graduation: "SS_PERFORMANCE" });
    expect(parseReelsSetting(null)).toEqual(DEFAULT_REELS_SETTING);
    expect(
      parseReelsSetting({ instagram_reels_mode: "weird", instagram_trial_graduation: "x" }),
    ).toEqual(DEFAULT_REELS_SETTING);
    expect(
      parseReelsSetting({ instagram_reels_mode: "feed", instagram_trial_graduation: "SS_PERFORMANCE" }),
    ).toEqual({ mode: "feed", graduation: "SS_PERFORMANCE" });
    expect(
      parseReelsSetting({ instagram_reels_mode: "trial", instagram_trial_graduation: "MANUAL" }),
    ).toEqual({
      mode: "trial",
      graduation: "MANUAL",
    });
  });

  it("builds trialParams only for trial mode", () => {
    expect(trialParams({ mode: "feed", graduation: "MANUAL" })).toBeUndefined();
    expect(trialParams(undefined)).toBeUndefined();
    expect(trialParams({ mode: "trial", graduation: "SS_PERFORMANCE" })).toEqual({
      graduationStrategy: "SS_PERFORMANCE",
    });
    expect(trialParams({ mode: "trial", graduation: "MANUAL" })).toEqual({
      graduationStrategy: "MANUAL",
    });
  });

  it("changes the idempotency key for trial reels", () => {
    expect(publishIdempotencyKey("o1", undefined, ["instagram"])).toBe("o1-now-instagram");
    expect(publishIdempotencyKey("o1", undefined, ["instagram"], null, "SS_PERFORMANCE")).toBe(
      "o1-now-instagram-ta",
    );
    expect(publishIdempotencyKey("o1", undefined, ["instagram"], "555", "MANUAL")).toBe(
      "o1-now-instagram-m555-tm",
    );
  });

  it("maps Instagram trial reel refusals to their own codes", () => {
    expect(
      publishErrorCode(
        "Zernio /posts 400: The instagram account does not meet the trial reel follower requirement to create trial reels",
      ),
    ).toBe("trial_followers");
    expect(
      publishErrorCode("Trial Reel Not Enough Followers: The instagram account does not meet…"),
    ).toBe("trial_followers");
    expect(
      publishErrorCode(
        "You reached maximum number of trial reels that is allowed to be published by Content Publishing API",
      ),
    ).toBe("trial_limit");
  });
});

describe("Zernio payload for trial reels", () => {
  it("adds trialParams only to the Instagram entry, next to music, Facebook stays a reel", async () => {
    const fetchMock = mockFetch(201, { post: { _id: "p1", status: "scheduled", platforms: [] } });
    await createVideoPost("k", {
      accounts: [
        { platform: "instagram", id: "ig1" },
        { platform: "tiktok", id: "tt1" },
        { platform: "facebook", id: "fb1" },
      ],
      videoUrl: "https://example.com/v.mp4",
      caption: "c",
      idempotencyKey: "x",
      instagramAudio: { audioId: "555", audioVolume: 50, videoVolume: 100 },
      instagramTrial: { graduationStrategy: "SS_PERFORMANCE" },
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.platforms).toEqual([
      {
        platform: "instagram",
        accountId: "ig1",
        platformSpecificData: {
          audioConfiguration: { audioId: "555", audioVolume: 50, videoVolume: 100 },
          trialParams: { graduationStrategy: "SS_PERFORMANCE" },
        },
      },
      { platform: "tiktok", accountId: "tt1" },
      { platform: "facebook", accountId: "fb1", platformSpecificData: { contentType: "reel" } },
    ]);
  });

  it("sends trialParams without music and nothing for the main feed", async () => {
    const trial = mockFetch(201, { post: { _id: "p1", status: "scheduled", platforms: [] } });
    await createVideoPost("k", {
      accounts: [{ platform: "instagram", id: "ig1" }],
      videoUrl: "https://example.com/v.mp4",
      caption: "c",
      idempotencyKey: "x",
      instagramTrial: { graduationStrategy: "MANUAL" },
    });
    expect(JSON.parse(String(trial.mock.calls[0]?.[1]?.body)).platforms).toEqual([
      {
        platform: "instagram",
        accountId: "ig1",
        platformSpecificData: { trialParams: { graduationStrategy: "MANUAL" } },
      },
    ]);

    const feed = mockFetch(201, { post: { _id: "p2", status: "scheduled", platforms: [] } });
    await createVideoPost("k", {
      accounts: [{ platform: "instagram", id: "ig1" }],
      videoUrl: "https://example.com/v.mp4",
      caption: "c",
      idempotencyKey: "y",
    });
    expect(JSON.parse(String(feed.mock.calls[0]?.[1]?.body)).platforms).toEqual([
      { platform: "instagram", accountId: "ig1" },
    ]);
  });
});

/** Минимальный клиент Supabase для автопостановки: таблицы отдают заданные строки. */
function fakeAdmin(tables: Record<string, unknown>) {
  const from = (table: string) => {
    const data = tables[table];
    const builder: Record<string, unknown> = {};
    const self = () => builder;
    for (const m of ["select", "eq", "in", "order", "update"]) builder[m] = self;
    builder["maybeSingle"] = async () => ({
      data: Array.isArray(data) ? data[0] : data,
      error: null,
    });
    builder["then"] = (resolve: (v: unknown) => unknown) =>
      resolve({ data: Array.isArray(data) ? data : [data], error: null });
    return builder;
  };
  return {
    from,
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: "https://example.com/s.mp4" } }),
      }),
    },
  };
}

describe("auto-schedule uses the default reels mode", () => {
  const future = new Date(Date.now() + 3 * 3600_000).toISOString();
  const profile = (mode: string, graduation: string) => ({
    subscription_status: "active",
    subscription_expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    zernio_account_id: "ig1",
    zernio_tiktok_account_id: null,
    brief_tone: "ty",
    instagram_reels_mode: mode,
    instagram_trial_graduation: graduation,
    // Явно без музыки: этот набор тестов проверяет режим Reels, не каталог.
    autopilot_music_mode: "none",
    autopilot_music_keep_video_sound: false,
  });
  const tables = (mode: string, graduation: string) => ({
    profiles: profile(mode, graduation),
    reel_batch_outputs: [
      {
        id: "o1",
        batch_id: "b1",
        sequence: 1,
        hook_text: "Хук",
        object_path: "u/o1.mp4",
        publish_status: "none",
        scheduled_for: future,
        caption: null,
      },
    ],
    reel_batches: [{ id: "b1", lang: "ru", kind: "regular" }],
    reel_batch_assets: [{ batch_id: "b1", code_word: null, code_word_reward: null }],
  });

  it("queues a trial reel with the saved graduation", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = mockFetch(201, { post: { _id: "p1", status: "scheduled", platforms: [] } });
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({
      admin: fakeAdmin(tables("trial", "MANUAL")) as never,
      userId: "u1",
      outputIds: ["o1"],
    });
    expect(res.scheduled).toBe(1);
    const init = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body));
    expect(body.platforms).toEqual([
      {
        platform: "instagram",
        accountId: "ig1",
        platformSpecificData: { trialParams: { graduationStrategy: "MANUAL" } },
      },
    ]);
    expect(body.scheduledFor).toBe(future);
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/-tm$/);
  });

  it("queues a normal reel for the main feed", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = mockFetch(201, { post: { _id: "p1", status: "scheduled", platforms: [] } });
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    await autoScheduleFreshOutputs({
      admin: fakeAdmin(tables("feed", "SS_PERFORMANCE")) as never,
      userId: "u1",
      outputIds: ["o1"],
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.platforms).toEqual([{ platform: "instagram", accountId: "ig1" }]);
  });
});
