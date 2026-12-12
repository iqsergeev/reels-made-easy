import { readFileSync } from "node:fs";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OkiFace } from "@/components/cabinet/OkiFace";
import { OKI_LANDING_STEPS, OkiLandingFace } from "@/components/landing/OkiLandingFace";

type Frame = (t: number) => void;
let frames: Frame[] = [];
let clock = 0;

function mockMatchMedia(reduce: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: reduce && q.includes("reduce"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/** Прокручивает кадры анимации: каждый вызов - один кадр через ms миллисекунд. */
function tick(ms: number, count = 1) {
  for (let i = 0; i < count; i++) {
    clock += ms;
    const list = frames;
    frames = [];
    act(() => list.forEach((fn) => fn(clock)));
  }
}

beforeEach(() => {
  frames = [];
  clock = 1000;
  vi.stubGlobal("requestAnimationFrame", (fn: Frame) => {
    frames.push(fn);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
  mockMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pulseTransform = (root: HTMLElement) => (root.querySelector("svg > g") as unknown as SVGGElement).style.transform;
const scaleOf = (t: string) => Number((t.match(/scale\(([\d.]+)/) ?? [])[1] ?? 1);

describe("OkiFace pulse", () => {
  it("does nothing without the pulse prop", () => {
    const { container } = render(<OkiFace state="speaking" levelSource={() => 1} />);
    tick(16, 20);
    expect(pulseTransform(container)).toBe("");
  });

  it("grows with the live voice level while OKI speaks, never above 1.12, and settles back", () => {
    let level = 1;
    const { container } = render(<OkiFace state="speaking" pulse="live" levelSource={() => level} />);
    tick(16, 60);
    const loud = scaleOf(pulseTransform(container));
    expect(loud).toBeGreaterThan(1.1);
    expect(loud).toBeLessThanOrEqual(1.12 + 1e-6);
    level = 0;
    tick(16, 120);
    expect(pulseTransform(container)).toBe("");
  });

  it("eases in instead of jumping (smoothed attack)", () => {
    const { container } = render(<OkiFace state="speaking" pulse="live" levelSource={() => 1} />);
    tick(16, 1);
    const first = scaleOf(pulseTransform(container));
    expect(first).toBeLessThan(1.05);
    tick(16, 30);
    expect(scaleOf(pulseTransform(container))).toBeGreaterThan(first);
  });

  it("takes the level from the level prop when there is no levelSource", () => {
    const { container, rerender } = render(<OkiFace state="speaking" pulse="live" level={0} />);
    tick(16, 20);
    expect(pulseTransform(container)).toBe("");
    rerender(<OkiFace state="speaking" pulse="live" level={0.8} />);
    tick(16, 40);
    expect(scaleOf(pulseTransform(container))).toBeGreaterThan(1.05);
  });

  it("bounces the three dots with the mic level while listening", () => {
    const { container } = render(<OkiFace state="listening" pulse="live" levelSource={() => 0.9} />);
    tick(16, 80);
    const groups = Array.from(container.querySelectorAll("svg g g g > g")).filter((g) =>
      g.querySelector(":scope > circle.oki-face-dot"),
    ) as SVGGElement[];
    expect(groups).toHaveLength(3);
    expect(groups.some((g) => g.style.transform.startsWith("translateY(-"))).toBe(true);
  });

  it("pulses softly while thinking even with no audio", () => {
    const { container } = render(<OkiFace state="thinking" pulse="live" levelSource={() => 0} />);
    tick(16, 60);
    const groups = Array.from(container.querySelectorAll("circle.oki-face-dot")).map(
      (c) => (c.parentElement as unknown as SVGGElement).style.transform,
    );
    expect(groups.some((t) => t.startsWith("translateY(-"))).toBe(true);
  });

  it("respects prefers-reduced-motion: no pulse at all", () => {
    mockMatchMedia(true);
    const { container } = render(<OkiFace state="speaking" pulse="live" levelSource={() => 1} />);
    tick(16, 60);
    expect(pulseTransform(container)).toBe("");
    expect(frames.length).toBe(0);
  });
});

describe("OkiLandingFace", () => {
  it("plays the idle -> thinking -> speaking loop and comes back to idle", () => {
    vi.useFakeTimers();
    const { getByTestId } = render(<OkiLandingFace />);
    const face = getByTestId("oki-landing-face");
    const seen: string[] = [face.dataset["state"]!];
    for (const step of OKI_LANDING_STEPS) {
      act(() => {
        vi.advanceTimersByTime(step.ms + 5);
      });
      seen.push(face.dataset["state"]!);
    }
    expect(seen).toEqual(["idle", "thinking", "speaking", "idle"]);
  });

  it("stays idle with reduced motion", () => {
    mockMatchMedia(true);
    vi.useFakeTimers();
    const { getByTestId } = render(<OkiLandingFace />);
    act(() => {
      vi.advanceTimersByTime(20000);
    });
    expect(getByTestId("oki-landing-face").dataset["state"]).toBe("idle");
  });
});

describe("landing OKI block", () => {
  const section = readFileSync("src/components/landing/OkiSection.tsx", "utf8");
  const index = readFileSync("src/routes/index.tsx", "utf8");

  it("shows the living face instead of the static scene picture", () => {
    expect(section).toContain("OkiLandingFace");
    expect(section).not.toContain("OKI_SCENE");
    expect(section).not.toContain("oki-scene");
    expect(section).not.toContain("<img");
  });

  it("still keeps oki-hero.webp out of the landing", () => {
    expect(index).not.toContain("oki-hero.webp");
    expect(section).not.toContain("oki-hero.webp");
  });
});
