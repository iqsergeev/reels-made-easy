/**
 * Разбор референсного видео в черновик JSON-шаблона (Section 4 архитектуры).
 *
 * 1. Технические параметры (ffprobe): разрешение, fps, длительность, кодеки, аудио.
 * 2. Смены сцен: PySceneDetect (если установлен), иначе FFmpeg select=gt(scene,threshold)+showinfo.
 * 3. Контакт-лист (contact_sheet.jpg) с таймкодами для мультимодальной модели и ручной сверки.
 * 4. Сборка валидной JSON-заготовки, совместимой с VideoTemplateSchema.
 */

import { execFile } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { detectSpeechSegments } from "./template-align.mjs";
import { validateTemplate } from "./template-schema.mjs";

const execute = promisify(execFile);

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function parseFrameRate(raw) {
  if (!raw) return 30;
  if (String(raw).includes("/")) {
    const [num, den] = String(raw).split("/").map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

/** Снимает технические метаданные референса через ffprobe. */
export async function probeReferenceVideo(videoPath) {
  const { stdout } = await execute(
    "ffprobe",
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", videoPath],
    { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 },
  );
  const info = JSON.parse(stdout);
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  if (!video) throw new Error(`No video stream found in ${videoPath}`);

  const duration = Number.parseFloat(info.format?.duration ?? video.duration ?? "0") || 0;
  const fps = parseFrameRate(video.avg_frame_rate || video.r_frame_rate);
  return {
    width: Number(video.width) || 1080,
    height: Number(video.height) || 1920,
    fps,
    durationSec: round3(duration),
    videoCodec: video.codec_name ?? "unknown",
    audioCodec: audio?.codec_name ?? null,
    hasAudio: Boolean(audio),
    formatTags: info.format?.tags ?? {},
  };
}

/** Проверяет наличие PySceneDetect (scenedetect CLI или python3 -m scenedetect). */
export async function detectSceneDetectorBackend() {
  try {
    const { stdout } = await execute("scenedetect", ["version"], { timeout: 5000 });
    return { backend: "pyscenedetect", available: true, detail: stdout.trim().split("\n")[0] };
  } catch {
    // fallback to python module check
  }
  try {
    const { stdout } = await execute("python3", ["-c", "import scenedetect; print(scenedetect.__version__)"], { timeout: 5000 });
    return { backend: "pyscenedetect_python", available: true, detail: stdout.trim() };
  } catch {
    return { backend: "ffmpeg_scene", available: true, detail: "FFmpeg select=gt(scene,threshold)" };
  }
}

async function detectScenesPySceneDetect(videoPath, workDir) {
  const csvPath = join(workDir, "scenes.csv");
  await execute(
    "scenedetect",
    ["-i", videoPath, "detect-adaptive", "list-scenes", "-f", csvPath, "--skip-cuts"],
    { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 },
  );
  const csv = await readFile(csvPath, "utf8");
  const lines = csv.split("\n").map((l) => l.trim()).filter(Boolean);
  const scenes = [];
  for (const line of lines) {
    if (!/^d+,/.test(line)) continue;
    const cols = line.split(",");
    const startSec = Number.parseFloat(cols[3]);
    const endSec = Number.parseFloat(cols[6]);
    if (Number.isFinite(startSec) && Number.isFinite(endSec) && endSec > startSec) {
      scenes.push({ start: round3(startSec), end: round3(endSec) });
    }
  }
  return scenes;
}

async function detectScenesFfmpeg(videoPath, durationSec, threshold = 0.28) {
  const { stderr } = await execute(
    "ffmpeg",
    ["-hide_banner", "-i", videoPath, "-vf", `select='gt(scene,${threshold})',showinfo`, "-f", "null", "-"],
    { timeout: 90_000, maxBuffer: 16 * 1024 * 1024 },
  ).catch((err) => ({ stderr: String(err.stderr ?? "") }));

  const cutPoints = [0];
  for (const line of String(stderr ?? "").split("\n")) {
    const m = line.match(/pts_time:s*([0-9.]+)/);
    if (m) {
      const t = Number.parseFloat(m[1]);
      if (Number.isFinite(t) && t > cutPoints[cutPoints.length - 1] + 0.25 && t < durationSec - 0.15) {
        cutPoints.push(round3(t));
      }
    }
  }
  cutPoints.push(round3(durationSec));

  const scenes = [];
  for (let i = 0; i < cutPoints.length - 1; i += 1) {
    if (cutPoints[i + 1] > cutPoints[i] + 0.05) {
      scenes.push({ start: cutPoints[i], end: cutPoints[i + 1] });
    }
  }
  return scenes.length ? scenes : [{ start: 0, end: round3(durationSec) }];
}

/** Определяет сцены референса через PySceneDetect с автоматическим fallback на FFmpeg. */
export async function detectScenes(videoPath, { durationSec, workDir, threshold = 0.28 } = {}) {
  const dur = durationSec ?? (await probeReferenceVideo(videoPath)).durationSec;
  if (workDir) {
    try {
      const scenes = await detectScenesPySceneDetect(videoPath, workDir);
      if (scenes.length > 0) {
        return { detector: "pyscenedetect", scenes };
      }
    } catch {
      // fallback на FFmpeg
    }
  }
  const scenes = await detectScenesFfmpeg(videoPath, dur, threshold);
  return { detector: "ffmpeg_scene", scenes };
}

/** Строит контакт-лист contact_sheet.jpg с таймкодами для разбора мультимодальной моделью. */
export async function extractContactSheet(
  videoPath,
  { outputPath, intervalSec = 1, cols = 4, rows = 3, thumbWidth = 270 } = {},
) {
  const fpsExpr = (1 / Math.max(0.25, intervalSec)).toFixed(4);
  const vf = [
    `fps=${fpsExpr}`,
    `scale=${thumbWidth}:-1`,
    "drawtext=text='%{pts\\:hms}':x=8:y=h-28:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7",
    `tile=${cols}x${rows}`,
  ].join(",");

  await execute(
    "ffmpeg",
    ["-y", "-hide_banner", "-i", videoPath, "-vf", vf, "-frames:v", "1", "-q:v", "3", outputPath],
    { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
  );
  return { outputPath, cols, rows, intervalSec };
}

/**
 * Полный разбор референсного видео в черновик JSON-шаблона + контакт-лист.
 */
export async function analyzeReferenceToSkeleton(
  videoPath,
  { workDir, templateId = "reference-draft-01", contactSheet = true } = {},
) {
  await mkdir(workDir, { recursive: true });
  const probe = await probeReferenceVideo(videoPath);
  const { detector, scenes } = await detectScenes(videoPath, { durationSec: probe.durationSec, workDir });
  const speechSegments = probe.hasAudio ? await detectSpeechSegments(videoPath, probe.durationSec) : [];

  let contactSheetPath = null;
  if (contactSheet) {
    contactSheetPath = join(workDir, "contact_sheet.jpg");
    const intervalSec = Math.max(0.5, Math.min(2, probe.durationSec / 12));
    await extractContactSheet(videoPath, { outputPath: contactSheetPath, intervalSec });
  }

  const draft = {
    template_id: templateId,
    version: 1,
    name: `Черновик шаблона ${templateId}`,
    description: `Автоматически разобран из референса (${probe.width}x${probe.height}, ${probe.fps} fps, ${probe.durationSec} с)`,
    canvas: {
      w: probe.width,
      h: probe.height,
      fps: Math.max(15, Math.min(120, Math.round(probe.fps))),
    },
    duration: {
      mode: "follow_voice",
      min_s: Math.max(3, Math.floor(probe.durationSec * 0.5)),
      max_s: Math.max(15, Math.ceil(probe.durationSec * 1.5)),
    },
    slots: {
      avatar_video: { type: "video", required: true },
      voice: { type: "audio", required: true },
      script_text: { type: "text", required: true },
      music: { type: "audio", required: false },
      brand: { logo: null, colors: {}, font: null },
    },
    scenes: scenes.map((s, idx) => ({
      id: idx === 0 ? "hook" : `scene-${idx + 1}`,
      start: s.start,
      end: s.end,
      source: "avatar_video",
      camera: { punch_in: idx % 2 === 0 ? 1.06 : 1.0 },
      transition_out: { type: "hard_cut" },
    })),
    captions: {
      style: "word_pop",
      font: { family: "Noto Sans", weight: 800, size_px: 80, case: "upper" },
      colors: { base: "#FFFFFF", active: "#FFE14D", stroke: "#000000", stroke_px: 6 },
      position: { anchor: "below_chin", y_pct: 68, avoid_face: true },
      safe_zone: { top_pct: 12, bottom_pct: 20, right_pct: 15, left_pct: 6 },
      grouping: { max_words: 3, max_chars: 18 },
      animation: { in: "slide_up_pop", in_ms: 140, per_word: true, highlight: "active_word" },
      timing_source: "whisperx_alignment_of_script",
    },
    overlays: [
      {
        id: "hook-title",
        type: "title",
        text_slot: "hook_text",
        text: "",
        start: 0,
        end: Math.min(2.4, probe.durationSec),
        animation: "slide_in_left",
      },
    ],
    audio: { music_gain_db: -22, duck_under_voice: true, loudness_lufs: -14, sfx: [] },
    qa: { no_caption_on_face: true, music_not_shorter_than_video: true },
  };

  const validated = validateTemplate(draft);
  if (!validated.ok) {
    throw new Error(`Generated skeleton failed validation: ${JSON.stringify(validated.errors)}`);
  }

  return {
    probe,
    sceneDetector: detector,
    speechSegments,
    contactSheetPath,
    template: validated.template,
  };
}
