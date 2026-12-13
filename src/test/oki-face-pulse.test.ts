import { describe, expect, it } from "vitest";
import {
  ATTACK_MS,
  DOT_BOUNCE_UNITS,
  PULSE_MAX,
  RELEASE_MS,
  dotBounceOffset,
  pulseAmount,
  pulseScale,
  pulseTarget,
  smoothLevel,
  syntheticSpeech,
  syntheticThinking,
} from "@/lib/oki-face-pulse";

describe("smoothLevel", () => {
  it("rises faster than it falls (attack is shorter than release)", () => {
    const up = smoothLevel(0, 1, 50);
    const down = 1 - smoothLevel(1, 0, 50);
    expect(ATTACK_MS).toBeLessThan(RELEASE_MS);
    expect(up).toBeGreaterThan(down);
  });

  it("does not move without elapsed time and never overshoots the target", () => {
    expect(smoothLevel(0.3, 1, 0)).toBe(0.3);
    let v = 0;
    for (let i = 0; i < 200; i++) {
      v = smoothLevel(v, 0.6, 16);
      expect(v).toBeLessThanOrEqual(0.6);
    }
    expect(v).toBeCloseTo(0.6, 3);
  });

  it("gives the same result for one 32 ms step and two 16 ms steps (frame-rate independent)", () => {
    const a = smoothLevel(0, 1, 32);
    const b = smoothLevel(smoothLevel(0, 1, 16), 1, 16);
    expect(a).toBeCloseTo(b, 6);
  });

  it("settles to exactly zero and clamps bad input", () => {
    let v = 1;
    for (let i = 0; i < 400; i++) v = smoothLevel(v, 0, 16);
    expect(v).toBe(0);
    expect(smoothLevel(Number.NaN, 5, 16)).toBeGreaterThanOrEqual(0);
    expect(smoothLevel(0, 5, 16)).toBeLessThanOrEqual(1);
    expect(smoothLevel(0, 1, -10)).toBe(0);
  });
});

describe("face scale", () => {
  it("stays between 1 and 1.12 for any level", () => {
    for (const level of [-1, 0, 0.1, 0.3, 0.7, 1, 5, Number.NaN]) {
      const { sx, sy } = pulseScale(pulseAmount(level));
      expect(sx).toBeGreaterThanOrEqual(1);
      expect(sy).toBeGreaterThanOrEqual(1);
      expect(sx).toBeLessThanOrEqual(1 + PULSE_MAX + 1e-9);
      expect(sy).toBeLessThanOrEqual(1 + PULSE_MAX + 1e-9);
    }
    expect(pulseScale(1).sx).toBeCloseTo(1.12, 6);
    expect(pulseScale(0)).toEqual({ sx: 1, sy: 1 });
  });

  it("squashes a little: vertical growth is smaller than horizontal", () => {
    const { sx, sy } = pulseScale(0.8);
    expect(sy).toBeLessThan(sx);
  });

  it("reacts to quiet speech already", () => {
    expect(pulseAmount(0.3)).toBeGreaterThan(0.4);
    expect(pulseAmount(0)).toBe(0);
    expect(pulseAmount(1)).toBe(1);
  });
});

describe("dot bounce", () => {
  it("is zero without sound and goes up (negative) within the limit with sound", () => {
    for (let i = 0; i < 3; i++) expect(dotBounceOffset(0, 1234, i)).toBeCloseTo(0, 9);
    for (let t = 0; t < 2000; t += 37) {
      for (let i = 0; i < 3; i++) {
        const y = dotBounceOffset(1, t, i);
        expect(y).toBeLessThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(-DOT_BOUNCE_UNITS);
      }
    }
  });

  it("moves the dots out of phase", () => {
    const ys = [0, 1, 2].map((i) => dotBounceOffset(1, 500, i));
    expect(new Set(ys.map((y) => y.toFixed(3))).size).toBe(3);
  });
});

describe("synthetic pulses and target", () => {
  it("keeps the soft thinking pulse low and always positive", () => {
    for (let t = 0; t < 6000; t += 50) {
      const v = syntheticThinking(t);
      expect(v).toBeGreaterThan(0.1);
      expect(v).toBeLessThan(0.5);
    }
  });

  it("keeps the demo speech inside 0..1 and uneven", () => {
    const vs: number[] = [];
    for (let t = 0; t < 5000; t += 40) vs.push(syntheticSpeech(t));
    expect(Math.min(...vs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...vs)).toBeLessThanOrEqual(1);
    expect(Math.max(...vs) - Math.min(...vs)).toBeGreaterThan(0.3);
  });

  it("uses the real level in live mode while speaking or listening", () => {
    expect(pulseTarget({ state: "speaking", mode: "live", liveLevel: 0.42, tMs: 100 })).toBe(0.42);
    expect(pulseTarget({ state: "listening", mode: "live", liveLevel: 0.2, tMs: 100 })).toBe(0.2);
  });

  it("uses the soft synthetic pulse while thinking, even with no audio", () => {
    expect(pulseTarget({ state: "thinking", mode: "live", liveLevel: 0, tMs: 300 })).toBeCloseTo(
      syntheticThinking(300),
      9,
    );
    expect(pulseTarget({ state: "typing", mode: "live", liveLevel: 0, tMs: 300 })).toBeGreaterThan(0.1);
  });

  it("stays still when idle and uses synthetic speech in demo mode", () => {
    expect(pulseTarget({ state: "idle", mode: "live", liveLevel: 0.9, tMs: 0 })).toBe(0);
    expect(pulseTarget({ state: "idle", mode: "demo", liveLevel: 0, tMs: 0 })).toBe(0);
    expect(pulseTarget({ state: "speaking", mode: "demo", liveLevel: 0, tMs: 700 })).toBeCloseTo(
      syntheticSpeech(700),
      9,
    );
  });
});
