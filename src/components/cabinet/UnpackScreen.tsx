import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Sparkles } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  UNPACK_ANSWER_MAX,
  UNPACK_STEPS,
  firstUnpackStep,
  unpackStepReady,
  type UnpackAnswers,
  type UnpackField,
  type UnpackProfile,
} from "@/lib/unpack";
import {
  analyzeUnpack,
  confirmUnpack,
  getUnpack,
  saveUnpackDraft,
  type UnpackState,
} from "@/lib/unpack.functions";

const card = "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5";
const blackBtn =
  "inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const greyBtn =
  "inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 text-[15px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Заметный шильдик над разделами кабинета, пока не пройдена даже экспресс-распаковка. compact - в «Чате». */
export function UnpackBanner({
  onOpen,
  autopilot,
  compact,
}: {
  onOpen: () => void;
  autopilot?: boolean;
  compact?: boolean;
}) {
  const t = useT();
  const b = t.unpack.banner;
  if (compact) {
    return (
      <div
        data-testid="unpack-banner"
        role="status"
        className="flex min-w-0 items-center gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 px-3 py-2.5 text-amber-950 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-50"
      >
        <Sparkles className="size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-[14px] font-semibold leading-tight">{b.title}</p>
        <button
          type="button"
          onClick={onOpen}
          data-testid="unpack-banner-cta"
          className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-xl bg-foreground px-3 text-[14px] font-medium text-background"
        >
          {b.cta}
        </button>
      </div>
    );
  }
  return (
    <div
      data-testid="unpack-banner"
      role="status"
      className="mb-5 flex min-w-0 flex-col gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-50 sm:flex-row sm:items-center"
    >
      <Sparkles className="hidden size-6 shrink-0 sm:block" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-semibold">{b.title}</p>
        <p className="mt-1 text-[14px] leading-snug">{b.text}</p>
        {autopilot && <p className="mt-1 text-[13px] leading-snug opacity-80">{b.textAutopilot}</p>}
      </div>
      <button
        type="button"
        onClick={onOpen}
        data-testid="unpack-banner-cta"
        className={cn(blackBtn, "w-full shrink-0 sm:w-auto")}
      >
        {b.cta}
      </button>
    </div>
  );
}

/** Вместо Студии и кнопки «Создать видео», пока не пройдена экспресс-распаковка. */
export function UnpackGateCard({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const t = useT();
  const g = t.unpack.gate;
  return (
    <div
      data-testid="unpack-gate"
      role="alert"
      className={cn(card, "flex flex-col gap-3", className)}
    >
      <p className="text-[18px] font-semibold">{g.title}</p>
      <p className="text-[15px] leading-snug text-muted-foreground">{g.text}</p>
      <button
        type="button"
        onClick={onOpen}
        data-testid="unpack-gate-cta"
        className={cn(blackBtn, "w-full sm:w-auto sm:self-start")}
      >
        {g.cta}
      </button>
    </div>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <ul className="mt-1.5 space-y-1 text-[15px] leading-snug">
        {items.map((item) => (
          <li key={item} className="break-words">
            - {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TextBlock({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <p className="mt-1.5 break-words text-[15px] leading-snug">{text}</p>
    </div>
  );
}

export function UnpackProfileView({ profile }: { profile: UnpackProfile }) {
  const t = useT();
  const s = t.unpack.sections;
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="unpack-profile">
      {profile.summary && <p className="break-words text-[16px] leading-snug">{profile.summary}</p>}
      <TextBlock title={s.positioning} text={profile.positioning} />
      <TextBlock title={s.idealClient} text={profile.idealClient} />
      <ListBlock title={s.pains} items={profile.pains} />
      <ListBlock title={s.desires} items={profile.desires} />
      <ListBlock title={s.objections} items={profile.objections} />
      <ListBlock title={s.triggers} items={profile.triggers} />
      <ListBlock title={s.language} items={profile.language.map((x) => `«${x}»`)} />
      <ListBlock
        title={s.competitors}
        items={profile.competitors.map((c) => (c.gap ? `${c.name}: ${c.gap}` : c.name))}
      />
      <ListBlock title={s.differentiators} items={profile.differentiators} />
      <TextBlock
        title={s.voice}
        text={[profile.voice.tone, profile.voice.words.length ? profile.voice.words.join(", ") : ""]
          .filter(Boolean)
          .join(". ")}
      />
      <ListBlock title={s.hookAngles} items={profile.hookAngles.slice(0, 6)} />
      <ListBlock title={s.assumptions} items={profile.assumptions} />
    </div>
  );
}

export type UnpackScreenViewProps = {
  state: UnpackState;
  busy: null | "save" | "analyze" | "confirm";
  error: string | null;
  onAnalyze: (answers: UnpackAnswers) => void;
  onConfirm: () => void;
  onDraft?: (answers: UnpackAnswers) => void;
  onStudio?: () => void;
};

/** Раздел «Полная распаковка»: шаги анкеты → разбор → «Всё верно». */
export function UnpackScreenView({
  state,
  busy,
  error,
  onAnalyze,
  onConfirm,
  onDraft,
  onStudio,
}: UnpackScreenViewProps) {
  const t = useT();
  const u = t.unpack;
  const [answers, setAnswers] = useState<UnpackAnswers>(state.answers);
  const [editing, setEditing] = useState(!state.profile);
  const [step, setStep] = useState(() => (state.profile ? 0 : firstUnpackStep(state.answers)));
  const topRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAnswers(state.answers);
  }, [state.answers]);
  useEffect(() => {
    if (state.profile) setEditing(false);
  }, [state.profile]);

  const set = (f: UnpackField, v: string) =>
    setAnswers((a) => ({ ...a, [f]: v.slice(0, UNPACK_ANSWER_MAX) }));
  const go = (next: number) => {
    onDraft?.(answers);
    setStep(next);
    topRef.current?.scrollIntoView?.({ block: "start" });
  };

  const header = (
    <div ref={topRef} className="min-w-0">
      <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{u.title}</h1>
      <p className="mt-2 text-[15px] leading-snug text-muted-foreground">{u.lead}</p>
    </div>
  );

  if (!editing && state.profile) {
    return (
      <div
        className="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-5"
        data-testid="unpack-screen"
      >
        {header}
        {state.done ? (
          <div
            className="flex items-start gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-50 p-4 text-[15px] text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-50"
            role="status"
            data-testid="unpack-done"
          >
            <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <span>{u.done}</span>
          </div>
        ) : (
          <div>
            <p className="text-[20px] font-semibold">{u.resultTitle}</p>
            <p className="mt-1 text-[15px] text-muted-foreground">{u.resultLead}</p>
          </div>
        )}
        <div className={card}>
          <UnpackProfileView profile={state.profile} />
        </div>
        {error && (
          <p className="text-[14px] text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          {!state.done && (
            <button
              type="button"
              className={blackBtn}
              disabled={Boolean(busy)}
              onClick={onConfirm}
              data-testid="unpack-confirm"
            >
              {busy === "confirm" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              {u.confirm}
            </button>
          )}
          {state.done && onStudio && (
            <button type="button" className={blackBtn} onClick={onStudio}>
              {u.toStudio}
            </button>
          )}
          <button
            type="button"
            className={greyBtn}
            disabled={Boolean(busy)}
            onClick={() => {
              setEditing(true);
              setStep(0);
            }}
          >
            {state.done ? u.redo : u.edit}
          </button>
        </div>
      </div>
    );
  }

  const current = UNPACK_STEPS[step]!;
  const last = step === UNPACK_STEPS.length - 1;
  const ready = unpackStepReady(answers, step);
  return (
    <div
      className="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-5"
      data-testid="unpack-screen"
    >
      {header}
      <div className={card}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-medium text-muted-foreground">
            {u.stepOf(step + 1, UNPACK_STEPS.length)}
          </p>
          <div className="flex gap-1" aria-hidden="true">
            {UNPACK_STEPS.map((s, i) => (
              <span
                key={s.id}
                className={cn("h-1.5 w-6 rounded-full", i <= step ? "bg-foreground" : "bg-muted")}
              />
            ))}
          </div>
        </div>
        <p className="mt-2 text-[20px] font-semibold" data-testid="unpack-step-title">
          {u.steps[current.id]}
        </p>
        <div className="mt-4 flex flex-col gap-4">
          {current.fields.map((f) => {
            const meta = u.fields[f]!;
            const required = current.required.includes(f);
            return (
              <label key={f} className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[15px] font-medium">
                  {meta.label}
                  {required && (
                    <span className="ml-1 text-[13px] font-normal text-muted-foreground">
                      ({u.required})
                    </span>
                  )}
                </span>
                <textarea
                  name={f}
                  value={answers[f]}
                  onChange={(e) => set(f, e.target.value)}
                  placeholder={meta.hint}
                  rows={3}
                  maxLength={UNPACK_ANSWER_MAX}
                  className="w-full min-w-0 resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] leading-snug outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
            );
          })}
          {current.id === "voice" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[15px] font-medium">{u.tone}</span>
              <div className="flex gap-2" role="group" aria-label={u.tone}>
                {(["ty", "vy"] as const).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    aria-pressed={answers.tone === tone}
                    onClick={() => setAnswers((a) => ({ ...a, tone }))}
                    className={cn(
                      "h-10 cursor-pointer rounded-full border px-4 text-[14px] font-medium",
                      answers.tone === tone
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background",
                    )}
                  >
                    {tone === "ty" ? u.ty : u.vy}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      {busy === "analyze" && (
        <p className="flex items-center gap-2 text-[15px] text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> {u.analyzing}
        </p>
      )}
      {error && (
        <p className="text-[14px] text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {step > 0 && (
          <button
            type="button"
            className={cn(greyBtn, "px-4")}
            disabled={Boolean(busy)}
            onClick={() => go(step - 1)}
            aria-label={u.back}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{u.back}</span>
          </button>
        )}
        {last ? (
          <button
            type="button"
            className={cn(blackBtn, "flex-1 sm:flex-none")}
            disabled={!ready || Boolean(busy)}
            onClick={() => onAnalyze(answers)}
            data-testid="unpack-analyze"
          >
            {busy === "analyze" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            {u.analyze}
          </button>
        ) : (
          <button
            type="button"
            className={cn(blackBtn, "flex-1 sm:flex-none")}
            disabled={!ready || Boolean(busy)}
            onClick={() => go(step + 1)}
            data-testid="unpack-next"
          >
            {u.next}
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Полная распаковка без подписки: что это даёт и куда идти оформлять. */
export function UnpackPaywall({ onSubscribe }: { onSubscribe: () => void }) {
  const t = useT();
  const u = t.unpack;
  const p = u.paywall;
  return (
    <div
      className="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-5"
      data-testid="unpack-paywall"
    >
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{u.title}</h1>
        <p className="mt-2 text-[15px] leading-snug text-muted-foreground">{p.lead}</p>
      </div>
      <div className={cn(card, "flex flex-col gap-3")}>
        <p className="text-[18px] font-semibold">{p.title}</p>
        <ul className="flex min-w-0 flex-col gap-2 text-[15px] leading-snug">
          {p.points.map((point) => (
            <li key={point} className="flex min-w-0 items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{point}</span>
            </li>
          ))}
        </ul>
        <p className="text-[14px] leading-snug text-muted-foreground">{p.express}</p>
        <button
          type="button"
          onClick={onSubscribe}
          data-testid="unpack-paywall-cta"
          className={cn(blackBtn, "w-full sm:w-auto sm:self-start")}
        >
          {p.cta}
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Раздел с загрузкой и сервером. onChange - кабинет обновляет шильдик и блокировку. */
export function UnpackScreen({
  onChange,
  onStudio,
  onSubscribe,
}: {
  onChange?: (s: UnpackState) => void;
  onStudio?: () => void;
  onSubscribe?: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const load = useServerFn(getUnpack);
  const analyze = useServerFn(analyzeUnpack);
  const confirm = useServerFn(confirmUnpack);
  const draft = useServerFn(saveUnpackDraft);
  const [state, setState] = useState<UnpackState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<UnpackScreenViewProps["busy"]>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(
    (s: UnpackState) => {
      setState(s);
      onChange?.(s);
    },
    [onChange],
  );

  const reload = useCallback(async () => {
    setFailed(false);
    try {
      const res = await load();
      if (res.ok) apply(res);
      else setFailed(true);
    } catch {
      setFailed(true);
    }
  }, [load, apply]);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return (
      <div className={cn(card, "mx-auto max-w-[720px]")} role="alert">
        <p className="font-semibold">{t.unpack.loadError}</p>
        <button type="button" className={cn(greyBtn, "mt-4")} onClick={() => void reload()}>
          {t.unpack.retry}
        </button>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="flex items-center gap-3 py-16 text-muted-foreground" role="status">
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  if (!state.available) {
    return (
      <div className={cn(card, "mx-auto max-w-[720px] text-[15px]")}>{t.unpack.unavailable}</div>
    );
  }
  // Полная распаковка - только с подпиской. Уже пройденную показываем и после окончания подписки.
  if (!state.paid && !state.done && onSubscribe) return <UnpackPaywall onSubscribe={onSubscribe} />;
  return (
    <UnpackScreenView
      state={state}
      busy={busy}
      error={error}
      onDraft={(answers) => void draft({ data: { answers } }).catch(() => undefined)}
      onAnalyze={async (answers) => {
        setBusy("analyze");
        setError(null);
        try {
          const res = await analyze({ data: { answers, lang } });
          if (res.ok) apply(res);
          else setError(res.error);
        } catch {
          setError(
            lang === "en"
              ? "Something went wrong. Try again."
              : "Что-то пошло не так. Попробуй ещё раз.",
          );
        } finally {
          setBusy(null);
        }
      }}
      onConfirm={async () => {
        setBusy("confirm");
        setError(null);
        try {
          const res = await confirm();
          if (res.ok) apply(res);
          else setError(res.error);
        } catch {
          setError(
            lang === "en"
              ? "Something went wrong. Try again."
              : "Что-то пошло не так. Попробуй ещё раз.",
          );
        } finally {
          setBusy(null);
        }
      }}
      {...(onStudio ? { onStudio } : {})}
    />
  );
}
