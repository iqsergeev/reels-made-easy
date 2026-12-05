import { describe, expect, it, vi, afterEach } from "vitest";
import { DEFAULT_AUTOPILOT_MUSIC } from "./autopilot-music";
import { DEFAULT_REELS_SETTING } from "./instagram-trial";
import { publishIdempotencyKey } from "./publish-targets";
import {
  VIDEO_MODES,
  accountDefaultMode,
  effectiveMode,
  instagramPlan,
  musicSettingFor,
  parseVideoOptions,
  planKeyPart,
  resolveVideoOptions,
  serializeVideoOptions,
} from "./video-mode";
import { createVideoPost } from "./zernio.server";

afterEach(() => vi.unstubAllGlobals());

describe("три режима ролика и что уходит в публикацию Instagram", () => {
  it("«Reels» - shareToFeed: false, без trialParams", () => {
    expect(instagramPlan("reels", "SS_PERFORMANCE")).toEqual({
      trial: undefined,
      shareToFeed: false,
    });
  });
  it("«Основная лента» - ничего лишнего (Reels и профиль, как раньше)", () => {
    expect(instagramPlan("feed", "SS_PERFORMANCE")).toEqual({
      trial: undefined,
      shareToFeed: undefined,
    });
  });
  it("«Пробный» - trialParams с выбранным переносом, без shareToFeed", () => {
    expect(instagramPlan("trial", "MANUAL")).toEqual({
      trial: { graduationStrategy: "MANUAL" },
      shareToFeed: undefined,
    });
    expect(instagramPlan("trial", "SS_PERFORMANCE").trial).toEqual({
      graduationStrategy: "SS_PERFORMANCE",
    });
  });
  it("режимов три и в нужном порядке", () => {
    expect([...VIDEO_MODES]).toEqual(["reels", "feed", "trial"]);
  });
});

describe("выбор ролика и значения аккаунта", () => {
  it("без своего выбора действует режим аккаунта: у существующих пользователей ничего не меняется", () => {
    expect(effectiveMode(null, { mode: "feed", graduation: "MANUAL" })).toEqual({
      mode: "feed",
      graduation: "MANUAL",
    });
    expect(effectiveMode(undefined, DEFAULT_REELS_SETTING)).toEqual({
      mode: "trial",
      graduation: "SS_PERFORMANCE",
    });
    expect(accountDefaultMode({ mode: "feed", graduation: "SS_PERFORMANCE" }).mode).toBe("feed");
  });
  it("свой выбор перекрывает аккаунт", () => {
    expect(effectiveMode({ mode: "reels" }, DEFAULT_REELS_SETTING).mode).toBe("reels");
    expect(
      effectiveMode(
        { mode: "trial", graduation: "MANUAL" },
        { mode: "feed", graduation: "SS_PERFORMANCE" },
      ),
    ).toEqual({
      mode: "trial",
      graduation: "MANUAL",
    });
    expect(effectiveMode({ mode: "feed" }, DEFAULT_REELS_SETTING).mode).toBe("feed");
  });
  it("музыка: «Без музыки» и «Трендовая» перекрывают музыку аккаунта, звук ролика - тоже", () => {
    const account = {
      ...DEFAULT_AUTOPILOT_MUSIC,
      mode: "custom" as const,
      track: { audioId: "1", title: "t", artist: "a" },
    };
    expect(musicSettingFor(null, account)).toBe(account);
    expect(musicSettingFor({ music: "none" }, account).mode).toBe("none");
    const trending = musicSettingFor({ music: "trending", keepVideoSound: true }, account);
    expect(trending.mode).toBe("trending");
    expect(trending.keepVideoSound).toBe(true);
    expect(
      musicSettingFor({ music: "trending" }, { ...account, keepVideoSound: true }).keepVideoSound,
    ).toBe(true);
  });
  it("resolveVideoOptions показывает значения аккаунта, пока нет своего выбора", () => {
    expect(resolveVideoOptions(null, DEFAULT_REELS_SETTING, DEFAULT_AUTOPILOT_MUSIC)).toEqual({
      mode: "trial",
      graduation: "SS_PERFORMANCE",
      music: "trending",
      keepVideoSound: false,
    });
    expect(
      resolveVideoOptions(
        { mode: "reels", music: "none" },
        DEFAULT_REELS_SETTING,
        DEFAULT_AUTOPILOT_MUSIC,
      ).music,
    ).toBe("none");
  });
});

describe("разбор video_options из базы и запроса", () => {
  it("лишнее отбрасывается, пустое - null", () => {
    expect(parseVideoOptions(null)).toBeNull();
    expect(parseVideoOptions([])).toBeNull();
    expect(parseVideoOptions({ mode: "nope", music: "custom" })).toBeNull();
    expect(
      parseVideoOptions({
        mode: "reels",
        graduation: "MANUAL",
        music: "none",
        keepVideoSound: true,
        x: 1,
      }),
    ).toEqual({
      mode: "reels",
      music: "none",
    });
    expect(parseVideoOptions({ mode: "trial", graduation: "bad" })).toEqual({
      mode: "trial",
      graduation: "SS_PERFORMANCE",
    });
    expect(parseVideoOptions({ music: "trending", keepVideoSound: true })).toEqual({
      music: "trending",
      keepVideoSound: true,
    });
    expect(serializeVideoOptions({ mode: "feed" })).toEqual({ mode: "feed" });
  });
});

describe("Zernio payload и ключ идемпотентности по режиму", () => {
  function mockFetch() {
    const fn = vi.fn(
      async (_u: string, _i?: RequestInit) =>
        new Response(JSON.stringify({ post: { _id: "p", status: "scheduled", platforms: [] } }), {
          status: 201,
        }),
    );
    vi.stubGlobal("fetch", fn);
    return fn;
  }
  const base = {
    accounts: [
      { platform: "instagram", id: "ig" },
      { platform: "tiktok", id: "tt" },
    ],
    videoUrl: "https://e.com/v.mp4",
    caption: "c",
    idempotencyKey: "k",
  };

  it("«Reels»: shareToFeed false только у Instagram", async () => {
    const f = mockFetch();
    await createVideoPost("key", { ...base, instagramShareToFeed: false });
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body)).platforms).toEqual([
      { platform: "instagram", accountId: "ig", platformSpecificData: { shareToFeed: false } },
      { platform: "tiktok", accountId: "tt" },
    ]);
  });
  it("«Основная лента»: полей нет", async () => {
    const f = mockFetch();
    await createVideoPost("key", base);
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body)).platforms[0]).toEqual({
      platform: "instagram",
      accountId: "ig",
    });
  });
  it("«Пробный»: trialParams и, если есть, музыка", async () => {
    const f = mockFetch();
    await createVideoPost("key", {
      ...base,
      instagramTrial: { graduationStrategy: "MANUAL" },
      instagramAudio: { audioId: "5", audioVolume: 100, videoVolume: 0 },
    });
    expect(
      JSON.parse(String(f.mock.calls[0]?.[1]?.body)).platforms[0].platformSpecificData,
    ).toEqual({
      audioConfiguration: { audioId: "5", audioVolume: 100, videoVolume: 0 },
      trialParams: { graduationStrategy: "MANUAL" },
    });
  });
  it("у «Reels» свой ключ идемпотентности, у остальных ключи прежние", () => {
    const feed = publishIdempotencyKey("o", "2026-12-06T09:00:00Z", ["instagram"]);
    const reels = publishIdempotencyKey(
      "o",
      "2026-12-06T09:00:00Z",
      ["instagram"],
      null,
      null,
      null,
      Boolean(planKeyPart(instagramPlan("reels", "MANUAL"))),
    );
    expect(reels).not.toBe(feed);
    expect(planKeyPart(instagramPlan("feed", "MANUAL"))).toBeNull();
    expect(publishIdempotencyKey("o", undefined, ["instagram"], null, "MANUAL")).toBe(
      "o-now-instagram-tm",
    );
  });
});
