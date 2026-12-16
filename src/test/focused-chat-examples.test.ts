import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusedExampleFrame, useFocusedChatExamples } from "@/lib/focused-chat-examples";

const examples = ["Один", "Два"];
// A 42 ms type beat for every character after the first; a 1450 ms full hint.
const cycle = (3 + 2) * 42 + 2 * 1450;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("примеры запроса в новом пустом поле", () => {
  it("печатает варианты по буквам и возвращается к началу после каждого круга", () => {
    expect(focusedExampleFrame(examples, 0)?.text).toBe("О");
    expect(focusedExampleFrame(examples, 41)?.text).toBe("О");
    expect(focusedExampleFrame(examples, 42)?.text).toBe("Од");
    expect(focusedExampleFrame(examples, 1575)?.text).toBe("Один");
    expect(focusedExampleFrame(examples, 1576)?.text).toBe("Д");
    expect(focusedExampleFrame(examples, 1618)?.text).toBe("Дв");
    expect(focusedExampleFrame(examples, 2000)?.text).toBe("Два");
    expect(focusedExampleFrame(examples, 600 + 2 * cycle)?.text).toBe("Один");
    expect(focusedExampleFrame([""], 0)).toBeNull();

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useFocusedChatExamples(examples, key, false),
      { initialProps: { key: "new-a" } },
    );
    expect(result.current).toBe("О");
    for (let round = 0; round < 2; round++) {
      advance(150);
      expect(result.current).toBe("Один");
      advance(1550);
      expect(result.current).toBe("Два");
      advance(cycle - 1700);
      expect(result.current).toBe("О");
    }
    rerender({ key: "new-b" });
    expect(result.current).toBe("О");
  });

  it("останавливается при тексте/IME и возобновляется после очистки", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const { result, rerender } = renderHook(
      ({ stop }) => useFocusedChatExamples(examples, "new-a", stop),
      { initialProps: { stop: false } },
    );
    expect(result.current).toBe("О");
    rerender({ stop: true });
    act(() => vi.advanceTimersByTime(cycle * 4));
    expect(result.current).toBeNull();
    rerender({ stop: false });
    expect(result.current).toBe("О");
    act(() => vi.advanceTimersByTime(1750));
    expect(result.current).toBe("Два");
  });

  it("выключает таймер при смене системной настройки уменьшения движения", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const listeners = new Set<() => void>();
    const media = {
      matches: true,
      addEventListener: (_: string, callback: () => void) => listeners.add(callback),
      removeEventListener: (_: string, callback: () => void) => listeners.delete(callback),
    };
    vi.spyOn(window, "matchMedia").mockImplementation(() => media as unknown as MediaQueryList);
    const { result, unmount } = renderHook(() => useFocusedChatExamples(examples, "new-a", false));
    expect(result.current).toBeNull();
    act(() => vi.advanceTimersByTime(3 * cycle));
    expect(result.current).toBeNull();
    act(() => {
      media.matches = false;
      listeners.forEach((f) => f());
    });
    expect(result.current).toBe("О");
    act(() => {
      media.matches = true;
      listeners.forEach((f) => f());
    });
    expect(result.current).toBeNull();
    unmount();
    expect(listeners.size).toBe(0);
  });
});
