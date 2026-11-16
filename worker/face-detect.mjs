import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { FRAME_HEIGHT, FRAME_WIDTH } from "./overlay.mjs";
import { probeDuration, sampleTimes } from "./analysis.mjs";

/**
 * Поиск лиц в обычном ролике, чтобы хук не закрывал лицо.
 *
 * Детектор — YuNet (OpenCV Zoo, лицензия MIT, файл 227 КБ) через onnxruntime-web: это WebAssembly,
 * работает на CPU в том же образе node:22-bookworm-slim без нативных библиотек и без Python/OpenCV.
 * onnxruntime-node весит ~570 МБ (CUDA/TensorRT в комплекте), поэтому он не подходит.
 *
 * Кадры берёт ffmpeg: SAMPLE_COUNT моментов по ролику, каждый приводится к кадру 1080×1920 (как в
 * рендере) и уменьшается до 360×640 BGR. В модель кадр идёт по центру квадрата 640×640.
 * Любая ошибка → null: рендер идёт с прежним положением текста, детектор не может уронить партию.
 */

const run = promisify(execFile);
/** Файл модели относительно папки воркера (в образе — /app/models, см. Dockerfile). */
export const MODEL_FILE = "models/face_detection_yunet_2023mar.onnx";
export const MODEL_PATH = join(dirname(fileURLToPath(import.meta.url)), MODEL_FILE);
export const MODEL_SIZE = 640;
export const DETECT_SCALE = 3;
export const DETECT_WIDTH = FRAME_WIDTH / DETECT_SCALE; // 360
export const DETECT_HEIGHT = FRAME_HEIGHT / DETECT_SCALE; // 640
export const PAD_X = (MODEL_SIZE - DETECT_WIDTH) / 2; // 140
export const FACE_SAMPLE_COUNT = 5;
export const SCORE_THRESHOLD = 0.75;
export const NMS_THRESHOLD = 0.3;
export const FACE_TIMEOUT_MS = 30000;
const STRIDES = [8, 16, 32];

/** Аргументы ffmpeg: кадры стопкой по вертикали, сырые bgr24 360×640 каждый. */
export function faceFrameArgs(input, times, { image = false } = {}) {
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin"];
  if (image) args.push("-i", input);
  else for (const t of times) args.push("-ss", String(t), "-i", input);
  const count = image ? 1 : times.length;
  const chains = Array.from({ length: count }, (_, i) =>
    `[${i}:v]scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase,crop=${FRAME_WIDTH}:${FRAME_HEIGHT},` +
    `scale=${DETECT_WIDTH}:${DETECT_HEIGHT}:flags=area,format=bgr24,trim=end_frame=1,setpts=PTS-STARTPTS[f${i}]`,
  );
  const stack = count > 1 ? `${Array.from({ length: count }, (_, i) => `[f${i}]`).join("")}vstack=inputs=${count}[out]` : "[f0]null[out]";
  args.push("-filter_complex", [...chains, stack].join(";"), "-map", "[out]", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1");
  return args;
}

/** Кадр bgr24 360×640 → тензор NCHW 1×3×640×640 (BGR, 0..255, как blobFromImage в OpenCV). */
export function frameToTensorData(raw, frameIndex = 0) {
  const plane = MODEL_SIZE * MODEL_SIZE;
  const data = new Float32Array(plane * 3);
  const offset = frameIndex * DETECT_WIDTH * DETECT_HEIGHT * 3;
  for (let y = 0; y < DETECT_HEIGHT; y += 1) {
    for (let x = 0; x < DETECT_WIDTH; x += 1) {
      const src = offset + (y * DETECT_WIDTH + x) * 3;
      const dst = y * MODEL_SIZE + x + PAD_X;
      data[dst] = raw[src];
      data[plane + dst] = raw[src + 1];
      data[plane * 2 + dst] = raw[src + 2];
    }
  }
  return data;
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Выход YuNet (cls/obj/bbox по шагам 8/16/32) → лица в координатах кадра 1080×1920.
 * Расшифровка как в cv::FaceDetectorYN (OpenCV 4.8+), затем NMS.
 */
export function decodeYunet(outputs, { scoreThreshold = SCORE_THRESHOLD, nmsThreshold = NMS_THRESHOLD } = {}) {
  const candidates = [];
  for (const stride of STRIDES) {
    const cls = outputs[`cls_${stride}`];
    const obj = outputs[`obj_${stride}`];
    const bbox = outputs[`bbox_${stride}`];
    if (!cls || !obj || !bbox) continue;
    const cols = MODEL_SIZE / stride;
    const cells = cols * cols;
    for (let i = 0; i < cells; i += 1) {
      const c = Math.min(1, Math.max(0, cls[i]));
      const o = Math.min(1, Math.max(0, obj[i]));
      const score = Math.sqrt(c * o);
      if (score < scoreThreshold) continue;
      const row = Math.floor(i / cols);
      const col = i % cols;
      const cx = (col + bbox[i * 4]) * stride;
      const cy = (row + bbox[i * 4 + 1]) * stride;
      const w = Math.exp(bbox[i * 4 + 2]) * stride;
      const h = Math.exp(bbox[i * 4 + 3]) * stride;
      candidates.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const box of candidates) {
    if (kept.every((k) => iou(k, box) <= nmsThreshold)) kept.push(box);
  }
  // Из квадрата модели обратно в кадр 1080×1920, обрезая по краям.
  return kept.map((box) => {
    const x1 = Math.max(0, (box.x - PAD_X) * DETECT_SCALE);
    const y1 = Math.max(0, box.y * DETECT_SCALE);
    const x2 = Math.min(FRAME_WIDTH, (box.x + box.w - PAD_X) * DETECT_SCALE);
    const y2 = Math.min(FRAME_HEIGHT, (box.y + box.h) * DETECT_SCALE);
    return { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1), score: Math.round(box.score * 1000) / 1000 };
  }).filter((box) => box.w > 0 && box.h > 0);
}

let sessionPromise = null;

/** Сессия ONNX создаётся один раз на процесс. */
export async function loadFaceModel(modelPath = MODEL_PATH) {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import("onnxruntime-web");
      // Один поток: в контейнере 2 vCPU делят ffmpeg и детектор; потоки wasm в node не нужны.
      ort.env.wasm.numThreads = 1;
      ort.env.logLevel = "error";
      const session = await ort.InferenceSession.create(modelPath, { executionProviders: ["wasm"] });
      return { ort, session };
    })().catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

/** Лица на одном кадре из стопки raw. */
export async function detectFacesInFrame(raw, frameIndex = 0, options = {}) {
  const { ort, session } = await loadFaceModel(options.modelPath);
  const tensor = new ort.Tensor("float32", frameToTensorData(raw, frameIndex), [1, 3, MODEL_SIZE, MODEL_SIZE]);
  const result = await session.run({ [session.inputNames[0]]: tensor });
  const outputs = {};
  for (const [name, value] of Object.entries(result)) outputs[name] = value.data;
  return decodeYunet(outputs, options);
}

/**
 * Лица по ролику: { frames, faces: [[box...] по кадрам] } в координатах 1080×1920, или null при ошибке.
 */
export async function detectFaces(input, options = {}) {
  const { ffmpeg = "ffmpeg", ffprobe = "ffprobe", timeout = FACE_TIMEOUT_MS, count = FACE_SAMPLE_COUNT, image = false } = options;
  try {
    const frameBytes = DETECT_WIDTH * DETECT_HEIGHT * 3;
    let times = [0];
    if (!image) {
      const duration = options.duration ?? await probeDuration(input, { ffprobe, timeout });
      times = sampleTimes(duration, count);
    }
    let raw = await grab(ffmpeg, input, times, timeout, image);
    if (!image && raw.length < frameBytes * times.length && times.length > 1) {
      times = [0];
      raw = await grab(ffmpeg, input, times, timeout, false);
    }
    const frames = image ? 1 : times.length;
    if (raw.length < frameBytes * frames) return null;
    const faces = [];
    for (let i = 0; i < frames; i += 1) faces.push(await detectFacesInFrame(raw, i, options));
    return { frames, faces };
  } catch (error) {
    if (options.log !== false) console.error("Face detection failed, using default text position", error instanceof Error ? error.message : error);
    return null;
  }
}

async function grab(ffmpeg, input, times, timeout, image) {
  const { stdout } = await run(ffmpeg, faceFrameArgs(input, times, { image }), { encoding: "buffer", timeout, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}
