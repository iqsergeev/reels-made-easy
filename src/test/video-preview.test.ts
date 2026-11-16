import { describe, expect, it } from "vitest";
import { VIDEO_PREVIEW_TIME, captureVideoPoster, videoPreviewSrc } from "@/lib/video-preview";

describe("videoPreviewSrc", () => {
  it("appends a first-frame media fragment to a plain URL", () => {
    expect(videoPreviewSrc("https://cdn.example/reel.mp4")).toBe(
      `https://cdn.example/reel.mp4#t=${VIDEO_PREVIEW_TIME}`,
    );
  });

  it("keeps query parameters and appends the fragment after them", () => {
    const url = "https://cdn.example/object/sign/reel.mp4?token=placeholder";
    expect(videoPreviewSrc(url)).toBe(`${url}#t=${VIDEO_PREVIEW_TIME}`);
  });

  it("does not replace an existing fragment", () => {
    const url = "https://cdn.example/reel.mp4#t=2";
    expect(videoPreviewSrc(url)).toBe(url);
  });

  it("returns an empty string unchanged", () => {
    expect(videoPreviewSrc("")).toBe("");
  });
});

describe("captureVideoPoster", () => {
  it("returns null quickly when the file is not a playable video", async () => {
    const poster = await captureVideoPoster(new File(["nope"], "note.txt", { type: "text/plain" }), 80);
    expect(poster).toBeNull();
  });
});

