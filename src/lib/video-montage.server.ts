/**
 * Серверный движок «Монтаж из твоих видео»:
 * - подписанные ссылки загрузки до 10 клипов (reel-source-videos);
 * - анализ аудио (volumedetect + silencedetect + Whisper STT с таймкодами слов);
 * - выбор лучших дублей, удаление пауз и слов-паразитов (LLM + детерминированный fallback);
 * - при отсутствии речи - музыкальный монтаж по ритму с титрами (никогда не падает);
 * - сборка 1080x1920 30fps без чёрных полос, динамические зум-врезки, процедурный музыкальный фон,
 *   субтитры по всей длине видео строго в безопасной зоне Reels (250 сверху, 420 снизу, 140 справа);
 * - очистка технических метаданных, сохранение в «Мой контент» и постредактор без повторной загрузки;
 * - списание кредитов для всех (включая админов) и автовозврат при любой ошибке.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { GENERATED_BUCKET } from "./content-generation.server";
import { debitCredits, refundCredits } from "./credits.server";
import { IG_FRAME_HEIGHT, IG_FRAME_WIDTH } from "./ig-content-sizes";
import {
  buildSilentMusicMontagePlan,
  estimateMontageCredits,
  estimateMontageReeditCredits,
  MONTAGE_MODEL_ID,
  normalizeMontageBrief,
  trimSubtitlesForWindow,
  validateMontageClips,
  type MontageBrief,
  type MontageClipInput,
  defaultMontageCoverTitle,
  type MontageJobSnapshot,
  type MontageMusicMood,
  type MontagePlan,
  type MontagePlanSegment,
} from "./video-montage";
import {
  buildAssSubtitles,
  type SubtitleSegment,
  type SubtitleWord,
} from "./video-subtitles";
import { postOpenAiWhisper } from "./video-stitch.server";
import { assignMontageWords, buildSpeechTimeline, type MontageSelectionHints } from "./video-montage-plan";
import { detectBurnedInMontageText } from "./video-montage-text.server";
import { deduplicateMontageAss } from "./video-montage-captions";
import { resolveMontageSubtitles } from "./video-montage";
import { probeMontageStreams, renderMontageSegment, synchronizeMontageAV } from "./video-montage-render.server";

const execFileAsync = promisify(execFile);
const SOURCE_BUCKET = "reel-source-videos";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ProbedClip = {
  width: number;
  height: number;
  durationSec: number;
  hasAudio: boolean;
  meanVolumeDb: number;
};

type ClipTranscript = {
  clipIndex: number;
  durationSec: number;
  hasSpeech: boolean;
  text: string;
  segments: SubtitleSegment[];
  silences: Array<{ start: number; end: number }>;
  sceneChanges?: number[];
};

function toBrowserUrl(signedUrl: string): string {
  const browserBase = import.meta.env["VITE_SUPABASE_URL"];
  if (!browserBase) return signedUrl;
  try {
    const url = new URL(signedUrl);
    const base = new URL(browserBase);
    url.protocol = base.protocol;
    url.host = base.host;
    return url.toString();
  } catch {
    return signedUrl;
  }
}

function sanitizeVideoExt(fileName: string): string {
  const m = String(fileName ?? "").toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = m?.[1] ?? "mp4";
  if (ext === "mp4" || ext === "mov" || ext === "webm" || ext === "m4v") return ext;
  return "mp4";
}

async function runCmd(cmd: string, args: string[], cwd?: string, timeoutMs = 240_000): Promise<{ stdout: string; stderr: string }> {
  const res = await execFileAsync(cmd, args, {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
  });
  return { stdout: String(res.stdout ?? ""), stderr: String(res.stderr ?? "") };
}

async function downloadToFile(url: string, destPath: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`download_failed_${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(destPath, buf);
}

async function probeClip(filePath: string): Promise<ProbedClip> {
  const { stdout } = await runCmd(
    "ffprobe",
    ["-v", "error", "-show_streams", "-show_format", "-of", "json", filePath],
    undefined,
    30_000,
  );
  const parsed = JSON.parse(stdout) as {
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      duration?: string;
      tags?: { rotate?: string };
      side_data_list?: Array<{ rotation?: number }>;
    }>;
    format?: { duration?: string };
  };
  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const hasAudio = streams.some((s) => s.codec_type === "audio");
  const tagRot = Number(videoStream?.tags?.rotate ?? 0);
  const sideRot = Number(videoStream?.side_data_list?.find((d) => typeof d.rotation === "number")?.rotation ?? 0);
  const rotDeg = Math.abs(Math.round(sideRot || tagRot)) % 360;
  const swapped = rotDeg === 90 || rotDeg === 270;
  const rawW = swapped ? Number(videoStream?.height ?? 1080) : Number(videoStream?.width ?? 1080);
  const rawH = swapped ? Number(videoStream?.width ?? 1920) : Number(videoStream?.height ?? 1920);
  const dur = Number(parsed.format?.duration ?? videoStream?.duration ?? 0);

  let meanVolumeDb = -91;
  if (hasAudio) {
    try {
      const vol = await runCmd(
        "ffmpeg",
        ["-i", filePath, "-af", "volumedetect", "-vn", "-sn", "-dn", "-f", "null", "-"],
        undefined,
        45_000,
      );
      const m = vol.stderr.match(/mean_volume:\s*(-?[0-9.]+)\s*dB/i);
      if (m?.[1]) meanVolumeDb = Number(m[1]);
    } catch {
      meanVolumeDb = -91;
    }
  }

  return {
    width: Math.max(160, rawW - (rawW % 2)),
    height: Math.max(160, rawH - (rawH % 2)),
    durationSec: Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(3)) : 0,
    hasAudio,
    meanVolumeDb,
  };
}

async function detectSilences(filePath: string): Promise<Array<{ start: number; end: number }>> {
  try {
    const res = await runCmd(
      "ffmpeg",
      ["-i", filePath, "-af", "silencedetect=noise=-35dB:d=0.45", "-vn", "-f", "null", "-"],
      undefined,
      45_000,
    );
    const out: Array<{ start: number; end: number }> = [];
    let currentStart: number | null = null;
    for (const line of res.stderr.split("\n")) {
      const sMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (sMatch?.[1]) {
        currentStart = Number(sMatch[1]);
        continue;
      }
      const eMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (eMatch?.[1] && currentStart !== null) {
        out.push({ start: currentStart, end: Number(eMatch[1]) });
        currentStart = null;
      }
    }
    if (currentStart !== null) out.push({ start: currentStart, end: Number.MAX_SAFE_INTEGER });
    return out;
  } catch {
    return [];
  }
}

async function detectSceneChanges(filePath: string): Promise<number[]> {
  try {
    const res = await runCmd(
      "ffmpeg",
      [
        "-v", "error", "-i", filePath, "-an",
        "-vf", "fps=5,scale=160:-2,select='gt(scene,0.25)',metadata=print:key=lavfi.scene_score:file=-",
        "-f", "null", "-",
      ],
      undefined,
      60_000,
    );
    return [...res.stdout.matchAll(/pts_time:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  } catch {
    return [];
  }
}

const textDetectionCache = new Map<string, { at: number; value: Promise<boolean> }>();

function cachedTextDetection(key: string, compute: () => Promise<boolean>): Promise<boolean> {
  const now = Date.now();
  for (const [k, v] of textDetectionCache) {
    if (now - v.at > 30 * 60_000) textDetectionCache.delete(k);
  }
  const cached = textDetectionCache.get(key);
  if (cached) return cached.value;
  if (textDetectionCache.size >= 100) {
    const first = textDetectionCache.keys().next().value;
    if (first !== undefined) textDetectionCache.delete(first);
  }
  const value = compute().catch(() => {
    console.error("video-montage text detection failed");
    textDetectionCache.delete(key);
    return false;
  });
  textDetectionCache.set(key, { at: now, value });
  return value;
}

/** Предварительная проверка исходника до запуска и списания кредитов. */
export async function checkMontageSourceText(userId: string, storagePath: string): Promise<boolean> {
  if (!storagePath.startsWith(`${userId}/montage/`) || storagePath.includes("..")) {
    throw new Error("Недопустимый путь к видео");
  }
  return cachedTextDetection(storagePath, async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-montage-text-"));
    try {
      const { data, error } = await supabaseAdmin.storage.from(SOURCE_BUCKET).createSignedUrl(storagePath, 900);
      if (error || !data?.signedUrl) throw new Error("Не удалось прочитать видео");
      // Читаем только нужные кадры, не скачивая большой исходник целиком повторно.
      const raw = await runCmd(
        "ffprobe",
        ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", data.signedUrl],
        undefined,
        30_000,
      );
      const duration = Number(raw.stdout.trim());
      if (!Number.isFinite(duration) || duration <= 0) throw new Error("Не удалось определить длительность видео");
      return await detectBurnedInMontageText(data.signedUrl, duration, tmpDir);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
}

async function transcribeClipAudio(audioPath: string, durationSec: number): Promise<{ text: string; segments: SubtitleSegment[] }> {
  const apiKey = process.env["OPENAI_API_KEY"]?.trim();
  if (!apiKey) return { text: "", segments: [] };
  const buf = await fs.readFile(audioPath);
  if (buf.length < 512) return { text: "", segments: [] };
  const raw = await postOpenAiWhisper(buf, apiKey).catch(() => null);
  if (!raw) return { text: "", segments: [] };

  const allWords: SubtitleWord[] = (raw.words ?? [])
    .map((w) => ({
      startSec: Math.max(0, Number(w.start ?? 0)),
      endSec: Math.max(0.05, Number(w.end ?? 0)),
      word: String(w.word ?? "").trim(),
    }))
    .filter((w) => w.word.length > 0);

  let segments: SubtitleSegment[] = [];
  if (Array.isArray(raw.segments) && raw.segments.length > 0) {
    for (let i = 0; i < raw.segments.length; i++) {
      const seg = raw.segments[i]!;
      const text = String(seg.text ?? "").trim();
      if (!text) continue;
      const startSec = Math.max(0, Number(seg.start ?? 0));
      const endSec = Math.max(startSec + 0.15, Math.min(durationSec || 9999, Number(seg.end ?? startSec + 1)));
      segments.push({ id: `s-${i + 1}`, startSec, endSec, text });
    }
    segments = assignMontageWords(segments, allWords).map((seg) => ({
      ...seg,
      endSec: durationSec > 0 ? Math.min(durationSec, seg.endSec) : seg.endSec,
    }));
  } else if (raw.text?.trim()) {
    const firstWord = allWords[0];
    const lastWord = allWords[allWords.length - 1];
    segments.push({
      id: "s-1",
      startSec: firstWord ? firstWord.startSec : 0,
      endSec: lastWord ? Math.min(durationSec || lastWord.endSec, lastWord.endSec) : Math.max(1, durationSec || 5),
      text: raw.text.trim(),
      ...(allWords.length > 0 ? { words: allWords } : {}),
    });
  }

  return { text: segments.map((s) => s.text).join(" ").trim(), segments };
}

/**
 * Выбор между повторами одного текста и вырезание пауз.
 * Разные по содержанию фразы всегда сохраняются.
 */
async function buildSpeechMontagePlan(
  transcripts: readonly ClipTranscript[],
  brief: MontageBrief,
): Promise<MontagePlan> {
  const candidates = transcripts.flatMap((t) =>
    t.hasSpeech ? t.segments.map((seg) => ({ clipIndex: t.clipIndex, ...seg })) : [],
  );
  const hints: MontageSelectionHints = {};
  const openaiKey = process.env["OPENAI_API_KEY"]?.trim();
  if (openaiKey && candidates.length >= 2 && (brief.includeInserts || brief.mode === "retakes")) {
    try {
      const lines = candidates
        .map((c, idx) => `[${idx}] clip=${c.clipIndex + 1} (${c.startSec}s-${c.endSec}s): ${c.text}`)
        .join("\n");
      const systemPrompt =
        "Ты режиссёр монтажа коротких вертикальных роликов Reels. " +
        'Верни строго JSON: {"keep":[индексы],"highlights":[1-3 индекса акцентов]}. ' +
        "Сохраняй все разные по содержанию фразы в исходном порядке, включая последнюю. " +
        "Только в режиме retakes можно выбрать один из дословных повторов одного и того же текста. " +
        "Если не уверен, что это повтор, сохрани оба фрагмента.";
      const userPrompt = `Режим: ${brief.mode}. Темп: ${brief.pace}. Цель: ${brief.goal || "динамичный Reels"}.\nФрагменты:\n${lines}`;

      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(25_000),
      });

      if (resp.ok) {
        const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const parsed = JSON.parse(json.choices?.[0]?.message?.content ?? "") as {
          keep?: unknown[];
          highlights?: unknown[];
        };
        const clean = (v: unknown): number[] =>
          Array.isArray(v)
            ? v.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < candidates.length)
            : [];
        hints.keep = clean(parsed.keep);
        hints.highlights = clean(parsed.highlights);
      }
    } catch {
      // Без ответа модели сохраняем все фразы и убираем только явные повторы.
    }
  }
  return buildSpeechTimeline(transcripts, brief, hints);
}

/**
 * Генерирует мягкую процедурную фоновую музыку через FFmpeg aevalsrc (без внешних зависимостей и авторских прав).
 */
async function synthesizeMusicTrack(
  outPath: string,
  durationSec: number,
  mood: MontageMusicMood,
  cwd: string,
): Promise<boolean> {
  const dur = Math.max(2, Number(durationSec) || 10);
  // Мягкий гармонический аккорд + лёгкий ритмический пульс, отфильтрованный lowpass
  let expr =
    "0.18*sin(2*PI*220*t)*exp(-mod(t,2)*0.9)+0.14*sin(2*PI*277.18*t)*exp(-mod(t,2)*0.9)+0.12*sin(2*PI*329.63*t)*exp(-mod(t,2)*0.9)+0.15*sin(2*PI*110*t)*(0.5+0.5*sin(2*PI*2*t))";
  if (mood === "ambient") {
    expr =
      "0.20*sin(2*PI*196*t)*(0.7+0.3*sin(2*PI*0.25*t))+0.15*sin(2*PI*246.94*t)*(0.7+0.3*sin(2*PI*0.2*t))+0.12*sin(2*PI*293.66*t)+0.10*sin(2*PI*392*t)";
  } else if (mood === "cinematic") {
    expr =
      "0.24*sin(2*PI*130.81*t)*(0.6+0.4*sin(2*PI*0.5*t))+0.16*sin(2*PI*196*t)+0.14*sin(2*PI*261.63*t)+0.10*sin(2*PI*311.13*t)";
  }

  try {
    await runCmd(
      "ffmpeg",
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        `aevalsrc=${expr}:s=44100:d=${(dur + 1).toFixed(2)}`,
        "-af",
        `lowpass=f=1800,highpass=f=60,afade=t=in:st=0:d=0.4,afade=t=out:st=${Math.max(0.5, dur - 1.5).toFixed(2)}:d=1.5`,
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        outPath,
      ],
      cwd,
      60_000,
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Рендерит финальный 1080x1920 ролик поверх собранного base.mp4 (с опциональными триммингом, субтитрами и музыкой).
 */
async function applyOverlaysAndMusic(input: {
  baseVideoPath: string;
  outPath: string;
  tmpDir: string;
  brief: MontageBrief;
  subtitles: SubtitleSegment[];
  speechDetected: boolean;
  trimStartSec: number;
  trimEndSec: number | null;
}): Promise<{ durationSec: number }> {
  const streams = await probeMontageStreams(input.baseVideoPath);
  const baseDuration = streams.video || streams.format;
  const start = Math.max(0, Math.min(Math.max(0, baseDuration - 1), input.trimStartSec || 0));
  // Интерфейс округляет длительность до десятых; такое округление не должно обрезать конец.
  const requestedEnd =
    input.trimEndSec !== null && Math.abs(input.trimEndSec - baseDuration) <= 0.06
      ? null
      : input.trimEndSec;
  const end =
    requestedEnd !== null && requestedEnd > start + 0.8
      ? Math.min(baseDuration, requestedEnd)
      : baseDuration;
  const targetDur = Math.max(1 / 30, Math.round((end - start) * 30) / 30);

  let currentVideo = input.baseVideoPath;

  // 1. Тримминг, если задан
  if (start > 0.05 || end < baseDuration - 0.06) {
    const trimmedPath = path.join(input.tmpDir, "trimmed.mp4");
    await runCmd(
      "ffmpeg",
      [
        "-y",
        "-ss",
        start.toFixed(3),
        "-t",
        targetDur.toFixed(3),
        "-i",
        currentVideo,
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        trimmedPath,
      ],
      input.tmpDir,
      180_000,
    );
    currentVideo = trimmedPath;
  }

  // 2. Субтитры + первая фраза (хук) строго в безопасной зоне Reels (250 сверху, 420 снизу, 140 справа)
  const adjustedSubs = trimSubtitlesForWindow(input.subtitles, start, requestedEnd);
  const hasSubs = input.brief.includeSubtitles && adjustedSubs.length > 0;
  const hasHook = Boolean(input.brief.firstPhrase?.trim());

  if (hasSubs || hasHook) {
    const assContent = buildAssSubtitles(hasSubs ? adjustedSubs : [], input.brief.subtitleStyle, {
      playResX: IG_FRAME_WIDTH,
      playResY: IG_FRAME_HEIGHT,
      ...(hasHook ? { openingHook: { text: input.brief.firstPhrase.trim(), durationSec: Math.min(2.6, targetDur * 0.6) } } : {}),
    });
    const assPath = path.join(input.tmpDir, "montage.ass");
    await fs.writeFile(assPath, deduplicateMontageAss(assContent), "utf8");
    const subVideoPath = path.join(input.tmpDir, "with-subs.mp4");
    await runCmd(
      "ffmpeg",
      [
        "-y",
        "-i",
        currentVideo,
        "-vf",
        "ass=montage.ass",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        subVideoPath,
      ],
      input.tmpDir,
      240_000,
    );
    currentVideo = subVideoPath;
  }

  // 3. Фоновая музыка с приглушением под речь
  if (input.brief.includeMusic && input.brief.musicMood !== "none") {
    const musicPath = path.join(input.tmpDir, "bgm.m4a");
    const musicOk = await synthesizeMusicTrack(musicPath, targetDur, input.brief.musicMood, input.tmpDir);
    if (musicOk) {
      const musicVol = input.speechDetected ? 0.14 : 0.55;
      const srcVol = input.speechDetected ? 1.0 : 0.15;
      const mixedPath = path.join(input.tmpDir, "with-music.mp4");
      await runCmd(
        "ffmpeg",
        [
          "-y",
          "-i",
          currentVideo,
          "-i",
          musicPath,
          "-filter_complex",
          `[0:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${srcVol}[s];[1:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${musicVol}[m];[s][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`,
          "-map",
          "0:v:0",
          "-map",
          "[a]",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "160k",
          "-movflags",
          "+faststart",
          mixedPath,
        ],
        input.tmpDir,
        120_000,
      );
      currentVideo = mixedPath;
    }
  }

  // Затухание только в конце, после последней фразы, чтобы речь не становилась тише.
  const lastSpeech = adjustedSubs.reduce((max, sub) => Math.max(max, sub.endSec), 0);
  const fadeFrom =
    !input.speechDetected
      ? Math.max(0, targetDur - 0.35)
      : lastSpeech > 0 && lastSpeech <= targetDur - 0.15
        ? Math.min(targetDur - 0.1, lastSpeech + 0.05)
        : undefined;
  const finalDuration = await synchronizeMontageAV(currentVideo, input.outPath, targetDur, fadeFrom);
  return { durationSec: Number(finalDuration.toFixed(3)) };
}

async function updateJob(
  jobId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin
    .from("video_montage_jobs")
    .update({ ...patch, updated_at: new Date().toISOString() } as never)
    .eq("id", jobId);
}

/** Создаёт подписанную ссылку для прямой загрузки клипа в reel-source-videos. */
export async function createMontageUploadUrl(
  userId: string,
  fileName: string,
  batchId?: string,
): Promise<{ path: string; token: string; signedUrl: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const safeBatch = batchId && /^[a-z0-9-]{4,40}$/i.test(batchId) ? batchId : randomUUID().slice(0, 12);
  const ext = sanitizeVideoExt(fileName);
  const objectPath = `${userId}/montage/${safeBatch}/${randomUUID()}.${ext}`;
  const { data, error } = await supabaseAdmin.storage.from(SOURCE_BUCKET).createSignedUploadUrl(objectPath);
  if (error || !data) {
    throw new Error(error?.message || "Не удалось подготовить ссылку для загрузки");
  }
  return {
    path: objectPath,
    token: data.token,
    signedUrl: toBrowserUrl(data.signedUrl),
  };
}

/** Запускает задачу монтажа: проверяет клипы, списывает кредиты (у админов тоже) и запускает сборку в фоне. */
export async function startVideoMontageJob(input: {
  userId: string;
  clips: MontageClipInput[];
  brief: Partial<MontageBrief>;
}): Promise<{ ok: true; jobId: string; creditsCharged: number; balance: number } | { ok: false; error: string }> {
  const brief = normalizeMontageBrief(input.brief);
  const sortedClips = [...input.clips].sort((a, b) => a.order - b.order);
  const check = validateMontageClips(sortedClips);
  if (!check.ok) return check;

  // Проверяем, что все пути принадлежат текущему пользователю
  const expectedPrefix = `${input.userId}/montage/`;
  for (const clip of sortedClips) {
    if (!clip.storagePath.startsWith(expectedPrefix) || clip.storagePath.includes("..")) {
      return { ok: false, error: "Некорректный путь к загруженному клипу" };
    }
  }

  const price = estimateMontageCredits({
    totalDurationSec: check.totalDurationSec,
    includeSubtitles: brief.includeSubtitles,
    includeInserts: brief.includeInserts,
    includeMusic: brief.includeMusic,
  });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const debit = await debitCredits(supabaseAdmin, input.userId, price.total, "video-montage");
  if (!debit.ok) {
    if (debit.reason === "insufficient") {
      return { ok: false, error: `Недостаточно кредитов: нужно ${price.total}` };
    }
    return { ok: false, error: "Не удалось списать кредиты - попробуй ещё раз" };
  }

  const jobId = randomUUID();
  const { error: insErr } = await supabaseAdmin.from("video_montage_jobs").insert({
    id: jobId,
    user_id: input.userId,
    status: "processing",
    stage: "Скачиваю исходники",
    progress: 8,
    clips_json: sortedClips,
    brief_json: brief,
    credits_charged: price.total,
    credits_refunded: false,
  } as never);

  if (insErr) {
    await refundCredits(supabaseAdmin, input.userId, price.total, "video-montage:init-failed");
    return { ok: false, error: "Не удалось создать задачу монтажа" };
  }

  void runMontagePipeline(jobId, input.userId, sortedClips, brief, price.total);

  return {
    ok: true,
    jobId,
    creditsCharged: price.total,
    balance: debit.balance,
  };
}

async function runMontagePipeline(
  jobId: string,
  userId: string,
  clips: MontageClipInput[],
  initialBrief: MontageBrief,
  creditsCharged: number,
): Promise<void> {
  let brief = initialBrief;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-montage-"));

  try {
    // 1. Скачиваем клипы и определяем реальные параметры через ffprobe
    await updateJob(jobId, { stage: "Скачиваю и проверяю клипы", progress: 12 });
    const localPaths: string[] = [];
    const probes: ProbedClip[] = [];

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const { data: signed, error: signErr } = await supabaseAdmin.storage
        .from(SOURCE_BUCKET)
        .createSignedUrl(clip.storagePath, 900);
      if (signErr || !signed?.signedUrl) {
        throw new Error("Не удалось прочитать один из загруженных клипов");
      }
      const ext = sanitizeVideoExt(clip.fileName);
      const localPath = path.join(tmpDir, `clip-${i}.${ext}`);
      await downloadToFile(signed.signedUrl, localPath);
      const p = await probeClip(localPath);
      if (p.durationSec <= 0) throw new Error(`Не удалось прочитать видео «${clip.fileName}»`);
      localPaths.push(localPath);
      probes.push(p);
    }

    // 2. Анализ речи и пауз
    await updateJob(jobId, { stage: "Распознаю речь и паузы", progress: 28 });
    const transcripts: ClipTranscript[] = [];
    let speechDetected = false;

    for (let i = 0; i < localPaths.length; i++) {
      const localPath = localPaths[i]!;
      const p = probes[i]!;
      const audible = p.hasAudio && p.meanVolumeDb > -52;
      if (!audible) {
        transcripts.push({
          clipIndex: i,
          durationSec: p.durationSec,
          hasSpeech: false,
          text: "",
          segments: [],
          silences: [],
        });
        continue;
      }

      const audioPath = path.join(tmpDir, `audio-${i}.mp3`);
      const audioOk = await runCmd(
        "ffmpeg",
        ["-y", "-i", localPath, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audioPath],
        tmpDir,
        60_000,
      )
        .then(() => true)
        .catch(() => false);

      const [stt, detectedSilences] = await Promise.all([
        audioOk ? transcribeClipAudio(audioPath, p.durationSec) : Promise.resolve({ text: "", segments: [] }),
        detectSilences(localPath),
      ]);

      const hasSpeech = stt.segments.length > 0 && stt.text.length >= 2;
      if (hasSpeech) speechDetected = true;
      const sceneChanges = hasSpeech ? await detectSceneChanges(localPath) : [];
      transcripts.push({
        clipIndex: i,
        durationSec: p.durationSec,
        hasSpeech,
        text: stt.text,
        segments: stt.segments,
        silences: detectedSilences.map((silence) => ({
          start: Math.min(silence.start, p.durationSec),
          end: Math.min(silence.end, p.durationSec),
        })),
        sceneChanges,
      });
    }

    // 3. Строим план монтажа
    await updateJob(jobId, {
      stage: speechDetected ? "Выбираю лучшие дубли и убираю паузы" : "Подбираю динамичные фрагменты под музыку",
      progress: 48,
      speech_detected: speechDetected,
    });

    const plan: MontagePlan = speechDetected
      ? await buildSpeechMontagePlan(transcripts, brief)
      : buildSilentMusicMontagePlan(
          probes.map((p) => p.durationSec),
          brief,
        );

    if (plan.segments.length === 0) {
      throw new Error("Не удалось собрать фрагменты из загруженных клипов");
    }

    await updateJob(jobId, { stage: "Проверяю текст в исходных видео", progress: 55 });
    let sourceTextDetected = false;
    const usedClips = new Set(plan.segments.map((seg) => seg.clipIndex));
    for (let i = 0; i < localPaths.length; i++) {
      if (!usedClips.has(i)) continue;
      const found = await cachedTextDetection(clips[i]!.storagePath, () =>
        detectBurnedInMontageText(localPaths[i]!, probes[i]!.durationSec, tmpDir, "detect-" + i),
      );
      if (found) {
        sourceTextDetected = true;
        break;
      }
    }
    plan.sourceTextDetected = sourceTextDetected;
    const resolvedBrief = resolveMontageSubtitles(brief, sourceTextDetected);
    if (resolvedBrief.includeSubtitles !== brief.includeSubtitles) {
      const duration = clips.reduce((sum, c) => sum + Math.max(0, Number(c.durationSec) || 0), 0);
      const before = estimateMontageCredits({ totalDurationSec: duration, ...brief });
      const after = estimateMontageCredits({ totalDurationSec: duration, ...resolvedBrief });
      const difference = Math.min(creditsCharged, Math.max(0, before.total - after.total));
      if (difference > 0) {
        const refund = await refundCredits(supabaseAdmin, userId, difference, "video-montage:source-text:" + jobId);
        if (refund.ok) creditsCharged -= difference;
      }
      brief = resolvedBrief;
    }
    if (sourceTextDetected) {
      await updateJob(jobId, { brief_json: brief, plan_json: plan, credits_charged: creditsCharged });
    }

    // 4. Нарезаем сегменты в 1080x1920 30fps (с опциональными динамическими зум-врезками) и склеиваем в base.mp4
    await updateJob(jobId, { stage: "Собираю ролик 1080×1920", progress: 65, plan_json: plan });
    const segmentFiles: string[] = [];

    for (let i = 0; i < plan.segments.length; i++) {
      const seg = plan.segments[i]!;
      const srcPath = localPaths[seg.clipIndex]!;
      const srcProbe = probes[seg.clipIndex]!;
      const segOut = path.join(tmpDir, "seg-" + i + ".mp4");
      await renderMontageSegment({
        srcPath,
        outPath: segOut,
        startSec: seg.startSec,
        endSec: seg.endSec,
        hasAudio: srcProbe.hasAudio,
        isHighlight: Boolean(seg.isHighlight) && brief.includeInserts,
        sourceTextDetected,
      });
      segmentFiles.push(segOut);
    }

    const basePath = path.join(tmpDir, "base.mp4");
    if (segmentFiles.length === 1) {
      await fs.copyFile(segmentFiles[0]!, basePath);
    } else {
      const listPath = path.join(tmpDir, "concat.txt");
      const listBody = segmentFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n");
      await fs.writeFile(listPath, listBody, "utf8");
      await runCmd(
        "ffmpeg",
        ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", "-movflags", "+faststart", basePath],
        tmpDir,
        120_000,
      );
    }

    const syncedBasePath = path.join(tmpDir, "base-synced.mp4");
    const plannedDuration = plan.segments.reduce(
      (sum, seg) => sum + Math.max(1, Math.round((seg.endSec - seg.startSec) * 30)) / 30,
      0,
    );
    await synchronizeMontageAV(basePath, syncedBasePath, plannedDuration);
    await fs.copyFile(syncedBasePath, basePath);

    // Сохраняем чистую основу base.mp4 для мгновенного постредактора без повторной загрузки
    const baseStoragePath = `${userId}/montage-cache/${jobId}/base.mp4`;
    const baseBuf = await fs.readFile(basePath);
    await supabaseAdmin.storage
      .from(SOURCE_BUCKET)
      .upload(baseStoragePath, baseBuf, { contentType: "video/mp4", upsert: true });

    // 5. Накладываем субтитры и музыку
    await updateJob(jobId, { stage: "Накладываю субтитры и музыку", progress: 84, base_video_path: baseStoragePath });
    const finalPath = path.join(tmpDir, "final.mp4");
    const { durationSec } = await applyOverlaysAndMusic({
      baseVideoPath: basePath,
      outPath: finalPath,
      tmpDir,
      brief,
      subtitles: plan.subtitles,
      speechDetected,
      trimStartSec: 0,
      trimEndSec: null,
    });

    // 6. Чистим метаданные, загружаем в GENERATED_BUCKET и сохраняем в «Мой контент»
    await updateJob(jobId, { stage: "Сохраняю в «Мой контент»", progress: 94 });
    const { stripVideoMetadataBytes } = await import("./video-metadata-strip.server");
    const finalBuf = stripVideoMetadataBytes(new Uint8Array(await fs.readFile(finalPath)), "montage-final");

    const contentId = randomUUID();
    const outputStoragePath = `${userId}/${contentId}.mp4`;
    const { error: upErr } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .upload(outputStoragePath, finalBuf, { contentType: "video/mp4", upsert: true });
    if (upErr) throw new Error("Не удалось сохранить готовый ролик");

    const title = brief.firstPhrase || brief.goal || "Монтаж из твоих видео";
    const nowIso = new Date().toISOString();
    await supabaseAdmin.from("generated_content").insert({
      id: contentId,
      user_id: userId,
      kind: "video",
      model: MONTAGE_MODEL_ID,
      prompt: title.slice(0, 160),
      params: {
        montageJobId: jobId,
        clipsCount: clips.length,
        speechDetected,
        subtitles: brief.includeSubtitles,
        subtitleStyle: brief.subtitleStyle,
        music: brief.includeMusic,
        inserts: brief.includeInserts,
        duration: Math.round(durationSec),
      },
      status: "ready",
      file_path: outputStoragePath,
      aspect: "9:16",
      hidden: false,
      finished_at: nowIso,
    } as never);

    await updateJob(jobId, {
      status: "ready",
      stage: "Готово",
      progress: 100,
      output_path: outputStoragePath,
      output_duration_sec: durationSec,
      generated_content_id: contentId,
      completed_at: nowIso,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Не удалось собрать ролик";
    console.error("video-montage pipeline failed", jobId, msg);
    await refundCredits(supabaseAdmin, userId, creditsCharged, `video-montage:failed:${jobId}`).catch(() => undefined);
    await updateJob(jobId, {
      status: "failed",
      stage: "Ошибка сборки",
      error: msg.slice(0, 240),
      credits_refunded: true,
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Возвращает текущее состояние задачи монтажа с подписанной ссылкой на готовый ролик. */
export async function getVideoMontageJob(
  userId: string,
  jobId: string,
): Promise<{ ok: true; job: MontageJobSnapshot } | { ok: false; error: string }> {
  if (!UUID_RE.test(jobId)) return { ok: false, error: "Некорректный ID задачи" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("video_montage_jobs")
    .select("*")
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return { ok: false, error: "Задача монтажа не найдена" };

  const row = data as {
    id: string;
    status: "queued" | "processing" | "ready" | "failed";
    stage: string;
    progress: number;
    credits_charged: number;
    credits_refunded: boolean;
    speech_detected: boolean;
    brief_json: Partial<MontageBrief>;
    clips_json: MontageClipInput[];
    plan_json: MontagePlan | null;
    output_path: string | null;
    output_duration_sec: number | null;
    generated_content_id: string | null;
    trim_start_sec: number | null;
    trim_end_sec: number | null;
    error: string | null;
    created_at: string;
    completed_at: string | null;
  };

  let coverUrl: string | null = null;
  if (row.plan_json?.cover?.path) {
    const { data: signedCover } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .createSignedUrl(row.plan_json.cover.path, 4 * 3600);
    if (signedCover?.signedUrl) coverUrl = toBrowserUrl(signedCover.signedUrl);
  }
  const coverCandidates: Array<{ sec: number; url: string }> = [];
  for (const cand of row.plan_json?.coverCandidates ?? []) {
    const { data: signedCand } = await supabaseAdmin.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(cand.path, 4 * 3600);
    if (signedCand?.signedUrl) coverCandidates.push({ sec: Number(cand.sec), url: toBrowserUrl(signedCand.signedUrl) });
  }

  let outputUrl: string | null = null;
  if (row.output_path) {
    const { data: signed } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .createSignedUrl(row.output_path, 4 * 3600);
    if (signed?.signedUrl) outputUrl = toBrowserUrl(signed.signedUrl);
  }

  return {
    ok: true,
    job: {
      id: row.id,
      status: row.status,
      stage: row.stage,
      progress: Number(row.progress ?? 0),
      creditsCharged: Number(row.credits_charged ?? 0),
      creditsRefunded: Boolean(row.credits_refunded),
      speechDetected: Boolean(row.speech_detected),
      brief: normalizeMontageBrief(row.brief_json),
      clips: Array.isArray(row.clips_json) ? row.clips_json : [],
      plan: row.plan_json ?? null,
      outputUrl,
      outputDurationSec: row.output_duration_sec !== null ? Number(row.output_duration_sec) : null,
      generatedContentId: row.generated_content_id ?? null,
      trimStartSec: Number(row.trim_start_sec ?? 0),
      trimEndSec: row.trim_end_sec !== null ? Number(row.trim_end_sec) : null,
      error: row.error ?? null,
      createdAt: row.created_at,
      completedAt: row.completed_at ?? null,
      coverUrl,
      coverTitle: row.plan_json?.cover?.title ?? null,
      coverFrameSec: row.plan_json?.cover ? Number(row.plan_json.cover.frameSec) : null,
      coverCandidates,
      defaultCoverTitle: defaultMontageCoverTitle(normalizeMontageBrief(row.brief_json), row.plan_json),
    },
  };
}

/**
 * Постредактор готового монтажа без повторной загрузки клипов:
 * меняет стиль субтитров, включение субтитров/музыки/настроения, первую фразу или тримминг начала/конца.
 */
export async function reeditVideoMontageJob(input: {
  userId: string;
  jobId: string;
  briefPatch: Partial<MontageBrief>;
  trimStartSec?: number;
  trimEndSec?: number | null;
}): Promise<{ ok: true; job: MontageJobSnapshot; creditsCharged: number; balance: number } | { ok: false; error: string }> {
  if (!UUID_RE.test(input.jobId)) return { ok: false, error: "Некорректный ID задачи" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("video_montage_jobs")
    .select("*")
    .eq("id", input.jobId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (error || !data) return { ok: false, error: "Задача монтажа не найдена" };

  const row = data as {
    id: string;
    base_video_path: string | null;
    brief_json: Partial<MontageBrief>;
    plan_json: MontagePlan | null;
    speech_detected: boolean;
    clips_json: MontageClipInput[];
    credits_charged: number;
  };

  if (!row.base_video_path || !row.plan_json) {
    return { ok: false, error: "Основа ролика недоступна - запусти сборку заново" };
  }

  const reeditCost = estimateMontageReeditCredits();
  const debit = await debitCredits(supabaseAdmin, input.userId, reeditCost, `video-montage:reedit:${input.jobId}`);
  if (!debit.ok) {
    return {
      ok: false,
      error: debit.reason === "insufficient" ? `Недостаточно кредитов: нужно ${reeditCost}` : "Не удалось списать кредиты",
    };
  }

  const nextBrief = normalizeMontageBrief({ ...row.brief_json, ...input.briefPatch });
  if (row.plan_json.sourceTextDetected && input.briefPatch.includeSubtitles !== undefined) {
    nextBrief.subtitlesOverride = Boolean(input.briefPatch.includeSubtitles);
  }
  const trimStart = Math.max(0, Number(input.trimStartSec ?? 0) || 0);
  const trimEnd =
    input.trimEndSec !== undefined && input.trimEndSec !== null && Number.isFinite(Number(input.trimEndSec))
      ? Number(input.trimEndSec)
      : null;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-montage-reedit-"));
  try {
    const { data: signedBase, error: signErr } = await supabaseAdmin.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(row.base_video_path, 600);
    if (signErr || !signedBase?.signedUrl) throw new Error("Не удалось загрузить основу ролика");

    const basePath = path.join(tmpDir, "base.mp4");
    await downloadToFile(signedBase.signedUrl, basePath);

    const finalPath = path.join(tmpDir, "final.mp4");
    const { durationSec } = await applyOverlaysAndMusic({
      baseVideoPath: basePath,
      outPath: finalPath,
      tmpDir,
      brief: nextBrief,
      subtitles: row.plan_json.subtitles ?? [],
      speechDetected: Boolean(row.speech_detected),
      trimStartSec: trimStart,
      trimEndSec: trimEnd,
    });

    const { stripVideoMetadataBytes } = await import("./video-metadata-strip.server");
    const finalBuf = stripVideoMetadataBytes(new Uint8Array(await fs.readFile(finalPath)), "montage-reedit");

    const contentId = randomUUID();
    const outputStoragePath = `${input.userId}/${contentId}.mp4`;
    const { error: upErr } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .upload(outputStoragePath, finalBuf, { contentType: "video/mp4", upsert: true });
    if (upErr) throw new Error("Не удалось сохранить обновлённый ролик");

    const title = (nextBrief.firstPhrase || nextBrief.goal || "Монтаж из твоих видео") + " (правка)";
    const nowIso = new Date().toISOString();
    await supabaseAdmin.from("generated_content").insert({
      id: contentId,
      user_id: input.userId,
      kind: "video",
      model: MONTAGE_MODEL_ID,
      prompt: title.slice(0, 160),
      params: {
        montageJobId: input.jobId,
        reedit: true,
        clipsCount: Array.isArray(row.clips_json) ? row.clips_json.length : 0,
        speechDetected: Boolean(row.speech_detected),
        subtitles: nextBrief.includeSubtitles,
        subtitleStyle: nextBrief.subtitleStyle,
        music: nextBrief.includeMusic,
        duration: Math.round(durationSec),
      },
      status: "ready",
      file_path: outputStoragePath,
      aspect: "9:16",
      hidden: false,
      finished_at: nowIso,
    } as never);

    await updateJob(input.jobId, {
      status: "ready",
      stage: "Готово (обновлено)",
      progress: 100,
      brief_json: nextBrief,
      output_path: outputStoragePath,
      output_duration_sec: durationSec,
      generated_content_id: contentId,
      trim_start_sec: trimStart,
      trim_end_sec: trimEnd,
      credits_charged: Number(row.credits_charged ?? 0) + reeditCost,
      completed_at: nowIso,
    });

    const refreshed = await getVideoMontageJob(input.userId, input.jobId);
    if (!refreshed.ok) throw new Error(refreshed.error);
    return {
      ok: true,
      job: refreshed.job,
      creditsCharged: reeditCost,
      balance: debit.balance,
    };
  } catch (err) {
    await refundCredits(supabaseAdmin, input.userId, reeditCost, `video-montage:reedit-failed:${input.jobId}`).catch(() => undefined);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось пересобрать ролик",
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
