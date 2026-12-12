import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { OKI_STT_AUDIO_MAX_BYTES, type OkiVoiceStatus } from "./oki-voice";

export const getOkiVoiceStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<OkiVoiceStatus> => {
    const { isOkiVoiceAvailable } = await import("./oki-voice.server");
    return { available: await isOkiVoiceAvailable() };
  });

export const transcribeOkiSpeech = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        audio: z.string().min(1).max(Math.ceil((OKI_STT_AUDIO_MAX_BYTES * 4) / 3) + 64),
        mime: z.string().max(80).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; text: string; timing?: Record<string, number> } | { ok: false; error: string }> => {
    const { consumeSttCall, transcribeOkiSpeech: transcribe, isOkiVoiceAvailable } = await import("./oki-voice.server");
    const { createServerStageTimer } = await import("./oki-latency");
    const timer = createServerStageTimer();
    if (!(await isOkiVoiceAvailable())) return { ok: false, error: "unavailable" };
    const quota = await consumeSttCall(context.userId);
    timer.mark("quota");
    if (!quota.ok) return { ok: false, error: "limit" };
    let bytes: Uint8Array;
    try {
      const buf = Buffer.from(data.audio, "base64");
      bytes = new Uint8Array(buf);
    } catch {
      return { ok: false, error: "audio" };
    }
    const sttAt = Date.now();
    const res = await transcribe(bytes, data.mime ?? "audio/webm");
    timer.span("stt", sttAt);
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, text: res.text, timing: { ...timer.stages, kb: Math.round(bytes.byteLength / 1024) } };
  });


export const getOkiVoicePrefs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ voiceId: string }> => {
    const { readProfileOkiVoiceId } = await import("./oki-voice.server");
    return { voiceId: await readProfileOkiVoiceId(context.userId) };
  });

export const saveOkiVoicePrefs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ voiceId: z.string().min(8).max(80) }).parse(data))
  .handler(async ({ data, context }): Promise<{ ok: boolean; voiceId: string }> => {
    const { resolveOkiVoiceId } = await import("./oki-voices");
    const { writeProfileOkiVoiceId } = await import("./oki-voice.server");
    const voiceId = resolveOkiVoiceId(data.voiceId);
    const ok = await writeProfileOkiVoiceId(context.userId, voiceId);
    return { ok, voiceId };
  });

/** Отметка о том, что запись не дошла до распознавания (1.421). Только причина и технические числа: ни текста речи, ни секретов. */
export const reportOkiVoiceIssue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        reason: z.enum(["no_speech", "empty_record", "stt_retry", "stt_failed", "turn"]),
        threshold: z.number().min(0).max(1).optional(),
        ctx: z.string().max(20).optional(),
        track: z.string().max(20).optional(),
        maxLevel: z.number().min(0).max(1).optional(),
        sec: z.number().min(0).max(600).optional(),
        bytes: z.number().min(0).max(50_000_000).optional(),
        mime: z.string().max(40).optional(),
        detail: z.string().max(20).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    console.info("[oki-voice]", JSON.stringify({ stage: "client", user: context.userId.slice(0, 8), ...data }));
    return { ok: true };
  });
