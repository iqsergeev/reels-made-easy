import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Code2,
  Copy,
  FileDown,
  FolderDown,
  Loader2,
  Pilcrow,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CREDIT_COSTS } from "@/lib/credits";
import { flowDoc, type CarouselDoc } from "@/lib/carousel";
import {
  FLOW_MODE_LABELS,
  FLOW_PALETTES,
  FLOW_STYLES,
  FLOW_STYLE_LABELS,
  type FlowMode,
  type FlowStyleId,
} from "@/lib/carousel-flow";
import { flowSpecFrom, type FlowAnswers, type FlowText } from "@/lib/carousel-flow-plan";
import { planFlowCarousel, saveCarousel, updateCarousel } from "@/lib/carousel.functions";
import { SlideCanvas, copyText, runExport } from "./CarouselParts";

/** Сервер подменяется в тестах и на странице примеров. */
export type FlowEditorDeps = {
  plan: (a: FlowAnswers) => Promise<{ ok: true; text: FlowText; ai: boolean } | null>;
  save: (
    doc: CarouselDoc,
  ) => Promise<{ ok: true; id: string; doc: CarouselDoc } | { ok: false; error?: string } | null>;
  update: (id: string, doc: CarouselDoc) => Promise<boolean>;
};

const realDeps: FlowEditorDeps = {
  plan: (a) => planFlowCarousel({ data: a }).catch(() => null),
  save: (doc) => saveCarousel({ data: { doc } }).catch(() => null),
  update: (id, doc) =>
    updateCarousel({ data: { id, doc } })
      .then((r) => r.ok)
      .catch(() => false),
};

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold",
    on
      ? "border-foreground bg-foreground text-background"
      : "border-border bg-card hover:border-foreground/40",
  );
const primary =
  "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-[14px] font-semibold text-background disabled:opacity-60";
const ghost =
  "inline-flex h-11 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-50";
const field =
  "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-[16px] outline-none focus:border-foreground/50 lg:text-[14px]";

const MODE_HINT: Record<FlowMode, string> = {
  code: "Фрагмент кода в окне редактора. Последняя строка слайда обрывается и продолжается на следующем с той же нумерацией.",
  text: "Одна длинная мысль, которая перетекает со слайда на слайд. Без висячих предлогов, кегль подбирается сам.",
};

function StylePicker({
  value,
  onChange,
}: {
  value: FlowStyleId;
  onChange: (s: FlowStyleId) => void;
}) {
  return (
    <div
      className="flex flex-wrap gap-1.5"
      role="radiogroup"
      aria-label="Оформление"
      data-testid="flow-style-picker"
    >
      {FLOW_STYLES.map((s) => {
        const p = FLOW_PALETTES[s];
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={value === s}
            className={chip(value === s)}
            onClick={() => onChange(s)}
            data-testid={"flow-style-" + s}
          >
            <span
              className="inline-flex size-4 shrink-0 overflow-hidden rounded-full border border-border"
              aria-hidden="true"
            >
              <span className="h-full w-1/2" style={{ background: p.bg }} />
              <span className="h-full w-1/2" style={{ background: p.accent }} />
            </span>
            {FLOW_STYLE_LABELS[s]}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Карусель «с продолжением» (1.487): код по слайдам или текст с продолжением.
 * Тема -> текст (модель у подписки, иначе заготовка; свой текст - как есть) -> раскладка по слайдам без модели -> превью,
 * смена оформления и правка текста без повторной генерации, архив, PDF, «Готовый контент».
 */
export function CarouselFlowEditor({
  mode: initialMode,
  onBack,
  onOpenReady,
  deps = realDeps,
}: {
  mode: FlowMode;
  onBack: () => void;
  onOpenReady: () => void;
  deps?: FlowEditorDeps;
}) {
  const [mode, setMode] = useState<FlowMode>(initialMode);
  const [topic, setTopic] = useState("");
  const [own, setOwn] = useState("");
  const [useOwn, setUseOwn] = useState(false);
  const [notes, setNotes] = useState("");
  const [slidesCount, setSlidesCount] = useState(5);
  const [style, setStyle] = useState<FlowStyleId>(initialMode === "code" ? "terminal" : "paper");
  const [username, setUsername] = useState("");
  const [phase, setPhase] = useState<"form" | "loading" | "done">("form");
  const [text, setText] = useState<FlowText | null>(null);
  const [draft, setDraft] = useState<FlowText | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [ai, setAi] = useState(false);

  const answers: FlowAnswers = { mode, topic, own: useOwn ? own : "", notes, slidesCount, style };
  const doc = useMemo<CarouselDoc | null>(
    () =>
      text
        ? flowDoc(flowSpecFrom({ ...answers, own: "" }, text), {
            topic,
            caption: text.caption,
            username,
            showNumbers: true,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, style, slidesCount, username, mode],
  );

  // Правки оформления и текста сохраняем в уже созданную карусель.
  useEffect(() => {
    if (!savedId || !doc) return;
    const id = window.setTimeout(() => {
      void deps.update(savedId, doc).then((ok) => {
        if (!ok) toast.error("Не получилось сохранить правку");
      });
    }, 600);
    return () => window.clearTimeout(id);
  }, [doc, savedId, deps]);

  const build = async () => {
    setPhase("loading");
    const res = await deps.plan(answers);
    if (!res?.ok) {
      toast.error("Не получилось собрать текст. Попробуй ещё раз.");
      setPhase("form");
      return;
    }
    setText(res.text);
    setDraft(res.text);
    setAi(res.ai);
    const next = flowDoc(flowSpecFrom({ ...answers, own: "" }, res.text), {
      topic,
      caption: res.text.caption,
      username,
      showNumbers: true,
    });
    const saved = await deps.save(next);
    if (saved && saved.ok) setSavedId(saved.id);
    else
      toast(
        saved && "error" in saved && saved.error === "limit"
          ? "На сегодня лимит каруселей исчерпан - слайды можно скачать, но в «Готовый контент» они не попадут."
          : "Не получилось сохранить в «Готовый контент», слайды можно скачать.",
      );
    setPhase("done");
  };

  const applyDraft = () => {
    if (!draft) return;
    setText({ ...draft });
    toast("Слайды пересобраны");
  };

  if (phase !== "done")
    return (
      <section
        className="mx-auto flex w-full min-w-0 max-w-[760px] flex-col gap-3 pb-6"
        data-testid="flow-editor-form"
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1 self-start text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Все сценарии
        </button>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Формат">
          {(["code", "text"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={chip(mode === m)}
              onClick={() => {
                setMode(m);
                setStyle(m === "code" ? "terminal" : "paper");
              }}
              data-testid={"flow-mode-" + m}
            >
              {m === "code" ? (
                <Code2 className="size-4" aria-hidden="true" />
              ) : (
                <Pilcrow className="size-4" aria-hidden="true" />
              )}
              {FLOW_MODE_LABELS[m]}
            </button>
          ))}
        </div>
        <p className="text-[14px] text-muted-foreground">{MODE_HINT[mode]}</p>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <label className="text-[13px] font-semibold" htmlFor="flow-topic">
            О чём карусель?
          </label>
          <textarea
            id="flow-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={600}
            placeholder={
              mode === "code"
                ? "Например, как автоматизировать ответы в директ"
                : "Например, почему люди не досматривают твои рилс"
            }
            className={cn(field, "mt-1.5 min-h-[72px]")}
            data-testid="flow-topic"
          />
          <button
            type="button"
            className={cn(chip(useOwn), "mt-3")}
            onClick={() => setUseOwn(!useOwn)}
            data-testid="flow-own-toggle"
          >
            {mode === "code" ? "У меня свой код" : "У меня свой текст"}
          </button>
          {useOwn && (
            <textarea
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              maxLength={6000}
              spellCheck={mode !== "code"}
              placeholder={
                mode === "code"
                  ? "Вставь код - разложу его по слайдам как есть"
                  : "Вставь текст - разложу его по слайдам как есть. *Звёздочками* можно выделить слова"
              }
              className={cn(
                field,
                "mt-2 min-h-[140px]",
                mode === "code" && "font-mono text-[14px]",
              )}
              data-testid="flow-own"
            />
          )}
          {!useOwn && (
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
              placeholder="Пожелания, например «для новичков»"
              className={cn(field, "mt-3")}
            />
          )}
          <p className="mt-3 text-[13px] font-semibold">Слайдов вместе с обложкой и финалом</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {[4, 5, 6, 7, 8].map((n) => (
              <button
                key={n}
                type="button"
                className={chip(slidesCount === n)}
                onClick={() => setSlidesCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[13px] font-semibold">Оформление</p>
          <div className="mt-1.5">
            <StylePicker value={style} onChange={setStyle} />
          </div>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={40}
            placeholder="@твой_ник (необязательно)"
            className={cn(field, "mt-3")}
          />
        </div>
        <button
          type="button"
          className={primary}
          disabled={phase === "loading" || (useOwn && !own.trim())}
          onClick={() => void build()}
          data-testid="flow-build"
        >
          {phase === "loading" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {phase === "loading"
            ? "Пишу текст и раскладываю по слайдам"
            : "Собрать карусель · " + CREDIT_COSTS.carousel + " кредитов"}
        </button>
      </section>
    );

  return (
    <section
      className="mx-auto flex w-full min-w-0 max-w-[960px] flex-col gap-3 pb-6"
      data-testid="flow-editor-result"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setPhase("form");
            setText(null);
            setSavedId(null);
          }}
          className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Новая карусель
        </button>
        <span className="text-[12px] text-muted-foreground">
          {doc ? doc.slides.length + " слайдов · 4:5" : ""}
          {ai ? "" : useOwn ? " · твой текст" : " · заготовка, поправь под себя"}
        </span>
      </div>
      <StylePicker value={style} onChange={setStyle} />
      {doc && (
        <ul
          className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-3 lg:gap-3"
          data-testid="flow-slides"
        >
          {doc.slides.map((_, i) => (
            <li key={i} className="min-w-0" data-testid="flow-slide">
              <SlideCanvas doc={doc} index={i} scale={0.4} />
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <details className="rounded-2xl border border-border bg-card p-3.5" data-testid="flow-edit">
          <summary className="cursor-pointer text-[14px] font-semibold">Поправить текст</summary>
          <label className="mt-3 block text-[12px] font-semibold text-muted-foreground">
            Заголовок
          </label>
          <input
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            maxLength={140}
            className={cn(field, "mt-1")}
          />
          <label className="mt-3 block text-[12px] font-semibold text-muted-foreground">
            {mode === "code" ? "Код" : "Текст"}
          </label>
          <textarea
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            maxLength={6000}
            spellCheck={mode !== "code"}
            className={cn(field, "mt-1 min-h-[180px]", mode === "code" && "font-mono text-[14px]")}
          />
          <label className="mt-3 block text-[12px] font-semibold text-muted-foreground">
            Вывод на последнем слайде
          </label>
          <input
            value={draft.outro}
            onChange={(e) => setDraft({ ...draft, outro: e.target.value })}
            maxLength={220}
            className={cn(field, "mt-1")}
          />
          <button
            type="button"
            className={cn(ghost, "mt-3")}
            onClick={applyDraft}
            data-testid="flow-apply"
          >
            <RefreshCw className="size-4" aria-hidden="true" /> Пересобрать слайды
          </button>
        </details>
      )}
      {text?.caption && (
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[14px] font-semibold">Подпись к посту</p>
            <button
              type="button"
              onClick={() => void copyText(text.caption)}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-[13px] font-semibold"
            >
              <Copy className="size-3.5" aria-hidden="true" /> Копировать
            </button>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-[14px] text-muted-foreground">
            {text.caption}
          </p>
        </div>
      )}
      {doc && (
        <div className="grid grid-cols-2 gap-2 lg:flex">
          <button
            type="button"
            className={ghost}
            onClick={() => void runExport("archive", doc)}
            data-testid="flow-archive"
          >
            <FolderDown className="size-4" aria-hidden="true" /> Скачать архив
          </button>
          <button
            type="button"
            className={ghost}
            onClick={() => void runExport("pdf", doc)}
            data-testid="flow-pdf"
          >
            <FileDown className="size-4" aria-hidden="true" /> Сохранить PDF
          </button>
          <button
            type="button"
            className={cn(primary, "col-span-2")}
            onClick={onOpenReady}
            disabled={!savedId}
          >
            В готовый контент
          </button>
        </div>
      )}
    </section>
  );
}
