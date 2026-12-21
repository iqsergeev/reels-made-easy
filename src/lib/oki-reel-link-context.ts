/**
 * Ссылка на Instagram Reels в сообщении OKI: перед вызовом модели разбираем ролик
 * (расшифровка, подпись, длительность, сцены, хук, темп) и даём модели структурный контекст.
 * Любой сбой загрузки или разбора - без ошибки в чате: модель отвечает как обычно.
 */
import type { AnalyzeReelLinkInput, AnalyzeReelLinkOutcome } from "./reel-link-prompt.server";

const REEL_URL_RE = /(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(reel|reels|p)\/([A-Za-z0-9_-]+)/i;

/** Первая ссылка на Reels или пост в тексте (в том числе в многострочном брифе), без ?параметров. */
export function extractInstagramReelUrl(text: string): string | null {
  const m = text.match(REEL_URL_RE);
  if (!m?.[1] || !m[2]) return null;
  const kind = m[1].toLowerCase() === "p" ? "p" : "reel";
  return "https://www.instagram.com/" + kind + "/" + m[2] + "/";
}

export const OKI_REEL_ANALYSIS_TIMEOUT_MS = 30_000;

type Analyze = (input: AnalyzeReelLinkInput) => Promise<AnalyzeReelLinkOutcome>;

/** Контекст разбора Reels для промпта или null (ссылки нет, загрузка или разбор не удались). */
export async function reelLinkContext(
  userId: string,
  text: string,
  lang: "ru" | "en" = "ru",
  analyze?: Analyze,
  timeoutMs = OKI_REEL_ANALYSIS_TIMEOUT_MS,
): Promise<string | null> {
  const url = extractInstagramReelUrl(text);
  if (!url) return null;
  try {
    const run: Analyze = analyze ?? (await import("./reel-link-prompt.server")).analyzeReelLink;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
      run({ userId, url }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]).finally(() => clearTimeout(timer));
    if (!outcome || !outcome.ok) return null;
    const r = outcome.result;
    const a = r.analysis;
    const scenes = (a.scenes ?? [])
      .slice(0, 12)
      .map((s) => `${s.index}. ${s.startSec}-${s.endSec} с: ${s.shotType}, ${s.cameraMotion}; ${s.action}`)
      .join("\n");
    const head =
      lang === "en"
        ? "The message has an Instagram Reel. Its real breakdown is below: use it for a concrete analysis (hook, structure, pacing, why it works) and an adapted script for the person. Do not say you cannot open links."
        : "В сообщении ссылка на Instagram Reels. Ниже его настоящий разбор: опирайся на него - дай конкретный разбор (хук, структура, темп, почему работает) и адаптированный сценарий под человека. Не пиши, что не можешь открыть ссылку.";
    return [
      head,
      "Ссылка: " + url,
      "Длительность: " + Math.round(a.durationSec || 0) + " с",
      a.caption ? "Подпись: " + a.caption.slice(0, 1000) : "",
      r.transcript ? "Расшифровка: " + r.transcript.slice(0, 2500) : "",
      a.hook ? "Хук: " + a.hook : "",
      a.pacing ? "Темп: " + a.pacing : "",
      a.storyArc ? "Структура: " + a.storyArc : "",
      a.visualStyle ? "Визуал: " + a.visualStyle : "",
      scenes ? "Сцены:\n" + scenes : "",
      r.adaptedScript ? "Черновик адаптированного сценария: " + r.adaptedScript.slice(0, 2000) : "",
    ]
      .filter(Boolean)
      .join("\n");
  } catch {
    return null;
  }
}
