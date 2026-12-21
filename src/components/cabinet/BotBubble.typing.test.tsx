import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotBubble } from "./AssistantChat";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("BotBubble - печать ответа OKI", () => {
  it("печатает ответ один раз: после окончания печати машинка не запускается заново", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { container } = render(
      <BotBubble typed copyText="Привет" onTypeDone={onDone}>
        Привет
      </BotBubble>,
    );
    const tw = () => container.querySelector(".oki-tw") as HTMLElement;
    const first = tw();
    expect(first.dataset["typing"]).toBe("true");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(tw()).toBe(first);
    expect(tw().dataset["typing"]).toBe("false");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(tw().dataset["typing"]).toBe("false");
  });
});
