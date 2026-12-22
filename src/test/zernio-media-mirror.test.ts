import { afterEach, describe, expect, it, vi } from "vitest";
import { createCarouselPost, createVideoPost, shouldMirrorToZernio } from "@/lib/zernio.server";

describe("shouldMirrorToZernio", () => {
  it("detects Russian self-hosted storage domains", () => {
    expect(
      shouldMirrorToZernio(
        "https://api.trygrowig.com/storage/v1/object/sign/reel-ready-videos/u/r/reel-1.mp4?token=abc",
      ),
    ).toBe(true);
    expect(shouldMirrorToZernio("https://xreels.one/storage/v1/object/public/reel-posters/a.jpg")).toBe(true);
    expect(shouldMirrorToZernio("https://api.xreels.fun/storage/v1/object/sign/reel-ready-videos/a.mp4")).toBe(true);
  });

  it("skips Zernio CDN and unrelated external hosts", () => {
    expect(shouldMirrorToZernio("https://media.zernio.com/media/123_reel.mp4")).toBe(false);
    expect(shouldMirrorToZernio("https://media.zernio.com/temp/123_reel.mp4")).toBe(false);
    expect(shouldMirrorToZernio("https://example.com/v.mp4")).toBe(false);
    expect(shouldMirrorToZernio("not-a-url")).toBe(false);
  });
});

describe("Zernio R2 media mirroring", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mirrors api.trygrowig.com video and cover to Zernio R2 before POST /posts", async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body });

      if (url.startsWith("https://api.trygrowig.com/storage/v1/object/sign/reel-ready-videos/")) {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "Content-Type": "video/mp4" },
        });
      }
      if (url.startsWith("https://api.trygrowig.com/storage/v1/object/sign/reel-covers/")) {
        return new Response(new Uint8Array([9, 8, 7]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      if (url === "https://zernio.com/api/v1/media/presign") {
        const parsed = JSON.parse(String(init?.body)) as { filename: string };
        const isVideo = parsed.filename.endsWith(".mp4");
        return new Response(
          JSON.stringify({
            uploadUrl: isVideo ? "https://r2.test/put-video" : "https://r2.test/put-cover",
            publicUrl: isVideo
              ? "https://media.zernio.com/temp/mirrored-video.mp4"
              : "https://media.zernio.com/temp/mirrored-cover.jpg",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://r2.test/put-video" || url === "https://r2.test/put-cover") {
        return new Response("", { status: 200 });
      }
      if (url === "https://zernio.com/api/v1/posts") {
        return new Response(
          JSON.stringify({ post: { _id: "post123", status: "scheduled", platforms: [] } }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const post = await createVideoPost("secret-key", {
      accounts: [
        { platform: "instagram", id: "ig1" },
        { platform: "tiktok", id: "tt1" },
      ],
      videoUrl: "https://api.trygrowig.com/storage/v1/object/sign/reel-ready-videos/u/r/reel-1.mp4?token=t",
      coverUrl: "https://api.trygrowig.com/storage/v1/object/sign/reel-covers/u/r/cover.jpg?token=c",
      caption: "Тест",
      scheduledFor: "2026-12-22T15:00:00.000Z",
      idempotencyKey: "idem-1",
      instagramTrial: { graduationStrategy: "SS_PERFORMANCE" },
      instagramAudio: { audioId: "28598165959857799", audioVolume: 100, videoVolume: 0 },
    });

    expect(post.id).toBe("post123");
    const postCall = calls.find((c) => c.url === "https://zernio.com/api/v1/posts");
    expect(postCall).toBeDefined();
    const payload = JSON.parse(String(postCall?.body));
    expect(payload.mediaItems).toEqual([
      {
        type: "video",
        url: "https://media.zernio.com/temp/mirrored-video.mp4",
        thumbnail: "https://media.zernio.com/temp/mirrored-cover.jpg",
        instagramThumbnail: "https://media.zernio.com/temp/mirrored-cover.jpg",
      },
    ]);
    expect(payload.platforms[0].platformSpecificData).toEqual({
      audioConfiguration: { audioId: "28598165959857799", audioVolume: 100, videoVolume: 0 },
      trialParams: { graduationStrategy: "SS_PERFORMANCE" },
      instagramThumbnail: "https://media.zernio.com/temp/mirrored-cover.jpg",
    });
    expect(payload.platforms[1].platformSpecificData).toEqual({
      videoCoverImageUrl: "https://media.zernio.com/temp/mirrored-cover.jpg",
    });
  });

  it("mirrors api.trygrowig.com carousel images to Zernio R2", async () => {
    let lastPostBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://api.trygrowig.com/")) {
        return new Response(new Uint8Array([1, 2]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      if (url === "https://zernio.com/api/v1/media/presign") {
        const parsed = JSON.parse(String(init?.body)) as { filename: string };
        return new Response(
          JSON.stringify({
            uploadUrl: `https://r2.test/put/${parsed.filename}`,
            publicUrl: `https://media.zernio.com/temp/${parsed.filename}`,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith("https://r2.test/put/")) {
        return new Response("", { status: 200 });
      }
      if (url === "https://zernio.com/api/v1/posts") {
        lastPostBody = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({ post: { _id: "car1", status: "scheduled", platforms: [] } }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await createCarouselPost("secret-key", {
      accounts: [{ platform: "instagram", id: "ig1" }],
      imageUrls: [
        "https://api.trygrowig.com/storage/v1/object/sign/carousel/slide-1.png?token=1",
        "https://api.trygrowig.com/storage/v1/object/sign/carousel/slide-2.png?token=2",
      ],
      caption: "Карусель",
      idempotencyKey: "car-idem",
    });

    expect(lastPostBody?.["mediaItems"]).toEqual([
      { type: "image", url: "https://media.zernio.com/temp/slide-1.png" },
      { type: "image", url: "https://media.zernio.com/temp/slide-2.png" },
    ]);
  });
});
