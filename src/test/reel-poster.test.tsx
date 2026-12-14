import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { POSTER_MAX_BYTES, nextPosterPath, parsePosterDataUrl, pixelsLookBlack, posterPath, posterSize } from "@/lib/reel-poster";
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
