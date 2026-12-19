import { describe, it, expect } from "vitest";
import { stepPingPong, type PingPongState } from "@/hooks/use-smooth-ping-pong-auto-scroll";

describe("stepPingPong", () => {
  it("доходит до конца, разворачивается, возвращается к 0 и снова идёт вперёд", () => {
    let s: PingPongState = { pos: 0, dir: 1, pauseLeft: 0 };
    let sawEnd = false, sawBack = false;
    for (let i = 0; i < 20000; i++) {
      s = stepPingPong(s, 16, 100, 24, 800);
      if (s.pos === 100) sawEnd = true;
      if (sawEnd && s.pos === 0) sawBack = true;
      if (sawBack && s.dir === 1 && s.pos > 0) break;
    }
    expect(sawEnd && sawBack).toBe(true);
    expect(s.dir).toBe(1);
  });
  it("клэмпит deltaTime до 50ms и не крутит короткую ленту", () => {
    expect(stepPingPong({ pos: 50, dir: 1, pauseLeft: 0 }, 5000, 1000, 24, 800).pos).toBeCloseTo(50 + 24 * 0.05);
    expect(stepPingPong({ pos: 0, dir: 1, pauseLeft: 0 }, 16, 1, 24, 800).pos).toBe(0);
  });
  it("субпиксельный шаг накапливается", () => {
    const s = stepPingPong({ pos: 50, dir: 1, pauseLeft: 0 }, 16, 1000, 24, 800);
    expect(s.pos - 50).toBeGreaterThan(0);
    expect(s.pos - 50).toBeLessThan(1);
  });
});
