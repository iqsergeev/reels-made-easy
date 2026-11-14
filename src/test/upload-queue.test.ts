import { describe, expect, it } from "vitest";
import {
  formatUploadProgress,
  nextUploadsToStart,
  summarizeUploads,
  uploadPercent,
  videoContentType,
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
