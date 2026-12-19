import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMemoryPortrait, saveMemoryPortrait } from "@/lib/author-unpack.functions";
import { MEMORY_PORTRAIT_MAX, portraitCounter } from "@/lib/memory-portrait";

const RU = {
  title: "Портрет автора",
  label: "База знаний о тебе и твоём аккаунте",
  save: "Сохранить",
  saving: "Сохраняю…",
  saved: "Сохранено",
  rebuild: "Собрать заново из профиля",
  loading: "Загружаю базу знаний о тебе…",
  error: "Не получилось загрузить базу знаний о тебе. Попробуй ещё раз.",
  saveError: "Не получилось сохранить. Попробуй ещё раз.",
  retry: "Повторить",
  note: "База знаний о тебе собрана из анализа твоего аккаунта. OKI использует её в каждом ответе вместе с другими данными о тебе.",
  empty: "База знаний о тебе появится, когда OKI соберёт твой профиль.",
};
const EN: typeof RU = {
  title: "Author portrait",
  label: "Knowledge base about you and your account",
  save: "Save",
  saving: "Saving…",
  saved: "Saved",
  rebuild: "Rebuild from profile",
  loading: "Loading the knowledge base about you…",
  error: "Couldn't load the knowledge base about you. Try again.",
  saveError: "Couldn't save. Try again.",
  retry: "Retry",
  note: "The knowledge base about you is built from the analysis of your account. OKI uses it in every answer along with other data about you.",
  empty: "The knowledge base about you will appear once OKI builds your profile.",
};

const blackBtn =
  "inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * «База знаний о тебе»: портрет автора из пяти блоков в одном поле до 10 000 символов, со счётчиком и кнопкой «Сохранить».
 * Пока человек ничего не сохранил, текст собирается из профиля; после «Сохранить» хранится как есть.
 */
export function MemoryPortrait({ lang }: { lang: "ru" | "en" }) {
  const t = lang === "en" ? EN : RU;
  const load = useServerFn(getMemoryPortrait);
  const save = useServerFn(saveMemoryPortrait);
  const [built, setBuilt] = useState("");
  const [base, setBase] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<"" | "saved" | "error">("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(() => {
    setState("loading");
    void load({ data: { lang } })
      .then((res) => {
        if (!res.ok) {
          setState("error");
          return;
        }
        const text = res.saved ?? res.built;
        setBuilt(res.built);
        setBase(text);
        setValue(text);
        setState(res.hasProfile || res.saved ? "ready" : "error");
      })
      .catch(() => setState("error"));
  }, [load, lang]);

  useEffect(() => {
    reload();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirty = base !== null && value !== base;

  async function onSave() {
    if (busy || !dirty) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await save({ data: { text: value } });
      if (!res.ok) {
        setMsg("error");
        return;
      }
      const text = res.saved ?? built;
      setBase(text);
      setValue(text);
      setMsg("saved");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setMsg(""), 3000);
    } catch {
      setMsg("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="mt-5 min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"
      data-testid="memory-portrait"
    >
      <h2 className="text-[22px] font-semibold leading-tight">{t.title}</h2>
      {state === "loading" && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" data-testid="memory-loading">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t.loading}
        </p>
      )}
      {state === "error" && (
        <div className="mt-3 text-sm text-muted-foreground" data-testid="memory-error">
          <p>{t.error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-flex min-h-10 cursor-pointer items-center rounded-full border border-border px-3 text-[14px] text-foreground hover:bg-muted"
          >
            {t.retry}
          </button>
        </div>
      )}
      {state === "ready" && (
        <>
          <label htmlFor="memory-portrait-text" className="sr-only">
            {t.label}
          </label>
          <textarea
            id="memory-portrait-text"
            data-testid="memory-portrait-text"
            value={value}
            maxLength={MEMORY_PORTRAIT_MAX}
            onChange={(e) => {
              setValue(e.target.value);
              setMsg("");
            }}
            spellCheck={false}
            className="mt-3 block h-[340px] w-full min-w-0 resize-y rounded-xl border border-border bg-background p-3 text-[16px] leading-relaxed text-foreground outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring sm:h-[400px]"
          />
          <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span
              className="text-[13px] tabular-nums text-muted-foreground"
              data-testid="memory-counter"
            >
              {portraitCounter(value.length, lang)}
            </span>
            {value !== built && built && (
              <button
                type="button"
                onClick={() => {
                  setValue(built);
                  setMsg("");
                }}
                data-testid="memory-rebuild"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-[14px] hover:bg-muted"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {t.rebuild}
              </button>
            )}
          </div>
          <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={busy || !dirty}
              data-testid="memory-save"
              className={cn(blackBtn, "w-full sm:w-auto")}
            >
              {busy ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              {busy ? t.saving : t.save}
            </button>
            <p role="status" aria-live="polite" className="min-w-0 text-[14px]" data-testid="memory-status">
              {msg === "saved" && <span className="text-muted-foreground">{t.saved}</span>}
              {msg === "error" && <span className="text-destructive">{t.saveError}</span>}
            </p>
          </div>
          <p className="mt-4 text-[13px] leading-snug text-muted-foreground" data-testid="memory-note">
            {t.note}
          </p>
        </>
      )}
    </section>
  );
}
