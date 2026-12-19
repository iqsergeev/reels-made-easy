import { useEffect, useRef, useState } from "react";
import { FileText, RotateCcw, ScanText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { speechSeconds } from "@/lib/teleprompter";
import { prepareYapingScript } from "@/lib/yaping.functions";
import { YappingRecorder } from "./YappingRecorder";

/** Последний сценарий живёт только в памяти вкладки: если экран пересоберётся, суфлёр откроется снова. */
let lastScript: { text: string; id: number } | null = null;
export function resetYapingMemory() {
  lastScript = null;
}

export const DEFAULT_YAPING_TIMEOUT_MS = 45_000;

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
    retry: "Попробовать снова",
    locked: "Яппинг пока недоступен для этого аккаунта.",
    "missing-niche": "В памяти пока нет ниши. Если у тебя есть разбор аккаунта, сначала добавь его в память.",
    busy: "Сценарий уже готовится. Подожди пару секунд и нажми ещё раз.",
    failed: "Не получилось написать сценарий. Попробуй ещё раз.",
    timeout: "Сервер не ответил вовремя. Попробуй ещё раз.",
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
    retry: "Try again",
    locked: "Yapping is not available for this account yet.",
    "missing-niche": "No saved niche yet. If you have an account analysis, add it to your saved context first.",
    busy: "A script is already being prepared. Wait a few seconds and try again.",
    failed: "Couldn't write the script. Try again.",
    timeout: "The server didn't respond in time. Try again.",
  },
} as const;

class YapingTimeoutError extends Error {
  constructor() {
    super("Yaping script request timed out");
    this.name = "YapingTimeoutError";
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new YapingTimeoutError()), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

type ErrorBanner = { text: string; retryable: boolean };

/** Optional initial text is used in an isolated, local UI fixture, never from the URL. */
export function Yaping({
  initialScript,
  onOpenContent,
  timeoutMs = DEFAULT_YAPING_TIMEOUT_MS,
}: {
  initialScript?: string | undefined;
  onOpenContent?: (() => void) | undefined;
  timeoutMs?: number | undefined;
} = {}) {
  const { lang } = useLang();
  const t = copy[lang];
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const [script, setScript] = useState<{ text: string; id: number } | null>(
    () => (initialScript ? { text: initialScript, id: 0 } : lastScript),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorBanner | null>(null);
  const [recordingBusy, setRecordingBusy] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function generate() {
    if (inFlight.current || recordingBusy) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await withTimeout(prepareYapingScript({ data: { lang } }), timeoutMs);
      if (!mounted.current) return;
      if (result.ok) {
        const next = { text: result.script, id: Date.now() + ++sequence.current };
        lastScript = next;
        setScript(next);
      } else {
        setError({
          text: t[result.code],
          retryable: result.code === "failed" || result.code === "busy",
        });
      }
    } catch (err) {
      if (!mounted.current) return;
      setError({
        text: err instanceof YapingTimeoutError ? t.timeout : t.failed,
        retryable: true,
      });
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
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
          <YappingRecorder key={script.id} script={script.text} lang={lang} disabled={pending} onBusyChange={setRecordingBusy} onOpenContent={onOpenContent} />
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
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          <p>{error.text}</p>
          {error.retryable && (
            <Button type="button" variant="outline" size="sm" onClick={() => void generate()} disabled={pending || recordingBusy} className="rounded-full">
              <RotateCcw className="size-3.5" aria-hidden="true" />{t.retry}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
