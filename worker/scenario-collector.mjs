/**
 * Сбор образцов «Сценарных роликов» (1.168): сайт раз в сутки перечитывает таблицу владельца и
 * отдаёт ссылки, которые ещё не собраны. Для каждой воркер берёт публичную страницу встраивания
 * рилса, кадр на 0,5 c (видео целиком не скачиваем: ffmpeg читает только начало) и подпись.
 * Текст с кадра распознаёт сайт. Сбой - сайт ставит «нужна проверка».
 */
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const execute = promisify(execFile);
export const EMBED_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
export const FRAME_SECOND = 0.5;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

export function decodeEntities(text) {
  return String(text ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, code) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Ссылка на mp4 из страницы встраивания (поле video_url в экранированном JSON). */
export function embedVideoUrl(html) {
  const m = /video_url\\*"\s*:\s*\\*"(.*?)\\*"/.exec(String(html ?? ""));
  if (!m) return null;
  const url = m[1]
    .replace(/\\\\\//g, "/")
    .replace(/\\\//g, "/")
    .replace(/\\\\u0026/g, "&")
    .replace(/\\u0026/g, "&")
    .replace(/\\+$/, "");
  return /^https:\/\//.test(url) ? url : null;
}

/** Подпись из блока Caption страницы встраивания: без ника, переносы строк сохраняем. */
export function embedCaption(html) {
  const s = String(html ?? "");
  const start = s.indexOf('class="Caption"');
  if (start < 0) return "";
  const open = s.indexOf(">", start);
  let end = s.indexOf('<div class="CaptionComments"', open);
  if (end < 0) end = s.indexOf("</div>", open);
  if (end < 0) return "";
  const inner = s
    .slice(open + 1, end)
    .replace(/<a[^>]*class="CaptionUsername"[^>]*>.*?<\/a>/s, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(inner)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/^\n+/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function frameArgs(videoUrl, output, second = FRAME_SECOND) {
  return ["-y", "-loglevel", "error", "-ss", String(second), "-i", videoUrl, "-frames:v", "1", "-vf", "scale='min(720,iw)':-2", "-q:v", "3", output];
}

/** Один рилс: { frame (data URL) | null, caption, error }. */
export async function collectReel(code, { folder, fetcher = fetch, ffmpeg = "ffmpeg" }) {
  const url = `https://www.instagram.com/reel/${code}/embed/captioned/`;
  let html = "";
  try {
    const res = await fetcher(url, { headers: { "User-Agent": EMBED_UA, "Accept-Language": "ru-RU,ru;q=0.9" } });
    if (!res.ok) return { frame: null, caption: "", error: `Страница рилса ответила ${res.status}` };
    html = await res.text();
  } catch {
    return { frame: null, caption: "", error: "Страница рилса не открылась" };
  }
  const caption = embedCaption(html);
  const video = embedVideoUrl(html);
  if (!video) return { frame: null, caption, error: "Нет видео на странице рилса" };
  const output = `${folder}/frame-${code}.jpg`;
  try {
    await execute(ffmpeg, frameArgs(video, output), { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });
    const bytes = await readFile(output);
    if (!bytes.length || bytes.length > 2_000_000) return { frame: null, caption, error: "Кадр не получился" };
    return { frame: `data:image/jpeg;base64,${bytes.toString("base64")}`, caption, error: null };
  } catch {
    return { frame: null, caption, error: "Не удалось взять кадр" };
  }
}
