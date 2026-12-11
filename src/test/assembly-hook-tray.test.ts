import { describe, expect, it } from "vitest";
import {
  desktopLayout,
  hookSlotRect,
  mobileLayout,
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
  it("keeps mobile hook cards inside the tile without overlapping on common phones", () => {
    for (const [w, h] of [[375, 455], [390, 620], [430, 700], [768, 800]] as const) {
      assertTray(mobileLayout(w, h).tray, 8);
    }
  });

  it("keeps desktop hook cards inside the tile without overlapping on common screens", () => {
    for (const [w, h] of [[1024, 480], [1280, 560], [1440, 680], [1920, 800]] as const) {
      assertTray(desktopLayout(w, h).tray, 8);
    }
  });

  it("fills the width and keeps every part of the scene inside the canvas", () => {
    for (const [w, h, fn] of [[1280, 560, desktopLayout], [390, 620, mobileLayout], [375, 455, mobileLayout]] as const) {
      const l = fn(w, h);
      for (const p of [l.tray.panel, l.backs, l.ready]) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + p.w).toBeLessThanOrEqual(w);
        expect(p.y + p.h).toBeLessThanOrEqual(h);
      }
      const right = Math.max(l.tray.panel.x + l.tray.panel.w, l.ready.x + l.ready.w);
      expect(right).toBeGreaterThan(w * 0.9);
      const gridBottom = l.grid.y + l.grid.rows * l.grid.cardH + (l.grid.rows - 1) * l.grid.gapY;
      expect(gridBottom).toBeLessThanOrEqual(l.ready.y + l.ready.h);
    }
  });
});
