/** «Нарезка видео»: общие правила для сайта, воркера и интерфейса (без сети и базы). */

export const CUT_CAPTION_MAX = 2200;
export const CUT_CLIPS_MIN = 3;
export const CUT_CLIPS_MAX = 5;
export const CUT_CLIP_MIN_SEC = 10;
export const CUT_CLIP_MAX_SEC = 30;
/** Сколько задач в день можно запустить одному человеку и сколько сразу в работе. */
export const CUT_JOBS_PER_DAY = 5;
export const CUT_ACTIVE_JOBS = 1;

export type VideoCutStatus = "queued" | "processing" | "ready" | "failed";

const ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Достаёт id ролика из ссылки YouTube: watch?v=, youtu.be/, shorts/, live/, embed/, m. и music.
 * Возвращает null для всего остального, в том числе для плейлистов без v=.
 */
export function parseYoutubeId(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > 500) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = /^\/(shorts|live|embed|v)\/([^/?#]+)/.exec(url.pathname);
      id = m?.[2] ?? null;
    }
  }
  return id && ID.test(id) ? id : null;
}

/** Каноничная ссылка, которую видит воркер: без лишних параметров и трекинга. */
export function canonicalYoutubeUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** Длинное и короткое тире в тексте для людей заменяем на «-». */
export function plainDashes(text: string): string {
  return text.replace(/[\u2012\u2013\u2014\u2015\u2212]/g, "-");
}

/** Хэштег из слова: только буквы, цифры и подчёркивание. */
export function toHashtag(word: string): string | null {
  const clean = word.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  return clean.length >= 2 && clean.length <= 40 ? `#${clean.toLowerCase()}` : null;
}

/** Собирает подпись: текст + хэштеги (без повторов), не длиннее лимита. */
export function composeCutCaption(text: string, tags: string[]): string {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const t of tags) {
    const tag = toHashtag(t);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      list.push(tag);
    }
    if (list.length >= 8) break;
  }
  const body = plainDashes(text.trim()).slice(0, CUT_CAPTION_MAX - 200);
  const caption = list.length ? `${body}\n\n${list.join(" ")}` : body;
  return caption.slice(0, CUT_CAPTION_MAX).trim() || "#reels";
}

/** Запасная подпись, если ИИ не ответил: название ролика + общие хэштеги. */
export function fallbackCutCaption(title: string | null | undefined, sequence: number): string {
  const name = (title ?? "").trim().slice(0, 150);
  const text = name ? `${name} - момент ${sequence}` : `Яркий момент ${sequence}`;
  return composeCutCaption(text, ["reels", "нарезка", "моменты", "интересное"]);
}

/** Время для людей: 75 -> «1:15». */
export function formatClipTime(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Путь клипа в бакете reel-ready-videos. */
export function cutClipPath(userId: string, jobId: string, sequence: number): string {
  return `${userId}/cuts/${jobId}/clip-${sequence}.mp4`;
}

/** Имя файла при скачивании. */
export function cutClipFileName(title: string | null | undefined, sequence: number): string {
  const base = (title ?? "")
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "narezka"}-${sequence}.mp4`;
}
