/**
 * Свой голос OKI (клон) на отдельном сервере озвучки (1.415).
 * Адрес и токен только из переменных окружения сервера: OKI_TTS_URL, OKI_TTS_TOKEN (и необязательный OKI_TTS_TIMEOUT_MS).
 * Только озвучка: распознавание и прежний свой сервер голоса не трогаем. Любая ошибка или долгий ответ - null,
 * вызывающий уходит на текущий голос. Токен не логируем и не отдаём в браузер.
 */
import { createBreaker, normalizeLocalVoiceUrl } from "./oki-local-voice";

export type CloneVoiceConfig = { url: string; token: string; timeoutMs: number };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Длиннее этого текст сразу идёт на текущий голос: клон на ноутбуке медленный (около 7 секунд на секунду речи). */
export const OKI_CLONE_TEXT_MAX = 300;
/** Сколько ждём весь ответ клона по умолчанию. Туннель рвёт ответ на 100 секундах, поэтому меньше. */
export const OKI_CLONE_TIMEOUT_MS = 90_000;

function readEnv(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (typeof fromProcess === "string" && fromProcess.trim()) return fromProcess.trim();
  const workerEnv = (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const v = workerEnv?.[name];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function cloneConfigFrom(
  url: string | null | undefined,
  token: string | null | undefined,
  timeout?: string | null,
): CloneVoiceConfig | null {
  const u = normalizeLocalVoiceUrl(url);
  const t = (token ?? "").trim();
  if (!u || t.length < 16) return null;
  const n = Number(timeout);
  const timeoutMs = Number.isFinite(n) && n >= 1000 && n <= 95_000 ? Math.round(n) : OKI_CLONE_TIMEOUT_MS;
  return { url: u, token: t, timeoutMs };
}

/** Адрес, который сервер клона сам сообщил после смены туннеля (живёт в памяти процесса до перезапуска). */
let reportedUrl: string | null = null;

export function setReportedCloneUrl(url: string | null) {
  reportedUrl = url;
}

export function loadCloneVoiceConfig(): CloneVoiceConfig | null {
  return cloneConfigFrom(reportedUrl ?? readEnv("OKI_TTS_URL"), readEnv("OKI_TTS_TOKEN"), readEnv("OKI_TTS_TIMEOUT_MS"));
}

/** Токен сервера клона из окружения, даже если адрес ещё не задан. */
export function loadCloneVoiceToken(): string | null {
  const t = readEnv("OKI_TTS_TOKEN") ?? "";
  return t.length >= 16 ? t : null;
}

/** Куда можно перенаправить клон при смене туннеля: только https-туннели trycloudflare.com и lhr.life, без порта и пути. */
export function isAllowedCloneTunnelUrl(raw: string | null | undefined): boolean {
  const url = normalizeLocalVoiceUrl(raw);
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || u.pathname !== "/" || u.search || u.hash || u.username || u.password) return false;
    return /^[a-z0-9-]+\.trycloudflare\.com$/.test(u.hostname) || /^[a-z0-9-]+\.(app\.)?lhr\.life$/.test(u.hostname);
  } catch {
    return false;
  }
}

/** После 3 сбоев подряд клон пропускается на минуту. */
export const cloneBreaker = createBreaker();

export type CloneSpeech = { bytes: Uint8Array<ArrayBuffer>; type: string };

/**
 * Озвучка клоном: ждём весь ответ не дольше timeoutMs. null - уйти на текущий голос.
 * "skip" - текст не для клона (пустой или слишком длинный), это не сбой.
 */
export async function cloneSpeech(
  cfg: CloneVoiceConfig,
  text: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<CloneSpeech | null | "skip"> {
  const t = text.trim();
  if (!t || t.length > OKI_CLONE_TEXT_MAX) return "skip";
  const doFetch = opts.fetchImpl ?? (fetch as FetchLike);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? cfg.timeoutMs);
  try {
    const res = await doFetch(`${cfg.url}/tts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
        Accept: "audio/wav",
        "X-OKI-Caller": "xreels-web",
      },
      body: JSON.stringify({ text: t }),
      signal: ctrl.signal,
    });
    if (res.status === 413) return "skip";
    if (!res.ok) return null;
    const type = res.headers.get("Content-Type") || "";
    if (!type.includes("audio")) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 100) return null;
    return { bytes, type };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
