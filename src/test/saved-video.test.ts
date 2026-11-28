import { describe, expect, it, vi } from "vitest";
import {
  canDirectDownload,
  isInAppBrowser,
  isIosDevice,
  mediaPathKey,
  readableReelName,
  saveVideoFile,
  withDownloadName,
} from "@/lib/saved-video";

const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0";
const CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

describe("mediaPathKey", () => {
  it("drops the signature so a re-signed link keeps the same key", () => {
    expect(mediaPathKey("https://x.co/storage/v1/object/sign/b/u/reel-1.mp4?token=a")).toBe(
      "https://x.co/storage/v1/object/sign/b/u/reel-1.mp4",
    );
    expect(mediaPathKey("https://x.co/a.mp4?token=b#t=0.1")).toBe("https://x.co/a.mp4");
    expect(mediaPathKey("https://x.co/a.mp4")).toBe("https://x.co/a.mp4");
  });
});

describe("readableReelName", () => {
  it("makes a latin mp4 name from the hook", () => {
    expect(readableReelName("Красивый ремонт может отвлечь от важного")).toBe("reel-krasivyy-remont-mozhet-otvlech-ot-vazhno.mp4");
    expect(readableReelName("")).toBe("reel.mp4");
    expect(readableReelName(null, "reel-3")).toBe("reel-3.mp4");
    expect(readableReelName("!!!")).toBe("reel.mp4");
  });
});

describe("withDownloadName", () => {
  it("sets the download filename on the signed link and keeps the token", () => {
    const out = withDownloadName("https://x.co/o/sign/b/p.mp4?token=abc&download=", "reel-a.mp4");
    const u = new URL(out);
    expect(u.searchParams.get("token")).toBe("abc");
    expect(u.searchParams.get("download")).toBe("reel-a.mp4");
  });
});

describe("device rules", () => {
  it("knows iPhone, iPad as Mac, and in-app browsers", () => {
    expect(isIosDevice({ userAgent: SAFARI_IPHONE })).toBe(true);
    expect(isIosDevice({ userAgent: CHROME_MAC, maxTouchPoints: 5 })).toBe(true);
    expect(isIosDevice({ userAgent: CHROME_MAC, maxTouchPoints: 0 })).toBe(false);
    expect(isInAppBrowser({ userAgent: INSTAGRAM })).toBe(true);
    expect(isInAppBrowser({ userAgent: SAFARI_IPHONE })).toBe(false);
  });

  it("downloads directly on desktop and iPhone Safari, not in app browsers or the home-screen app", () => {
    expect(canDirectDownload({ userAgent: CHROME_MAC })).toBe(true);
    expect(canDirectDownload({ userAgent: SAFARI_IPHONE })).toBe(true);
    expect(canDirectDownload({ userAgent: INSTAGRAM })).toBe(false);
    expect(canDirectDownload({ userAgent: SAFARI_IPHONE, standalone: true })).toBe(false);
    expect(canDirectDownload({ userAgent: CHROME_MAC }, false)).toBe(false);
  });
});

describe("saveVideoFile", () => {
  it("clicks a download link at once on desktop", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const fetchFn = vi.fn();
    const res = await saveVideoFile(
      { url: "https://x.co/o/sign/b/p.mp4?token=t", name: "reel-a.mp4" },
      { nav: { userAgent: CHROME_MAC }, fetchFn: fetchFn as never },
    );
    expect(res).toBe("direct");
    expect(click).toHaveBeenCalledTimes(1);
    expect(fetchFn).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("shares the file where a direct download is not possible", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["x"], { type: "video/mp4" }) });
    const res = await saveVideoFile(
      { url: "https://x.co/o/sign/b/p.mp4?token=t", name: "reel-a.mp4" },
      { nav: { userAgent: INSTAGRAM, canShare: () => true, share }, fetchFn: fetchFn as never },
    );
    expect(res).toBe("shared");
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0]![0] as { files: File[] };
    expect(arg.files[0]!.name).toBe("reel-a.mp4");
    expect(arg.files[0]!.type).toBe("video/mp4");
  });

  it("treats a closed share sheet as cancel, and falls back to a link when share fails", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) });
    const abort = Object.assign(new Error("closed"), { name: "AbortError" });
    expect(
      await saveVideoFile(
        { url: "https://x.co/p.mp4?token=t", name: "a.mp4" },
        { nav: { userAgent: INSTAGRAM, share: vi.fn().mockRejectedValue(abort) }, fetchFn: fetchFn as never },
      ),
    ).toBe("cancelled");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    expect(
      await saveVideoFile(
        { url: "https://x.co/p.mp4?token=t", name: "a.mp4" },
        { nav: { userAgent: INSTAGRAM, share: vi.fn().mockRejectedValue(new Error("not allowed")) }, fetchFn: fetchFn as never },
      ),
    ).toBe("opened");
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });
});
