import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusedExampleFrame, useFocusedChatExamples } from "@/lib/focused-chat-examples";

const examples = ["Один", "Два"];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("примеры запроса только в новом пустом поле", () => {
  it("печатает варианты по буквам один раз и возвращается к обычному placeholder", () => {
    expect(focusedExampleFrame(examples, 0)?.text).toBe("О");
    expect(focusedExampleFrame(examples, 40)?.text).toBe("Од");
    expect(focusedExampleFrame(examples, 1000)?.text).toBe("Дв");
    expect(focusedExampleFrame(examples, 2000)).toBeNull();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useFocusedChatExamples(examples, key, false),
      { initialProps: { key: "new-a" } },
    );
    expect(result.current).toBe("О");
    act(() => vi.advanceTimersByTime(60));
    expect(result.current).toBe("Од");
    act(() => vi.advanceTimersByTime(2100));
    expect(result.current).toBeNull();
    rerender({ key: "new-a" });
    expect(result.current).toBeNull();
    rerender({ key: "new-b" });
    expect(result.current).toBe("О");
  });

  it("фокус сразу гасит примеры и не запускает повторно в том же диалоге", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const { result, rerender } = renderHook(
      ({ stop }) => useFocusedChatExamples(examples, "new-a", stop),
      { initialProps: { stop: false } },
    );
    expect(result.current).toBe("О");
    rerender({ stop: true });
    expect(result.current).toBeNull();
    rerender({ stop: false });
    act(() => vi.advanceTimersByTime(1700));
    expect(result.current).toBeNull();
  });

  it("при уменьшении анимации оставляет статический placeholder", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) => ({ matches: true, media: query }) as MediaQueryList,
    );
    const { result } = renderHook(() => useFocusedChatExamples(examples, "new-a", false));
    expect(result.current).toBeNull();
  });
});
