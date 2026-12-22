import { describe, expect, it, vi } from "vitest";
import { keepStableMediaUrls, sameVideoFile } from "@/lib/video-preview";
import { restartAfterEnded, seamlessLoopTick, startHoverPlay, stopHoverPlay } from "@/components/cabinet/hover-video";

function fakeVideo(over: Partial<Record<string, unknown>> = {}) {
  return { paused: false, duration: 5, currentTime: 0, muted: false, loop: true, play: vi.fn(() => Promise.resolve()), pause: vi.fn(), load: vi.fn(), ...over } as unknown as HTMLVideoElement & { load: ReturnType<typeof vi.fn> };
}

describe("превью видео без моргания", () => {
  it("тот же файл с новым токеном - та же ссылка", () => {
    expect(sameVideoFile("https://x/a.mp4?token=1", "https://x/a.mp4?token=2#t=0.1")).toBe(true);
    expect(sameVideoFile("https://x/a.mp4?token=1", "https://x/b.mp4?token=1")).toBe(false);
  });
  it("опрос списка не меняет src у той же карточки", () => {
    const prev = [{ id: "1", url: "https://x/a.mp4?token=old", posterUrl: "https://x/p.jpg?token=old" }];
    const next = [{ id: "1", url: "https://x/a.mp4?token=new", posterUrl: "https://x/p.jpg?token=new" }, { id: "2", url: "https://x/c.mp4?t=1", posterUrl: null }];
    const out = keepStableMediaUrls(prev, next);
    expect(out[0]!.url).toBe("https://x/a.mp4?token=old");
    expect(out[0]!.posterUrl).toBe("https://x/p.jpg?token=old");
    expect(out[1]).toBe(next[1]);
  });
  it("готовый файл заменяет пустую ссылку", () => {
    const out = keepStableMediaUrls([{ id: "1", url: null }], [{ id: "1", url: "https://x/a.mp4?t=1" }]);
    expect(out[0]!.url).toBe("https://x/a.mp4?t=1");
  });
  it("без нативного loop, цикл перемоткой до конца, без load()", () => {
    const v = fakeVideo();
    startHoverPlay(v);
    expect(v.loop).toBe(false);
    v.currentTime = 4.9;
    seamlessLoopTick(v, 0.001);
    expect(v.currentTime).toBe(0.001);
    v.currentTime = 2;
    seamlessLoopTick(v, 0.001);
    expect(v.currentTime).toBe(2);
    restartAfterEnded(v, 0.001);
    expect(v.play).toHaveBeenCalled();
    stopHoverPlay(v, 0.001);
    expect(v.load).not.toHaveBeenCalled();
  });
});
