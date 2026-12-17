import { lazy, Suspense, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { prepareYapingScript } from "@/lib/yaping.functions";

const Reader = lazy(() => import("./SpeechReader"));

const copy = {
  ru: {
    title: "Япинг",
    lead: "Сценарий по твоей нише. Ничего заполнять не нужно.",
    start: "Подготовить сценарий",
    another: "Новый сценарий",
    pending: "Пишу сценарий…",
    opening: "Открываю телесуфлёр…",
    locked: "Япинг будет чуть позже.",
    "missing-niche": "В памяти пока нет ниши. Если у тебя есть разбор аккаунта, сначала добавь его в память.",
    busy: "Сценарий уже готовится или только что был запрошен. Попробуй чуть позже.",
    failed: "Не получилось написать сценарий. Попробуй ещё раз.",
  },
  en: {
    title: "Yaping",
    lead: "A script for your niche, without a brief to fill out.",
    start: "Write a script",
    another: "New script",
    pending: "Writing the script…",
    opening: "Opening the teleprompter…",
    locked: "Yaping is coming later.",
    "missing-niche": "No saved niche yet. If you have an account analysis, add it to your saved context first.",
    busy: "A script is already being prepared or was just requested. Try again in a bit.",
    failed: "Couldn't write the script. Try again.",
  },
} as const;

export function Yaping() {
  const { lang } = useLang();
  const t = copy[lang];
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const [script, setScript] = useState<{ text: string; id: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function generate() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setMessage("");
    try {
      const result = await prepareYapingScript({ data: { lang } });
      if (result.ok) setScript({ text: result.script, id: ++sequence.current });
      else setMessage(t[result.code]);
    } catch {
      setMessage(t.failed);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <section className="mx-auto grid w-full max-w-[740px] min-w-0 gap-4 rounded-[22px] border border-border bg-card p-4 sm:p-6" aria-label={t.title}>
      <p className="text-sm text-muted-foreground">{t.lead}</p>
      {script && (
        <Suspense fallback={<div role="status">{t.opening}</div>}>
          <Reader key={script.id} script={script.text} lang={lang} cameraEnabled={false} />
        </Suspense>
      )}
      <Button type="button" onClick={() => void generate()} disabled={pending} variant={script ? "outline" : "default"} className="h-12 w-full rounded-full">
        {pending ? t.pending : script ? t.another : t.start}
      </Button>
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </section>
  );
}
