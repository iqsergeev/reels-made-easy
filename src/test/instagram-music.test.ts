import { afterEach, describe, expect, it, vi } from "vitest";
import {
  audioConfiguration,
  formatTrackDuration,
  instagramAudioLink,
  isMusicLoginError,
  musicAccessFromSearch,
  normalizeAudioTracks,
  readCachedMusicAccess,
  writeCachedMusicAccess,
} from "@/lib/instagram-music";
import { publishErrorCode } from "@/lib/publish-status";
import { publishIdempotencyKey } from "@/lib/publish-targets";
import {
  clearMusicAccessCache,
  createVideoPost,
  getInstagramAudio,
  instagramConnectUrl,
  probeInstagramMusic,
  searchInstagramAudio,
} from "@/lib/zernio.server";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("music access probe", () => {
  it("maps the catalog answer: 200 available, facebook_login needs Facebook, other errors unknown", () => {
    expect(musicAccessFromSearch({ ok: true, tracks: [] })).toBe("available");
    expect(musicAccessFromSearch({ ok: false, error: "facebook_login" })).toBe("needs_facebook");
    expect(musicAccessFromSearch({ ok: false, error: "key" })).toBeNull();
    expect(musicAccessFromSearch({ ok: false, error: "unavailable" })).toBeNull();
  });

  it("probes the catalog once and caches only definite answers", async () => {
    clearMusicAccessCache();
    const fetchMock = mockFetch(200, { audio: [] });
    await expect(probeInstagramMusic("k", "acc1", { now: 1000 })).resolves.toBe("available");
    await expect(probeInstagramMusic("k", "acc1", { now: 2000 })).resolves.toBe("available");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/api/v1/accounts/acc1/instagram/audio");
    expect(url.searchParams.has("q")).toBe(false);

    const again = mockFetch(400, { code: "instagram_audio_requires_facebook_login" });
    await expect(probeInstagramMusic("k", "acc1", { now: 3000, fresh: true })).resolves.toBe("needs_facebook");
    expect(again).toHaveBeenCalledTimes(1);

    clearMusicAccessCache();
    const broken = mockFetch(401, { error: "Invalid, revoked or expired API key" });
    await expect(probeInstagramMusic("k", "acc1", { now: 4000 })).resolves.toBeNull();
    await expect(probeInstagramMusic("k", "acc1", { now: 5000 })).resolves.toBeNull();
    expect(broken).toHaveBeenCalledTimes(2);
  });

  it("keeps the probe answer in sessionStorage per @username for 30 minutes", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    writeCachedMusicAccess(storage, "Alex.Sergeev_Live", "available", 1000);
    expect(readCachedMusicAccess(storage, "alex.sergeev_live", 1000 + 60_000)).toBe("available");
    expect(readCachedMusicAccess(storage, "alex.sergeev_live", 1000 + 31 * 60_000)).toBeNull();
    expect(readCachedMusicAccess(storage, "other", 2000)).toBeNull();
    writeCachedMusicAccess(storage, "alex.sergeev_live", null, 3000);
    expect(readCachedMusicAccess(storage, "alex.sergeev_live", 3000)).toBeNull();
    store.set("hr-ig-music:x", "{broken");
    expect(readCachedMusicAccess(storage, "x")).toBeNull();
  });

  it("accepts only https instagram.com audio links", () => {
    expect(instagramAudioLink("https://www.instagram.com/reels/audio/993914624619502/")).toBe(
      "https://www.instagram.com/reels/audio/993914624619502/",
    );
    expect(instagramAudioLink("http://www.instagram.com/reels/audio/1/")).toBeNull();
    expect(instagramAudioLink("https://evil.example.com/instagram.com")).toBeNull();
    expect(instagramAudioLink(null)).toBeNull();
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
        instagramUrl: null,
      },
      { audioId: "123", title: "Original", artist: "@someone", durationMs: null, previewUrl: null, instagramUrl: null },
    ]);
    // Как отвечает Zernio вживую: длительность строкой, downloadUrl null, ссылка на звук в Instagram.
    expect(
      normalizeAudioTracks({
        audio: [
          {
            audioId: "993914624619502",
            title: "Dancing On My Own (Instrumental)",
            durationInMs: "283787",
            displayArtist: "Pink Gloves",
            downloadUrl: null,
            onPlatformAudioPreviewLink: "https://www.instagram.com/reels/audio/993914624619502/",
          },
        ],
      }),
    ).toEqual([
      {
        audioId: "993914624619502",
        title: "Dancing On My Own (Instrumental)",
        artist: "Pink Gloves",
        durationMs: 283787,
        previewUrl: null,
        instagramUrl: "https://www.instagram.com/reels/audio/993914624619502/",
      },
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
      tracks: [{ audioId: "7", title: "Hit", artist: "Band", durationMs: null, previewUrl: null, instagramUrl: null }],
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
