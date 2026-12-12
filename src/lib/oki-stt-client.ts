/**
 * Клиент распознавания речи (1.423): запись уходит как есть (бинарное тело), без base64: на ~четверть меньше данных.
 * Если новый адрес недоступен (404/405, старая сборка на сервере), используется прежняя серверная функция с base64.
 * Номер запроса один на реплику: сервер по нему не списывает лимит и не распознаёт запись дважды при повторе.
 */
import { authHeaders } from "./oki-voice-client";
import type { SttResult } from "./oki-stt-retry";
import { transcribeOkiSpeech } from "./oki-voice.functions";

export function newSttRequestId(): string {
  try {
    const id = globalThis.crypto?.randomUUID?.();
    if (id) return id;
  } catch {
    /* ниже запасной вариант */
  }
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result ?? "");
      const i = s.indexOf(",");
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(blob);
  });
}

type SttBody = { ok?: boolean; text?: unknown; error?: unknown; timing?: unknown };

function toResult(body: SttBody | null): SttResult {
  if (body?.ok === true && typeof body.text === "string") {
    const timing = body.timing && typeof body.timing === "object" ? (body.timing as Record<string, number>) : undefined;
    return timing ? { ok: true, text: body.text, timing } : { ok: true, text: body.text };
  }
  return { ok: false, error: typeof body?.error === "string" ? body.error : "unavailable" };
}

export async function transcribeOkiAudio(blob: Blob, reqId: string, signal: AbortSignal): Promise<SttResult> {
  const headers = await authHeaders();
  const res = await fetch("/api/oki-stt", {
    method: "POST",
    credentials: "same-origin",
    headers: { ...headers, "Content-Type": blob.type || "audio/webm", "X-Oki-Req": reqId },
    body: blob,
    signal,
  });
  if (res.status === 404 || res.status === 405) {
    const audio = await blobToBase64(blob);
    return transcribeOkiSpeech({ data: { audio, mime: blob.type || "audio/webm", reqId }, signal });
  }
  let body: SttBody | null = null;
  try {
    body = (await res.json()) as SttBody;
  } catch {
    body = null;
  }
  if (res.status === 413) return { ok: false, error: "audio" };
  if (res.status === 429) return { ok: false, error: "limit" };
  return toResult(body);
}
