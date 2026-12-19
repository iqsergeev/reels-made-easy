import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { OKI_STT_AUDIO_MAX_BYTES, type OkiVoiceStatus } from "./oki-voice";
import { OKI_STT_REQ_ID_RE } from "./oki-stt-dedupe";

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
        /** 1.423: номер запроса. Повтор с тем же номером не распознаёт запись второй раз и не списывает лимит. */
        reqId: z.string().regex(OKI_STT_REQ_ID_RE).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; text: string; timing?: Record<string, number> } | { ok: false; error: string }> => {
    const { userCanOkiVoice } = await import("./oki-voice-access.server");
    if (!(await userCanOkiVoice(context.userId))) return { ok: false, error: "subscription" };
    const { runOkiStt } = await import("./oki-voice.server");
    let bytes: Uint8Array;
    try {
      const buf = Buffer.from(data.audio, "base64");
      bytes = new Uint8Array(buf);
    } catch {
      return { ok: false, error: "audio" };
    }
    return runOkiStt(context.userId, data.reqId, bytes, data.mime ?? "audio/webm");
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

const latencyMap = z
  .record(z.string().regex(/^[a-z0-9_]{1,32}$/), z.number().finite().min(-3_600_000).max(3_600_000))
  .refine((m) => Object.keys(m).length <= 40);

/** 1.423: тайминги реплики с клиента (мс по этапам от конца речи). Только числа: без текста речи, токенов и ссылок. */
export const reportOkiLatency = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        turn: z.number().int().min(0).max(1_000_000),
        outcome: z.enum(["played", "stuck", "abandoned"]),
        from_speech_end: latencyMap,
        server: latencyMap,
        extra: latencyMap,
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    console.info("[oki-voice]", JSON.stringify({ stage: "client-timing", user: context.userId.slice(0, 8), ...data }));
    return { ok: true };
  });
