import { describe, expect, it } from "vitest";
import {
  DESKTOP_BATCH_LIMIT,
  MOBILE_PICK_LIMIT,
  applyPickLimit,
  isMobileViewport,
  uploadLimits,
} from "@/lib/upload-limits";

const files = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("upload limits", () => {
  it("detects phones by user agent or narrow screen", () => {
    expect(isMobileViewport(375)).toBe(true);
    expect(isMobileViewport(1440, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe(
      true,
    );
    expect(isMobileViewport(1440, "Mozilla/5.0 (Macintosh)")).toBe(false);
  });
  it("demo takes exactly three", () => {
    const limits = uploadLimits({ demo: true, mobile: false });
    expect(limits.exact).toBe(3);
    const r = applyPickLimit(files(5), 0, limits, false);
    expect(r.accepted).toHaveLength(3);
    expect(r.message).toContain("ровно 3");
    expect(applyPickLimit(files(2), 2, limits, false).accepted).toHaveLength(1);
  });
  it("paid on mobile: up to 10 per selection, more by picking again", () => {
    const limits = uploadLimits({ demo: false, mobile: true });
    const r = applyPickLimit(files(25), 0, limits, true);
    expect(r.accepted).toHaveLength(MOBILE_PICK_LIMIT);
    expect(r.skipped).toBe(15);
    expect(r.message).toContain("до 10 видео");
    expect(applyPickLimit(files(10), 10, limits, true).accepted).toHaveLength(10);
  });
  it("paid on desktop: whole folders up to the batch cap", () => {
    const limits = uploadLimits({ demo: false, mobile: false });
    expect(applyPickLimit(files(80), 0, limits, false).accepted).toHaveLength(80);
    const r = applyPickLimit(files(30), 90, limits, false);
    expect(r.accepted).toHaveLength(DESKTOP_BATCH_LIMIT - 90);
    expect(r.message).toContain(`до ${DESKTOP_BATCH_LIMIT} видео`);
  });
});
