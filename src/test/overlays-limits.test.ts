import { describe, expect, it } from "vitest";
import {
  buildOverlayStoragePath,
  canUploadOverlay,
  computeOverlayUpsellStatus,
  isAllowedOverlayMime,
} from "@/lib/overlays.server";
import { pickLruOverlaysForToday, planAutogenQuota } from "@/lib/overlay-autogen.server";
import { OVERLAY_AUTOGEN_PER_DAY, overlayAutogenDailyLimit } from "@/lib/plan-limit";

describe("overlays limits & cron autogen", () => {
  it("enforces demo limit of 5 uploads and unlimited storage for paid subscriptions", () => {
    expect(canUploadOverlay({ tier: "free", activeUploadsCount: 4 }).ok).toBe(true);
    const blocked = canUploadOverlay({ tier: "free", activeUploadsCount: 5 });
    expect(blocked.ok).toBe(false);
    expect(canUploadOverlay({ tier: "basic", activeUploadsCount: 50 }).ok).toBe(true);
    expect(canUploadOverlay({ tier: "full", activeUploadsCount: 500 }).ok).toBe(true);
  });

  it("computes upsell status and daily autogen limits per subscription (0 / 3 / 10)", () => {
    expect(OVERLAY_AUTOGEN_PER_DAY).toEqual({ free: 0, basic: 3, full: 10 });
    expect(overlayAutogenDailyLimit("basic")).toBe(3);
    expect(overlayAutogenDailyLimit("full")).toBe(10);

    const demo = computeOverlayUpsellStatus({ tier: "free", uploadsCount: 3, autogenToday: 0, autopilotOn: true });
    expect(demo).toMatchObject({ plan: "demo", uploadsLimit: 5, uploadsLeft: 2, autogenLimit: 0, autopilotAvailable: false, autopilotOn: false });

    const basic = computeOverlayUpsellStatus({ tier: "basic", uploadsCount: 12, autogenToday: 1, autopilotOn: true });
    expect(basic).toMatchObject({ plan: "basic", uploadsLimit: null, uploadsLeft: null, autogenLimit: 3, autopilotAvailable: false, autopilotOn: false });

    const full = computeOverlayUpsellStatus({ tier: "full", uploadsCount: 20, autogenToday: 4, autopilotOn: true });
    expect(full).toMatchObject({ plan: "full", uploadsLimit: null, uploadsLeft: null, autogenLimit: 10, autopilotAvailable: true, autopilotOn: true });
  });

  it("calculates cron quota and picks LRU overlays excluding already used today", () => {
    expect(planAutogenQuota({ tier: "free", doneToday: 0 })).toBe(0);
    expect(planAutogenQuota({ tier: "basic", doneToday: 2 })).toBe(1);
    expect(planAutogenQuota({ tier: "basic", doneToday: 3 })).toBe(0);
    expect(planAutogenQuota({ tier: "full", doneToday: 2, maxPerTick: 3 })).toBe(3);

    const overlays = [
      { id: "o1", last_used_at: "2026-12-21T10:00:00Z" },
      { id: "o2", last_used_at: null },
      { id: "o3", last_used_at: "2026-12-20T10:00:00Z" },
      { id: "o4", last_used_at: null },
    ];
    const picked = pickLruOverlaysForToday(overlays, new Set(["o2"]), 2);
    expect(picked.map((o) => o.id)).toEqual(["o4", "o3"]);
  });

  it("validates allowed video mimes and builds owner-scoped storage paths", () => {
    expect(isAllowedOverlayMime("video/mp4")).toBe(true);
    expect(isAllowedOverlayMime("video/quicktime")).toBe(true);
    expect(isAllowedOverlayMime("image/png")).toBe(false);
    expect(buildOverlayStoragePath("u-1", "ov-1", "clip.MOV")).toBe("u-1/ov-1.mov");
    expect(buildOverlayStoragePath("u-1", "ov-2", "weird.exe")).toBe("u-1/ov-2.mp4");
  });
});
