import type { FaceBox, FaceDetection } from "./face-placement.mjs";
export const MODEL_FILE: string;
export const MODEL_PATH: string;
export const MODEL_SIZE: number;
export const DETECT_SCALE: number;
export const DETECT_WIDTH: number;
export const DETECT_HEIGHT: number;
export const PAD_X: number;
export const FACE_SAMPLE_COUNT: number;
export const SCORE_THRESHOLD: number;
export const NMS_THRESHOLD: number;
export const FACE_TIMEOUT_MS: number;
export function faceFrameArgs(input: string, times: number[], opts?: { image?: boolean }): string[];
export function frameToTensorData(raw: Uint8Array, frameIndex?: number): Float32Array;
export function decodeYunet(
  outputs: Record<string, ArrayLike<number>>,
  opts?: { scoreThreshold?: number; nmsThreshold?: number },
): FaceBox[];
export function loadFaceModel(modelPath?: string): Promise<unknown>;
export function detectFacesInFrame(raw: Uint8Array, frameIndex?: number, opts?: { modelPath?: string; scoreThreshold?: number; nmsThreshold?: number }): Promise<FaceBox[]>;
export function detectFaces(
  input: string,
  opts?: { ffmpeg?: string; ffprobe?: string; timeout?: number; count?: number; image?: boolean; duration?: number; modelPath?: string; log?: boolean },
): Promise<FaceDetection | null>;
