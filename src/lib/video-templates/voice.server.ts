/** Озвучка текста видео-шаблона. Ударения ставятся только в тексте для синтеза. */
import { OKI_VOICES, resolveOkiVoiceId } from "@/lib/oki-voices";

const VOICE_MAP: readonly { voice: string; speed: number }[] = [
  { voice: "leo", speed: 1.08 },
  { voice: "rex", speed: 1.02 },
  { voice: "sal", speed: 1.1 },
  { voice: "sal", speed: 1.0 },
  { voice: "eve", speed: 1.04 },
  { voice: "ara", speed: 1.04 },
];

export function templateVoiceFor(voiceId: string | null | undefined) {
  const idx = OKI_VOICES.findIndex((v) => v.id === resolveOkiVoiceId(voiceId));
  return VOICE_MAP[Math.max(0, idx)] ?? VOICE_MAP[0]!;
}

export async function synthesizeTemplateVoice(
  text: string,
  voiceId: string | null | undefined,
  language: "ru" | "en",
): Promise<{ bytes: Uint8Array; type: string } | null> {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const { applyRussianStress, stripStressMarks } = await import("@/lib/russian-stress");
  const spoken = await applyRussianStress(stripStressMarks(clean), { format: "unicode" });
  const { grokSpeech, loadGrokVoiceConfig } = await import("@/lib/oki-grok-voice.server");
  const cfg = loadGrokVoiceConfig();
  if (cfg) {
    const v = templateVoiceFor(voiceId);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const got = await grokSpeech(
        { ...cfg, voice: v.voice, speed: v.speed, timeoutMs: 45_000 },
        spoken,
        { language },
      );
      if (got) return got;
    }
  }
  if (language === "ru") {
    const { loadLocalVoiceConfig, localSpeech } = await import("@/lib/oki-local-voice.server");
    const { localSpeakerFor } = await import("@/lib/oki-local-voice");
    const local = await loadLocalVoiceConfig();
    if (local) {
      const res = await localSpeech(local, spoken, localSpeakerFor(voiceId), { timeoutMs: 30_000 });
      if (res) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > 100)
          return { bytes, type: res.headers.get("Content-Type") || "audio/mpeg" };
      }
    }
  }
  return null;
}
