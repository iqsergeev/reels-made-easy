import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTypewriterOnce } from "./use-typewriter-once";

const TEXT = "Опиши клип";

describe("useTypewriterOnce", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("печатает один раз и дальше держит полный статичный текст", () => {
    const { result } = renderHook(() => useTypewriterOnce(TEXT, false, 10));
    expect(result.current).toBe("");
    act(() => void vi.advanceTimersByTime(30));
    expect(result.current).toBe(TEXT.slice(0, 3));
    act(() => void vi.advanceTimersByTime(10 * TEXT.length));
    expect(result.current).toBe(TEXT);
    act(() => void vi.advanceTimersByTime(10000));
    expect(result.current).toBe(TEXT);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("фокус или ввод до конца печати сразу даёт полный текст", () => {
    const { result, rerender } = renderHook(({ stop }) => useTypewriterOnce(TEXT, stop, 10), {
      initialProps: { stop: false },
    });
    act(() => void vi.advanceTimersByTime(20));
    rerender({ stop: true });
    expect(result.current).toBe(TEXT);
    rerender({ stop: false });
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current).toBe(TEXT);
  });

  it("чистит таймер при размонтировании", () => {
    const { unmount } = renderHook(() => useTypewriterOnce(TEXT, false, 10));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
