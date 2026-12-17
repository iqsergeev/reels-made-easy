import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { POSTER_MAX_BYTES, nextPosterPath, parsePosterDataUrl, pixelsLookBlack, pixelsLookIncomplete, posterPath, posterSize } from "@/lib/reel-poster";
import * as posterTools from "@/lib/reel-poster";
import { ReadyReelPreview } from "@/components/cabinet/ReadyReelPreview";

afterEach(cleanup);

const U = "11111111-2222-3333-4444-555555555555";
const O = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

function jpegDataUrl(size: number) {
  const bytes = new Uint8Array(size);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/jpeg;base64,${btoa(bin)}`;
}

describe("reel poster helpers", () => {
  it("builds the path in the user's folder and rejects bad ids", () => {
    expect(posterPath(U, O)).toBe(`${U}/${O}.jpg`);
    expect(posterPath("../x", O)).toBeNull();
    expect(posterPath(U, "nope")).toBeNull();
  });

  it("uses a new file name when replacing an existing cover, so caches keep the old black frame out", () => {
    expect(nextPosterPath(U, O)).toBe(`${U}/${O}.jpg`);
    expect(nextPosterPath(U, O, `${U}/${O}.jpg`)).toBe(`${U}/${O}-2.jpg`);
    expect(nextPosterPath(U, O, `${U}/${O}-2.jpg`)).toBe(`${U}/${O}-3.jpg`);
    const digits = "aaaaaaaa-bbbb-cccc-dddd-123456789012";
    expect(nextPosterPath(U, digits, `${U}/${digits}.jpg`)).toBe(`${U}/${digits}-2.jpg`);
    expect(nextPosterPath("../x", O)).toBeNull();
  });

  it("accepts only small real JPEGs", () => {
    expect(parsePosterDataUrl(jpegDataUrl(5000))?.length).toBe(5000);
    expect(parsePosterDataUrl(jpegDataUrl(POSTER_MAX_BYTES + 1))).toBeNull();
    expect(parsePosterDataUrl(jpegDataUrl(50))).toBeNull();
    expect(parsePosterDataUrl("data:image/png;base64,iVBORw0KGgo=")).toBeNull();
    const notJpeg = `data:image/jpeg;base64,${btoa("x".repeat(500))}`;
    expect(parsePosterDataUrl(notJpeg)).toBeNull();
  });

  it("scales down to 480px on the long side, never up", () => {
    expect(posterSize(1080, 1920)).toEqual({ width: 270, height: 480 });
    expect(posterSize(200, 300)).toEqual({ width: 200, height: 300 });
    expect(posterSize(0, 100)).toBeNull();
  });
});

describe("pixelsLookBlack", () => {
  it("treats a nearly black buffer as unusable cover", () => {
    const dark = new Uint8ClampedArray(16 * 16 * 4);
    expect(pixelsLookBlack(dark)).toBe(true);
    const light = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < light.length; i += 4) {
      light[i] = 200;
      light[i + 1] = 180;
      light[i + 2] = 40;
      light[i + 3] = 255;
    }
    expect(pixelsLookBlack(light)).toBe(false);
    const almostBlack = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < almostBlack.length; i += 4) {
      almostBlack[i] = 20;
      almostBlack[i + 1] = 20;
      almostBlack[i + 2] = 20;
      almostBlack[i + 3] = 255;
    }
    expect(pixelsLookBlack(almostBlack)).toBe(true);
  });
});

describe("partially decoded poster", () => {
  const width = 16;
  const height = 32;
  function pixels(color: (x: number, y: number) => [number, number, number]) {
    const frame = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      frame.set([...color(x, y), 255], (y * width + x) * 4);
    }
    return frame;
  }
  it("rejects a sky strip over a flat dark or gray lower part", () => {
    for (const gray of [32, 128]) {
      const frame = pixels((x, y) => y < 6 ? [70 + x, 143, 221] : [gray, gray, gray]);
      expect(pixelsLookIncomplete(frame, width, height)).toBe(true);
    }
  });
  it("keeps a complete dark scene with detail below and normal letterboxing", () => {
    const night = pixels((x, y) => y < 6 ? [70, 140, 220] : x > 6 && y > 18 ? [45, 18, 90] : [30, 30, 30]);
    const letterbox = pixels((_x, y) => y < 4 || y > 27 ? [16, 16, 16] : [60, 135, 200]);
    expect(pixelsLookIncomplete(night, width, height)).toBe(false);
    expect(pixelsLookIncomplete(letterbox, width, height)).toBe(false);
  });
});

describe("ReadyReelPreview", () => {
  it("with a poster shows the picture and does not preload the video", () => {
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} />);
    const video = container.querySelector("video")!;
    const img = container.querySelector("img[data-reel-poster]")!;
    expect(img).toHaveAttribute("src", "https://x/p.jpg");
    expect(video.getAttribute("poster")).toBe("https://x/p.jpg");
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.getAttribute("crossorigin")).toBeNull();
    expect(video).toHaveAttribute("data-reel-thumb");
  });

  it("fits the whole poster and video when requested by the library", () => {
    const { container } = render(
      <ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" fit="contain" controls={false} />,
    );
    expect(container.querySelector("img")?.className).toContain("object-contain");
    expect(container.querySelector("video")?.className).toContain("object-contain");
  });

  it("without a poster shows the hook fallback (not a black video) while the frame is being captured", () => {
    const onPoster = vi.fn();
    const { container } = render(
      <ReadyReelPreview src="https://x/v.mp4" controls={false} onPoster={onPoster} fallbackTitle="Квартира нравится?" />,
    );
    const video = container.querySelector("video")!;
    // Пока кадр снимается скрытым видео с CORS, показывающее видео ничего не качает и не видно.
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.getAttribute("crossorigin")).toBeNull();
    expect(video.getAttribute("src")).toContain("#t=");
    expect(video.className).toMatch(/opacity-0/);
    expect(container.querySelector("[data-reel-fallback]")?.textContent).toContain("Квартира нравится?");
    // Даже если браузер сообщил loadeddata, чёрное видео не показываем, пока кадр не снят.
    fireEvent.loadedData(video);
    expect(video.className).toMatch(/opacity-0/);
    expect(container.querySelector("[data-reel-fallback]")).not.toBeNull();
  });

  it("if the frame cannot be captured (no CORS), falls back to the plain first video frame", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <ReadyReelPreview src="https://x/v.mp4" controls={false} onPoster={vi.fn()} fallbackTitle="Хук" />,
      );
      const video = container.querySelector("video")!;
      // Скрытое видео не ответило за 15 секунд: показываем само видео, как раньше.
      act(() => {
        vi.advanceTimersByTime(15000);
      });
      expect(video.getAttribute("preload")).toBe("metadata");
      fireEvent.loadedData(video);
      expect(video.className).not.toMatch(/opacity-0/);
      expect(video).toHaveAttribute("data-loaded", "1");
      expect(container.querySelector("[data-reel-fallback]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("without a saver callback it keeps the old behaviour: loads the first frame right away", () => {
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" controls={false} fallbackTitle="Хук" />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.className).toMatch(/opacity-0/);
    fireEvent.loadedData(video);
    expect(video.className).not.toMatch(/opacity-0/);
    expect(container.querySelector("[data-reel-fallback]")).toBeNull();
  });

  it("replaces a partial poster with another frame without starting playback", () => {
    const remote = document.createElement("video");
    const create = document.createElement.bind(document);
    const fakeCanvasCheck = vi.spyOn(posterTools, "posterImageLooksUnusable").mockReturnValue(true);
    const frame = vi.spyOn(posterTools, "inspectPosterFrame")
      .mockReturnValueOnce({ kind: "black" })
      .mockReturnValueOnce({ kind: "ok", dataUrl: jpegDataUrl(1000) });
    const saver = vi.fn();
    try {
      const { container } = render(
        <ReadyReelPreview src="https://x/v.mp4" poster="https://x/partial.jpg" onPoster={saver} controls={false} />,
      );
      vi.spyOn(document, "createElement").mockImplementation(
        ((tag: string, options?: ElementCreationOptions) => tag === "video" ? remote : create(tag, options)) as typeof document.createElement,
      );
      vi.stubGlobal("Image", function () {
        const img = create("img");
        Object.defineProperty(img, "src", { set() { img.onload?.(new Event("load")); } });
        return img;
      });
      fireEvent.load(container.querySelector("img")!);
      expect(container.querySelector("img[data-reel-poster]")).toBeNull();
      fireEvent.loadedData(remote);
      fireEvent.seeked(remote);
      fireEvent.seeked(remote);
      expect(frame).toHaveBeenCalledTimes(2);
      expect(saver).toHaveBeenCalledWith(jpegDataUrl(1000));
      expect(container.querySelector("img[data-reel-poster]")).toHaveAttribute("src", jpegDataUrl(1000));
      expect(container.querySelector("video")?.paused).toBe(true);
      vi.unstubAllGlobals();
    } finally {
      vi.unstubAllGlobals();
      fakeCanvasCheck.mockRestore();
      frame.mockRestore();
      vi.restoreAllMocks();
    }
  });

  it("if the poster image fails, falls back to the video frame", () => {
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/missing.jpg" controls={false} />);
    const img = container.querySelector("img[data-reel-poster]")!;
    fireEvent.error(img);
    const video = container.querySelector("video")!;
    expect(container.querySelector("img[data-reel-poster]")).toBeNull();
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.getAttribute("src")).toContain("#t=");
  });

  it("the watch dialog (autoplay) keeps the usual player", () => {
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" autoPlay />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video).not.toHaveAttribute("data-reel-thumb");
  });
});

describe("ReadyReelPreview robustness", () => {
  it("keeps the hook placeholder (not a blank frame) while the video has not delivered anything", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<ReadyReelPreview src="https://x/v.mp4?token=a" controls={false} fallbackTitle="Хук" />);
      vi.advanceTimersByTime(9000);
      // метаданных нет (readyState 0): заглушка с хуком остаётся
      expect(container.querySelector("[data-reel-fallback]")?.textContent).toContain("Хук");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the placeholder again if the video fails after a retry", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<ReadyReelPreview src="https://x/v.mp4?token=a" controls={false} fallbackTitle="Хук" />);
      const video = container.querySelector("video")!;
      fireEvent.loadedData(video);
      expect(container.querySelector("[data-reel-fallback]")).toBeNull();
      fireEvent.error(video);
      vi.advanceTimersByTime(2000);
      fireEvent.error(video);
      expect(container.querySelector("[data-reel-fallback]")?.textContent).toContain("Хук");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reload the video when only the signature of the link changes", () => {
    const { container, rerender } = render(<ReadyReelPreview src="https://x/v.mp4?token=a" controls={false} />);
    const first = container.querySelector("video")!.getAttribute("src");
    rerender(<ReadyReelPreview src="https://x/v.mp4?token=b" controls={false} />);
    expect(container.querySelector("video")!.getAttribute("src")).toBe(first);
    rerender(<ReadyReelPreview src="https://x/other.mp4?token=b" controls={false} />);
    expect(container.querySelector("video")!.getAttribute("src")).toContain("other.mp4");
  });
});
