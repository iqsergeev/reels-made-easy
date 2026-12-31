/**
 * Синтез озвучки через уже подключённый серверный ключ генерации.
 * Прямой запрос к api.kie.ai, без прокси.
 * Готовый файл скачивается и проверяется, что это настоящий MP3, а не HTML.
 */
import { createKieTask, getKieTask, isKieConfigured } from "./kie-client.server";

export const VOICEOVER_TTS_MODEL = "elevenlabs/text-to-speech-v4";
export const VOICEOVER_TTS_MODEL_FALLBACK = "elevenlabs/text-to-speech-multilingual-v2";

export function looksLikeMp3(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  const head = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!).toLowerCase();
  if (head.startsWith("<!do") || head.startsWith("<htm") || head.startsWith("<")) return false;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true; // ID3
  if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0) return true; // MPEG frame sync
  return false;
}

export function kieVoiceConfigured(): boolean {
  return isKieConfigured();
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function synthesizeViaKie(
  voiceId: string,
  text: string,
  language: "ru" | "en",
  fetchImpl: FetchLike = fetch,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<
  { ok: true; audio: Uint8Array } | { ok: false; error: "auth" | "credits" | "provider" }
> {
  if (!isKieConfigured()) return { ok: false, error: "provider" };
  const { applyRussianStress } = await import("./russian-stress");
  const spoken = language === "ru" ? await applyRussianStress(text, { format: "unicode" }) : text;
  const input = {
    text: spoken,
    voice: voiceId,
    language_code: language,
    stability: 0.5,
    similarity_boost: 0.75,
  };
  const created = await createKieTask({ model: VOICEOVER_TTS_MODEL, input }, fetchImpl);
  if (!created.ok) {
    if (created.error === "auth") return { ok: false, error: "auth" };
    if (created.error === "no_credits") return { ok: false, error: "credits" };
    // Запасная модель не принимает language_code.
    const retry = await createKieTask(
      {
        model: VOICEOVER_TTS_MODEL_FALLBACK,
        input: {
          text: spoken,
          voice: voiceId,
          stability: 0.5,
          similarity_boost: 0.75,
        },
      },
      fetchImpl,
    );
    if (!retry.ok) {
      console.error("voiceover: task was not created");
      return { ok: false, error: retry.error === "auth" ? "auth" : "provider" };
    }
    return pollAndDownload(retry.taskId, fetchImpl, opts);
  }
  return pollAndDownload(created.taskId, fetchImpl, opts);
}

async function pollAndDownload(
  taskId: string,
  fetchImpl: FetchLike,
  opts: { timeoutMs?: number; intervalMs?: number },
): Promise<
  { ok: true; audio: Uint8Array } | { ok: false; error: "auth" | "credits" | "provider" }
> {
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const intervalMs = opts.intervalMs ?? 2_000;
  const started = Date.now();
  let url: string | null = null;
  while (Date.now() - started < timeoutMs) {
    const st = await getKieTask(taskId, fetchImpl);
    if (st.state === "success") {
      url = st.urls[0] ?? null;
      break;
    }
    if (st.state === "fail") {
      console.error("voiceover: task failed");
      return { ok: false, error: "provider" };
    }
    await sleep(intervalMs);
  }
  if (!url) return { ok: false, error: "provider" };
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return { ok: false, error: "provider" };
    const audio = new Uint8Array(await res.arrayBuffer());
    if (audio.byteLength < 1024 || !looksLikeMp3(audio)) {
      console.error("voiceover: result is not audio");
      return { ok: false, error: "provider" };
    }
    return { ok: true, audio };
  } catch {
    return { ok: false, error: "provider" };
  }
}
