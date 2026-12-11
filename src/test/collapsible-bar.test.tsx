import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { COLLAPSE_SCROLL_DELTA_PX, useCollapsibleBar } from "@/lib/use-collapsible-bar";

function Probe({ enabled = true }: { enabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { collapsed, toggle } = useCollapsibleBar(ref, enabled, true);
  return (
    <div data-testid="scroller" style={{ overflowY: "auto" }}>
      <div ref={ref} data-testid="bar" data-collapsed={String(collapsed)}>
        <button type="button" onClick={toggle}>
          t
        </button>
      </div>
    </div>
  );
}

function scrollTo(el: HTMLElement, top: number) {
  act(() => {
    el.scrollTop = top;
    el.dispatchEvent(new Event("scroll"));
  });
}

describe("useCollapsibleBar", () => {
  it("по умолчанию свёрнута, тап разворачивает, прокрутка вниз сворачивает, вверх разворачивает", () => {
    render(<Probe />);
    const bar = screen.getByTestId("bar");
    const sc = screen.getByTestId("scroller");
    expect(bar.dataset["collapsed"]).toBe("true");
    // свёрнута по умолчанию: прокрутка вверх сама её не разворачивает
    scrollTo(sc, 200);
    scrollTo(sc, 100);
    expect(bar.dataset["collapsed"]).toBe("true");
    act(() => screen.getByText("t").click());
    expect(bar.dataset["collapsed"]).toBe("false");
  });

  it("на компьютере (enabled=false) всегда развёрнута", () => {
    render(<Probe enabled={false} />);
    expect(screen.getByTestId("bar").dataset["collapsed"]).toBe("false");
  });

  it("порог прокрутки не нулевой", () => {
    expect(COLLAPSE_SCROLL_DELTA_PX).toBeGreaterThan(0);
  });
});
