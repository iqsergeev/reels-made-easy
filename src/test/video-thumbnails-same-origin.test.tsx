import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { resolveBrowserStorageUrl, resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { ReadyReelPreview } from "@/components/cabinet/ReadyReelPreview";
import { BackingThumb } from "@/components/cabinet/BackingThumb";
import { SaveVideoLink } from "@/components/cabinet/SaveVideoLink";

afterEach(cleanup);

describe("resolveBrowserStorageUrl", () => {
  it("rewrites signed storage URLs to same-origin on xreels.one and www.xreels.one", () => {
    const signed = "https://api.example.test/storage/v1/object/sign/reel-posters/u/1.jpg?token=abc#t=0.1";
    expect(resolveBrowserStorageUrl(signed, { hostname: "xreels.one", origin: "https://xreels.one" })).toBe(
      "https://xreels.one/storage/v1/object/sign/reel-posters/u/1.jpg?token=abc#t=0.1",
    );
    expect(resolveBrowserStorageUrl(signed, { hostname: "www.xreels.one", origin: "https://www.xreels.one" })).toBe(
      "https://www.xreels.one/storage/v1/object/sign/reel-posters/u/1.jpg?token=abc#t=0.1",
    );
  });

  it("leaves other hosts, non-storage paths, data/blob URLs, and relative URLs untouched", () => {
    const signed = "https://api.example.test/storage/v1/object/sign/reel-posters/u/1.jpg?token=abc";
    expect(resolveBrowserStorageUrl(signed, { hostname: "localhost", origin: "http://localhost:3000" })).toBe(signed);
    expect(resolveBrowserStorageUrl("https://cdn.example.test/video.mp4", { hostname: "xreels.one", origin: "https://xreels.one" })).toBe(
      "https://cdn.example.test/video.mp4",
    );
    expect(resolveBrowserStorageUrl("data:image/jpeg;base64,abc", { hostname: "xreels.one", origin: "https://xreels.one" })).toBe(
      "data:image/jpeg;base64,abc",
    );
    expect(resolveBrowserStorageUrl("blob:https://xreels.one/123", { hostname: "xreels.one", origin: "https://xreels.one" })).toBe(
      "blob:https://xreels.one/123",
    );
    expect(resolveBrowserStorageUrl("/templates/video/01.jpg", { hostname: "xreels.one", origin: "https://xreels.one" })).toBe(
      "/templates/video/01.jpg",
    );
    expect(resolveBrowserStorageUrl(undefined, { hostname: "xreels.one", origin: "https://xreels.one" })).toBe("");
  });
});

describe("resolveBrowserVideoUrl", () => {
  it("routes signed mp4 URLs on xreels.one through /media-stream/.../stream to preserve Range 206", () => {
    const signed = "https://api.example.test/storage/v1/object/sign/generated-content/u/v.mp4?token=abc#t=0.1";
    expect(resolveBrowserVideoUrl(signed, { hostname: "xreels.one", origin: "https://xreels.one" })).toBe(
      "https://xreels.one/media-stream/generated-content/u/v.mp4/stream?token=abc#t=0.1",
    );
    expect(
      resolveBrowserVideoUrl(
        "https://xreels.one/storage/v1/object/sign/generated-content/u/v.mp4?token=abc",
        { hostname: "xreels.one", origin: "https://xreels.one" },
      ),
    ).toBe("https://xreels.one/media-stream/generated-content/u/v.mp4/stream?token=abc");
  });

  it("leaves downloads, images, and non-xreels hosts untouched", () => {
    expect(
      resolveBrowserVideoUrl(
        "https://api.example.test/storage/v1/object/sign/generated-content/u/v.mp4?token=abc&download=reel.mp4",
        { hostname: "xreels.one", origin: "https://xreels.one" },
      ),
    ).toBe("https://xreels.one/storage/v1/object/sign/generated-content/u/v.mp4?token=abc&download=reel.mp4");
    expect(
      resolveBrowserVideoUrl(
        "https://api.example.test/storage/v1/object/sign/reel-posters/u/p.jpg?token=abc",
        { hostname: "xreels.one", origin: "https://xreels.one" },
      ),
    ).toBe("https://xreels.one/storage/v1/object/sign/reel-posters/u/p.jpg?token=abc");
    expect(
      resolveBrowserVideoUrl(
        "https://api.example.test/storage/v1/object/sign/generated-content/u/v.mp4?token=abc",
        { hostname: "localhost", origin: "http://localhost:3000" },
      ),
    ).toBe("https://api.example.test/storage/v1/object/sign/generated-content/u/v.mp4?token=abc");
  });
});

describe("same-origin thumbnails and no black video bleed-through", () => {
  it("keeps <video> hidden with opacity-0 while poster image is shown/loading", () => {
    const { container } = render(
      <ReadyReelPreview
        src="https://api.example.test/storage/v1/object/sign/reel-ready-videos/u/r.mp4?token=1"
        poster="https://api.example.test/storage/v1/object/sign/reel-posters/u/p.jpg?token=2"
        controls={false}
      />,
    );
    const video = container.querySelector("video")!;
    expect(video.className).toContain("opacity-0");
    expect(container.querySelector("img[data-reel-poster]")).not.toBeNull();
  });

  it("rewrites storage URLs in ReadyReelPreview, BackingThumb, and SaveVideoLink on xreels.one", () => {
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, hostname: "xreels.one", origin: "https://xreels.one" },
    });
    try {
      const r1 = render(
        <ReadyReelPreview
          src="https://api.example.test/storage/v1/object/sign/reel-ready-videos/u/r.mp4?token=1"
          poster="https://api.example.test/storage/v1/object/sign/reel-posters/u/p.jpg?token=2"
          controls={false}
        />,
      );
      expect(r1.container.querySelector("img[data-reel-poster]")?.getAttribute("src")).toBe(
        "https://xreels.one/storage/v1/object/sign/reel-posters/u/p.jpg?token=2",
      );
      expect(r1.container.querySelector("video")?.getAttribute("src")).toBe(
        "https://xreels.one/media-stream/reel-ready-videos/u/r.mp4/stream?token=1",
      );
      cleanup();

      const r2 = render(
        <BackingThumb
          backing={{
            url: "https://api.example.test/storage/v1/object/sign/reel-source-videos/u/b.mp4?token=3",
            posterUrl: "https://api.example.test/storage/v1/object/sign/reel-posters/u/b.jpg?token=4",
          }}
        />,
      );
      expect(r2.container.querySelector("img")?.getAttribute("src")).toBe(
        "https://xreels.one/storage/v1/object/sign/reel-posters/u/b.jpg?token=4",
      );
      cleanup();

      const r3 = render(
        <SaveVideoLink
          url="https://api.example.test/storage/v1/object/sign/reel-ready-videos/u/r.mp4?token=5"
          name="reel.mp4"
        >
          Сохранить
        </SaveVideoLink>,
      );
      expect(r3.container.querySelector("a")?.getAttribute("href")).toContain(
        "https://xreels.one/storage/v1/object/sign/reel-ready-videos/u/r.mp4",
      );
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });
});
