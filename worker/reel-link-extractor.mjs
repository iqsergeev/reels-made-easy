/**
 * Извлечение медиа для «Повторить ролик по ссылке» (MVP):
 * 1) Парсит ссылку Instagram Reels (/reel/..., /reels/..., /p/...).
 * 2) Скачивает mp4: сначала через публичную страницу встраивания (как scenario-collector.mjs),
 *    запасной путь - yt-dlp. Длина ограничена MAX_DURATION_SEC (90 с).
 * 3) Нарезает 8-12 ключевых кадров (JPEG base64 data URL) через ffmpeg с учётом склеек (cut-detect.mjs).
 * 4) Проверяет наличие лица в кадре (face-detect.mjs) и извлекает аудиодорожку (если есть речь).
 * 5) Сразу удаляет временный mp4 и рабочую папку в finally.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { EMBED_UA, embedCaption, embedVideoUrl } from "./scenario-collector.mjs";

const execute = promisify(execFile);

export const MAX_DURATION_SEC = 90;
export const MIN_KEYFRAMES = 8;
export const MAX_KEYFRAMES = 12;
export const MAX_MP4_BYTES = 80 * 1024 * 1024;

const IG_REEL_RE =
  /^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]{5,40})(?:\/|\?|$)/i;

/** Разбор и валидация ссылки на Instagram Reels / пост с видео. */
export function parseInstagramReelUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: false, error: "empty" };
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : "https://" + trimmed;
  const m = IG_REEL_RE.exec(normalized);
  if (!m) return { ok: false, error: "invalid_url" };
  const code = m[1];
  const kind = /\/p\//i.test(normalized) ? "post" : "reel";
  return {
    ok: true,
    code,
    kind,
    canonicalUrl: "https://www.instagram.com/" + (kind === "post" ? "p" : "reel") + "/" + code + "/",
  };
}

/** Рассчитать 8-12 таймингов для извлечения ключевых кадров с учётом склеек. */
export function computeKeyframeTimestamps(durationSec, cutTimestamps = [], targetCount = 10) {
  const dur = Math.max(1, Math.min(MAX_DURATION_SEC, Number(durationSec) || 10));
  const count = Math.max(MIN_KEYFRAMES, Math.min(MAX_KEYFRAMES, Math.round(targetCount)));
  const picks = new Set();

  // Добавляем точки сразу после обнаруженных склеек (смещение +0.25с для чистого кадра).
  for (const t of cutTimestamps) {
    if (Number.isFinite(t) && t > 0.2 && t < dur - 0.2) {
      picks.add(Number(Math.min(dur - 0.1, t + 0.25).toFixed(2)));
    }
    if (picks.size >= Math.floor(count / 2)) break;
  }

  // Добираем равномерно по всей длительности.
  for (let i = 0; i < count && picks.size < count; i++) {
    const ratio = (i + 0.5) / count;
    const ts = Number(Math.max(0.15, Math.min(dur - 0.15, dur * ratio)).toFixed(2));
    picks.add(ts);
  }

  return [...picks].sort((a, b) => a - b).slice(0, MAX_KEYFRAMES);
}

/** Безопасная очистка временной директории (исходный mp4 удаляется сразу после разбора). */
export async function cleanupTempDir(dir) {
  if (!dir) return;
  try {
    await rm(dir, { recursive: true, force: true });
  } catch {
    /* уже удалено */
  }
}

async function probeMedia(videoPath, ffprobe = "ffprobe") {
  try {
    const { stdout } = await execute(
      ffprobe,
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", videoPath],
      { timeout: 15_000 },
    );
    const parsed = JSON.parse(stdout || "{}");
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const duration = Number(parsed?.format?.duration) || 0;
    const hasAudio = streams.some((s) => s.codec_type === "audio");
    const videoStream = streams.find((s) => s.codec_type === "video");
    return {
      durationSec: Math.min(MAX_DURATION_SEC, Math.max(1, Math.round(duration * 10) / 10 || 10)),
      hasAudio,
      width: Number(videoStream?.width) || 720,
      height: Number(videoStream?.height) || 1280,
    };
  } catch {
    return { durationSec: 12, hasAudio: false, width: 720, height: 1280 };
  }
}

/** Обнаружение склеек через ffmpeg scene filter (быстрая оценка для таймингов кадров). */
async function detectSceneCuts(videoPath, ffmpeg = "ffmpeg") {
  try {
    const { stderr } = await execute(
      ffmpeg,
      [
        "-hide_banner",
        "-i",
        videoPath,
        "-t",
        String(MAX_DURATION_SEC),
        "-vf",
        "select='gt(scene,0.32)',showinfo",
        "-f",
        "null",
        "-",
      ],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const cuts = [];
    const re = /pts_time:([0-9.]+)/g;
    let m;
    while ((m = re.exec(stderr || "")) !== null) {
      const t = Number(m[1]);
      if (Number.isFinite(t) && t > 0.3 && t < MAX_DURATION_SEC) cuts.push(Number(t.toFixed(2)));
    }
    return cuts.slice(0, 20);
  } catch {
    return [];
  }
}

async function downloadViaEmbed(code, outPath, fetcher = fetch) {
  const embedUrl = `https://www.instagram.com/reel/${code}/embed/captioned/`;
  const res = await fetcher(embedUrl, {
    headers: { "User-Agent": EMBED_UA, "Accept-Language": "ru-RU,ru;q=0.9" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return { ok: false, caption: "", error: `embed_http_${res.status}` };
  const html = await res.text();
  const caption = embedCaption(html);
  const videoUrl = embedVideoUrl(html);
  if (!videoUrl) return { ok: false, caption, error: "embed_no_video" };

  const mediaRes = await fetcher(videoUrl, {
    headers: { "User-Agent": EMBED_UA },
    signal: AbortSignal.timeout(30_000),
  });
  if (!mediaRes.ok) return { ok: false, caption, error: `video_http_${mediaRes.status}` };
  const buf = Buffer.from(await mediaRes.arrayBuffer());
  if (!buf.length || buf.length > MAX_MP4_BYTES) {
    return { ok: false, caption, error: "video_size_invalid" };
  }
  await writeFile(outPath, buf);
  return { ok: true, caption, source: "embed" };
}

async function downloadViaYtDlp(canonicalUrl, outPath, ytdlp = "yt-dlp") {
  await execute(
    ytdlp,
    [
      "--no-playlist",
      "--max-filesize",
      "80M",
      "-f",
      "best[ext=mp4]/best",
      "-o",
      outPath,
      canonicalUrl,
    ],
    { timeout: 45_000 },
  );
  const st = await stat(outPath);
  if (!st.size || st.size > MAX_MP4_BYTES) throw new Error("yt_dlp_size_invalid");
  return { ok: true, source: "yt-dlp" };
}

/**
 * Полное извлечение медиа из ссылки Instagram Reels или локального mp4-буфера.
 * Возвращает { frames, timestamps, cutTimestamps, durationSec, caption, hasFace, audioBuffer, source }.
 * Исходный mp4 гарантированно удаляется в finally.
 */
export async function extractReelLinkMedia({
  url = null,
  mp4Buffer = null,
  fetcher = fetch,
  ffmpeg = "ffmpeg",
  ffprobe = "ffprobe",
  ytdlp = "yt-dlp",
  detectFaceFn = null,
} = {}) {
  const dir = await mkdtemp(join(tmpdir(), "xreels-link-"));
  const videoPath = join(dir, "source.mp4");
  let caption = "";
  let source = "upload";

  try {
    if (mp4Buffer && mp4Buffer.length > 0) {
      if (mp4Buffer.length > MAX_MP4_BYTES) {
        return { ok: false, error: "file_too_large" };
      }
      await writeFile(videoPath, mp4Buffer);
      source = "upload";
    } else if (url) {
      const parsed = parseInstagramReelUrl(url);
      if (!parsed.ok) return { ok: false, error: parsed.error };

      let downloaded = false;
      try {
        const emb = await downloadViaEmbed(parsed.code, videoPath, fetcher);
        caption = emb.caption || "";
        if (emb.ok) {
          downloaded = true;
          source = "embed";
        }
      } catch {
        /* переходим на запасной yt-dlp */
      }

      if (!downloaded) {
        try {
          await downloadViaYtDlp(parsed.canonicalUrl, videoPath, ytdlp);
          downloaded = true;
          source = "yt-dlp";
        } catch {
          return { ok: false, error: "download_failed", caption };
        }
      }
    } else {
      return { ok: false, error: "no_input" };
    }

    const meta = await probeMedia(videoPath, ffprobe);
    const cutTimestamps = await detectSceneCuts(videoPath, ffmpeg);
    const timestamps = computeKeyframeTimestamps(meta.durationSec, cutTimestamps, 10);

    const frames = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const framePath = join(dir, `frame-${i}.jpg`);
      try {
        await execute(
          ffmpeg,
          [
            "-y",
            "-loglevel",
            "error",
            "-ss",
            String(ts),
            "-i",
            videoPath,
            "-frames:v",
            "1",
            "-vf",
            "scale='min(720,iw)':-2",
            "-q:v",
            "4",
            framePath,
          ],
          { timeout: 15_000 },
        );
        const raw = await readFile(framePath);
        if (raw.length > 0) {
          frames.push(`data:image/jpeg;base64,${raw.toString("base64")}`);
        }
      } catch {
        /* пропускаем сбойный кадр */
      }
    }

    if (frames.length === 0) {
      return { ok: false, error: "no_frames", caption };
    }

    let hasFace = false;
    if (typeof detectFaceFn === "function") {
      try {
        hasFace = Boolean(await detectFaceFn(videoPath));
      } catch {
        hasFace = false;
      }
    }

    let audioBuffer = null;
    if (meta.hasAudio) {
      const audioPath = join(dir, "audio.mp3");
      try {
        await execute(
          ffmpeg,
          [
            "-y",
            "-loglevel",
            "error",
            "-i",
            videoPath,
            "-t",
            String(MAX_DURATION_SEC),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-b:a",
            "48k",
            audioPath,
          ],
          { timeout: 25_000 },
        );
        const rawAudio = await readFile(audioPath);
        if (rawAudio.length > 512) audioBuffer = rawAudio;
      } catch {
        audioBuffer = null;
      }
    }

    return {
      ok: true,
      frames,
      timestamps,
      cutTimestamps,
      durationSec: meta.durationSec,
      caption,
      hasFace,
      audioBuffer,
      source,
    };
  } finally {
    await cleanupTempDir(dir);
  }
}
