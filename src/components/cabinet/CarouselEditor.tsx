import { useEffect, useRef, useState } from "react";
import type { CarouselStyleTemplate } from "@/lib/carousel-style-templates";
import { toast } from "sonner";
import { Check, Copy, Download, Eye, FileDown, FolderDown, Loader2, Pencil, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { CREDIT_COSTS } from "@/lib/credits";
import {
  ANGLE_LABELS,
  SLIDES_DEFAULT,
  docFromPlan,
  nextDesign,
  type AngleId,
  type CarouselAnswers,
  CAROUSEL_PRESETS,
  type CarouselAspect,
  type CarouselDoc,
  type CarouselPresetId,
  type CarouselPresetMeta,
  type CarouselSlide,
  type PaletteId,
  type FontId,
  type PlanText,
} from "@/lib/carousel";
import { carouselAiAccess, planCarousel, saveCarousel, startCarouselBackgrounds, updateCarousel } from "@/lib/carousel.functions";
import {
  BgProgress,
  CarouselThemeBar,
  SlideCanvas,
  SlideEditDialog,
  SlidePngPreviewDialog,
  copyText,
  runExport,
  runPngExport,
  useCarouselBackgrounds,
} from "./CarouselParts";
import { CarouselPresetGallery } from "./CarouselPresetGallery";
import { CONFIRMED_AUTHOR_SOURCE, ProductionAuthorPicker } from "./ProductionAuthorPicker";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { accountHandle, type ChatAccount } from "@/lib/chat-account";
import { useLang } from "@/lib/i18n";

/** Готовые сценарии: карточка открывает чат карусели с выбранным подходом. */
export const CAROUSEL_TEMPLATES: { id: string; angle: AngleId; title: string; body: string; topic?: string }[] = [
  { id: "edu", angle: "checklist", title: "Обучающая", body: "Чек-лист по твоей теме: польза, которую сохраняют." },
  { id: "myths", angle: "myths", title: "Мифы и факты", body: "Разбиваешь частые заблуждения в нише." },
  { id: "steps", angle: "steps", title: "Пошаговый разбор", body: "Как сделать результат по шагам." },
  { id: "mistakes", angle: "mistakes", title: "Ошибки новичков", body: "Что мешает получить результат." },
  { id: "compare", angle: "compare", title: "Сравнение", body: "Два подхода рядом: как лучше." },
  { id: "story", angle: "story", title: "История или кейс", body: "Твой опыт короткими слайдами." },
];

type Q = "topic" | "angle" | "format" | "show" | "count" | "notes";
const QUESTIONS: Q[] = ["topic", "angle", "format", "show", "count", "notes"];
const Q_TEXT: Record<Q, string> = {
  topic: "О чём карусель? Напиши тему или услугу, про которую рассказываем.",
  angle: "Какой подход к уроку?",
  format: "Какой формат? Дизайнерская - текст на оформленных фонах. Свой фон от нейросети на каждый слайд - дороже.",
  show: "Что показать на слайдах?",
  count: "Сколько слайдов?",
  notes: "Что учесть? Пожелания и правки, например «без цифр» или «призыв сохранить».",
};
const Q_SHORT: Record<Q, string> = { topic: "Тема", angle: "Подход", format: "Формат", show: "На слайдах", count: "Слайдов", notes: "Пожелания" };

type Msg = { from: "agent" | "me"; text: string };
type Phase = "templates" | "asking" | "review" | "research" | "plan" | "generating" | "done";

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-semibold",
    on ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-foreground/40",
  );
const primary = "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-[14px] font-semibold text-background disabled:opacity-60";
const ghost = "disabled:cursor-not-allowed disabled:opacity-50 inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold hover:border-foreground/40";

function Steps({ steps, active }: { steps: string[]; active: number }) {
  return (
    <ul className="mt-2 flex flex-col gap-1.5 text-[13px]" data-testid="carousel-steps">
      {steps.map((s, i) => (
        <li key={s} className={cn("flex items-center gap-2", i > active && "text-muted-foreground")}>
          {i < active ? <Check className="size-4" aria-hidden="true" /> : i === active ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <span className="size-4" />}
          {s}
        </li>
      ))}
    </ul>
  );
}

function useTicker(on: boolean, max: number, ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) {
      setN(0);
      return;
    }
    const id = window.setInterval(() => setN((x) => Math.min(max, x + 1)), ms);
    return () => window.clearInterval(id);
  }, [on, max, ms]);
  return n;
}

/**
 * Редактор «Карусели» (1.441): сценарий -> вопросы по одному (у каждого «Пропустить») -> «Проверь ответы» -> «Отправить» ->
 * подбор материала и план слайдов с быстрыми ответами -> сборка -> сетка слайдов 4:5 с «Скачать» и «Редактировать»,
 * подпись к посту, архив и PDF. Готовая карусель сохраняется в «Готовый контент».
 */
export function CarouselEditor({
  onOpenReady,
  authorAccounts = [],
  initialTemplate = null,
}: {
  onOpenReady: () => void;
  authorAccounts?: readonly ChatAccount[];
  initialTemplate?: CarouselStyleTemplate | null;
}) {
  const { lang } = useLang();
  const [phase, setPhase] = useState<Phase>("templates");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState(0);
  const [input, setInput] = useState("");
  const [a, setA] = useState<CarouselAnswers>({ topic: "", angle: "checklist", slidesCount: SLIDES_DEFAULT, showUsername: false, username: "", showNumbers: true, ctaLast: true, notes: "" });
  const [format, setFormat] = useState<"designer" | "ai">("designer");
  const [answered, setAnswered] = useState<Partial<Record<Q, string>>>({});
  const [plan, setPlan] = useState<PlanText | null>(null);
  const [authorId, setAuthorId] = useState("");
  const [authorLabel, setAuthorLabel] = useState("");
  const planning = useRef(false);
  const generating = useRef(false);
  const availableAccounts = useRef(authorAccounts);
  availableAccounts.current = authorAccounts;
  const [design, setDesign] = useState<{ palette: PaletteId; font: FontId; preset: CarouselPresetId }>({ palette: "snow", font: "serif", preset: "editorial" });
  const [doc, setDoc] = useState<CarouselDoc | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [previewPngIdx, setPreviewPngIdx] = useState<number | null>(null);
  const [aspect, setAspect] = useState<CarouselAspect>("4:5");
  const [exportingPng, setExportingPng] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  /** Фоны от нейросети: подписка или админ (проверка ещё раз на сервере при запуске). null - ещё не знаем. */
  const [aiAllowed, setAiAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    carouselAiAccess()
      .then((r) => alive && setAiAllowed(r.ok && r.allowed))
      .catch(() => alive && setAiAllowed(false));
    return () => {
      alive = false;
    };
  }, []);
  const { bgs, statuses } = useCarouselBackgrounds(savedId, doc);
  const bgPending = statuses.some((st) => st === "processing");
  const announced = useRef(false);
  useEffect(() => {
    if (doc?.format === "ai" && statuses.length && !bgPending && !announced.current) {
      announced.current = true;
      toast("Карусель готова 🎉");
    }
  }, [doc?.format, statuses.length, bgPending]);
  const researchStep = useTicker(phase === "research", 2, 1600);
  const genStep = useTicker(phase === "generating", 3, 900);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs.length, phase, q]);

  const say = (m: Msg) => setMsgs((list) => [...list, m]);

  const appliedInitialRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialTemplate) {
      appliedInitialRef.current = null;
      return;
    }
    if (appliedInitialRef.current === initialTemplate.id) return;
    appliedInitialRef.current = initialTemplate.id;
    const l = lang === "en" ? "en" : "ru";
    const promptText = initialTemplate.prompt[l];
    setDesign((x) => ({ ...x, palette: initialTemplate.palette, font: initialTemplate.font }));
    setA((x) => ({
      ...x,
      angle: initialTemplate.angle,
      slidesCount: initialTemplate.slidesCount,
      topic: promptText,
    }));
    setInput(promptText);
    setMsgs([
      {
        from: "me",
        text: (l === "en" ? "Create a carousel in style «" : "Сделай карусель в стиле «") + initialTemplate.title[l] + "»",
      },
      {
        from: "agent",
        text:
          l === "en"
            ? "I pre-filled the topic, palette and font for this style. Edit the topic below if you want and click Next."
            : "Подставил тему, палитру и шрифт этого стиля. Поправь тему ниже, если нужно, и нажми «Дальше».",
      },
    ]);
    setQ(0);
    setPhase("asking");
    window.scrollTo({ top: 0 });
  }, [initialTemplate, lang]);

  const start = (tpl: (typeof CAROUSEL_TEMPLATES)[number]) => {
    setA((x) => ({ ...x, angle: tpl.angle }));
    setMsgs([
      { from: "me", text: "Сделай карусель: " + tpl.title.toLowerCase() },
      {
        from: "agent",
        text:
          "Соберу карусель на " + SLIDES_DEFAULT + " слайдов: обложка с цепляющим заголовком, слайды по сути и призыв на последнем. Цвета и шрифт подберу сам, их можно поменять. Сначала пара вопросов - любой можно пропустить.",
      },
    ]);
    setQ(0);
    setPhase("asking");
    window.scrollTo({ top: 0 });
  };

  const answer = (key: Q, shown: string) => {
    setAnswered((x) => ({ ...x, [key]: shown }));
    say({ from: "agent", text: Q_TEXT[key] });
    say({ from: "me", text: shown });
    setInput("");
    if (q + 1 >= QUESTIONS.length) setPhase("review");
    else setQ(q + 1);
  };
  const skip = (key: Q) => answer(key, "Пропустить");

  const send = async (rewrite = false, answers = a) => {
    if (planning.current) return;
    planning.current = true;
    const account = selectedProductionAccount(authorAccounts, authorId);
    const ownMemory = authorId === CONFIRMED_AUTHOR_SOURCE;
    const source = ownMemory ? { kind: "author" as const }
      : account ? { kind: "instagram" as const, accountId: account.id }
      : null;
    setPhase("research");
    if (!rewrite) say({ from: "me", text: "Отправить" });
    const minWait = new Promise((r) => window.setTimeout(r, 3500));
    const res = await planCarousel({ data: { ...answers, lang, ...(source ? { source } : {}) } }).catch(() => null);
    await minWait;
    planning.current = false;
    if (account && !selectedProductionAccount(availableAccounts.current, account.id)) {
      setPhase("review");
      return;
    }
    if (!res?.ok) {
      toast.error(res?.error === "later"
        ? lang === "en" ? "Coming soon" : "Чуть позже"
        : res?.error === "no_memory"
        ? ownMemory
          ? "Сначала подтверди профиль автора в «Памяти» или выбери «Не использовать»."
          : "Разбора этого аккаунта пока нет. Можно выбрать «Не использовать» и собрать план без памяти."
        : res?.error === "memory_plan_unavailable"
          ? "План из памяти сейчас недоступен. Попробуй позже или выбери «Не использовать»."
          : "Не получилось собрать план. Попробуй ещё раз.");
      setPhase("review");
      return;
    }
    setA(answers);
    setAuthorLabel(account ? "Черновик по памяти " + accountHandle(account) : ownMemory ? "Черновик по твоему профилю автора" : "");
    setPlan(res.plan);
    say({
      from: "agent",
      text:
        (format === "ai" ? "Для каждого слайда нарисую свой фон, текст положу сверху. " : "") + "План готов. Если подходит, скажи - и я соберу карусель.",
    });
    setPhase("plan");
  };

  const generate = async () => {
    if (!plan || plan.slides.some((slide) => !slide.title.trim()) || generating.current) return;
    generating.current = true;
    say({ from: "me", text: "Подходит, генерируй" });
    setPhase("generating");
    const next = docFromPlan(a, plan, design);
    const minWait = new Promise((r) => window.setTimeout(r, 3600));
    const res = await saveCarousel({ data: { doc: next } }).catch(() => null);
    await minWait;
    generating.current = false;
    if (!res?.ok) {
      toast.error(res?.error === "later"
        ? lang === "en" ? "Coming soon" : "Чуть позже"
        : res?.error === "limit" ? "На сегодня лимит каруселей исчерпан, приходи завтра."
        : "Не получилось сохранить карусель. Попробуй ещё раз.");
      setPhase("plan");
      return;
    }
    announced.current = false;
    if (format === "ai") {
      const bg = await startCarouselBackgrounds({ data: { id: res.id } }).catch(() => null);
      setSavedId(res.id);
      if (bg?.ok) {
        setDoc(bg.doc);
        setPhase("done");
        toast("Текст готов, рисую фоны для слайдов");
        return;
      }
      const why = bg && "error" in bg ? bg.error : "unavailable";
      toast(
        why === "subscription"
          ? "Фоны от нейросети доступны в подписке - собрал дизайнерскую карусель."
          : why === "limit"
            ? "На сегодня лимит генераций исчерпан - собрал дизайнерскую карусель."
            : "Фоны сейчас не получилось запустить - собрал дизайнерскую карусель.",
      );
    }
    setDoc(res.doc);
    setSavedId(res.id);
    setPhase("done");
    toast("Карусель готова 🎉");
  };

  const persist = async (d: CarouselDoc): Promise<boolean> => {
    setDoc(d);
    if (!savedId) return true;
    const res = await updateCarousel({ data: { id: savedId, doc: d } }).catch(() => null);
    if (!res?.ok) {
      toast.error("Не получилось сохранить правку");
      return false;
    }
    return true;
  };

  const applyPreset = (p: CarouselPresetMeta) => {
    const next = { palette: p.palette, font: p.font, preset: p.id };
    setDesign(next);
    if (doc) void persist({ ...doc, ...next });
  };

  const startWithPreset = (p: CarouselPresetMeta) => {
    setDesign({ palette: p.palette, font: p.font, preset: p.id });
    const tpl = CAROUSEL_TEMPLATES.find((t) => t.angle === p.recommendedAngle) ?? CAROUSEL_TEMPLATES[0]!;
    start(tpl);
  };

  const restyle = () => {
    const idx = CAROUSEL_PRESETS.findIndex((p) => p.id === design.preset);
    const nextP = CAROUSEL_PRESETS[(idx + 1) % CAROUSEL_PRESETS.length]!;
    const d = { palette: nextP.palette, font: nextP.font, preset: nextP.id };
    setDesign(d);
    say({ from: "me", text: "Поменяй цвета и шрифт" });
    say({ from: "agent", text: "Переключил стиль на «" + nextP.name + "». Не нравится - нажми ещё раз." });
    if (doc) void persist({ ...doc, ...d });
  };

  const previewDoc: CarouselDoc | null = plan ? docFromPlan(a, plan, design) : null;
  const setSlideText = (index: number, patch: Partial<PlanText["slides"][number]>) => {
    setPlan((current) => current && {
      ...current,
      slides: current.slides.map((slide, i) => i === index ? { ...slide, ...patch } : slide),
    });
  };
  const key = QUESTIONS[q]!;

  if (phase === "templates")
    return (
      <section className="flex min-w-0 flex-col gap-6" data-testid="carousel-templates">
        <CarouselPresetGallery
          selectedPreset={design.preset}
          onSelectPreset={applyPreset}
          onStartWithPreset={startWithPreset}
        />

        <div className="min-w-0 border-t border-border pt-5">
          <h2 className="text-[16px] font-bold tracking-tight">Выбери сценарий</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Нажми на сценарий - откроется чат, где соберём карусель по шагам в выбранном стиле.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-3 lg:gap-2.5">
            {CAROUSEL_TEMPLATES.map((tpl) => (
              <li key={tpl.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => start(tpl)}
                  className="flex size-full min-w-0 cursor-pointer flex-col gap-1 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:border-foreground/40"
                  data-testid={"carousel-template-" + tpl.id}
                >
                  <span className="block text-[14px] font-semibold leading-tight">{tpl.title}</span>
                  <span className="block text-[12px] leading-snug text-muted-foreground">{tpl.body}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );

  return (
    <section className="mx-auto flex w-full min-w-0 max-w-[760px] flex-col gap-3 pb-6" data-testid="carousel-chat">
      {msgs.map((m, i) => (
        <div key={i} className={cn("max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[14px] leading-snug", m.from === "me" ? "self-end bg-foreground text-background" : "self-start bg-muted")}>
          {m.text}
        </div>
      ))}

      {phase === "asking" && (
        <div className="rounded-2xl border border-border bg-card p-3.5" data-testid={"carousel-question-" + key}>
          <p className="text-[12px] font-semibold text-muted-foreground">
            Вопрос {q + 1} из {QUESTIONS.length}
          </p>
          <p className="mt-1 text-[15px] font-semibold leading-snug">{Q_TEXT[key]}</p>
          {key === "topic" && (
            <textarea value={input} onChange={(e) => setInput(e.target.value)} maxLength={600} placeholder="Например, как снимать Reels без камеры" className="mt-3 min-h-[80px] w-full rounded-xl border border-border bg-background px-3 py-2 text-[16px] outline-none lg:text-[14px]" data-testid="carousel-topic-input" />
          )}
          {key === "notes" && (
            <textarea value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} placeholder="Твои пожелания" className="mt-3 min-h-[70px] w-full rounded-xl border border-border bg-background px-3 py-2 text-[16px] outline-none lg:text-[14px]" />
          )}
          {key === "angle" && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(Object.keys(ANGLE_LABELS) as AngleId[]).map((g) => (
                <button key={g} type="button" className={chip(a.angle === g)} onClick={() => setA({ ...a, angle: g })}>
                  {ANGLE_LABELS[g]}
                </button>
              ))}
            </div>
          )}
          {key === "format" && (
            <div className="mt-3 flex flex-col gap-1.5">
              <button type="button" className={cn(chip(format === "designer"), "justify-between rounded-xl text-left")} onClick={() => setFormat("designer")} data-testid="carousel-format-designer">
                <span>Дизайнерская: текст на оформленных фонах</span>
                <span className="shrink-0 opacity-70">{CREDIT_COSTS.carousel} кредитов</span>
              </button>
              <button
                type="button"
                disabled={!aiAllowed}
                className={cn(chip(format === "ai"), "justify-between rounded-xl text-left disabled:cursor-not-allowed disabled:opacity-60")}
                onClick={() => aiAllowed && setFormat("ai")}
                data-testid="carousel-format-ai"
                data-locked={aiAllowed ? undefined : "true"}
              >
                <span>Свой фон от нейросети на каждый слайд</span>
                <span className="shrink-0 opacity-70">{aiAllowed ? "дороже, 1 генерация на слайд" : aiAllowed === null ? "проверяю…" : "Доступно в подписке"}</span>
              </button>
            </div>
          )}
          {key === "show" && (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(a.showNumbers)} onClick={() => setA({ ...a, showNumbers: !a.showNumbers })}>
                  Нумерация слайдов
                </button>
                <button type="button" className={chip(a.showUsername)} onClick={() => setA({ ...a, showUsername: !a.showUsername })}>
                  Мой ник
                </button>
                <button type="button" className={chip(a.ctaLast)} onClick={() => setA({ ...a, ctaLast: !a.ctaLast })}>
                  Кнопка-призыв на последнем
                </button>
              </div>
              {a.showUsername && (
                <input value={a.username} onChange={(e) => setA({ ...a, username: e.target.value })} maxLength={40} placeholder="@твой_ник" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[16px] outline-none lg:text-[14px]" />
              )}
            </div>
          )}
          {key === "count" && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[5, 7, 8, 10].map((n) => (
                <button key={n} type="button" className={chip(a.slidesCount === n)} onClick={() => setA({ ...a, slidesCount: n })}>
                  {n}
                </button>
              ))}
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" className={ghost} onClick={() => skip(key)} data-testid="carousel-skip">
              Пропустить
            </button>
            <button
              type="button"
              className={cn(primary, "flex-1")}
              data-testid="carousel-next"
              onClick={() => {
                if (key === "topic") {
                  if (!input.trim()) return skip(key);
                  setA({ ...a, topic: input.trim() });
                  return answer(key, input.trim());
                }
                if (key === "notes") {
                  if (!input.trim()) return skip(key);
                  setA({ ...a, notes: input.trim() });
                  return answer(key, input.trim());
                }
                if (key === "angle") return answer(key, ANGLE_LABELS[a.angle]);
                if (key === "format") return answer(key, format === "designer" ? "Дизайнерская" : "Фон от нейросети на каждый слайд");
                if (key === "count") return answer(key, String(a.slidesCount));
                const shown = [a.showNumbers && "нумерация", a.showUsername && (a.username.trim() || "ник"), a.ctaLast && "кнопка-призыв"].filter(Boolean).join(", ");
                return answer(key, shown || "Ничего лишнего");
              }}
            >
              Дальше
            </button>
          </div>
        </div>
      )}

      {phase === "review" && (
        <div className="rounded-2xl border border-border bg-card p-3.5" data-testid="carousel-review">
          <p className="text-[15px] font-semibold">Проверь ответы</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
            {QUESTIONS.map((k) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{Q_SHORT[k]}</dt>
                <dd className="min-w-0 break-words">{answered[k] ?? "Пропустить"}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3">
            <ProductionAuthorPicker accounts={authorAccounts} value={authorId} onChange={setAuthorId} includeOwnAuthor />
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className={ghost} onClick={() => { setAnswered({}); setQ(0); setPhase("asking"); }}>
              Заново
            </button>
            <button type="button" className={cn(primary, "flex-1")} onClick={() => void send()} data-testid="carousel-send">
              <Send className="size-4" aria-hidden="true" /> Отправить
            </button>
          </div>
        </div>
      )}

      {phase === "research" && (
        <div className="self-start rounded-2xl bg-muted px-3.5 py-3 text-[14px]" data-testid="carousel-research">
          Изучаю тему и собираю план
          <Steps steps={["Разбираю тему и ответы", "Подбираю тезисы и примеры", "Раскладываю мысль по слайдам"]} active={researchStep} />
        </div>
      )}

      {(phase === "plan" || phase === "generating") && plan && previewDoc && (
        <div className="self-stretch rounded-2xl bg-muted p-3.5 text-[14px]" data-testid="carousel-plan">
          <p className="font-semibold">План карусели: {plan.slides.length} слайдов</p>
          {authorLabel && <p className="mt-1 text-[13px] text-muted-foreground" data-testid="carousel-author-source">{authorLabel}</p>}
          <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
            {plan.slides.map((s, i) => (
              <li key={i}>
                {phase === "plan" ? (
                  <div className="flex flex-col gap-1">
                    <input
                      aria-label={`Заголовок слайда ${i + 1}`}
                      className="rounded-lg border border-border bg-card px-2 py-1 font-semibold"
                      maxLength={140}
                      value={s.title}
                      onChange={(ev) => setSlideText(i, { title: ev.target.value })}
                    />
                    <textarea
                      aria-label={`Текст слайда ${i + 1}`}
                      className="rounded-lg border border-border bg-card px-2 py-1"
                      rows={2}
                      maxLength={400}
                      value={s.subtitle}
                      onChange={(ev) => setSlideText(i, { subtitle: ev.target.value })}
                    />
                  </div>
                ) : (
                  <>
                    <span className="font-semibold">{s.title}</span>
                    {s.subtitle ? <span className="text-muted-foreground"> - {s.subtitle}</span> : null}
                  </>
                )}
              </li>
            ))}
          </ol>
          {phase === "plan" && (
            <div className="mt-3 flex flex-col gap-2">
              <label className="flex flex-col gap-1">
                Метка серии
                <input className="rounded-lg border border-border bg-card px-2 py-1" maxLength={40} value={plan.label} onChange={(ev) => setPlan({ ...plan, label: ev.target.value })} />
              </label>
              {a.ctaLast && (
                <label className="flex flex-col gap-1">
                  Призыв на последнем слайде
                  <input className="rounded-lg border border-border bg-card px-2 py-1" maxLength={40} value={plan.cta} onChange={(ev) => setPlan({ ...plan, cta: ev.target.value })} />
                </label>
              )}
              <label className="flex flex-col gap-1">
                Подпись к посту
                <textarea className="rounded-lg border border-border bg-card px-2 py-1" rows={3} maxLength={2200} value={plan.caption} onChange={(ev) => setPlan({ ...plan, caption: ev.target.value })} />
              </label>
            </div>
          )}
          <div className="mt-3 flex items-center gap-3">
            <span className="block w-[96px] shrink-0">
              <SlideCanvas doc={previewDoc} index={0} scale={0.2} />
            </span>
            <span className="text-[12px] text-muted-foreground">Так будет выглядеть обложка. Формат 4:5.</span>
          </div>
        </div>
      )}

      {phase === "plan" && (
        <div className="flex flex-wrap justify-end gap-1.5" data-testid="carousel-quick-replies">
          <button type="button" className={cn(chip(false), "disabled:cursor-not-allowed disabled:opacity-50")} onClick={() => void generate()} disabled={plan?.slides.some((slide) => !slide.title.trim())} data-testid="carousel-generate">
            Подходит, генерируй
          </button>
          <button type="button" className={chip(false)} onClick={restyle} data-testid="carousel-restyle">
            Поменяй цвета и шрифт
          </button>
          <button type="button" className={chip(false)} onClick={() => { say({ from: "me", text: "Перепиши текст" }); void send(true); }}>
            Перепиши текст
          </button>
          {a.slidesCount < 10 && (
            <button type="button" className={chip(false)} onClick={() => { const n = Math.min(10, a.slidesCount + 1); say({ from: "me", text: "Сделай " + n + " слайдов" }); void send(true, { ...a, slidesCount: n }); }}>
              Добавь слайд
            </button>
          )}
        </div>
      )}

      {phase === "generating" && (
        <div className="self-start rounded-2xl bg-muted px-3.5 py-3 text-[14px]" data-testid="carousel-generating">
          Собираю карусель - обычно около 90 секунд
          <Steps
            steps={
              format === "ai"
                ? ["Раскладываю текст по слайдам", "Проверяю, что всё читается", "Сохраняю в «Готовый контент»", "Запускаю фоны от нейросети"]
                : ["Раскладываю текст по слайдам", "Оформляю фон и шрифт", "Проверяю, что всё читается", "Сохраняю в «Готовый контент»"]
            }
            active={genStep}
          />
        </div>
      )}

      {phase === "done" && doc && (
        <div className="flex min-w-0 flex-col gap-3" data-testid="carousel-result">
          <CarouselThemeBar
            palette={doc.palette}
            preset={doc.preset ?? design.preset}
            aspect={aspect}
            onPalette={(palette) => {
              setDesign((d) => ({ ...d, palette }));
              void persist({ ...doc, palette });
            }}
            onPreset={applyPreset}
            onAspect={setAspect}
          />
          <BgProgress statuses={statuses} />
          <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3 lg:gap-3">
            {doc.slides.map((_, i) => (
              <li key={i} className="flex min-w-0 flex-col gap-1.5" data-testid="carousel-result-slide">
                <button
                  type="button"
                  onClick={() => setPreviewPngIdx(i)}
                  className="group relative block w-full cursor-pointer overflow-hidden rounded-xl text-left"
                  aria-label={"Предпросмотр PNG слайда " + (i + 1)}
                >
                  <SlideCanvas doc={doc} index={i} scale={0.4} bg={bgs[i]} status={statuses[i]} />
                  <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-background/85 px-2 py-0.5 text-[11px] font-semibold text-foreground opacity-90 backdrop-blur-xs">
                    <Eye className="size-3" aria-hidden="true" /> PNG
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => void runPngExport("slide", doc, i, aspect, bgs)}
                    className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg bg-muted text-[12px] font-semibold"
                  >
                    <Download className="size-3.5" aria-hidden="true" /> PNG
                  </button>
                  <button type="button" onClick={() => setEditing(i)} className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg bg-muted text-[12px] font-semibold" data-testid="carousel-edit-slide">
                    <Pencil className="size-3.5" aria-hidden="true" /> Изменить
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {doc.caption && (
            <div className="rounded-2xl border border-border bg-card p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[14px] font-semibold">Подпись к посту</p>
                <button type="button" onClick={() => void copyText(doc.caption)} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-[13px] font-semibold" data-testid="carousel-copy-caption">
                  <Copy className="size-3.5" aria-hidden="true" /> Копировать
                </button>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-[14px] text-muted-foreground">{doc.caption}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap">
            <button
              type="button"
              className={ghost}
              disabled={bgPending || exportingPng}
              onClick={async () => {
                setExportingPng(true);
                try {
                  await runPngExport("archive", doc, 0, aspect, bgs);
                } finally {
                  setExportingPng(false);
                }
              }}
              data-testid="carousel-archive"
            >
              {exportingPng ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FolderDown className="size-4" aria-hidden="true" />} Архив PNG
            </button>
            <button type="button" className={ghost} disabled={bgPending} onClick={() => void runExport("pdf", doc, 0, bgs)} data-testid="carousel-pdf">
              <FileDown className="size-4" aria-hidden="true" /> Сохранить PDF
            </button>
            <button type="button" className={ghost} onClick={restyle}>
              Поменяй цвета и шрифт
            </button>
            <button type="button" className={primary} onClick={onOpenReady}>
              В готовый контент
            </button>
          </div>
          <button type="button" className="self-start text-[13px] font-semibold underline underline-offset-4" onClick={() => { setPhase("templates"); setMsgs([]); setPlan(null); setDoc(null); setSavedId(null); setAnswered({}); }}>
            Новая карусель
          </button>
        </div>
      )}
      <div ref={endRef} />
      {doc && (
        <>
          <SlideEditDialog
            doc={doc}
            index={editing}
            bgs={bgs}
            onClose={() => setEditing(null)}
            onSave={(s: CarouselSlide, i: number) => persist({ ...doc, slides: doc.slides.map((x, k) => (k === i ? s : x)) })}
          />
          <SlidePngPreviewDialog
            doc={doc}
            index={previewPngIdx}
            aspect={aspect}
            onClose={() => setPreviewPngIdx(null)}
          />
        </>
      )}
    </section>
  );
}
