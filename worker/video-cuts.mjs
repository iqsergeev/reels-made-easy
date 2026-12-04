/**
 * «Нарезка видео»: ссылка YouTube -> yt-dlp -> 3-5 ярких моментов по 10-30 с ->
 * вертикальные клипы 1080x1920 (кадр по центру на размытом фоне, звук сохраняется,
 * H.264 + AAC, yuv420p, faststart). Чистая логика выбора моментов отдельно от сети и ffmpeg.
 */
import { execFile, spawn } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";

const execute = promisify(execFile);

export const CLIP_MIN_SEC = 10;
export const CLIP_MAX_SEC = 30;
export const CLIP_BASE_SEC = 16;
export const MAX_SOURCE_SEC = 3 * 3600;
export const MIN_SOURCE_SEC = 12;
/** Источник до 720p: кадр в клипе 1080x608, больше не нужно, а скачивание в 2-3 раза меньше. */
export const YTDLP_FORMAT =
  "bv*[height<=720][fps<=30][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=720][fps<=30]+ba/bv*[height<=720]+ba/b[height<=720]/bv*+ba/b";

/** Сколько клипов делать из ролика этой длины (3-5, у коротких меньше). */
export function clipCount(duration) {
  if (duration >= 600) return 5;
  if (duration >= 240) return 4;
  if (duration >= 90) return 3;
  if (duration >= 45) return 2;
  return 1;
}

/** Ошибка yt-dlp -> код для сайта: YouTube не пускает сервер / ролик недоступен / прочее. */
export function classifyYtdlpError(text) {
  const s = String(text ?? "");
  if (
    /confirm you.?re not a bot|Sign in to confirm|HTTP Error 429|Too Many Requests|PO Token|po_token|rate-limit|blocked/i.test(
      s,
    )
  )
    return "download_blocked";
  if (
    /Private video|Video unavailable|members-only|This video is not available|has been removed|age-restricted|Sign in to confirm your age|copyright claim|live event will begin|Premieres in|is not a valid URL|Unsupported URL|Incomplete YouTube ID/i.test(
      s,
    )
  )
    return "unavailable";
  return "other";
}

export class CutError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Нормирует ряд к 0..1 по 5-му и 95-му перцентилям (выбросы не съедают шкалу). */
export function normalize(values) {
  const finite = values.filter((v) => Number.isFinite(v));
  if (!finite.length) return values.map(() => 0);
  const sorted = [...finite].sort((a, b) => a - b);
  const lo = sorted[Math.floor((sorted.length - 1) * 0.05)];
  const hi = sorted[Math.floor((sorted.length - 1) * 0.95)];
  const span = hi - lo;
  return values.map((v) =>
    !Number.isFinite(v) || span <= 1e-9 ? 0 : Math.min(1, Math.max(0, (v - lo) / span)),
  );
}

/** heatmap yt-dlp ([{start_time, end_time, value}]) -> значение на каждую секунду. */
export function heatmapPerSecond(heatmap, seconds) {
  const out = new Array(seconds).fill(NaN);
  if (!Array.isArray(heatmap) || !heatmap.length) return null;
  for (const h of heatmap) {
    const a = Math.max(0, Math.floor(Number(h.start_time)));
    const b = Math.min(seconds, Math.ceil(Number(h.end_time)));
    for (let t = a; t < b; t += 1) out[t] = Number(h.value);
  }
  return out.some((v) => Number.isFinite(v)) ? out.map((v) => (Number.isFinite(v) ? v : 0)) : null;
}

/** Субтитры json3 -> реплики [{start, end, text}] в секундах. */
export function parseJson3(raw) {
  let data;
  try {
    data = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return [];
  }
  const cues = [];
  for (const ev of data?.events ?? []) {
    if (!Array.isArray(ev.segs)) continue;
    const text = ev.segs
      .map((s) => s.utf8 ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    const start = Number(ev.tStartMs ?? 0) / 1000;
    const end = start + Number(ev.dDurationMs ?? 0) / 1000;
    if (Number.isFinite(start) && end > start) cues.push({ start, end, text });
  }
  return cues;
}

/** Слов в секунду по репликам (речь плотнее - момент живее). */
export function speechPerSecond(cues, seconds) {
  const out = new Array(seconds).fill(0);
  for (const c of cues) {
    const words = c.text.split(/\s+/).filter(Boolean).length;
    const a = Math.max(0, Math.floor(c.start));
    const b = Math.min(seconds, Math.max(a + 1, Math.ceil(c.end)));
    for (let t = a; t < b; t += 1) out[t] += words / (b - a);
  }
  return out;
}

/** Итоговая «яркость» каждой секунды: досмотры YouTube, громкость, речь; края ролика приглушаем. */
export function scoreSeconds({ seconds, heat, loudness, speech }) {
  const parts = [];
  if (heat) parts.push([normalize(heat), 0.55]);
  if (loudness) parts.push([normalize(loudness), heat ? 0.3 : 0.65]);
  if (speech && speech.some((v) => v > 0)) parts.push([normalize(speech), heat ? 0.15 : 0.35]);
  const total = parts.reduce((s, [, w]) => s + w, 0) || 1;
  // Начало (заставка) и особенно конец (титры, «подпишись») редко бывают яркими моментами.
  const head = Math.max(3, Math.min(30, seconds * 0.04));
  const tail = Math.max(4, Math.min(60, seconds * 0.07));
  return Array.from({ length: seconds }, (_, t) => {
    let v = parts.reduce((s, [arr, w]) => s + (arr[t] ?? 0) * w, 0) / total;
    if (t < head) v *= 0.5;
    if (t >= seconds - tail) v *= 0.35;
    return v;
  });
}

function mean(arr, a, b) {
  let s = 0;
  for (let i = a; i < b; i += 1) s += arr[i] ?? 0;
  return b > a ? s / (b - a) : 0;
}

/** Двигает границу к ближайшему началу (или концу) реплики в пределах ±maxShift секунд. */
function snap(value, points, maxShift) {
  let best = value;
  let dist = maxShift + 1;
  for (const p of points) {
    const d = Math.abs(p - value);
    if (d < dist) {
      dist = d;
      best = p;
    }
  }
  return dist <= maxShift ? best : value;
}

/**
 * Выбирает до count непересекающихся моментов 10-30 с. Возвращает [{start, end, score}] по времени.
 * Жадно: лучшее окно CLIP_BASE_SEC, расширяем пока соседние секунды не хуже 85% среднего окна,
 * границы цепляем к репликам (не режем фразу посередине), дальше следующий с отступом.
 */
export function pickHighlights({ duration, scores, cues = [], count }) {
  const seconds = scores.length;
  const maxLen = Math.min(CLIP_MAX_SEC, Math.floor(duration));
  if (maxLen < CLIP_MIN_SEC) return [];
  const base = Math.min(CLIP_BASE_SEC, maxLen);
  const taken = [];
  // Отступ между клипами растёт с длиной ролика: моменты из разных частей, а не один кусок подряд.
  const gap = Math.max(4, Math.min(60, Math.round(duration * 0.04)));
  const free = (a, b) => taken.every((w) => b + gap <= w.start || a >= w.end + gap);
  for (let k = 0; k < count; k += 1) {
    let best = null;
    for (let s = 0; s + base <= seconds; s += 1) {
      if (!free(s, s + base)) continue;
      const v = mean(scores, s, s + base);
      if (!best || v > best.v) best = { s, v };
    }
    if (!best) break;
    let a = best.s;
    let b = best.s + base;
    const bar = best.v * 0.85;
    while (b - a < maxLen) {
      const left = a > 0 && free(a - 1, b) ? scores[a - 1] : -1;
      const right = b < seconds && free(a, b + 1) ? scores[b] : -1;
      if (Math.max(left, right) < bar) break;
      if (right >= left) b += 1;
      else a -= 1;
    }
    let start = snap(
      a,
      cues.map((c) => c.start),
      1.5,
    );
    let end = snap(
      b,
      cues.map((c) => c.end),
      1.5,
    );
    start = Math.max(0, start);
    end = Math.min(duration, end);
    if (end - start > CLIP_MAX_SEC) end = start + CLIP_MAX_SEC;
    if (end - start < CLIP_MIN_SEC) {
      end = Math.min(duration, start + CLIP_MIN_SEC);
      start = Math.max(0, end - CLIP_MIN_SEC);
    }
    if (!free(Math.floor(start), Math.ceil(end))) {
      start = a;
      end = b;
    }
    taken.push({ start: round(start), end: round(end), score: round(best.v, 3) });
  }
  return taken.sort((x, y) => x.start - y.start);
}

function round(v, d = 2) {
  const m = 10 ** d;
  return Math.round(v * m) / m;
}

/** Текст реплик внутри клипа (для подписи). */
export function transcriptFor(cues, start, end, max = 1500) {
  const text = cues
    .filter((c) => c.end > start + 0.2 && c.start < end - 0.2)
    .map((c) => c.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  // Автосубтитры YouTube повторяют строку в соседних репликах - убираем подряд идущие повторы слов-цепочек.
  return dedupeRolling(text).slice(0, max);
}

function dedupeRolling(text) {
  const words = text.split(" ");
  const out = [];
  for (const w of words) if (out[out.length - 1] !== w) out.push(w);
  return out.join(" ");
}

/** Какую дорожку субтитров брать: оригинал ролика, потом ru, потом en. */
export function pickSubtitleLang(info) {
  const subs = info?.subtitles ?? {};
  const auto = info?.automatic_captions ?? {};
  const lang = String(info?.language ?? "").split("-")[0];
  const order = [lang && `${lang}-orig`, lang, "ru-orig", "ru", "en-orig", "en"].filter(Boolean);
  for (const l of order) if (subs[l]?.length) return { lang: l, auto: false };
  for (const l of order) if (auto[l]?.length) return { lang: l, auto: true };
  return null;
}

/** Аргументы ffmpeg одного клипа. */
export function clipRenderArgs({ input, output, start, duration, hasAudio }) {
  const fadeOut = Math.max(0, duration - 0.35).toFixed(2);
  const video =
    "[0:v]fps=30,setsar=1,split=2[bgsrc][fgsrc];" +
    "[bgsrc]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=12:2,eq=brightness=-0.06,scale=1080:1920,setsar=1[bg];" +
    "[fgsrc]scale=1080:1920:force_original_aspect_ratio=decrease,setsar=1[fg];" +
    "[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]";
  const audio = hasAudio
    ? `;[0:a]aresample=44100,aformat=channel_layouts=stereo,afade=t=in:d=0.2,afade=t=out:st=${fadeOut}:d=0.35[a]`
    : "";
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-ss",
    start.toFixed(2),
    "-t",
    duration.toFixed(2),
    "-i",
    input,
  ];
  if (!hasAudio)
    args.push(
      "-f",
      "lavfi",
      "-t",
      duration.toFixed(2),
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=44100",
    );
  args.push(
    "-filter_complex",
    video + audio,
    "-map",
    "[v]",
    "-map",
    hasAudio ? "[a]" : "1:a",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-profile:v",
    "high",
    "-level",
    "4.1",
    "-pix_fmt",
    "yuv420p",
    "-g",
    "60",
    "-r",
    "30",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-ac",
    "2",
    ...CLEAN_METADATA_ARGS,
    "-movflags",
    "+faststart",
    "-shortest",
    output,
  );
  return args;
}

/** Громкость (RMS, дБ) по секундам: ffmpeg отдаёт моно 4 кГц, считаем сами. */
export async function loudnessPerSecond(
  input,
  seconds,
  { ffmpeg = "ffmpeg", timeout = 15 * 60_000 } = {},
) {
  const rate = 4000;
  return await new Promise((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        input,
        "-vn",
        "-ac",
        "1",
        "-ar",
        String(rate),
        "-f",
        "s16le",
        "-",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const sums = new Array(seconds).fill(0);
    const counts = new Array(seconds).fill(0);
    let sample = 0;
    let carry = null;
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.stdout.on("data", (chunk) => {
      const buf = carry ? Buffer.concat([carry, chunk]) : chunk;
      const usable = buf.length - (buf.length % 2);
      for (let i = 0; i < usable; i += 2) {
        const t = Math.floor(sample / rate);
        if (t < seconds) {
          const v = buf.readInt16LE(i) / 32768;
          sums[t] += v * v;
          counts[t] += 1;
        }
        sample += 1;
      }
      carry = usable < buf.length ? buf.subarray(usable) : null;
    });
    child.stderr.resume();
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && sample === 0) return reject(new Error(`ffmpeg loudness exited ${code}`));
      resolve(sums.map((s, i) => (counts[i] ? 10 * Math.log10(s / counts[i] + 1e-10) : -100)));
    });
  });
}

async function run(bin, args, timeout) {
  try {
    return await execute(bin, args, { timeout, maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    const stderr = String(error?.stderr ?? "");
    const msg =
      stderr
        .split("\n")
        .filter((l) => /ERROR|error/i.test(l))
        .slice(-3)
        .join(" | ") || String(error?.message ?? error).slice(0, 500);
    throw new CutError(
      classifyYtdlpError(stderr || msg),
      `yt-dlp: ${msg}`.replace(/https?:\/\/\S+/g, "[url]").slice(0, 1500),
    );
  }
}

// node уже есть в образе: yt-dlp решает JS-проверки YouTube через него.
const COMMON = [
  "--js-runtimes",
  "node",
  "--no-playlist",
  "--no-warnings",
  "--no-progress",
  "--ignore-config",
  "--socket-timeout",
  "30",
  "--retries",
  "3",
];

/** Метаданные ролика без скачивания. */
export async function fetchInfo(url, { ytdlp = "yt-dlp", timeout = 120_000, extra = [] } = {}) {
  const { stdout } = await run(ytdlp, [...COMMON, ...extra, "-J", "--skip-download", url], timeout);
  return JSON.parse(stdout);
}

/** Скачивает ролик (до 720p, mp4) и субтитры, если есть. Возвращает {video, cues, bytes}. */
export async function downloadSource(
  url,
  info,
  folder,
  { ytdlp = "yt-dlp", timeout = 30 * 60_000, extra = [] } = {},
) {
  const started = Date.now();
  await run(
    ytdlp,
    [
      ...COMMON,
      ...extra,
      "-f",
      YTDLP_FORMAT,
      "--merge-output-format",
      "mp4",
      "-o",
      join(folder, "source.%(ext)s"),
      url,
    ],
    timeout,
  );
  const downloadMs = Date.now() - started;
  const files = await readdir(folder);
  const name = files.find((f) => /^source\.(mp4|mkv|webm|mov)$/.test(f));
  if (!name) throw new CutError("other", "yt-dlp finished without a video file");
  const video = join(folder, name);
  const bytes = (await stat(video)).size;
  let cues = [];
  const sub = pickSubtitleLang(info);
  if (sub) {
    try {
      await run(
        ytdlp,
        [
          ...COMMON,
          ...extra,
          "--skip-download",
          sub.auto ? "--write-auto-subs" : "--write-subs",
          "--sub-langs",
          sub.lang,
          "--sub-format",
          "json3",
          "-o",
          join(folder, "subs.%(ext)s"),
          url,
        ],
        120_000,
      );
      const subFile = (await readdir(folder)).find(
        (f) => f.startsWith("subs.") && f.endsWith(".json3"),
      );
      if (subFile) cues = parseJson3(await readFile(join(folder, subFile), "utf8"));
    } catch (error) {
      console.error("Subtitles skipped", error instanceof Error ? error.message.slice(0, 200) : "");
    }
  }
  return { video, cues, bytes, downloadMs, subLang: sub?.lang ?? null };
}

/** Проверяет метаданные до скачивания. */
export function checkInfo(info) {
  if (!info || typeof info !== "object") throw new CutError("unavailable", "No video info");
  if (info.is_live || info.live_status === "is_live" || info.live_status === "is_upcoming")
    throw new CutError("unavailable", "Live stream");
  const duration = Number(info.duration);
  if (!Number.isFinite(duration) || duration <= 0)
    throw new CutError("unavailable", "Unknown duration");
  if (duration > MAX_SOURCE_SEC)
    throw new CutError("too_long", `Video is ${Math.round(duration / 60)} min`);
  if (duration < MIN_SOURCE_SEC)
    throw new CutError("too_short", `Video is ${Math.round(duration)} s`);
  return duration;
}
