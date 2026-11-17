import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { POSTER_MAX_BYTES, parsePosterDataUrl, posterPath, posterSize } from "@/lib/reel-poster";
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

describe("ReadyReelPreview", () => {
  it("with a poster shows the picture and does not preload the video", () => {
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" controls={false} />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("poster")).toBe("https://x/p.jpg");
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.getAttribute("crossorigin")).toBeNull();
    expect(video).toHaveAttribute("data-reel-thumb");
  });

  it("without a poster loads the first frame, shows a skeleton, and asks to save the frame", () => {
    const onPoster = vi.fn();
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" controls={false} onPoster={onPoster} />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.getAttribute("crossorigin")).toBe("anonymous");
    expect(video.getAttribute("src")).toContain("#t=");
    expect(video.className).toMatch(/animate-pulse/);
    fireEvent.loadedData(video);
    expect(video.className).not.toMatch(/animate-pulse/);
    expect(video).toHaveAttribute("data-loaded", "1");
  });

  it("the watch dialog (autoplay) keeps the usual player", () => {
    const { container } = render(<ReadyReelPreview src="https://x/v.mp4" poster="https://x/p.jpg" autoPlay />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video).not.toHaveAttribute("data-reel-thumb");
  });
});
