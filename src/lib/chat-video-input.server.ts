/**
 * Видео из вложений «Чата» -> извлечение ключевых кадров для vision-анализа OKI.
 * Сообщение хранит строки «Вложение: имя [video]: storage://chat-attachments/<uid>/...».
 * Здесь отделяем ВСЕ видео-вложения по порядку (Видео 1, Видео 2, Видео 3...), скачиваем
 * только свои файлы пользователя из приватного бакета, вытаскиваем через ffmpeg по 2-3 кадра
 * из каждого ролика и отдаём модели с точной привязкой номеров кадров к каждому видео.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  CHAT_ATTACH_BUCKET,
  STORAGE_REF_PREFIX,
  splitChatAttachments,
  type ParsedChatAttachment,
} from "./chat-attachment-parse";
import { isOwnChatPath } from "./chat-image-input.server";

const execFileAsync = promisify(execFile);

export const MAX_CHAT_VIDEOS = 6;
/** Предел на один видеофайл при извлечении кадров на сервере. */
export const MAX_CHAT_VIDEO_BYTES = 100 * 1024 * 1024;

export type ChatVideoRef = {
  /** Порядковый номер видео для пользователя и модели (1, 2, 3...). */
  index: number;
  name: string;
  /** Путь внутри бакета chat-attachments. */
  path: string;
};

export type PreparedChatVideos = {
  /** Текст сообщения без строк видео-вложений (строки картинок и файлов сохраняются). */
  text: string;
  /** Все видео-вложения по порядку (до MAX_CHAT_VIDEOS). */
  videos: ChatVideoRef[];
  /** Сколько видео приложено всего. */
  videoCount: number;
};

export type LoadedChatVideoSummary = {
  index: number;
  name: string;
  durationSec: number | null;
  frameStart: number | null;
  frameEnd: number | null;
  frameCount: number;
};

export type LoadedChatVideos = {
  /** Кадры (data:image/jpeg;base64,...) по порядку видео. */
  frames: string[];
  summaries: LoadedChatVideoSummary[];
};

export type ChatVideoDownload = (path: string) => Promise<{ bytes: Uint8Array; type: string } | null>;
export type ChatVideoFrameExtractor = (
  bytes: Uint8Array,
  name: string,
  maxFrames: number,
) => Promise<{ frames: string[]; durationSec: number | null }>;

/** Отделяет ВСЕ видео-вложения (storage://) от текста сообщения, сохраняя их порядок. */
export function prepareChatVideos(question: string): PreparedChatVideos {
  const keep: string[] = [];
  const videos: ChatVideoRef[] = [];
  let videoCount = 0;
  for (const line of question.split("\n")) {
    const parsed: ParsedChatAttachment | undefined = splitChatAttachments(line).attachments[0];
    if (parsed && parsed.kind === "video" && parsed.url?.startsWith(STORAGE_REF_PREFIX)) {
      videoCount += 1;
      if (videos.length < MAX_CHAT_VIDEOS) {
        videos.push({
          index: videoCount,
          name: parsed.name || `video-${videoCount}.mp4`,
          path: parsed.url.slice(STORAGE_REF_PREFIX.length),
        });
      }
    } else {
      keep.push(line);
    }
  }
  return {
    text: videoCount ? keep.join("\n").trim() : question,
    videos,
    videoCount,
  };
}

async function downloadVideoFromStorage(path: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from(CHAT_ATTACH_BUCKET).download(path);
  if (error || !data) return null;
  return { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type };
}

function pickFrameTimestamps(durationSec: number | null, maxFrames: number): number[] {
  const count = Math.max(1, Math.min(4, maxFrames));
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0.6) {
    return count === 1 ? [0] : [0, 0.3].slice(0, count);
  }
  const safeDur = Math.min(durationSec, 180);
  if (count === 1) return [Number((safeDur * 0.3).toFixed(2))];
  if (count === 2) return [Number((safeDur * 0.2).toFixed(2)), Number((safeDur * 0.75).toFixed(2))];
  const ratios = count === 3 ? [0.15, 0.5, 0.85] : [0.1, 0.35, 0.65, 0.88];
  return ratios.map((r) => Number(Math.max(0.1, Math.min(safeDur - 0.1, safeDur * r)).toFixed(2)));
}

async function extractFramesWithFfmpeg(
  bytes: Uint8Array,
  name: string,
  maxFrames: number,
): Promise<{ frames: string[]; durationSec: number | null }> {
  const dir = await mkdtemp(join(tmpdir(), "oki-chat-vid-"));
  try {
    const ext = name.toLowerCase().endsWith(".mov") ? ".mov" : name.toLowerCase().endsWith(".webm") ? ".webm" : ".mp4";
    const videoPath = join(dir, "input" + ext);
    await writeFile(videoPath, bytes);

    let durationSec: number | null = null;
    try {
      const { stdout } = await execFileAsync(
        "ffprobe",
        ["-v", "error", "-show_entries", "format=duration", "-of", "json", videoPath],
        { timeout: 10_000 },
      );
      const parsed = JSON.parse(stdout || "{}") as { format?: { duration?: string } };
      const rawDur = Number(parsed.format?.duration);
      if (Number.isFinite(rawDur) && rawDur > 0) durationSec = Math.round(rawDur * 10) / 10;
    } catch {
      /* ffprobe недоступен или метаданные не читаются */
    }

    const timestamps = pickFrameTimestamps(durationSec, maxFrames);
    const frames: string[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const framePath = join(dir, `frame-${i}.jpg`);
      try {
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-ss",
            String(timestamps[i]),
            "-i",
            videoPath,
            "-frames:v",
            "1",
            "-vf",
            "scale='min(640,iw)':-2",
            "-q:v",
            "5",
            framePath,
          ],
          { timeout: 12_000 },
        );
        const buf = await readFile(framePath);
        if (buf.length > 0) frames.push("data:image/jpeg;base64," + buf.toString("base64"));
      } catch {
        /* пропускаем неудачный кадр */
      }
    }
    return { frames, durationSec };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Извлекает ключевые кадры из КАЖДОГО приложенного видео пользователя (с проверкой владельца пути).
 * imageOffset - сколько обычных изображений уже идёт перед кадрами видео.
 */
export async function loadChatVideoFrames(
  userId: string,
  videos: readonly ChatVideoRef[],
  options?: {
    imageOffset?: number;
    download?: ChatVideoDownload;
    extractFrames?: ChatVideoFrameExtractor;
  },
): Promise<LoadedChatVideos> {
  const download = options?.download ?? downloadVideoFromStorage;
  const extractFrames = options?.extractFrames ?? extractFramesWithFfmpeg;
  const framesPerVideo = videos.length <= 3 ? 3 : 2;
  const allFrames: string[] = [];
  const summaries: LoadedChatVideoSummary[] = [];
  let cursor = (options?.imageOffset ?? 0) + 1;

  for (const video of videos.slice(0, MAX_CHAT_VIDEOS)) {
    if (!isOwnChatPath(userId, video.path)) {
      summaries.push({
        index: video.index,
        name: video.name,
        durationSec: null,
        frameStart: null,
        frameEnd: null,
        frameCount: 0,
      });
      continue;
    }
    try {
      const file = await download(video.path);
      if (!file || file.bytes.length === 0 || file.bytes.length > MAX_CHAT_VIDEO_BYTES) {
        summaries.push({
          index: video.index,
          name: video.name,
          durationSec: null,
          frameStart: null,
          frameEnd: null,
          frameCount: 0,
        });
        continue;
      }
      const extracted = await extractFrames(file.bytes, video.name, framesPerVideo);
      if (extracted.frames.length > 0) {
        const frameStart = cursor;
        const frameEnd = cursor + extracted.frames.length - 1;
        cursor = frameEnd + 1;
        allFrames.push(...extracted.frames);
        summaries.push({
          index: video.index,
          name: video.name,
          durationSec: extracted.durationSec,
          frameStart,
          frameEnd,
          frameCount: extracted.frames.length,
        });
      } else {
        summaries.push({
          index: video.index,
          name: video.name,
          durationSec: extracted.durationSec,
          frameStart: null,
          frameEnd: null,
          frameCount: 0,
        });
      }
    } catch {
      summaries.push({
        index: video.index,
        name: video.name,
        durationSec: null,
        frameStart: null,
        frameEnd: null,
        frameCount: 0,
      });
    }
  }

  return { frames: allFrames, summaries };
}

/** Формирует индексированное описание всех загруженных видео и привязку кадров для модели. */
export function questionWithVideos(
  baseText: string,
  prepared: PreparedChatVideos,
  loaded: LoadedChatVideos,
  lang: "ru" | "en" = "ru",
): string {
  if (prepared.videoCount === 0) return baseText;
  const en = lang === "en";
  const lines: string[] = [];
  lines.push(
    en
      ? `Attached videos: ${prepared.videoCount}. Frames extracted in order:`
      : `К сообщению приложено видео: ${prepared.videoCount}. Кадры из каждого ролика идут по порядку:`,
  );
  for (const s of loaded.summaries) {
    const dur = s.durationSec ? (en ? `, ~${Math.round(s.durationSec)}s` : `, ~${Math.round(s.durationSec)} сек`) : "";
    if (s.frameCount > 0 && s.frameStart !== null && s.frameEnd !== null) {
      const range = s.frameStart === s.frameEnd ? `${s.frameStart}` : `${s.frameStart}-${s.frameEnd}`;
      lines.push(
        en
          ? `- Video ${s.index} («${s.name}»${dur}): image frames ${range}`
          : `- Видео ${s.index} («${s.name}»${dur}): кадры ${range}`,
      );
    } else {
      lines.push(
        en
          ? `- Video ${s.index} («${s.name}»${dur}): frames could not be extracted - do not guess its contents, state this honestly.`
          : `- Видео ${s.index} («${s.name}»${dur}): кадры не удалось извлечь - не выдумывай содержание этого ролика, честно скажи об этом.`,
      );
    }
  }
  const omitted = prepared.videoCount - prepared.videos.length;
  if (omitted > 0) {
    lines.push(
      en
        ? `Note: ${omitted} more video(s) exceeded the per-message limit of ${MAX_CHAT_VIDEOS}.`
        : `Ещё ${omitted} видео сверх лимита (${MAX_CHAT_VIDEOS} за сообщение) не были разобраны - скажи об этом коротко.`,
    );
  }
  const body =
    baseText.trim() ||
    (en
      ? "Analyze all attached videos, describe each one briefly, pick the best one for Reels and explain why."
      : "Проанализируй все приложенные видео, кратко опиши каждое, выбери лучшее для Reels и объясни выбор.");
  return [body, ...lines].join("\n");
}
