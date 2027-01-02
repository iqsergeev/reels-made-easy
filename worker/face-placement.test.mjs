import { describe, expect, it } from "vitest";
import {
  FONT_STEPS, SAFE_BOTTOM, SAFE_TOP, chooseHookPlacement, freeGaps, overlapCost, padFace, relevantFaces, textRect, wrapCharsFor,
} from "./face-placement.mjs";
import { FRAME_HEIGHT, HOOK_FONT_SIZE, HOOK_WRAP_CHARS, hookLines } from "./overlay.mjs";

const HOOK = "Три ошибки, из-за которых твои рилсы никто не досматривает";
const face = (x, y, w, h) => ({ x, y, w, h, score: 0.9 });
const one = (...boxes) => ({ frames: 1, faces: [boxes] });

function rectFor(placement) {
  const centerY = typeof placement.position === "number"
    ? placement.position
    : placement.position === "top" ? FRAME_HEIGHT * 0.22 : FRAME_HEIGHT / 2;
  return textRect({ lines: placement.lines, fontsize: placement.fontsize, centerY });
}

describe("face-aware hook placement", () => {
  it("keeps the old placement when there are no faces or detection failed", () => {
    for (const detection of [null, undefined, { frames: 3, faces: [[], [], []] }]) {
      const placement = chooseHookPlacement({ hook: HOOK, detection });
      expect(placement).toMatchObject({ position: "center", fontsize: HOOK_FONT_SIZE, zone: "default", faces: 0 });
      expect(placement.lines).toEqual(hookLines(HOOK));
    }
    expect(chooseHookPlacement({ hook: HOOK, detection: null, preferred: "top" }).position).toBe("top");
  });

  it("ignores tiny background faces", () => {
    const placement = chooseHookPlacement({ hook: HOOK, detection: one(face(500, 900, 30, 40)) });
    expect(placement.zone).toBe("default");
  });

  it("keeps the center when the face is high in the frame", () => {
    const placement = chooseHookPlacement({ hook: HOOK, detection: one(face(380, 330, 320, 380)) });
    expect(placement.position).toBe("center");
    expect(placement.fontsize).toBe(HOOK_FONT_SIZE);
    expect(placement.cost).toBe(0);
  });

  it("moves the hook to the top when the face is in the middle and there is room above", () => {
    const placement = chooseHookPlacement({ hook: "Это меняет всё", detection: one(face(380, 800, 320, 400)) });
    expect(placement.zone).toBe("top");
    expect(placement.cost).toBe(0);
    const rect = rectFor(placement);
    expect(rect.y).toBeGreaterThanOrEqual(SAFE_TOP);
    expect(rect.y + rect.h).toBeLessThanOrEqual(padFace(face(380, 800, 320, 400)).y);
  });

  it("moves the hook below a big centered talking head (bundled fixture geometry)", () => {
    // Лицо из worker/fixtures/face-center.jpg по YuNet.
    const placement = chooseHookPlacement({ hook: HOOK, detection: one(face(333, 525, 458, 672)) });
    expect(placement.zone).toBe("bottom");
    expect(placement.cost).toBe(0);
    const rect = rectFor(placement);
    expect(rect.y).toBeGreaterThan(525 + 672);
    expect(rect.y + rect.h).toBeLessThanOrEqual(SAFE_BOTTOM);
  });

  it("shrinks the font and rewraps when the text does not fit at full size", () => {
    const long = `${HOOK} до конца никогда`;
    const placement = chooseHookPlacement({ hook: long, detection: one(face(100, 250, 880, 1000)) });
    // Новая безопасная зона Reels (250 сверху, 420 снизу) уже прежней: длинный хук
    // под большим лицом может слегка задеть лицо, но остаётся внутри безопасной зоны.
    const rect = rectFor(placement);
    expect(rect.y).toBeGreaterThanOrEqual(SAFE_TOP);
    expect(rect.y + rect.h).toBeLessThanOrEqual(SAFE_BOTTOM);
    expect(placement.fontsize).toBeLessThan(HOOK_FONT_SIZE);
    expect(FONT_STEPS).toContain(placement.fontsize);
    for (const line of placement.lines) expect([...line].length).toBeLessThanOrEqual(wrapCharsFor(placement.fontsize));
    expect(wrapCharsFor(placement.fontsize)).toBeGreaterThan(HOOK_WRAP_CHARS);
  });

  it("minimises the overlap when the face fills the whole safe zone", () => {
    const big = face(100, 300, 880, 1250);
    const placement = chooseHookPlacement({ hook: "Это меняет всё", detection: one(big) });
    expect(placement.cost).toBeGreaterThan(0);
    const frames = relevantFaces(one(big));
    const centered = textRect({ lines: hookLines("Это меняет всё"), fontsize: HOOK_FONT_SIZE, centerY: FRAME_HEIGHT / 2 });
    expect(placement.cost).toBeLessThan(overlapCost(centered, frames));
    const rect = rectFor(placement);
    expect(rect.y).toBeGreaterThanOrEqual(SAFE_TOP);
    expect(rect.y + rect.h).toBeLessThanOrEqual(SAFE_BOTTOM);
  });

  it("uses a free gap between two people stacked vertically", () => {
    const detection = one(face(380, 260, 300, 330), face(380, 1050, 300, 380));
    const placement = chooseHookPlacement({ hook: "Это меняет всё", detection });
    expect(placement.cost).toBe(0);
  });

  it("accounts for a face that moves across sampled frames", () => {
    const detection = { frames: 3, faces: [[face(380, 400, 320, 380)], [face(380, 1000, 320, 380)], []] };
    const placement = chooseHookPlacement({ hook: "Это меняет всё", detection });
    expect(placement.cost).toBe(0);
    const rect = rectFor(placement);
    for (const f of relevantFaces(detection).flat()) {
      expect(rect.y + rect.h <= f.y || rect.y >= f.y + f.h).toBe(true);
    }
  });

  it("ignores faces that are off to the side of a short hook", () => {
    const placement = chooseHookPlacement({ hook: "Это меняет всё", detection: one(face(0, 820, 180, 260)) });
    expect(placement.position).toBe("center");
  });

  it("computes free gaps inside the safe zone", () => {
    const gaps = freeGaps([[{ x: 0, y: 600, w: 1080, h: 400 }]], { x: 100, y: 0, w: 800, h: 100 });
    expect(gaps).toEqual([[SAFE_TOP, 600], [1000, SAFE_BOTTOM]]);
  });
});
