import { describe, expect, it, vi } from "vitest";
import {
  formatUploadProgress,
  BACKING_UPLOAD_CONCURRENCY,
  nextUploadsToStart,
  partitionVideoFiles,
  summarizeUploads,
  uploadPercent,
  videoContentType,
  sourceContentType,
  isImageType,
  isReadableVideo,
  type UploadItem,
} from "../lib/upload-queue";

const MB = 1024 * 1024;

describe("videoContentType", () => {
  it("keeps a reported video type", () => {
    expect(videoContentType({ name: "IMG_0001.MOV", type: "video/quicktime" })).toBe(
      "video/quicktime",
    );
  });
  it("detects .MOV with an empty type", () => {
    expect(videoContentType({ name: "IMG_0001.MOV", type: "" })).toBe("video/quicktime");
    expect(videoContentType({ name: "clip.mp4", type: "application/octet-stream" })).toBe(
      "video/mp4",
    );
  });
  it("rejects non-video files", () => {
    expect(videoContentType({ name: "photo.jpg", type: "image/jpeg" })).toBeNull();
    expect(videoContentType({ name: "notes", type: "" })).toBeNull();
  });
});

describe("sourceContentType: photos and videos", () => {
  it("accepts videos as before", () => {
    expect(sourceContentType({ name: "IMG_0001.MOV", type: "" })).toBe("video/quicktime");
    expect(sourceContentType({ name: "clip.mp4", type: "video/mp4" })).toBe("video/mp4");
  });
  it("accepts JPG, PNG and WebP photos, also by extension", () => {
    expect(sourceContentType({ name: "a.jpg", type: "image/jpeg" })).toBe("image/jpeg");
    expect(sourceContentType({ name: "a.jpg", type: "image/jpg" })).toBe("image/jpeg");
    expect(sourceContentType({ name: "b.PNG", type: "" })).toBe("image/png");
    expect(sourceContentType({ name: "c.webp", type: "application/octet-stream" })).toBe("image/webp");
    expect(isImageType("image/webp")).toBe(true);
    expect(isImageType("video/mp4")).toBe(false);
  });
  it("rejects HEIC, GIF and other files (the worker's ffmpeg 5.1 can't read HEIC)", () => {
    expect(sourceContentType({ name: "IMG_1.HEIC", type: "image/heic" })).toBeNull();
    expect(sourceContentType({ name: "a.gif", type: "image/gif" })).toBeNull();
    expect(sourceContentType({ name: "notes.pdf", type: "application/pdf" })).toBeNull();
  });
});

describe("progress formatting", () => {
  it("formats percent and megabytes", () => {
    expect(formatUploadProgress(4.1 * MB, 9.8 * MB)).toBe("41% · 4.1 из 9.8 МБ");
    expect(formatUploadProgress(0, 9.8 * MB)).toBe("0% · 0.0 из 9.8 МБ");
  });
  it("clamps percent", () => {
    expect(uploadPercent(20, 10)).toBe(100);
    expect(uploadPercent(5, 0)).toBe(0);
  });
});

describe("upload queue", () => {
  const item = (id: string, status: UploadItem["status"], loaded = 0): UploadItem => ({
    id,
    status,
    size: 10 * MB,
    loaded,
  });

  it("starts at most two uploads at once", () => {
    const items = [item("a", "queued"), item("b", "queued"), item("c", "queued")];
    expect(nextUploadsToStart(items)).toEqual(["a", "b"]);
    expect(nextUploadsToStart([item("a", "uploading"), ...items.slice(1)])).toEqual(["b"]);
    expect(
      nextUploadsToStart([item("a", "uploading"), item("b", "uploading"), item("c", "queued")]),
    ).toEqual([]);
  });
  it("does not restart failed files and fills free slots", () => {
    const items = [
      item("a", "error"),
      item("b", "uploaded"),
      item("c", "queued"),
      item("d", "queued"),
    ];
    expect(nextUploadsToStart(items)).toEqual(["c", "d"]);
  });
  it("summarizes progress", () => {
    const summary = summarizeUploads([
      item("a", "uploaded"),
      item("b", "uploading", 5 * MB),
      item("c", "error", 2 * MB),
    ]);
    expect(summary).toMatchObject({ total: 3, uploaded: 1, failed: 1, pending: 1, percent: 56 });
    expect(summary.allUploaded).toBe(false);
    expect(summarizeUploads([item("a", "uploaded")]).allUploaded).toBe(true);
    expect(summarizeUploads([]).allUploaded).toBe(false);
  });
});

describe("backing uploads", () => {
  it("starts up to 3 подложки at once", () => {
    const item = (id: string): UploadItem => ({ id, status: "queued", size: 1, loaded: 0 });
    expect(nextUploadsToStart([item("a"), item("b"), item("c"), item("d")], BACKING_UPLOAD_CONCURRENCY)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("splits videos from other files", () => {
    const files = [
      new File(["a"], "one.mp4", { type: "video/mp4" }),
      new File(["b"], "pic.jpg", { type: "image/jpeg" }),
      new File(["c"], "clip.MOV", { type: "" }),
      new File(["d"], "doc.pdf", { type: "application/pdf" }),
    ];
    const { videos, rejected } = partitionVideoFiles(files);
    expect(videos.map((f) => f.name)).toEqual(["one.mp4", "clip.MOV"]);
    expect(rejected.map((f) => f.name)).toEqual(["pic.jpg", "doc.pdf"]);
  });
});


describe("isReadableVideo (битые файлы до загрузки)", () => {
  const withHead = (bytes: number[], size = 4096) => {
    const buf = new Uint8Array(size);
    buf.set(bytes);
    return new File([buf], "x.mp4", { type: "video/mp4" });
  };
  it("accepts MP4/MOV, WebM and AVI headers without asking the browser", async () => {
    const probe = vi.fn().mockResolvedValue(false);
    expect(await isReadableVideo(withHead([0, 0, 0, 0x18, ...Array.from("ftypqt  ", (c) => c.charCodeAt(0))]), probe)).toBe(true);
    expect(await isReadableVideo(withHead([0x1a, 0x45, 0xdf, 0xa3]), probe)).toBe(true);
    expect(await isReadableVideo(withHead(Array.from("RIFF\0\0\0\0AVI ", (c) => c.charCodeAt(0))), probe)).toBe(true);
    expect(probe).not.toHaveBeenCalled();
  });
  it("rejects tiny files and text renamed to .mp4", async () => {
    expect(await isReadableVideo(new File(["hello!"], "fake.mp4", { type: "video/mp4" }))).toBe(false);
    expect(await isReadableVideo(new File(["x".repeat(5000)], "fake.mp4", { type: "video/mp4" }))).toBe(false);
  });
  it("falls back to the browser probe for unknown headers", async () => {
    expect(await isReadableVideo(new File(["x".repeat(5000)], "odd.mp4"), () => Promise.resolve(true))).toBe(true);
  });
});
