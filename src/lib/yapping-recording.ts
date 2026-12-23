export const YAPPING_RECORDING_MAX_BYTES = 40 * 1024 * 1024;
export const YAPPING_RECORDING_BUCKET = "yapping-recordings";
export const YAPPING_RECORDING_MODEL = "yapping-recording";
export const YAPPING_RECORDING_MIMES = ["video/mp4", "video/webm"] as const;
export type YappingRecordingMime = (typeof YAPPING_RECORDING_MIMES)[number];
export const YAPPING_ASPECT_RATIOS = ["9:16", "16:9"] as const;
export type YappingAspectRatio = (typeof YAPPING_ASPECT_RATIOS)[number];
export const DEFAULT_YAPPING_ASPECT: YappingAspectRatio = "9:16";

export function normalizeYappingAspect(value: unknown): YappingAspectRatio {
  return value === "16:9" ? "16:9" : "9:16";
}

export function yappingVideoConstraints(aspect: YappingAspectRatio): MediaTrackConstraints {
  // Do not force aspectRatio or 1080p: mobile cameras apply digital crop/zoom when forced.
  if (aspect === "16:9") {
    return {
      facingMode: { ideal: "user" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 30 },
    };
  }
  return {
    facingMode: { ideal: "user" },
    width: { ideal: 720 },
    height: { ideal: 1280 },
    frameRate: { ideal: 30, max: 30 },
  };
}

export type YappingCropRect = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  targetWidth: number;
  targetHeight: number;
  needsCrop: boolean;
};

export function yappingTargetDimensions(aspect: YappingAspectRatio): { width: number; height: number } {
  return aspect === "16:9" ? { width: 1280, height: 720 } : { width: 720, height: 1280 };
}

/**
 * Рассчитывает center-crop для записи с камеры в выбранный формат (9:16 или 16:9).
 * На десктопных веб-камерах поток обычно горизонтальный (16:9 / 4:3) даже при запросе 9:16.
 */
export function computeYappingCenterCrop(
  srcWidth: number,
  srcHeight: number,
  aspect: YappingAspectRatio,
): YappingCropRect {
  const { width: targetWidth, height: targetHeight } = yappingTargetDimensions(aspect);
  if (!Number.isFinite(srcWidth) || !Number.isFinite(srcHeight) || srcWidth <= 0 || srcHeight <= 0) {
    return { sx: 0, sy: 0, sw: 0, sh: 0, targetWidth, targetHeight, needsCrop: false };
  }
  const srcRatio = srcWidth / srcHeight;
  const targetRatio = targetWidth / targetHeight;
  const needsCrop = Math.abs(srcRatio - targetRatio) / targetRatio > 0.05;
  if (srcRatio > targetRatio) {
    const sh = srcHeight;
    const sw = Math.max(1, Math.min(srcWidth, Math.round(srcHeight * targetRatio)));
    const sx = Math.max(0, Math.round((srcWidth - sw) / 2));
    return { sx, sy: 0, sw, sh, targetWidth, targetHeight, needsCrop };
  }
  const sw = srcWidth;
  const sh = Math.max(1, Math.min(srcHeight, Math.round(srcWidth / targetRatio)));
  const sy = Math.max(0, Math.round((srcHeight - sh) / 2));
  return { sx: 0, sy, sw, sh, targetWidth, targetHeight, needsCrop };
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function yappingRecordingMime(value: string): YappingRecordingMime | null {
  const mime = value.split(";", 1)[0]?.trim().toLowerCase();
  return mime === "video/mp4" || mime === "video/webm" ? mime : null;
}

export function yappingRecordingPath(ownerId: string, recordingId: string, mime: YappingRecordingMime): string | null {
  if (!UUID.test(ownerId) || !UUID.test(recordingId)) return null;
  return ownerId.toLowerCase() + "/" + recordingId.toLowerCase() + (mime === "video/mp4" ? ".mp4" : ".webm");
}

export function validYappingRecordingSize(size: number): boolean {
  return Number.isSafeInteger(size) && size >= 16 && size <= YAPPING_RECORDING_MAX_BYTES;
}

export function isYappingRecordingPath(path: string, userId: string, recordingId: string): boolean {
  return YAPPING_RECORDING_MIMES.some((mime) => yappingRecordingPath(userId, recordingId, mime) === path);
}

/** JPEG первого кадра в бакете reel-posters: карточка «Мой контент» не качает весь файл записи. */
export function yappingPosterPath(userId: string, recordingId: string): string | null {
  if (!UUID.test(userId) || !UUID.test(recordingId)) return null;
  return userId.toLowerCase() + "/" + recordingId.toLowerCase() + ".jpg";
}

export function yappingPosterPathFromParams(params: unknown, userId: string, recordingId: string): string | null {
  const expected = yappingPosterPath(userId, recordingId);
  if (!expected || !params || typeof params !== "object" || Array.isArray(params)) return null;
  const value = (params as { poster_path?: unknown }).poster_path;
  return value === expected ? expected : null;
}

function ascii(bytes: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...bytes.subarray(from, to));
}

/** Basic container sanity checks; metadata alone is set by the uploader. The server does not decode video. */
export function looksLikeYappingRecording(bytes: Uint8Array, mime: YappingRecordingMime): boolean {
  if (bytes.length < 16) return false;
  if (mime === "video/mp4") {
    const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    return size >= 16 && size <= bytes.length && size % 4 === 0 && ascii(bytes, 4, 8) === "ftyp" &&
      /^(?:isom|iso[2-9]|mp4[12]|avc1|dash|M4V |MSNV|cmfc|cmfs)$/.test(ascii(bytes, 8, 12));
  }
  // EBML + DocType "webm", not general Matroska or an arbitrary file renamed to .webm.
  if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) return false;
  for (let i = 5; i < Math.min(bytes.length - 6, 64); i++) {
    if (bytes[i] === 0x42 && bytes[i+1] === 0x82 && bytes[i+2] === 0x84 && ascii(bytes, i+3, i+7) === "webm") return true;
  }
  return false;
}
