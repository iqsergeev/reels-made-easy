import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { BackingThumb } from "@/components/cabinet/BackingThumb";
import { backingPosterPath } from "@/lib/reel-poster";

vi.mock("@/lib/backing-posters.functions", () => ({ saveBackingPoster: vi.fn(async () => ({ ok: true })) }));

afterEach(cleanup);

const U = "bf3afc63-afc2-436d-8a5d-2e20f56694ba";
const B = "11111111-2222-3333-4444-555555555555";

describe("backing posters (0030)", () => {
  it("poster path stays in the user's folder", () => {
    expect(backingPosterPath(U, B)).toBe(`${U}/backings/${B}.jpg`);
    expect(backingPosterPath("x", B)).toBeNull();
    expect(backingPosterPath(U, "../evil")).toBeNull();
  });

  it("with a poster shows only the picture, no video download", () => {
    const { container } = render(
      <BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov?token=1", posterUrl: "https://s/p.jpg" }} />,
    );
    expect(container.querySelector("video")).toBeNull();
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("https://s/p.jpg");
    expect(img.className).toContain("animate-pulse");
    fireEvent.load(img);
    expect(img.className).not.toContain("animate-pulse");
  });

  it("without a poster reads the first frame from the video (metadata only, CORS for capture)", () => {
    const { container } = render(<BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov?token=1" }} />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.getAttribute("src")).toBe("https://s/v.mov?token=1#t=0.001");
    expect(video.getAttribute("crossorigin")).toBe("anonymous");
  });

  it("local file is shown without saving and without CORS", () => {
    const { container } = render(<BackingThumb backing={{ url: "blob:local" }} save={false} />);
    expect(container.querySelector("video")!.getAttribute("crossorigin")).toBeNull();
  });

  it("unreadable video falls back to a ready reel frame, then to an icon - never an empty tile", () => {
    const withReel = render(
      <BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov", fallbackPosterUrl: "https://s/reel.jpg" }} />,
    );
    const video = withReel.container.querySelector("video")!;
    expect(video.getAttribute("poster")).toBe("https://s/reel.jpg");
    fireEvent.error(video);
    expect(withReel.container.querySelector("[data-backing-thumb=fallback]")!.getAttribute("src")).toBe("https://s/reel.jpg");
    cleanup();
    const bare = render(<BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov" }} />);
    fireEvent.error(bare.container.querySelector("video")!);
    expect(bare.container.querySelector("[data-backing-thumb=none] svg")).not.toBeNull();
  });
});
