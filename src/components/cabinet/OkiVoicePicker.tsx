import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { OKI_VOICES, okiVoiceById, readStoredOkiVoiceId, resolveOkiVoiceId, writeStoredOkiVoiceId } from "@/lib/oki-voices";
import { getOkiVoicePrefs, saveOkiVoicePrefs } from "@/lib/oki-voice.functions";
import { speakOkiText, stopOkiSpeech, unlockOkiAudio } from "@/lib/oki-voice-client";
import { cn } from "@/lib/utils";

const PREVIEW_RU = "Привет, я OKI. Вот как звучит этот голос.";
const PREVIEW_EN = "Hi, I am OKI. This is how this voice sounds.";

export function OkiVoicePicker({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const t = useT().okiVoice;
  const { lang } = useLang();
  const [voiceId, setVoiceId] = useState(readStoredOkiVoiceId);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getOkiVoicePrefs()
      .then((r) => {
        if (!alive || !r?.voiceId) return;
        const id = resolveOkiVoiceId(r.voiceId);
        writeStoredOkiVoiceId(id);
        setVoiceId(id);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function pick(id: string) {
    const next = writeStoredOkiVoiceId(id);
    setVoiceId(next);
    try {
      await saveOkiVoicePrefs({ data: { voiceId: next } });
    } catch {
      /* колонки в базе ещё нет - остаётся локальный выбор */
    }
  }

  async function preview(id: string) {
    await unlockOkiAudio();
    if (previewing === id) {
      stopOkiSpeech();
      setPreviewing(null);
      setBusyId(null);
      return;
    }
    stopOkiSpeech();
    setBusyId(id);
    setPreviewing(id);
    const phrase = lang === "en" ? PREVIEW_EN : PREVIEW_RU;
    const res = await speakOkiText(phrase, id);
    setBusyId(null);
    if (!res.ok) setPreviewing(null);
  }

  return (
    <div className={cn("min-w-0", className)} data-testid="oki-voice-picker">
      <p className={cn("font-medium text-foreground", compact ? "text-[14px]" : "text-[17px]")} id="oki-voice-picker-title">
        {t.voiceTitle}
      </p>
      <p className={cn("mt-1 text-muted-foreground", compact ? "text-[12px] leading-snug" : "mt-1.5 text-sm")}>{t.voiceLead}</p>
      <ul className="mt-3 flex min-w-0 flex-col gap-1.5" aria-labelledby="oki-voice-picker-title">
        {OKI_VOICES.map((v) => {
          const selected = v.id === voiceId;
          const name = v.name[lang === "en" ? "en" : "ru"];
          const hint = v.hint[lang === "en" ? "en" : "ru"];
          const listening = previewing === v.id;
          return (
            <li key={v.id} className="min-w-0">
              <div
                className={cn(
                  "flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-2 py-1.5",
                  compact ? "bg-white/5" : "border border-border bg-background",
                  selected && (compact ? "bg-white/10" : "border-foreground/40"),
                )}
              >
                <button
                  type="button"
                  data-testid={`oki-voice-option-${v.id}`}
                  aria-pressed={selected}
                  aria-label={`${name}: ${hint}${selected ? `. ${t.voicePicked}` : ""}`}
                  onClick={() => void pick(v.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                >
                  <span
                    className={cn(
                      "size-3.5 shrink-0 rounded-full border",
                      compact ? "border-white/50" : "border-foreground/40",
                      selected && (compact ? "bg-white" : "bg-foreground"),
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className={cn("block truncate text-[14px] font-medium", compact ? "text-white" : "text-foreground")}>
                      {name}
                    </span>
                    <span className={cn("block truncate text-[12px]", compact ? "text-white/60" : "text-muted-foreground")}>{hint}</span>
                  </span>
                </button>
                <button
                  type="button"
                  data-testid={`oki-voice-preview-${v.id}`}
                  onClick={() => void preview(v.id)}
                  aria-label={listening ? t.previewStop : t.preview}
                  className={cn(
                    "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full px-3 text-[13px] font-medium",
                    compact
                      ? "bg-white/10 text-white hover:bg-white/15"
                      : "border border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {busyId === v.id ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : listening ? t.previewStop : t.preview}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="sr-only">{okiVoiceById(voiceId).name[lang === "en" ? "en" : "ru"]}</p>
    </div>
  );
}
