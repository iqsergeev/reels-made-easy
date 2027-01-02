import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  extractPosterJpegFromBuffer,
  handleContentPoster,
  isImagePosterExt,
  isValidJpegBytes,
  posterStoragePath,
  signContentPosterUrl,
  verifyContentPosterSignature,
  type ContentPosterDeps,
} from "@/lib/content-poster.server";
import { signContentDownloadUrl } from "@/lib/content-download.server";
import { keepStableMediaUrls, sameVideoFile, videoFileKey } from "@/lib/video-preview";
import { HoverVideoThumb } from "@/components/cabinet/hover-video";

const execFileAsync = promisify(execFile);

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const USER_ID = "b4dece3e-7432-424a-bef9-55b0954cdf9e";

function fakeJpeg(size = 512): Uint8Array {
  const buf = new Uint8Array(size);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  return buf;
}

function baseDeps(overrides: Partial<ContentPosterDeps> = {}): ContentPosterDeps {
  return {
    authorizeBearer: vi.fn(async () => ({ ok: true as const, userId: USER_ID })),
    readCachedPoster: vi.fn(async () => null),
    saveCachedPoster: vi.fn(async () => undefined),
    resolveGenVideo: vi.fn(async (id, uid) =>
      id === UUID_1 && uid === USER_ID
        ? { bucket: "generated-content", filePath: `${USER_ID}/${UUID_1}.mp4` }
        : null,
    ),
    resolveReelVideo: vi.fn(async (id, uid) =>
      id === UUID_2 && uid === USER_ID
        ? { bucket: "reel-ready-videos", filePath: `${USER_ID}/${UUID_2}.mp4` }
        : null,
    ),
    signVideoUrl: vi.fn(async () => "https://storage.test/signed-video.mp4"),
    extractPoster: vi.fn(async () => fakeJpeg(600)),
    secret: "poster-test-secret",
    nowSec: () => 1_700_000_100,
    ...overrides,
  };
}

describe("content-poster.server (HMAC + endpoint + caching)", () => {
  it("builds deterministic storage path inside generated-content", () => {
    expect(posterStoragePath(USER_ID, UUID_1)).toBe(`${USER_ID}/posters/${UUID_1}.jpg`);
  });

  it("signs and verifies HMAC poster URLs and rejects expired, tampered, or download-signed URLs", () => {
    const url = signContentPosterUrl(
      { kind: "gen", id: UUID_1, userId: USER_ID, ttlSeconds: 300, nowSec: 1_700_000_000 },
      "poster-test-secret",
    );
    expect(url.startsWith("/api/content/poster?")).toBe(true);
    const q = new URL(url, "https://xreels.one").searchParams;
    expect(
      verifyContentPosterSignature(
        { kind: "gen", id: UUID_1, userId: q.get("u")!, exp: q.get("exp")!, sig: q.get("sig")!, nowSec: 1_700_000_100 },
        "poster-test-secret",
      ),
    ).toBe(true);
    // Expired
    expect(
      verifyContentPosterSignature(
        { kind: "gen", id: UUID_1, userId: q.get("u")!, exp: q.get("exp")!, sig: q.get("sig")!, nowSec: 1_700_000_500 },
        "poster-test-secret",
      ),
    ).toBe(false);
    // Tampered user
    expect(
      verifyContentPosterSignature(
        { kind: "gen", id: UUID_1, userId: "other-user", exp: q.get("exp")!, sig: q.get("sig")!, nowSec: 1_700_000_100 },
        "poster-test-secret",
      ),
    ).toBe(false);
    // Download signature cannot be replayed as poster signature
    const dlUrl = signContentDownloadUrl(
      { kind: "gen", id: UUID_1, userId: USER_ID, ttlSeconds: 300, nowSec: 1_700_000_000 },
      "poster-test-secret",
    );
    const dq = new URL(dlUrl, "https://xreels.one").searchParams;
    expect(
      verifyContentPosterSignature(
        { kind: "gen", id: UUID_1, userId: dq.get("u")!, exp: dq.get("exp")!, sig: dq.get("sig")!, nowSec: 1_700_000_100 },
        "poster-test-secret",
      ),
    ).toBe(false);
  });

  it("returns 400 for invalid kind/id and 401 without auth", async () => {
    const bad = await handleContentPoster(
      new Request("https://xreels.one/api/content/poster?kind=bad&id=not-uuid"),
      baseDeps(),
    );
    expect(bad.status).toBe(400);

    const unauth = await handleContentPoster(
      new Request(`https://xreels.one/api/content/poster?kind=gen&id=${UUID_1}`),
      baseDeps(),
    );
    expect(unauth.status).toBe(401);
  });

  it("serves cached JPEG immediately without running extractPoster", async () => {
    const cachedBytes = fakeJpeg(777);
    const deps = baseDeps({
      readCachedPoster: vi.fn(async () => cachedBytes),
    });
    const signed = signContentPosterUrl(
      { kind: "gen", id: UUID_1, userId: USER_ID, ttlSeconds: 600, nowSec: 1_700_000_000 },
      "poster-test-secret",
    );
    const res = await handleContentPoster(new Request(`https://xreels.one${signed}`), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await res.arrayBuffer()).byteLength).toBe(777);
    expect(deps.extractPoster).not.toHaveBeenCalled();
  });

  it("extracts JPEG on cache miss, saves it to Storage cache, and returns immutable image/jpeg", async () => {
    const deps = baseDeps();
    const signed = signContentPosterUrl(
      { kind: "gen", id: UUID_1, userId: USER_ID, ttlSeconds: 600, nowSec: 1_700_000_000 },
      "poster-test-secret",
    );
    const res = await handleContentPoster(new Request(`https://xreels.one${signed}`), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    const body = new Uint8Array(await res.arrayBuffer());
    expect(isValidJpegBytes(body)).toBe(true);
    expect(deps.extractPoster).toHaveBeenCalledTimes(1);
    expect(deps.saveCachedPoster).toHaveBeenCalledTimes(1);
  });

  it("returns 404 when video is owned by another user", async () => {
    const deps = baseDeps({
      authorizeBearer: vi.fn(async () => ({ ok: true as const, userId: "stranger-id" })),
    });
    const res = await handleContentPoster(
      new Request(`https://xreels.one/api/content/poster?kind=reel&id=${UUID_2}`, {
        headers: { Authorization: "Bearer tok" },
      }),
      deps,
    );
    expect(res.status).toBe(404);
  });

  it("extracts a real valid JPEG frame from an MP4 buffer via ffmpeg", async () => {
    const dir = await mkdtemp(join(tmpdir(), "xreels-poster-test-"));
    try {
      const mp4Path = join(dir, "sample.mp4");
      await execFileAsync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=white:s=320x568:d=0.5", "-pix_fmt", "yuv420p", mp4Path],
        { timeout: 10_000 },
      );
      const mp4 = new Uint8Array(await readFile(mp4Path));
      const jpeg = await extractPosterJpegFromBuffer(mp4, "mp4");
      expect(isValidJpegBytes(jpeg)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("resizes a 4K image buffer into a lightweight JPEG preview via ffmpeg", async () => {
    expect(isImagePosterExt("jpg")).toBe(true);
    expect(isImagePosterExt(".PNG")).toBe(true);
    expect(isImagePosterExt("webp")).toBe(true);
    expect(isImagePosterExt("mp4")).toBe(false);
    expect(isImagePosterExt("mov")).toBe(false);

    const dir = await mkdtemp(join(tmpdir(), "xreels-img-thumb-test-"));
    try {
      const pngPath = join(dir, "sample-4k.png");
      await execFileAsync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=2160x3840:duration=1", "-vframes", "1", pngPath],
        { timeout: 15_000 },
      );
      const raw = new Uint8Array(await readFile(pngPath));
      const thumb = await extractPosterJpegFromBuffer(raw, "png");
      expect(isValidJpegBytes(thumb)).toBe(true);
      expect(thumb!.byteLength).toBeLessThan(raw.byteLength);
      expect(thumb!.byteLength).toBeLessThan(200_000);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});

describe("videoFileKey stability for /api/content/poster", () => {
  it("treats rotated HMAC signatures for the same video id as the same file, and different ids as different files", () => {
    const a1 = "/api/content/poster?kind=gen&id=11111111-1111-4111-8111-111111111111&u=u1&exp=100&sig=aaa";
    const a2 = "/api/content/poster?kind=gen&id=11111111-1111-4111-8111-111111111111&u=u1&exp=200&sig=bbb";
    const b1 = "/api/content/poster?kind=gen&id=22222222-2222-4222-8222-222222222222&u=u1&exp=100&sig=ccc";
    expect(videoFileKey(a1)).toBe("/api/content/poster?kind=gen&id=11111111-1111-4111-8111-111111111111");
    expect(sameVideoFile(a1, a2)).toBe(true);
    expect(sameVideoFile(a1, b1)).toBe(false);

    const kept = keepStableMediaUrls(
      [{ id: "1", url: "https://s/v.mp4?token=1", posterUrl: a1 }],
      [{ id: "1", url: "https://s/v.mp4?token=2", posterUrl: a2 }],
    );
    expect(kept[0]!.posterUrl).toBe(a1);
  });
});

describe("HoverVideoThumb iOS Safari poster rendering", () => {
  const play = vi.fn(() => Promise.resolve());
  const pause = vi.fn();

  beforeEach(() => {
    play.mockClear();
    pause.mockClear();
    Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: play });
    Object.defineProperty(HTMLMediaElement.prototype, "pause", { configurable: true, value: pause });
  });

  function mockHoverCapable(capable: boolean) {
    window.matchMedia = vi.fn((q: string) => ({
      matches: capable && q.includes("hover: hover"),
      media: q,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }

  it("renders a visible <img> poster underneath hidden <video>, plays on desktop hover, and stays image-only on touch", () => {
    const poster = "/api/content/poster?kind=gen&id=11111111-1111-4111-8111-111111111111&u=u&exp=999&sig=abc";
    mockHoverCapable(false);
    const { container, getByTestId } = render(
      <HoverVideoThumb src="https://storage.test/v.mp4?token=1" poster={poster} />,
    );
    const img = getByTestId("video-poster-img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(poster);

    const video = container.querySelector("video")!;
    expect(video.className).toContain("opacity-0");
    expect(video.getAttribute("preload")).toBe("none");

    // Touch device (iOS Safari): does not play or hide poster
    fireEvent.pointerEnter(video, { pointerType: "touch" });
    expect(play).not.toHaveBeenCalled();
    expect(video.className).toContain("opacity-0");

    // Desktop mouse hover plays and reveals video
    mockHoverCapable(true);
    fireEvent.pointerEnter(video, { pointerType: "mouse" });
    expect(play).toHaveBeenCalledTimes(1);
    expect(video.className).toContain("opacity-100");

    fireEvent.pointerLeave(video, { pointerType: "mouse" });
    expect(pause).toHaveBeenCalledTimes(1);
    expect(video.className).toContain("opacity-0");
  });
});

describe("content poster stable links", () => {
  it("keeps the default poster link identical within one day and valid for at least 7 days", () => {
    const day = 86_400;
    const base = 1_700_000_000 - (1_700_000_000 % day);
    const a = signContentPosterUrl({ kind: "gen", id: UUID_1, userId: USER_ID, nowSec: base + 60 }, "poster-test-secret");
    const b = signContentPosterUrl({ kind: "gen", id: UUID_1, userId: USER_ID, nowSec: base + day - 60 }, "poster-test-secret");
    expect(a).toBe(b);
    const exp = Number(new URL(a, "https://xreels.one").searchParams.get("exp"));
    expect(exp - (base + day - 60)).toBeGreaterThanOrEqual(7 * day);
    const next = signContentPosterUrl({ kind: "gen", id: UUID_1, userId: USER_ID, nowSec: base + day + 60 }, "poster-test-secret");
    expect(next).not.toBe(a);
  });
});
