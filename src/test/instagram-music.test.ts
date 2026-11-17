import { afterEach, describe, expect, it, vi } from "vitest";
import {
  audioConfiguration,
  formatTrackDuration,
  instagramLoginMethod,
  isMusicLoginError,
  normalizeAudioTracks,
} from "@/lib/instagram-music";
import { publishErrorCode } from "@/lib/publish-status";
import { publishIdempotencyKey } from "@/lib/publish-targets";
import { createVideoPost, getInstagramAudio, instagramConnectUrl, searchInstagramAudio } from "@/lib/zernio.server";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("instagramLoginMethod", () => {
  it("treats instagram_business_* scopes as Instagram Login", () => {
    expect(
      instagramLoginMethod({
        permissions: ["instagram_business_basic", "instagram_business_content_publish"],
        platformUserId: "28075136858829389",
      }),
    ).toBe("instagram");
  });

  it("treats Page scopes or a 17841 id as Facebook Login", () => {
    expect(instagramLoginMethod({ permissions: ["instagram_basic", "instagram_content_publish", "pages_show_list"] })).toBe(
      "facebook",
    );
    expect(instagramLoginMethod({ metadata: { scope: ["pages_read_engagement"] } })).toBe("facebook");
    expect(instagramLoginMethod({ platformUserId: "17841400000000000" })).toBe("facebook");
    expect(instagramLoginMethod({})).toBe("unknown");
  });
});

describe("normalizeAudioTracks", () => {
  it("keeps safe fields, artist or @username, and only https previews", () => {
    const tracks = normalizeAudioTracks({
      audio: [
        {
          audioId: "482851939985510",
          title: "Summer Nights",
          audioType: "music",
          durationInMs: 182000,
          displayArtist: "The Example Band",
          downloadUrl: "https://scontent.cdninstagram.com/x.mp4",
        },
        { audioId: "123", title: "Original", igUsername: "someone", downloadUrl: "http://insecure/x.mp4" },
        { audioId: "../bad", title: "Nope" },
        { audioId: "482851939985510", title: "Dup" },
      ],
    });
    expect(tracks).toEqual([
      {
        audioId: "482851939985510",
        title: "Summer Nights",
        artist: "The Example Band",
        durationMs: 182000,
        previewUrl: "https://scontent.cdninstagram.com/x.mp4",
      },
      { audioId: "123", title: "Original", artist: "@someone", durationMs: null, previewUrl: null },
    ]);
    expect(normalizeAudioTracks({})).toEqual([]);
    expect(formatTrackDuration(182000)).toBe("3:02");
  });
});

describe("audioConfiguration", () => {
  it("keeps the video sound with quieter music by default and can mute the video", () => {
    expect(audioConfiguration({ audioId: "1", keepVideoSound: true })).toEqual({ audioId: "1", audioVolume: 50, videoVolume: 100 });
    expect(audioConfiguration({ audioId: "1", keepVideoSound: false })).toEqual({ audioId: "1", audioVolume: 100, videoVolume: 0 });
  });
});

describe("music errors", () => {
  it("maps the Facebook Login refusal and an unavailable track to their own codes", () => {
    expect(publishErrorCode("Zernio /posts 400: instagram_audio_requires_facebook_login The Instagram audio catalog requires…")).toBe(
      "music_login",
    );
    expect(publishErrorCode("Track unavailable: removed by the rights holder")).toBe("music_track");
    expect(isMusicLoginError("instagram_audio_requires_facebook_login")).toBe(true);
    expect(publishErrorCode("Zernio /posts 401: Invalid, revoked or expired API key.")).toBe("key");
  });

  it("adds the track to the idempotency key so a retry with another track is a new post", () => {
    expect(publishIdempotencyKey("o1", undefined, ["tiktok", "instagram"])).toBe("o1-now-instagram,tiktok");
    expect(publishIdempotencyKey("o1", undefined, ["instagram"], "555")).toBe("o1-now-instagram-m555");
  });
});

describe("Zernio music calls", () => {
  it("attaches audioConfiguration only to the Instagram entry", async () => {
    const fetchMock = mockFetch(201, { post: { _id: "p1", status: "published", platforms: [] } });
    await createVideoPost("k", {
      accounts: [
        { platform: "instagram", id: "ig1" },
        { platform: "tiktok", id: "tt1" },
      ],
      videoUrl: "https://example.com/v.mp4",
      caption: "c",
      idempotencyKey: "x",
      instagramAudio: { audioId: "555", audioVolume: 50, videoVolume: 100 },
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.platforms).toEqual([
      { platform: "instagram", accountId: "ig1", platformSpecificData: { audioConfiguration: { audioId: "555", audioVolume: 50, videoVolume: 100 } } },
      { platform: "tiktok", accountId: "tt1" },
    ]);
    expect(body.mediaItems).toEqual([{ type: "video", url: "https://example.com/v.mp4" }]);
  });

  it("sends no platformSpecificData without a track and keeps the error code in the message", async () => {
    const fetchMock = mockFetch(400, {
      error: "The Instagram audio catalog requires an account connected via Facebook Login.",
      code: "instagram_audio_requires_facebook_login",
    });
    await expect(
      createVideoPost("k", {
        accounts: [{ platform: "instagram", id: "ig1" }],
        videoUrl: "https://example.com/v.mp4",
        caption: "c",
        idempotencyKey: "x",
      }),
    ).rejects.toThrow(/instagram_audio_requires_facebook_login/);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.platforms).toEqual([{ platform: "instagram", accountId: "ig1" }]);
  });

  it("asks for trending without q and reports the Facebook Login requirement", async () => {
    const fetchMock = mockFetch(400, { code: "instagram_audio_requires_facebook_login", error: "…" });
    await expect(searchInstagramAudio("k", "acc1")).resolves.toEqual({ ok: false, error: "facebook_login" });
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/api/v1/accounts/acc1/instagram/audio");
    expect(url.searchParams.get("audioType")).toBe("music");
    expect(url.searchParams.has("q")).toBe(false);

    const ok = mockFetch(200, { audio: [{ audioId: "7", title: "Hit", displayArtist: "Band" }] });
    await expect(searchInstagramAudio("k", "acc1", " hit ")).resolves.toEqual({
      ok: true,
      tracks: [{ audioId: "7", title: "Hit", artist: "Band", durationMs: null, previewUrl: null }],
    });
    expect(new URL(String(ok.mock.calls[0]?.[0])).searchParams.get("q")).toBe("hit");
  });

  it("re-validates a stored track: 404 is missing, 200 returns the fresh track", async () => {
    mockFetch(404, { error: "not found" });
    await expect(getInstagramAudio("k", "acc1", "7")).resolves.toEqual({ ok: false, error: "missing" });
    mockFetch(200, { audio: { audioId: "7", title: "Hit", downloadUrl: "https://cdn/x.mp4" } });
    await expect(getInstagramAudio("k", "acc1", "7")).resolves.toMatchObject({ ok: true, track: { audioId: "7", previewUrl: "https://cdn/x.mp4" } });
  });

  it("requests the Facebook Login connect URL with loginMethod=facebook_login", async () => {
    const fetchMock = mockFetch(200, { authUrl: "https://www.facebook.com/v21.0/dialog/oauth?client_id=1" });
    await expect(instagramConnectUrl("k", "prof1", "https://trygrowig.com/cabinet?ig=profile", "facebook")).resolves.toMatch(
      /^https:\/\/www\.facebook\.com/,
    );
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/api/v1/connect/instagram");
    expect(url.searchParams.get("profileId")).toBe("prof1");
    expect(url.searchParams.get("loginMethod")).toBe("facebook_login");

    const plain = mockFetch(200, { authUrl: "https://www.instagram.com/oauth/authorize?x=1" });
    await instagramConnectUrl("k", "prof1", "https://trygrowig.com/cabinet?ig=profile");
    expect(new URL(String(plain.mock.calls[0]?.[0])).searchParams.has("loginMethod")).toBe(false);
  });
});
