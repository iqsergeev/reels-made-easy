import { describe, expect, it } from "vitest";
import {
  DESKTOP_HOOK_TRAY,
  MOBILE_HOOK_TRAY,
  hookSlotRect,
  type HookTrayLayout,
} from "@/components/landing/assembly-scene";

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function assertTray(layout: HookTrayLayout, pad: number) {
  const { panel, cols, rows } = layout;
  const count = cols * rows;
  const rects = Array.from({ length: count }, (_, i) => hookSlotRect(layout, i));
  for (const r of rects) {
    expect(r.x).toBeGreaterThanOrEqual(panel.x + pad);
    expect(r.y).toBeGreaterThanOrEqual(panel.y + pad);
    expect(r.x + r.w).toBeLessThanOrEqual(panel.x + panel.w - pad);
    expect(r.y + r.h).toBeLessThanOrEqual(panel.y + panel.h - pad);
  }
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      expect(overlaps(rects[i]!, rects[j]!)).toBe(false);
    }
  }
}

describe("assembly hook tray layout", () => {
  it("keeps mobile hook cards inside the tile without overlapping", () => {
    assertTray(MOBILE_HOOK_TRAY, 8);
  });

  it("keeps desktop hook cards inside the tile without overlapping", () => {
    assertTray(DESKTOP_HOOK_TRAY, 8);
  });
});
