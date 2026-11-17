import { describe, expect, it } from "vitest";
import {
  aggregatePublishStatus,
  availablePublishTargets,
  mapPlatformEntryStatus,
  mergePublications,
  publicationsFromZernioPost,
  publishButtonState,
  safePostUrl,
  shortPublishError,
  type PlatformPublication,
} from "@/lib/publish-status";

const ig = { username: "alex.sergeev_live" };
const tt = { username: "avatarsergeev" };
const both = { instagram: ig, tiktok: tt };

const pub = (over: Partial<PlatformPublication> & Pick<PlatformPublication, "platform" | "status">): PlatformPublication => ({
  postUrl: null,
  error: null,
  scheduledFor: null,
  zernioPostId: "p1",
  ...over,
});

describe("safePostUrl and shortPublishError", () => {
  it("keeps only http(s) links and shortens the error text", () => {
    expect(safePostUrl("https://www.instagram.com/reel/abc")).toBe("https://www.instagram.com/reel/abc");
    expect(safePostUrl("javascript:alert(1)")).toBeNull();
    expect(safePostUrl("/relative")).toBeNull();
    expect(shortPublishError("  Media processing failed  ")).toBe("Media processing failed");
    expect(shortPublishError("x".repeat(200))?.endsWith("…")).toBe(true);
    expect(shortPublishError("   ")).toBeNull();
  });
});

describe("mapPlatformEntryStatus and publicationsFromZernioPost", () => {
  it("maps scheduled, published with a url, failed with a reason, and in-flight", () => {
    const scheduled = mapPlatformEntryStatus({ platform: "instagram", status: "pending" }, { status: "scheduled", scheduledFor: "2027-01-01T09:00:00Z" });
    expect(scheduled).toBe("scheduled");
    expect(mapPlatformEntryStatus({ platform: "instagram", status: "published", platformPostUrl: "https://ig.example/p" }, { status: "partial" })).toBe("published");
    expect(mapPlatformEntryStatus({ platform: "tiktok", status: "failed", errorMessage: "too short" }, { status: "partial" })).toBe("failed");
    expect(mapPlatformEntryStatus({ platform: "instagram", status: "uploading" }, { status: "publishing" })).toBe("publishing");
  });

  it("reads only Instagram and TikTok entries from a Zernio post", () => {
    const rows = publicationsFromZernioPost({
      _id: "post-1",
      status: "partial",
      scheduledFor: "2026-11-18T06:00:00Z",
      platforms: [
        { platform: "instagram", status: "published", platformPostUrl: "https://www.instagram.com/reel/abc" },
        { platform: "tiktok", status: "failed", errorMessage: "Media processing failed: video too short" },
        { platform: "linkedin", status: "published", platformPostUrl: "https://linkedin.com/x" },
      ],
    });
    expect(rows).toEqual([
      {
        platform: "instagram",
        status: "published",
        postUrl: "https://www.instagram.com/reel/abc",
        error: null,
        scheduledFor: "2026-11-18T06:00:00Z",
        zernioPostId: "post-1",
      },
      {
        platform: "tiktok",
        status: "failed",
        postUrl: null,
        error: "Media processing failed: video too short",
        scheduledFor: "2026-11-18T06:00:00Z",
        zernioPostId: "post-1",
      },
    ]);
  });
});

describe("aggregate, available targets and button state", () => {
  it("locks the aggregate as scheduled while a network is still in flight", () => {
    expect(aggregatePublishStatus([pub({ platform: "instagram", status: "published" }), pub({ platform: "tiktok", status: "scheduled" })])).toBe("scheduled");
    expect(aggregatePublishStatus([pub({ platform: "instagram", status: "published" })])).toBe("published");
    expect(aggregatePublishStatus([pub({ platform: "instagram", status: "failed" })])).toBe("failed");
    expect(aggregatePublishStatus([])).toBe("none");
  });

  it("lets you publish to a connected network that is still unused or failed", () => {
    expect(availablePublishTargets(both, [pub({ platform: "instagram", status: "published" })])).toEqual(["tiktok"]);
    expect(availablePublishTargets(both, [pub({ platform: "instagram", status: "failed" })])).toEqual(["instagram", "tiktok"]);
    expect(availablePublishTargets(both, [pub({ platform: "instagram", status: "scheduled" }), pub({ platform: "tiktok", status: "published" })])).toEqual([]);
    expect(availablePublishTargets({ instagram: ig, tiktok: null }, [])).toEqual(["instagram"]);
  });

  it("shows Publish while a network is free, then a disabled Published or Scheduled label", () => {
    expect(publishButtonState(both, [])).toBe("publish");
    expect(publishButtonState(both, [pub({ platform: "instagram", status: "published" })])).toBe("publish");
    expect(publishButtonState(both, [pub({ platform: "instagram", status: "published" }), pub({ platform: "tiktok", status: "published" })])).toBe("published");
    expect(publishButtonState(both, [pub({ platform: "instagram", status: "scheduled" }), pub({ platform: "tiktok", status: "scheduled" })])).toBe("scheduled");
    expect(publishButtonState({ instagram: null, tiktok: null }, [])).toBe("hidden");
  });

  it("merges a new Zernio result into the existing rows", () => {
    const merged = mergePublications(
      [pub({ platform: "instagram", status: "published", postUrl: "https://ig.example/a" })],
      [pub({ platform: "tiktok", status: "failed", error: "too short" })],
    );
    expect(merged.map((row) => row.platform + ":" + row.status)).toEqual(["instagram:published", "tiktok:failed"]);
  });
});
