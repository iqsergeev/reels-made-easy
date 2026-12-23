import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  isYappingRecordingPath, looksLikeYappingRecording, validYappingRecordingSize, yappingPosterPath,
  yappingPosterPathFromParams, yappingRecordingMime, yappingRecordingPath, YAPPING_RECORDING_MAX_BYTES,
  normalizeYappingAspect,
  yappingVideoConstraints,
} from "@/lib/yapping-recording";
import { beginYappingRecording, finalizeYappingRecording, signYappingPosters, signYappingRecordings, type YappingRecordingDeps } from "@/lib/yapping-recording.server";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
const path = owner + "/" + id + ".mp4";
const request = { id, mime: "video/mp4" as const, size: 1800 };
const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 53, 0, 0, 0, 0, 105, 115, 111, 53, 109, 112, 52, 49]);
const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0, 0, 0, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, 0x00]);
function setup() {
  const ticket = { userId: owner, mime: "video/mp4", byteSize: 1800, finalized: false, createdAt: new Date().toISOString() };
  const deps = {
    allowed: vi.fn<YappingRecordingDeps["allowed"]>(async () => true),
    reserve: vi.fn<YappingRecordingDeps["reserve"]>(async () => "upload"),
    signedUpload: vi.fn<YappingRecordingDeps["signedUpload"]>(async () => "mock-scoped-upload"),
    load: vi.fn<YappingRecordingDeps["load"]>(async () => ticket),
    objectInfo: vi.fn<YappingRecordingDeps["objectInfo"]>(async () => ({ size: 1800, mime: "video/mp4" })),
    readHeader: vi.fn<YappingRecordingDeps["readHeader"]>(async () => mp4),
    commit: vi.fn<YappingRecordingDeps["commit"]>(async () => "ready"),
  } satisfies YappingRecordingDeps;
  return { deps, ticket };
}

describe("recorded video boundaries", () => {
  it("supports Safari and Chromium recording formats and no audio/HTML/MOV", () => {
    expect(yappingRecordingMime('video/mp4;codecs=avc1,mp4a')).toBe("video/mp4");
    expect(yappingRecordingMime('VIDEO/WEBM; codecs="vp8,opus"')).toBe("video/webm");
    for (const mime of ["video/quicktime", "audio/webm", "text/html", ""]) expect(yappingRecordingMime(mime)).toBeNull();
    expect(validYappingRecordingSize(16)).toBe(true);
    expect(validYappingRecordingSize(YAPPING_RECORDING_MAX_BYTES)).toBe(true);
    for (const size of [NaN, Infinity, -1, 15, 16.5, YAPPING_RECORDING_MAX_BYTES + 1]) expect(validYappingRecordingSize(size)).toBe(false);
  });
  it("does not accept a renamed image, WebM declared as MP4, or non-WebM EBML", () => {
    expect(looksLikeYappingRecording(mp4, "video/mp4")).toBe(true);
    expect(looksLikeYappingRecording(webm, "video/webm")).toBe(true);
    expect(looksLikeYappingRecording(webm, "video/mp4")).toBe(false);
    expect(looksLikeYappingRecording(new Uint8Array(40), "video/mp4")).toBe(false);
    const bad = webm.slice();
    bad[14] = 0xff;
    expect(looksLikeYappingRecording(bad, "video/webm")).toBe(false);
  });
  it("builds a canonical owner path; there is no caller-provided path", () => {
    expect(yappingRecordingPath(owner, id, "video/mp4")).toBe(path);
    for (const invalid of ["../" + owner, "/" + owner, "not-an-id"]) {
      expect(yappingRecordingPath(invalid, id, "video/mp4")).toBeNull();
      expect(yappingRecordingPath(owner, invalid, "video/mp4")).toBeNull();
    }
    expect(isYappingRecordingPath(path, owner, id)).toBe(true);
    expect(isYappingRecordingPath(path, other, id)).toBe(false);
    expect(isYappingRecordingPath(path + "?token=oops", owner, id)).toBe(false);
    expect(looksLikeYappingRecording(mp4.slice(0, 10), "video/mp4")).toBe(false);
  });
});

describe("reservation and finalization", () => {
  it("never allocates a slot or token for disabled or ineligible access", async () => {
    const { deps } = setup();
    deps.allowed.mockResolvedValue(false);
    expect(await beginYappingRecording(owner, request, deps)).toEqual({ ok: false, error: "locked" });
    expect(await finalizeYappingRecording(owner, id, deps)).toEqual({ ok: false, error: "locked" });
    expect(deps.reserve).not.toHaveBeenCalled();
    expect(deps.load).not.toHaveBeenCalled();
    expect(deps.signedUpload).not.toHaveBeenCalled();
  });
  it("returns only the owner-bound path plus scoped upload token for reserved slots", async () => {
    const { deps } = setup();
    expect(await beginYappingRecording(owner, request, deps)).toEqual({ ok: true, state: "upload", path, token: "mock-scoped-upload" });
    expect(deps.reserve).toHaveBeenCalledExactlyOnceWith(owner, request);
    expect(deps.signedUpload).toHaveBeenCalledExactlyOnceWith(path);
  });
  it("does not allocate storage for over-cap or expired reservations", async () => {
    const { deps } = setup();
    deps.reserve.mockResolvedValueOnce("limit").mockResolvedValueOnce("expired");
    await expect(beginYappingRecording(owner, request, deps)).resolves.toEqual({ ok: false, error: "limit" });
    await expect(beginYappingRecording(owner, request, deps)).resolves.toEqual({ ok: false, error: "expired" });
    expect(deps.signedUpload).not.toHaveBeenCalled();
  });
  it("does not read or commit another person's uploaded file", async () => {
    const { deps } = setup();
    expect(await finalizeYappingRecording(other, id, deps)).toEqual({ ok: false, error: "invalid" });
    expect(deps.load).toHaveBeenCalledExactlyOnceWith(other, id);
    expect(deps.objectInfo).not.toHaveBeenCalled();
    expect(deps.commit).not.toHaveBeenCalled();
  });
  it("rejects unuploaded, substituted and corrupted data before touching the library", async () => {
    const { deps } = setup();
    deps.objectInfo.mockResolvedValueOnce(null);
    await expect(finalizeYappingRecording(owner, id, deps)).resolves.toEqual({ ok: false, error: "not_uploaded" });
    deps.objectInfo.mockResolvedValueOnce({ size: 120, mime: "video/mp4" });
    await expect(finalizeYappingRecording(owner, id, deps)).resolves.toEqual({ ok: false, error: "invalid" });
    deps.objectInfo.mockResolvedValueOnce({ size: 1800, mime: "video/webm" });
    await expect(finalizeYappingRecording(owner, id, deps)).resolves.toEqual({ ok: false, error: "invalid" });
    deps.readHeader.mockResolvedValueOnce(webm);
    await expect(finalizeYappingRecording(owner, id, deps)).resolves.toEqual({ ok: false, error: "invalid" });
    expect(deps.commit).not.toHaveBeenCalled();
  });
  it("lets a lost success response retry with the same id and no new token or commit", async () => {
    const { deps, ticket } = setup();
    expect(await finalizeYappingRecording(owner, id, deps)).toEqual({ ok: true, id, state: "ready" });
    deps.load.mockResolvedValue({ ...ticket, finalized: true });
    deps.reserve.mockResolvedValue("ready");
    expect(await finalizeYappingRecording(owner, id, deps)).toEqual({ ok: true, id, state: "ready" });
    expect(await beginYappingRecording(owner, request, deps)).toEqual({ ok: true, id, state: "ready" });
    expect(deps.commit).toHaveBeenCalledExactlyOnceWith(owner, id);
    expect(deps.objectInfo).toHaveBeenCalledExactlyOnceWith(path);
    expect(deps.signedUpload).not.toHaveBeenCalled();
  });
  it("expires abandoned recordings before looking in storage", async () => {
    const { deps, ticket } = setup();
    deps.load.mockResolvedValue({ ...ticket, createdAt: "2020-01-01T00:00:00Z" });
    expect(await finalizeYappingRecording(owner, id, deps)).toEqual({ ok: false, error: "expired" });
    expect(deps.objectInfo).not.toHaveBeenCalled();
  });
  it("signs only exact ready recording paths belonging to this account", async () => {
    const foreign = other + "/" + id + ".webm";
    const sign = vi.fn(async () => [{ path, signedUrl: "owner-link" }, { path: foreign, signedUrl: "wrong" }]);
    const urls = await signYappingRecordings(owner, [
      { id, user_id: owner, file_path: path },
      { id, user_id: owner, file_path: foreign },
      { id, user_id: other, file_path: path },
      { id, file_path: path + "?token=abc" },
      { id, user_id: owner, file_path: owner + "/../" + id + ".mp4" },
    ], sign);
    expect(sign).toHaveBeenCalledExactlyOnceWith([path]);
    expect([...urls]).toEqual([[path, "owner-link"]]);
  });

  it("keeps camera access private and provider-free", () => {
    const sql = readFileSync("drizzle/migrations/0099_yapping_recordings.sql", "utf8");
    const library = readFileSync("src/lib/content.functions.ts", "utf8");
    expect(sql).toContain("'yapping-recordings', false, 41943040");
    expect(sql).toContain("FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("'yapping-recording', '', 'ready', recording_path, NULL");
    expect(library.indexOf("const recordings = rows.filter")).toBeGreaterThan(library.indexOf("urls = await gen.signGenerated"));
    expect(library).toContain("signYappingRecordings(context.userId, recordings)");
    expect(library).toContain("signYappingPosters(context.userId, recordings)");
  });
  it("accepts only the owner poster path stored on the recording", () => {
    expect(yappingPosterPath(owner, id)).toBe(owner + "/" + id + ".jpg");
    expect(yappingPosterPathFromParams({ poster_path: owner + "/" + id + ".jpg" }, owner, id)).toBe(owner + "/" + id + ".jpg");
    expect(yappingPosterPathFromParams({ poster_path: other + "/" + id + ".jpg" }, owner, id)).toBeNull();
    expect(yappingPosterPathFromParams({}, owner, id)).toBeNull();
  });
  it("signs only posters that belong to this account", async () => {
    const poster = owner + "/" + id + ".jpg";
    const sign = vi.fn(async () => [{ path: poster, signedUrl: "poster-link" }, { path: other + "/" + id + ".jpg", signedUrl: "wrong" }]);
    const urls = await signYappingPosters(owner, [
      { id, user_id: owner, params: { poster_path: poster } },
      { id, user_id: other, params: { poster_path: poster } },
      { id, user_id: owner, params: { poster_path: other + "/" + id + ".jpg" } },
    ], sign);
    expect(sign).toHaveBeenCalledExactlyOnceWith([poster]);
    expect([...urls]).toEqual([[id, "poster-link"]]);
  });
  it("builds ideal camera constraints for 9:16 and 16:9 and persists aspect on finalize", async () => {
    expect(normalizeYappingAspect("16:9")).toBe("16:9");
    expect(normalizeYappingAspect("9:16")).toBe("9:16");
    expect(normalizeYappingAspect("unexpected")).toBe("9:16");
    const c9 = yappingVideoConstraints("9:16");
    expect(c9).toMatchObject({
      facingMode: { ideal: "user" },
      width: { ideal: 720 },
      height: { ideal: 1280 },
    });
    expect(c9.aspectRatio).toBeUndefined();
    const c16 = yappingVideoConstraints("16:9");
    expect(c16).toMatchObject({
      facingMode: { ideal: "user" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    });
    expect(c16.aspectRatio).toBeUndefined();
    const setAspect = vi.fn(async () => undefined);
    const deps: YappingRecordingDeps = {
      allowed: vi.fn(async () => true),
      reserve: vi.fn(async () => "upload"),
      signedUpload: vi.fn(async () => "tok"),
      load: vi.fn(async () => ({ userId: owner, mime: "video/mp4", byteSize: 32, finalized: false, createdAt: new Date().toISOString() })),
      objectInfo: vi.fn(async () => ({ size: 32, mime: "video/mp4" })),
      readHeader: vi.fn(async () => new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0, 0, 0, 0, 0])),
      commit: vi.fn(async () => "ready"),
      setAspect,
    };
    await expect(finalizeYappingRecording(owner, id, deps, "16:9")).resolves.toEqual({ ok: true, id, state: "ready" });
    expect(setAspect).toHaveBeenCalledExactlyOnceWith(owner, id, "16:9");
  });
});

describe("yapping center-crop & stitch aspect", () => {
  it("computes 9:16 center-crop for landscape desktop webcam 1280x720", async () => {
    const { computeYappingCenterCrop } = await import("@/lib/yapping-recording");
    const crop = computeYappingCenterCrop(1280, 720, "9:16");
    expect(crop.needsCrop).toBe(true);
    expect(crop.targetWidth).toBe(720);
    expect(crop.targetHeight).toBe(1280);
    expect(crop.sh).toBe(720);
    expect(crop.sw).toBe(405);
    expect(crop.sx).toBe(438);
    expect(crop.sy).toBe(0);
  });

  it("skips crop when native stream already matches 9:16", async () => {
    const { computeYappingCenterCrop } = await import("@/lib/yapping-recording");
    const crop = computeYappingCenterCrop(1080, 1920, "9:16");
    expect(crop.needsCrop).toBe(false);
    expect(crop.targetWidth).toBe(720);
    expect(crop.targetHeight).toBe(1280);
  });

  it("computes 16:9 center-crop for portrait phone stream 720x1280", async () => {
    const { computeYappingCenterCrop } = await import("@/lib/yapping-recording");
    const crop = computeYappingCenterCrop(720, 1280, "16:9");
    expect(crop.needsCrop).toBe(true);
    expect(crop.targetWidth).toBe(1280);
    expect(crop.targetHeight).toBe(720);
    expect(crop.sw).toBe(720);
    expect(crop.sh).toBe(405);
    expect(crop.sx).toBe(0);
    expect(crop.sy).toBe(438);
  });

  it("resolves stitch target size from saved aspect and uses center-crop filter without black bars", async () => {
    const { buildStitchVideoFilter, resolveStitchTargetSize } = await import("@/lib/video-stitch.server");
    expect(resolveStitchTargetSize("9:16", { width: 1280, height: 720 })).toEqual({
      width: 1080,
      height: 1920,
      aspect: "9:16",
    });
    expect(resolveStitchTargetSize("16:9", { width: 720, height: 1280 })).toEqual({
      width: 1920,
      height: 1080,
      aspect: "16:9",
    });
    const filter = buildStitchVideoFilter(0, 1080, 1920);
    expect(filter).toContain("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920");
    expect(filter).not.toContain("pad=");
  });
});
