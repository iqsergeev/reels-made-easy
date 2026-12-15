import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { OKI_TYPEWRITER_MS, OkiTypewriter } from "@/components/cabinet/OkiTypewriter";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("скорость печати OKI (1.484)", () => {
  it("13 мс на символ - в 1,5 раза быстрее прежних 20 мс", () => {
    expect(OKI_TYPEWRITER_MS).toBe(13);
    expect(20 / OKI_TYPEWRITER_MS).toBeCloseTo(1.5, 1);
  });
  it("новый ответ печатается посимвольно и заканчивается за длину × 13 мс", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<OkiTypewriter testId="tw" onDone={onDone}>Привет</OkiTypewriter>);
    act(() => vi.advanceTimersByTime(OKI_TYPEWRITER_MS * 5));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(OKI_TYPEWRITER_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  it("уже напечатанный ответ (enabled=false) показывается сразу, без повторной печати", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { getByTestId } = render(<OkiTypewriter testId="tw" enabled={false} onDone={onDone}>Привет</OkiTypewriter>);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(getByTestId("tw").textContent).toContain("Привет");
  });
});
