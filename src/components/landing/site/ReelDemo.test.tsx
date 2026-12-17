// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, fireEvent, act, cleanup } from "@testing-library/react";
import { ReelMatrix } from "./ReelDemo";
import { formatIds, systemIds, isProduct, siteCopy } from "./copy";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Public product catalogue", () => {
  it("allows only the ten supported product slugs in both languages", () => {
    const ids = [...formatIds, ...systemIds];
    expect(new Set(ids).size).toBe(10);
    for (const id of ids) {
      expect(isProduct(id)).toBe(true);
      for (const { formats, system } of Object.values(siteCopy)) {
        expect({ ...formats, ...system }[id].label.length).toBeGreaterThan(0);
      }
    }
    for (const invalid of ["", "__proto__", "constructor", "../login", "not-found"]) {
      expect(isProduct(invalid)).toBe(false);
    }
  });
});

describe("Reel combinations", () => {
  function setup(reduced = false) {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
    vi.stubGlobal("IntersectionObserver", undefined);
    vi.stubGlobal("fetch", vi.fn());
    const ui = render(<ReelMatrix />);
    const click = () => fireEvent.click(ui.getByRole("button"));
    const tick = () =>
      act(() => {
        vi.advanceTimersByTime(900);
      });
    const outputs = () =>
      [...ui.container.querySelectorAll("#outputs .demo-title span:first-child")].map(
        (el) => el.textContent,
      );
    return { ui, click, tick, outputs };
  }
  it("shows all combinations exactly once, pauses, resumes and replays without requests", () => {
    const { ui, click, tick, outputs } = setup();
    expect(outputs()).toEqual([]);
    click();
    tick();
    expect(outputs()).toEqual(["A1"]);
    click();
    tick();
    expect(outputs()).toEqual(["A1"]);
    click();
    tick();
    tick();
    tick();
    expect(outputs()).toEqual(["A1", "A2", "B1", "B2"]);
    expect(ui.getByRole("status").textContent).toBe("4 / 4");
    click();
    expect(outputs()).toEqual([]);
    tick();
    expect(outputs()).toEqual(["A1"]);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("shows all examples instantly and allows a reset with reduced motion", () => {
    const { click, outputs } = setup(true);
    click();
    expect(outputs()).toEqual(["A1", "A2", "B1", "B2"]);
    click();
    expect(outputs()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
