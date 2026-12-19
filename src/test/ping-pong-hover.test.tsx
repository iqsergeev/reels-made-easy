import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";
import { useRef } from "react";
import { useSmoothPingPongAutoScroll } from "@/hooks/use-smooth-ping-pong-auto-scroll";

function Slider() {
  const ref = useRef<HTMLDivElement>(null);
  useSmoothPingPongAutoScroll(ref, { speed: 24 });
  return (
    <div ref={ref} data-testid="s">
      <div data-testid="card" onMouseEnter={(e) => (e.currentTarget.querySelector("video") as HTMLVideoElement).play()} onMouseLeave={(e) => { const v = e.currentTarget.querySelector("video") as HTMLVideoElement; v.pause(); v.currentTime = 0; }}>
        <video muted loop playsInline />
      </div>
    </div>
  );
}

afterEach(() => vi.restoreAllMocks());

describe("автопрокрутка + тизер при наведении", () => {
  it("hover останавливает прокрутку и запускает тизер, mouseleave - стоп тизера и возобновление", async () => {
    const cbs: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { cbs.push(cb); return cbs.length; });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { getByTestId } = render(<Slider />);
    const el = getByTestId("s");
    Object.defineProperty(el, "scrollWidth", { value: 1000 });
    Object.defineProperty(el, "clientWidth", { value: 300 });
    let t = 0;
    const run = (n: number) => act(() => { for (let i = 0; i < n; i++) { t += 16; cbs.shift()?.(t); } });
    run(60);
    const moved = el.scrollLeft;
    expect(moved).toBeGreaterThan(0);
    fireEvent.mouseEnter(el);
    fireEvent.mouseEnter(getByTestId("card"));
    expect(play).toHaveBeenCalled();
    run(60);
    expect(el.scrollLeft).toBe(moved);
    fireEvent.mouseLeave(getByTestId("card"));
    fireEvent.mouseLeave(el);
    expect(pause).toHaveBeenCalled();
    run(60);
    expect(el.scrollLeft).toBeGreaterThan(moved);
  });
});
