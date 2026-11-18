import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_AUTOPILOT_MUSIC,
  instagramAudioFromChoice,
  normalizeTiktokCommercialTracks,
  parseAutopilotMusicSetting,
  pickCycledTrack,
  tiktokSoundIdFromTrack,
  tiktokSoundVolumes,
} from "@/lib/autopilot-music";
import { createVideoPost, listTiktokCommercialMusic } from "@/lib/zernio.server";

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

describe("autopilot music helpers", () => {
  it("defaults to trending music without the reel sound", () => {
    expect(DEFAULT_AUTOPILOT_MUSIC).toEqual({ mode: "trending", keepVideoSound: false, track: null });
    expect(parseAutopilotMusicSetting(null)).toEqual(DEFAULT_AUTOPILOT_MUSIC);
    expect(
      parseAutopilotMusicSetting({
        autopilot_music_mode: "custom",
        autopilot_music_keep_video_sound: false,
        autopilot_music_audio_id: "555",
        autopilot_music_title: "Hit",
        autopilot_music_artist: "Band",
      }),
    ).toEqual({
      mode: "custom",
      keepVideoSound: false,
      track: { audioId: "555", title: "Hit", artist: "Band" },
    });
    expect(parseAutopilotMusicSetting({ autopilot_music_mode: "weird", autopilot_music_audio_id: "nope" })).toEqual(
      { mode: "trending", keepVideoSound: false, track: null },
    );
    expect(parseAutopilotMusicSetting({ autopilot_music_mode: "none" })).toEqual(
      { mode: "none", keepVideoSound: false, track: null },
    );
  });

  it("builds Instagram volumes 50/100 and TikTok volumes the same way", () => {
    expect(instagramAudioFromChoice({ audioId: "1", keepVideoSound: true })).toEqual({
      audioId: "1",
      audioVolume: 50,
      videoVolume: 100,
    });
    expect(tiktokSoundVolumes(true)).toEqual({ musicSoundVolume: 50, videoOriginalSoundVolume: 100 });
    expect(tiktokSoundVolumes(false)).toEqual({ musicSoundVolume: 100, videoOriginalSoundVolume: 0 });
  });

  it("prefers the TikTok clip id over the full-track id and never commercialMusicId", () => {
    expect(
      tiktokSoundIdFromTrack({
        id: "full-1",
        commercialMusicId: "cml-1",
        clip: { id: "clip-1" },
      }),
    ).toBe("clip-1");
    expect(tiktokSoundIdFromTrack({ id: "full-1", commercialMusicId: "cml-1" })).toBe("full-1");
    expect(tiktokSoundIdFromTrack({ commercialMusicId: "cml-1" })).toBeNull();
    expect(
      normalizeTiktokCommercialTracks({
        tracks: [
          { id: "full-1", name: "A", artist: "One", clip: { id: "clip-1" } },
          { id: "full-1", clip: { id: "clip-1" } },
        ],
      }),
    ).toEqual([{ id: "clip-1", name: "A", artist: "One" }]);
  });

  it("cycles trending tracks", () => {
    expect(pickCycledTrack(["a", "b", "c"], 0)).toBe("a");
    expect(pickCycledTrack(["a", "b", "c"], 3)).toBe("a");
    expect(pickCycledTrack(["a", "b", "c"], 4)).toBe("b");
    expect(pickCycledTrack([], 0)).toBeNull();
  });
});

describe("migration 0038", () => {
  it("sets the new publishing defaults and only updates old default rows", () => {
    const sql = readFileSync("drizzle/migrations/0038_publishing_defaults.sql", "utf8");
    expect(sql).toMatch(/instagram_reels_mode SET DEFAULT 'trial'/);
    expect(sql).toMatch(/autopilot_music_mode SET DEFAULT 'trending'/);
    expect(sql).toMatch(/autopilot_music_keep_video_sound SET DEFAULT false/);
    expect(sql).toMatch(/instagram_reels_mode = 'feed'/);
    expect(sql).toMatch(/instagram_trial_graduation = 'SS_PERFORMANCE'/);
    expect(sql).toMatch(/autopilot_music_mode = 'none'/);
    expect(sql).toMatch(/autopilot_music_audio_id IS NULL/);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.idx === 38)).toMatchObject({ idx: 38, tag: "0038_publishing_defaults" });
  });
});

describe("migration 0037", () => {
  it("adds autopilot music columns and the save RPC", () => {
    const sql = readFileSync("drizzle/migrations/0037_autopilot_music.sql", "utf8");
    expect(sql).toMatch(/autopilot_music_mode text NOT NULL DEFAULT 'none'/);
    expect(sql).toMatch(/set_profile_autopilot_music/);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.idx === 37)).toMatchObject({ idx: 37, tag: "0037_autopilot_music" });
  });
});

describe("Zernio TikTok commercial music", () => {
  it("lists trending tracks and reports an unsupported account type", async () => {
    const ok = mockFetch(200, {
      tracks: [{ id: "full-1", name: "Hit", artist: "Band", clip: { id: "clip-1" } }],
    });
    await expect(listTiktokCommercialMusic("k", "tt1")).resolves.toEqual({
      ok: true,
      tracks: [{ id: "clip-1", name: "Hit", artist: "Band" }],
    });
    expect(String(ok.mock.calls[0]?.[0])).toContain("/accounts/tt1/tiktok/commercial-music");

    mockFetch(403, { error: "not supported" });
    await expect(listTiktokCommercialMusic("k", "tt1")).resolves.toEqual({ ok: false, error: "unsupported" });
  });

  it("attaches musicSoundInfo only to the TikTok entry", async () => {
    const fetchMock = mockFetch(201, { post: { _id: "p1", status: "scheduled", platforms: [] } });
    await createVideoPost("k", {
      accounts: [
        { platform: "instagram", id: "ig1" },
        { platform: "tiktok", id: "tt1" },
      ],
      videoUrl: "https://example.com/v.mp4",
      caption: "c",
      idempotencyKey: "x",
      instagramAudio: { audioId: "555", audioVolume: 50, videoVolume: 100 },
      tiktokAudio: { musicSoundId: "clip-1", musicSoundVolume: 50, videoOriginalSoundVolume: 100 },
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.platforms).toEqual([
      {
        platform: "instagram",
        accountId: "ig1",
        platformSpecificData: { audioConfiguration: { audioId: "555", audioVolume: 50, videoVolume: 100 } },
      },
      {
        platform: "tiktok",
        accountId: "tt1",
        platformSpecificData: {
          tiktokSettings: {
            musicSoundInfo: { musicSoundId: "clip-1", musicSoundVolume: 50 },
            videoOriginalSoundVolume: 100,
          },
        },
      },
    ]);
  });
});
