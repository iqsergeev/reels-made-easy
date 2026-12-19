import { lazy, Suspense, useRef, useState } from "react";
import { FileText, ScanText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { speechSeconds } from "@/lib/teleprompter";
import { prepareYapingScript } from "@/lib/yaping.functions";

/** Последний сценарий живёт только в памяти вкладки: если экран пересоберётся, суфлёр откроется снова. */
let lastScript: { text: string; id: number } | null = null;
export function resetYapingMemory() {
  lastScript = null;
}

const Recorder = lazy(() => import("./YappingRecorder").then((module) => ({ default: module.YappingRecorder })));

const copy = {
  ru: {
    title: "Яппинг",
    label: "Сценарий, телесуфлёр и запись",
    headline: "Говори в кадре. Текст на экране.",
    lead: "xReels напишет сценарий по твоей нише. Читай его с экрана и запиши ролик на фронтальную камеру.",
    start: "Подготовить сценарий",
    hint: "Без брифа. Видео сохраняется в «Мой контент».",
    another: "Новый сценарий",
    ready: "Сценарий готов",
    seconds: "сек. чтения",
    allText: "Весь текст",
    pending: "Пишу сценарий…",
    opening: "Открываю телесуфлёр…",
    locked: "Яппинг пока недоступен для этого аккаунта.",
    "missing-niche": "В памяти пока нет ниши. Если у тебя есть разбор аккаунта, сначала добавь его в память.",
    busy: "Сценарий уже готовится. Подожди пару секунд и нажми ещё раз.",
    failed: "Не получилось написать сценарий. Попробуй ещё раз.",
  },
  en: {
    title: "Yapping",
    label: "Script, teleprompter, and recording",
    headline: "Speak to camera. The script is on screen.",
    lead: "xReels writes a script for your niche. Read it on screen while recording with your front camera.",
    start: "Write a script",
    hint: "No brief. Your video saves to My Content.",
    another: "New script",
    ready: "Your script is ready",
    seconds: "sec reading time",
    allText: "Full script",
    pending: "Writing the script…",
    opening: "Opening the teleprompter…",
    locked: "Yapping is not available for this account yet.",
    "missing-niche": "No saved niche yet. If you have an account analysis, add it to your saved context first.",
    busy: "A script is already being prepared. Wait a few seconds and try again.",
    failed: "Couldn't write the script. Try again.",
  },
} as const;

/** Optional initial text is used in an isolated, local UI fixture, never from the URL. */
export function Yaping({ initialScript, onOpenContent }: { initialScript?: string | undefined; onOpenContent?: (() => void) | undefined } = {}) {
  const { lang } = useLang();
  const t = copy[lang];
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const [script, setScript] = useState<{ text: string; id: number } | null>(
    () => (initialScript ? { text: initialScript, id: 0 } : lastScript),
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [recordingBusy, setRecordingBusy] = useState(false);

  async function generate() {
    if (inFlight.current || recordingBusy) return;
    inFlight.current = true;
    setPending(true);
    setMessage("");
    try {
      const result = await prepareYapingScript({ data: { lang } });
      if (result.ok) {
        const next = { text: result.script, id: Date.now() + ++sequence.current };
        lastScript = next;
        setScript(next);
      }
      else setMessage(t[result.code]);
    } catch {
      setMessage(t.failed);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <section className="mx-auto grid w-full max-w-[740px] min-w-0 gap-4" aria-label={t.title}>
      {script ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="font-semibold">{t.ready}</p>
            <span className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground tabular-nums">≈ {speechSeconds(script.text)} {t.seconds}</span>
          </div>
          <Suspense fallback={<div role="status">{t.opening}</div>}>
            <Recorder key={script.id} script={script.text} lang={lang} disabled={pending} onBusyChange={setRecordingBusy} onOpenContent={onOpenContent} />
          </Suspense>
          <details className="rounded-2xl border border-border bg-card">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              <FileText className="mr-2 inline size-4" aria-hidden="true" />{t.allText}
            </summary>
            <p className="whitespace-pre-wrap break-words px-4 pb-4 text-sm leading-relaxed">{script.text}</p>
          </details>
        </>
      ) : (
        <div className="rounded-[22px] border border-border bg-card p-5 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <ScanText className="size-4" aria-hidden="true" />{t.label}
          </div>
          <h2 className="mt-4 max-w-[19ch] text-[28px] font-bold leading-[1.07] tracking-tight sm:text-[38px]">{t.headline}</h2>
          <p className="mt-3 max-w-[43ch] text-sm leading-relaxed text-muted-foreground sm:text-base">{t.lead}</p>
          <Button type="button" onClick={() => void generate()} disabled={pending} className="mt-6 h-12 w-full rounded-full bg-peach text-base font-semibold text-peach-foreground hover:bg-peach hover:brightness-105 sm:w-auto sm:px-6">
            <Sparkles className="size-4" aria-hidden="true" />{pending ? t.pending : t.start}
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">{t.hint}</p>
        </div>
      )}
      {script && (
        <Button type="button" onClick={() => void generate()} disabled={pending || recordingBusy} variant="outline" className="h-12 w-full rounded-full">
          {pending ? t.pending : t.another}
        </Button>
      )}
      {message && <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{message}</p>}
    </section>
  );
}
