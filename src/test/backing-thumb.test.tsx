import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { BackingThumb } from "@/components/cabinet/BackingThumb";
import { backingPosterPath, inspectPosterFrame } from "@/lib/reel-poster";

vi.mock("@/lib/backing-posters.functions", () => ({ saveBackingPoster: vi.fn(async () => ({ ok: true })) }));

vi.mock("@/lib/reel-poster", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/reel-poster")>(),
  inspectPosterFrame: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.mocked(inspectPosterFrame).mockReset();
});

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

  it("without a poster permits decoding on phones but never autoplays", () => {
    const { container } = render(<BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov?token=1" }} />);
    const video = container.querySelector("video")!;
    expect(video.getAttribute("preload")).toBe("auto");
    expect(video.hasAttribute("autoplay")).toBe(false);
    expect(video.getAttribute("src")).toBe("https://s/v.mov?token=1#t=0.1");
    expect(video.getAttribute("crossorigin")).toBe("anonymous");
  });

  it("local file is shown without saving and without CORS", () => {
    const { container } = render(<BackingThumb backing={{ url: "blob:local" }} save={false} />);
    expect(container.querySelector("video")!.getAttribute("crossorigin")).toBeNull();
  });

  it("broken signed poster falls through to a decoded still, without a click", () => {
    const jpeg = "data:image/jpeg;base64,fake-frame";
    vi.mocked(inspectPosterFrame).mockReturnValue({ kind: "ok", dataUrl: jpeg });
    const { container } = render(<BackingThumb backing={{
      path: `${U}/a.mov`,
      url: "https://s/v.mov?token=1",
      posterUrl: "https://s/expired.jpg",
    }} />);
    fireEvent.error(container.querySelector("img")!);
    const video = container.querySelector("video")!;
    expect(video).not.toBeNull();
    Object.defineProperty(video, "readyState", { value: 2 });
    video.currentTime = 0.1;
    // Safari can omit loadeddata under Data Saver; seeked alone must be sufficient.
    fireEvent.seeked(video);
    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("[data-backing-thumb=captured]")?.getAttribute("src")).toBe(jpeg);
  });

  it("only starts two missing posters at once, releases a slot once a still is ready", async () => {
    const jpeg = "data:image/jpeg;base64,fake-frame";
    vi.mocked(inspectPosterFrame).mockReturnValue({ kind: "ok", dataUrl: jpeg });
    const { container } = render(<>{["a", "b", "c"].map((id) =>
      <BackingThumb key={id} backing={{ url: `blob:${id}` }} save={false} />,
    )}</>);
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(container.querySelector("[data-backing-thumb=waiting]")).not.toBeNull();
    const first = container.querySelector("video")!;
    Object.defineProperty(first, "readyState", { value: 2 });
    first.currentTime = 0.1;
    fireEvent.seeked(first);
    await waitFor(() => expect(container.querySelector('video[src="blob:c#t=0.1"]')).not.toBeNull());
    expect(container.querySelectorAll("video")).toHaveLength(2);
  });

  it("unreadable video falls back to a ready reel frame, then to an icon - never an empty tile", () => {
    const withReel = render(
      <BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov", fallbackPosterUrl: "https://s/reel.jpg" }} />,
    );
    const video = withReel.container.querySelector("video")!;
    expect(video.getAttribute("poster")).toBe("https://s/reel.jpg");
    fireEvent.error(video);
    fireEvent.error(withReel.container.querySelector("video")!);
    expect(withReel.container.querySelector("[data-backing-thumb=fallback]")!.getAttribute("src")).toBe("https://s/reel.jpg");
    cleanup();
    const bare = render(<BackingThumb backing={{ path: `${U}/a.mov`, url: "https://s/v.mov" }} />);
    fireEvent.error(bare.container.querySelector("video")!);
    fireEvent.error(bare.container.querySelector("video")!);
    expect(bare.container.querySelector("[data-backing-thumb=none] svg")).not.toBeNull();
  });
});
