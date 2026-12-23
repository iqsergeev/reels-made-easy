import { beforeEach, describe, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({
  begin: vi.fn(), finish: vi.fn(), upload: vi.fn(), from: vi.fn(), clear: vi.fn(), poster: vi.fn(), capture: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: stubs.from } } }));
vi.mock("@/lib/generated-cache", () => ({ clearGeneratedCache: stubs.clear }));
vi.mock("@/lib/video-preview", () => ({ captureVideoPoster: stubs.capture }));
vi.mock("@/lib/yapping-recording.functions", () => ({
  beginYappingRecordingUpload: stubs.begin, finishYappingRecordingUpload: stubs.finish, saveYappingRecordingPoster: stubs.poster,
}));

import { saveYappingRecording } from "@/lib/yapping-recording-client";
import { clearYappingPreviewCache, readYappingPreview } from "@/lib/yapping-preview-cache";
const file = () => new Blob([new Uint8Array(100)], { type: "video/webm;codecs=vp8" });

beforeEach(() => {
  vi.resetAllMocks();
  stubs.begin.mockResolvedValue({ ok: true, state: "upload", path: "test.webm", token: "mock" });
  stubs.finish.mockImplementation(async ({ data: { id } }) => ({ ok: true, id, state: "ready" }));
  stubs.upload.mockResolvedValue({ error: null });
  stubs.from.mockReturnValue({ uploadToSignedUrl: stubs.upload });
  stubs.capture.mockResolvedValue(null);
  stubs.poster.mockResolvedValue({ ok: true });
  clearYappingPreviewCache();
});

describe("save to My Content", () => {
  it("calls the private upload, normalizes MIME, and resolves only after a ready row", async () => {
    await expect(saveYappingRecording(file())).resolves.toEqual({ id: expect.any(String) });
    expect(stubs.from).toHaveBeenCalledWith("yapping-recordings");
    expect(stubs.upload.mock.calls[0]?.[2].type).toBe("video/webm");
    expect(stubs.upload.mock.calls[0]?.[3]).toEqual({ contentType: "video/webm", upsert: false });
    expect(stubs.finish).toHaveBeenCalledOnce();
    expect(stubs.clear).toHaveBeenCalledOnce();
  });
  it("coalesces simultaneous clicks and keeps the same id across a retry", async () => {
    const blob = file();
    stubs.upload.mockResolvedValueOnce({ error: {} });
    stubs.finish.mockResolvedValueOnce({ ok: false, error: "not_uploaded" });
    const first = saveYappingRecording(blob);
    expect(saveYappingRecording(blob)).toBe(first);
    await expect(first).rejects.toThrow("upload");
    await expect(saveYappingRecording(blob)).resolves.toEqual({ id: expect.any(String) });
    expect(stubs.begin).toHaveBeenCalledTimes(2);
    expect(stubs.begin.mock.calls[0]?.[0].data.id).toBe(stubs.begin.mock.calls[1]?.[0].data.id);
  });
  it("successful storage plus a lost response still finalizes the original upload", async () => {
    stubs.upload.mockRejectedValueOnce(new Error("network"));
    await expect(saveYappingRecording(file())).resolves.toEqual({ id: expect.any(String) });
    expect(stubs.finish).toHaveBeenCalledOnce();
  });
  it("keeps a local poster so My Content can show the take without downloading the recording", async () => {
    const jpeg = "data:image/jpeg;base64," + "A".repeat(120);
    stubs.capture.mockResolvedValue(jpeg);
    const saved = await saveYappingRecording(file());
    expect(stubs.capture).toHaveBeenCalledOnce();
    expect(stubs.poster).toHaveBeenCalledExactlyOnceWith({ data: { id: saved.id, dataUrl: jpeg } });
    expect(readYappingPreview(saved.id)?.poster).toBe(jpeg);
    expect(readYappingPreview(saved.id)?.videoUrl).toMatch(/^blob:/);
  });
  it("forwards selected 16:9 aspect ratio when finalizing the upload", async () => {
    await expect(saveYappingRecording(file(), { aspect: "16:9" })).resolves.toEqual({ id: expect.any(String) });
    expect(stubs.finish).toHaveBeenCalledWith({
      data: { id: expect.any(String), aspect: "16:9" },
    });
  });
});
