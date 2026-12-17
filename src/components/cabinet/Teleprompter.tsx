import { useState } from "react";
import { useLang } from "@/lib/i18n";
import { MAX_SPEECH_TEXT, speechSeconds, speechWords } from "@/lib/teleprompter";
import { ScenarioReaderButton } from "./ScenarioReaderButton";
import { Yaping } from "./Yaping";

const copy = {
  ru: {
    script: "Текст для суфлёра",
    placeholder: "Вставь сценарий или напиши свой текст…",
    hint: "Начни новую строку там, где хочешь сделать паузу.",
    seconds: "сек.",
    limit: "Сократи текст до " + MAX_SPEECH_TEXT + " символов.",
  },
  en: {
    script: "Teleprompter script",
    placeholder: "Paste a script or write your own…",
    hint: "Start a new line wherever you want to pause.",
    seconds: "sec",
    limit: "Shorten the text to " + MAX_SPEECH_TEXT + " characters.",
  },
} as const;

/** Только текущее окно. Ничего не сохраняем в браузере, не передаём в URL или модели. */
export function Teleprompter({ mode, onOpenContent }: { mode?: "yaping"; onOpenContent?: (() => void) | undefined } = {}) {
  return mode === "yaping" || import.meta.env["VITE_YAPING_PILOT_ENABLED"] === "1" ? <Yaping onOpenContent={onOpenContent} /> : <ManualTeleprompter />;
}

function ManualTeleprompter() {
  const { lang } = useLang();
  const t = copy[lang];
  const [script, setScript] = useState("");
  const tooLong = script.length > MAX_SPEECH_TEXT;
  return (
    <section
      className="mx-auto flex w-full max-w-[740px] min-w-0 flex-col gap-3 rounded-[22px] border border-border bg-card p-4 sm:p-6"
      aria-label={t.script}
      data-testid="speech-editor"
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="speech-text" className="text-[16px] font-semibold">
          {t.script}
        </label>
        {!tooLong && speechWords(script) > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            ≈ {speechSeconds(script)} {t.seconds}
          </span>
        )}
      </div>
      <textarea
        id="speech-text"
        className="min-h-52 w-full rounded-2xl border border-border bg-background px-4 py-3 text-base leading-relaxed focus-visible:outline-ring"
        rows={9}
        placeholder={t.placeholder}
        value={script}
        autoComplete="off"
        aria-invalid={tooLong}
        aria-describedby="speech-hint"
        onChange={(e) => setScript(e.target.value)}
      />
      <p
        id="speech-hint"
        className={tooLong ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
      >
        {tooLong ? t.limit : t.hint}
      </p>
      <ScenarioReaderButton
        script={script}
        disabled={tooLong}
        className="mt-1 h-12 w-full rounded-full border-0 bg-peach text-base font-semibold text-peach-foreground hover:bg-peach hover:text-peach-foreground hover:brightness-105"
      />
    </section>
  );
}
