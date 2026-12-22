import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { ReadyReelPreview } from "@/components/cabinet/ReadyReelPreview";
import { HoverVideoThumb } from "@/components/cabinet/hover-video";
import { clearGeneratedCache, readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import type { GeneratedItem } from "@/lib/content.functions";

// jsdom без PointerEvent: pointerType в событиях тогда пропадает.
if (typeof (window as unknown as { PointerEvent?: unknown }).PointerEvent === "undefined") {
  class PE extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PE;
}

const realMatchMedia = window.matchMedia;
const play = vi.fn(async () => undefined);
const pause = vi.fn();

function mockPointer(fine: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: fine && query.includes("hover: hover"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

beforeEach(() => {
  play.mockClear();
  pause.mockClear();
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, writable: true, value: play });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", { configurable: true, writable: true, value: pause });
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "matchMedia", { writable: true, configurable: true, value: realMatchMedia });
  vi.unstubAllGlobals();
});

const wrap = (c: HTMLElement) => c.querySelector("video")!.parentElement!;

describe("ReadyReelPreview: превью по наведению", () => {
  it("на десктопе мышь над карточкой запускает видео без звука, уход курсора ставит на паузу и в начало", () => {
    mockPointer(true);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} hoverPlay />);
    const video = container.querySelector("video")!;
    fireEvent.pointerEnter(wrap(container), { pointerType: "mouse" });
    expect(play).toHaveBeenCalledTimes(1);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(false);
    // Постер убираем, когда кадр реально пошёл, а не в момент запроса.
    expect(container.querySelector("img[data-reel-poster]")).not.toBeNull();
    fireEvent(video, new Event("playing"));
    expect(container.querySelector("img[data-reel-poster]")).toBeNull();
    video.currentTime = 3;
    fireEvent.pointerLeave(wrap(container), { pointerType: "mouse" });
    expect(pause).toHaveBeenCalled();
    expect(video.currentTime).toBe(0);
    fireEvent.pause(video);
    expect(container.querySelector("img[data-reel-poster]")).not.toBeNull();
  });

  it("на сенсорном экране наведения нет: видео не запускается, постер остаётся", () => {
    mockPointer(true);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} hoverPlay />);
    fireEvent.pointerEnter(wrap(container), { pointerType: "touch" });
    expect(play).not.toHaveBeenCalled();
    expect(container.querySelector("img[data-reel-poster]")).not.toBeNull();
  });

  it("без мыши с наведением (телефон, планшет) ролик не играет сам", () => {
    mockPointer(false);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} hoverPlay />);
    fireEvent.pointerEnter(wrap(container), { pointerType: "mouse" });
    expect(play).not.toHaveBeenCalled();
  });

  it("без hoverPlay наведение ничего не делает", () => {
    mockPointer(true);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} />);
    fireEvent.pointerEnter(wrap(container), { pointerType: "mouse" });
    expect(play).not.toHaveBeenCalled();
  });

  it("тап по карточке на телефоне работает как раньше: пуск и пауза", () => {
    mockPointer(false);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} hoverPlay />);
    fireEvent.click(container.querySelector("video")!);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("на десктопе клик не гасит превью по наведению", () => {
    mockPointer(true);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} hoverPlay />);
    fireEvent.click(container.querySelector("video")!);
    expect(play).not.toHaveBeenCalled();
  });
});

describe("ленивая загрузка превью", () => {
  it("пока карточка далеко от экрана, видео не грузится и кадр не снимается; рядом с экраном - снимается", () => {
    let trigger: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          trigger = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    const created: string[] = [];
    const orig = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation(((tag: string, o?: ElementCreationOptions) => {
      created.push(tag);
      return orig(tag, o);
    }) as typeof document.createElement);
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" controls={false} onPoster={vi.fn()} fallbackTitle="Хук" />);
    expect(container.querySelector("video")!.getAttribute("preload")).toBe("none");
    // Одно видео - сама карточка (его создаёт React); второе (скрытое, для кадра) появляется, только когда карточка рядом.
    expect(created.filter((x) => x === "video")).toHaveLength(1);
    act(() => trigger?.([{ isIntersecting: true }]));
    expect(created.filter((x) => x === "video")).toHaveLength(2);
    spy.mockRestore();
  });

  it("миниатюра генерации: файл подключается рядом с экраном, с кадром #t=0.1, и играет по наведению", () => {
    mockPointer(true);
    let trigger: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          trigger = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = render(<HoverVideoThumb src="https://x/g.mp4?token=a" />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("src")).toBeNull();
    act(() => trigger?.([{ isIntersecting: true }]));
    expect(video.getAttribute("src")).toBe("https://x/g.mp4?token=a#t=0.1");
    expect(video.getAttribute("preload")).toBe("metadata");
    fireEvent.pointerEnter(video, { pointerType: "mouse" });
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.pointerLeave(video, { pointerType: "mouse" });
    expect(pause).toHaveBeenCalled();
  });
});

describe("кэш списка генераций", () => {
  const item = { id: "g1" } as GeneratedItem;
  it("отдаёт прошлый список, пока он свежий, и забывает после сброса или по сроку", () => {
    clearGeneratedCache();
    expect(readGeneratedCache()).toBeNull();
    writeGeneratedCache([item], 1000);
    expect(readGeneratedCache(1000 + 60_000)).toEqual([item]);
    expect(readGeneratedCache(1000 + 6 * 60_000)).toBeNull();
    clearGeneratedCache();
    expect(readGeneratedCache(2000)).toBeNull();
  });
});
