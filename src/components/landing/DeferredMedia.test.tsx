import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeferredMosaic, DeferredVideo } from "./LandingMedia";
import { AssemblyDemo } from "./AssemblyDemo";
import { loadBackingsWithRetry } from "@/lib/assembly-backings";

vi.mock("@/lib/assembly-backings", () => ({ loadBackingsWithRetry: vi.fn() }));
const { rendererLoaded } = vi.hoisted(() => ({ rendererLoaded: vi.fn() }));
vi.mock("./assembly-scene", () => {
  rendererLoaded();
  return { drawAssemblyScene: vi.fn() };
});

let observe: (visible: boolean, width?: number) => void;

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        observe = (visible, width = visible ? 100 : 0) =>
          callback(
            [
              {
                isIntersecting: visible,
                intersectionRect: { width, height: 100 },
              } as IntersectionObserverEntry,
            ],
            this as unknown as IntersectionObserver,
          );
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("deferred landing media", () => {
  it("does not fetch an out-of-view or hidden video, then plays and pauses with visibility", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(
      <DeferredVideo src="/sample.mp4" poster="/poster.jpg" className="" />,
    );
    const video = container.querySelector("video")!;
    expect(video.hasAttribute("src")).toBe(false);
    expect(video.hasAttribute("poster")).toBe(false);
    act(() => observe(true, 0));
    expect(video.hasAttribute("src")).toBe(false);
    act(() => observe(true));
    expect(video.getAttribute("src")).toBe("/sample.mp4");
    expect(video.getAttribute("poster")).toBe("/poster.jpg");
    expect(play).toHaveBeenCalledTimes(1);
    act(() => observe(false));
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it("loads the mosaic only when visible and pauses its animation offscreen", () => {
    const { container } = render(<DeferredMosaic src="/gallery.jpg" />);
    const mosaic = container.firstElementChild as HTMLDivElement;
    expect(mosaic.style.backgroundImage).toBe("");
    act(() => observe(true));
    expect(mosaic.style.backgroundImage).toContain("/gallery.jpg");
    act(() => observe(false));
    expect(mosaic.style.animationPlayState).toBe("paused");
  });
});

describe("manual video playback", () => {
  it("uses a poster and native controls for reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<DeferredVideo src="/r.mp4" poster="/p.jpg" />);
    act(() => observe(true));
    const video = container.querySelector("video")!;
    expect(video.controls).toBe(true);
    expect(video.getAttribute("poster")).toBe("/p.jpg");
    expect(play).not.toHaveBeenCalled();
  });

  it("allows manual play if the browser blocks autoplay", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(
      new DOMException("Autoplay denied", "NotAllowedError"),
    );
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<DeferredVideo src="/r.mp4" poster="/p.jpg" />);
    await act(async () => observe(true));
    expect(container.querySelector("video")!.controls).toBe(true);
  });
});

describe("assembly animation", () => {
  it("loads the renderer and image batch only on-screen and cleans up on unmount", async () => {
    const stop = vi.fn();
    vi.mocked(loadBackingsWithRetry).mockReturnValue(stop);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { unmount } = render(<AssemblyDemo />);
    act(() => observe(false));
    expect(loadBackingsWithRetry).not.toHaveBeenCalled();
    expect(rendererLoaded).not.toHaveBeenCalled();
    await act(async () => observe(true));
    expect(rendererLoaded).toHaveBeenCalledTimes(1);
    expect(vi.mocked(loadBackingsWithRetry).mock.calls[0]![0]).toHaveLength(30);
    act(() => observe(false));
    act(() => observe(true));
    expect(loadBackingsWithRetry).toHaveBeenCalledTimes(1);
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
