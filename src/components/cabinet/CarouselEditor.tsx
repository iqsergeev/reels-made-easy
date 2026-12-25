import { useEffect, useRef, useState } from "react";
import type { CarouselStyleTemplate } from "@/lib/carousel-style-templates";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileDown,
  FolderDown,
  Loader2,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ANGLE_LABELS,
  CAROUSEL_PRESETS,
  SLIDES_DEFAULT,
  SLIDES_MAX,
  canMoveSlide,
  docFromPlan,
  insertPlanSlide,
  insertSlideAfter,
  isCoverLocked,
  isCtaLocked,
  movePlanSlide,
  moveSlide,
  removePlanSlide,
  removeSlideAt,
  type AngleId,
  type CarouselAnswers,
  type CarouselAspect,
  type CarouselDoc,
  type CarouselPresetId,
  type CarouselPresetMeta,
  type CarouselSlide,
  type FontId,
  type PaletteId,
  type PlanText,
  carouselBackgroundsCost,
} from "@/lib/carousel";
import {
  carouselAiAccess,
  planCarousel,
  rewriteCarouselSlide,
  saveCarousel,
  startCarouselBackgrounds,
  updateCarousel,
} from "@/lib/carousel.functions";
import { scheduleGeneratedContent } from "@/lib/content.functions";
import type { SlideBg } from "@/lib/carousel-render";
import {
  BgProgress,
  CarouselThemeBar,
  SlideCanvas,
  SlideEditorPanel,
  SlidePngPreviewDialog,
  copyText,
  runExport,
  runPngExport,
  useCarouselBackgrounds,
} from "./CarouselParts";
import { ToMediaplanDialog, toMediaplanCopy } from "./ToMediaplan";
import { formatPlanLabel } from "@/lib/mediaplan-send";
import { CONFIRMED_AUTHOR_SOURCE, ProductionAuthorPicker } from "./ProductionAuthorPicker";
import { CarouselPublishDialog } from "./CarouselPublishDialog";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { accountHandle, type ChatAccount } from "@/lib/chat-account";
import { useLang } from "@/lib/i18n";

/** Готовые сценарии: карточка открывает чат карусели с выбранным подходом. */
const CAROUSEL_INTRO =
  "Соберу карусель на " +
  SLIDES_DEFAULT +
  " слайдов: обложка с цепляющим заголовком, слайды по сути и призыв на последнем. Цвета и шрифт подберу сам, их можно поменять. Сначала пара вопросов - любой можно пропустить.";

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

const FLOW_STEPS = ["Тема", "План", "Стиль", "Готово"] as const;

type Msg = { from: "agent" | "me"; text: string };
type Phase = "templates" | "asking" | "review" | "research" | "plan" | "generating" | "done";

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-semibold",
    on ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-foreground/40",
  );
const primary =
  "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-[14px] font-semibold text-background disabled:opacity-60";
const ghost =
  "disabled:cursor-not-allowed disabled:opacity-50 inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold hover:border-foreground/40";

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

function FlowStepBar({ phase }: { phase: Phase }) {
  const stepIdx =
    phase === "asking" || phase === "review" || phase === "templates"
      ? 0
      : phase === "research" || phase === "plan"
        ? 1
        : phase === "generating"
          ? 2
          : 3;

  return (
    <nav aria-label="Шаги создания карусели" className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5" data-testid="carousel-step-bar">
      {FLOW_STEPS.map((label, i) => {
        const done = i < stepIdx;
        const active = i === stepIdx;
        return (
          <div key={label} className="flex shrink-0 items-center gap-1.5">
            <span
              data-step-state={active ? "active" : done ? "done" : "todo"}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-semibold whitespace-nowrap transition-colors",
                active
                  ? "border-foreground bg-foreground text-background"
                  : done
                    ? "border-border bg-[var(--pill)] text-foreground"
                    : "border-border bg-card text-muted-foreground",
              )}
            >
              <span className="inline-flex size-4 items-center justify-center rounded-full bg-current/15 text-[10px]">
                {done ? <Check className="size-3" aria-hidden="true" /> : i + 1}
              </span>
              {label}
            </span>
            {i < FLOW_STEPS.length - 1 && (
              <span className="text-[11px] text-muted-foreground" aria-hidden="true">
                -
              </span>
            )}
          </div>
        );
      })}
    </nav>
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

function loadImageElement(src: string): Promise<SlideBg | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Редактор «Карусели»: шаги Тема - План - Стиль - Готово, рабочая область с крупным превью активного слайда,
 * навигацией (стрелки, клавиши, свайп, лента миниатюр), добавлением/удалением/перестановкой слайдов,
 * встроенной панелью редактирования (фото, ИИ-переписывание слайда) и отправкой в Медиаплан.
 */
export function CarouselEditor({
  onOpenReady,
  onOpenMediaplan,
  authorAccounts = [],
  initialTemplate = null,
}: {
  onOpenReady: () => void;
  onOpenMediaplan?: (() => void) | undefined;
  authorAccounts?: readonly ChatAccount[];
  initialTemplate?: CarouselStyleTemplate | null;
}) {
  const { lang } = useLang();
  const [phase, setPhase] = useState<Phase>("asking");
  const [msgs, setMsgs] = useState<Msg[]>([{ from: "agent", text: CAROUSEL_INTRO }]);
  const [q, setQ] = useState(0);
  const [input, setInput] = useState("");
  const [a, setA] = useState<CarouselAnswers>({
    topic: "",
    angle: "checklist",
    slidesCount: SLIDES_DEFAULT,
    showUsername: false,
    username: "",
    showNumbers: true,
    ctaLast: true,
    notes: "",
  });
  const [format, setFormat] = useState<"designer" | "ai">("designer");
  const [answered, setAnswered] = useState<Partial<Record<Q, string>>>({});
  const [plan, setPlan] = useState<PlanText | null>(null);
  const [authorId, setAuthorId] = useState("");
  const [authorLabel, setAuthorLabel] = useState("");
  const planning = useRef(false);
  const generating = useRef(false);
  const availableAccounts = useRef(authorAccounts);
  availableAccounts.current = authorAccounts;

  const [design, setDesign] = useState<{ palette: PaletteId; font: FontId; preset: CarouselPresetId }>({
    palette: "night",
    font: "inter",
    preset: "editorial",
  });
  const [doc, setDoc] = useState<CarouselDoc | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [previewPngIdx, setPreviewPngIdx] = useState<number | null>(null);
  const [aspect, setAspect] = useState<CarouselAspect>("4:5");
  const [exportingPng, setExportingPng] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [plannedAt, setPlannedAt] = useState<string | null>(null);
  const [mediaplanOpen, setMediaplanOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishParams, setPublishParams] = useState<Record<string, unknown>>({});
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [uploadedBgs, setUploadedBgs] = useState<Record<number, SlideBg | null>>({});
  const [galleryBgs, setGalleryBgs] = useState<Record<string, SlideBg | null>>({});

  const touchStartX = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const downloadMenuRef = useRef<HTMLDivElement>(null);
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
      toast("Карусель готова");
    }
  }, [doc?.format, statuses.length, bgPending]);

  // Загрузка выбранных фото из галереи (/templates/image/...) для SlideCanvas.
  useEffect(() => {
    if (!doc) return;
    const urls = [...new Set(doc.slides.map((s) => s.photoUrl).filter((u): u is string => Boolean(u)))];
    const missing = urls.filter((u) => !(u in galleryBgs));
    if (!missing.length) return;
    let alive = true;
    for (const url of missing) {
      void loadImageElement(url).then((img) => {
        if (alive) setGalleryBgs((prev) => ({ ...prev, [url]: img }));
      });
    }
    return () => {
      alive = false;
    };
  }, [doc, galleryBgs]);

  // Закрытие меню «Скачать» по клику снаружи.
  useEffect(() => {
    if (!downloadMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [downloadMenuOpen]);

  // Навигация клавишами ← / → в рабочей области результата (не мешаем вводу текста).
  useEffect(() => {
    if (phase !== "done" || !doc) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveIdx((x) => Math.max(0, x - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setActiveIdx((x) => Math.min(doc.slides.length - 1, x + 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, doc]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const researchStep = useTicker(phase === "research", 2, 1600);
  const genStep = useTicker(phase === "generating", 3, 900);

  useEffect(() => {
    if (phase !== "done") {
      endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    }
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
    setDesign({
      palette: initialTemplate.palette,
      font: initialTemplate.font,
      preset: initialTemplate.preset,
    });
    setA((x) => ({
      ...x,
      angle: initialTemplate.angle,
      slidesCount: initialTemplate.slidesCount,
      topic: promptText,
    }));
    setInput("");
    setAnswered((x) => ({ ...x, topic: promptText }));
    setMsgs([
      {
        from: "me",
        text: (l === "en" ? "Create a carousel in style «" : "Сделай карусель в стиле «") + initialTemplate.title[l] + "»",
      },
      { from: "agent", text: Q_TEXT.topic },
      { from: "me", text: promptText },
    ]);
    setQ(1);
    setPhase("asking");
    window.scrollTo({ top: 0 });
  }, [initialTemplate, lang]);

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
    const source = ownMemory
      ? { kind: "author" as const }
      : account
        ? { kind: "instagram" as const, accountId: account.id }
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
      toast.error(
        res?.error === "later"
          ? lang === "en"
            ? "Coming soon"
            : "Чуть позже"
          : res?.error === "no_memory"
            ? ownMemory
              ? "Сначала подтверди профиль автора в «Базе знаний о тебе» или выбери «Не использовать»."
              : "Разбора этого аккаунта пока нет. Можно выбрать «Не использовать» и собрать план без базы знаний о тебе."
            : res?.error === "memory_plan_unavailable"
              ? "План из базы знаний о тебе сейчас недоступен. Попробуй позже или выбери «Не использовать»."
              : "Не получилось собрать план. Попробуй ещё раз.",
      );
      setPhase("review");
      return;
    }
    setA(answers);
    setAuthorLabel(account ? "Черновик по базе знаний о тебе " + accountHandle(account) : ownMemory ? "Черновик по твоему профилю автора" : "");
    setPlan(res.plan);
    say({
      from: "agent",
      text:
        (format === "ai" ? "Для каждого слайда нарисую свой фон, текст положу сверху. " : "") +
        "План готов. Отредактируй слайды ниже или нажми «Подходит, генерируй».",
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
      toast.error(
        res?.error === "later"
          ? lang === "en"
            ? "Coming soon"
            : "Чуть позже"
          : res?.error === "limit"
            ? "На сегодня лимит каруселей исчерпан, приходи завтра."
            : "Не получилось сохранить карусель. Попробуй ещё раз.",
      );
      setPhase("plan");
      return;
    }
    announced.current = false;
    setActiveIdx(0);
    setUploadedBgs({});
    setPlannedAt(null);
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
            : why === "no_credits"
              ? "Не хватает кредитов на фоны от нейросети - собрал дизайнерскую карусель."
              : "Фоны сейчас не получилось запустить - собрал дизайнерскую карусель.",
      );
    }
    setDoc(res.doc);
    setSavedId(res.id);
    setPhase("done");
    toast("Карусель готова");
  };

  const persist = async (d: CarouselDoc): Promise<boolean> => {
    setDoc(d);
    if (!savedId) return true;
    setSaving(true);
    const res = await updateCarousel({ data: { id: savedId, doc: d } }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      toast.error("Не получилось сохранить правку");
      return false;
    }
    return true;
  };

  const schedulePersist = (d: CarouselDoc) => {
    setDoc(d);
    if (!savedId) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void persist(d);
    }, 450);
  };

  const applyPreset = (p: CarouselPresetMeta) => {
    const next = { palette: p.palette, font: p.font, preset: p.id };
    setDesign(next);
    if (doc) void persist({ ...doc, ...next });
  };

  const restyle = () => {
    const idx = CAROUSEL_PRESETS.findIndex((p) => p.id === design.preset);
    const nextP = CAROUSEL_PRESETS[(idx + 1) % CAROUSEL_PRESETS.length]!;
    const d = { palette: nextP.palette, font: nextP.font, preset: nextP.id };
    setDesign(d);
    say({ from: "me", text: "Поменяй стиль оформления" });
    say({ from: "agent", text: "Переключил стиль на «" + nextP.name + "». Не нравится - нажми ещё раз." });
    if (doc) void persist({ ...doc, ...d });
  };

  // --- Действия со слайдами в готовой карусели ---
  const handleAddSlide = (afterIndex?: number) => {
    if (!doc) return;
    const res = insertSlideAfter(doc.slides, afterIndex ?? doc.slides.length - 1);
    if (!res) {
      toast("Максимум " + SLIDES_MAX + " слайдов в карусели");
      return;
    }
    const nextDoc: CarouselDoc = { ...doc, slides: res.slides };
    setActiveIdx(res.activeIndex);
    void persist(nextDoc);
  };

  const handleDeleteSlide = (index: number) => {
    if (!doc) return;
    const prevDoc = doc;
    const prevIdx = activeIdx;
    const res = removeSlideAt(doc.slides, index);
    if (!res) {
      toast("Нельзя удалить последний слайд");
      return;
    }
    const nextDoc: CarouselDoc = { ...doc, slides: res.slides };
    setActiveIdx(res.activeIndex);
    void persist(nextDoc);
    toast("Слайд удалён", {
      duration: 5000,
      action: {
        label: "Отменить",
        onClick: () => {
          setActiveIdx(prevIdx);
          void persist(prevDoc);
        },
      },
    });
  };

  const handleMoveSlide = (from: number, to: number) => {
    if (!doc) return;
    if (!canMoveSlide(doc.slides, from, to)) {
      if (isCoverLocked(from) || isCoverLocked(to)) toast("Обложка всегда остаётся первым слайдом");
      else if (isCtaLocked(doc.slides, from) || isCtaLocked(doc.slides, to)) toast("Слайд с призывом остаётся последним");
      return;
    }
    const res = moveSlide(doc.slides, from, to);
    const nextDoc: CarouselDoc = { ...doc, slides: res.slides };
    setActiveIdx(res.activeIndex);
    void persist(nextDoc);
  };

  const handlePatchActiveSlide = (patch: Partial<CarouselSlide>) => {
    if (!doc) return;
    const nextDoc: CarouselDoc = {
      ...doc,
      slides: doc.slides.map((s, i) => (i === activeIdx ? { ...s, ...patch } : s)),
    };
    schedulePersist(nextDoc);
  };

  const handleRewriteActiveSlide = async () => {
    if (!doc || rewriting) return;
    const slide = doc.slides[activeIdx];
    if (!slide) return;
    setRewriting(true);
    const res = await rewriteCarouselSlide({
      data: {
        topic: doc.topic || a.topic,
        angle: doc.angle,
        index: activeIdx,
        total: doc.slides.length,
        title: slide.title,
        subtitle: slide.subtitle,
        lang: lang === "en" ? "en" : "ru",
      },
    }).catch(() => null);
    setRewriting(false);
    if (!res?.ok) {
      toast.error("Не получилось переписать слайд. Попробуй ещё раз.");
      return;
    }
    const nextDoc: CarouselDoc = {
      ...doc,
      slides: doc.slides.map((s, i) => (i === activeIdx ? { ...s, title: res.title, subtitle: res.subtitle } : s)),
    };
    void persist(nextDoc);
    toast("Слайд обновлён");
  };

  const handleSelectPhotoUrl = (url: string) => {
    if (!doc) return;
    setUploadedBgs((prev) => {
      const copy = { ...prev };
      delete copy[activeIdx];
      return copy;
    });
    const nextDoc: CarouselDoc = {
      ...doc,
      slides: doc.slides.map((s, i) => (i === activeIdx ? { ...s, photoUrl: url } : s)),
    };
    void persist(nextDoc);
  };

  const handleUploadPhotoFile = (file: File) => {
    if (!doc) return;
    const objectUrl = URL.createObjectURL(file);
    void loadImageElement(objectUrl).then((img) => {
      URL.revokeObjectURL(objectUrl);
      if (!img) {
        toast.error("Не получилось прочитать картинку");
        return;
      }
      setUploadedBgs((prev) => ({ ...prev, [activeIdx]: img }));
      const nextDoc: CarouselDoc = {
        ...doc,
        slides: doc.slides.map((s, i) => (i === activeIdx ? { ...s, photoUrl: undefined } : s)),
      };
      void persist(nextDoc);
    });
  };

  const handleClearPhoto = () => {
    if (!doc) return;
    setUploadedBgs((prev) => ({ ...prev, [activeIdx]: null }));
    const nextDoc: CarouselDoc = {
      ...doc,
      slides: doc.slides.map((s, i) => (i === activeIdx ? { ...s, photoUrl: undefined } : s)),
    };
    void persist(nextDoc);
  };

  const effectiveBg = (i: number): SlideBg | null | undefined => {
    if (i in uploadedBgs) return uploadedBgs[i];
    const url = doc?.slides[i]?.photoUrl;
    if (url && galleryBgs[url]) return galleryBgs[url];
    return bgs[i];
  };
  const effectiveBgs = doc ? doc.slides.map((_, i) => effectiveBg(i) ?? null) : [];

  const previewDoc: CarouselDoc | null = plan ? docFromPlan(a, plan, design) : null;
  const setSlideText = (index: number, patch: Partial<PlanText["slides"][number]>) => {
    setPlan(
      (current) =>
        current && {
          ...current,
          slides: current.slides.map((slide, i) => (i === index ? { ...slide, ...patch } : slide)),
        },
    );
  };

  const key = QUESTIONS[q]!;
  const safeActiveIdx = doc ? Math.min(activeIdx, Math.max(0, doc.slides.length - 1)) : 0;
  const activeSlide = doc?.slides[safeActiveIdx] ?? null;
  const mpCopy = toMediaplanCopy(lang);
  const mpLabel = plannedAt ? mpCopy.planned + " · " + formatPlanLabel(plannedAt, lang) : mpCopy.send;

  return (
    <section
      className={cn("mx-auto flex w-full min-w-0 flex-col gap-3 pb-6", phase === "done" ? "max-w-[960px]" : "max-w-[760px]")}
      data-testid="carousel-chat"
    >
      <FlowStepBar phase={phase} />

      {/* После сборки сворачиваем чат-опросник в одну компактную строку с кнопкой «Изменить ответы» */}
      {phase === "done" && doc ? (
        <div
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-[13px]"
          data-testid="carousel-chat-summary"
        >
          <p className="min-w-0 truncate text-muted-foreground">
            <span className="font-semibold text-foreground">{doc.topic || a.topic || "Карусель"}</span>
            {" · "}
            {doc.slides.length} слайдов · {format === "ai" ? "Фон от нейросети" : "Дизайнерская"}
          </p>
          <button
            type="button"
            onClick={() => setPhase("review")}
            data-testid="carousel-edit-answers"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-[12px] font-semibold text-foreground hover:border-foreground/40"
          >
            Изменить ответы
          </button>
        </div>
      ) : (
        msgs.map((m, i) => (
          <div
            key={i}
            className={cn(
              "max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed",
              m.from === "me" ? "self-end bg-foreground text-background" : "self-start bg-muted text-foreground",
            )}
          >
            {m.text}
          </div>
        ))
      )}

      {phase === "asking" && (
        <div className="rounded-2xl border border-border bg-card p-3.5" data-testid="carousel-question">
          <p className="text-[12px] font-semibold text-muted-foreground">
            Вопрос {q + 1} из {QUESTIONS.length}
          </p>
          <p className="mt-1 text-[15px] font-semibold">{Q_TEXT[key]}</p>

          {(key === "topic" || key === "notes") && (
            <textarea
              className="mt-2.5 min-h-[80px] w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px]"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={key === "topic" ? "Например, как снимать Reels без камеры" : "Пожелания - необязательно"}
              maxLength={key === "topic" ? 600 : 1000}
              data-testid={key === "topic" ? "carousel-topic-input" : "carousel-notes-input"}
            />
          )}

          {key === "angle" && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(Object.keys(ANGLE_LABELS) as AngleId[]).map((id) => (
                <button key={id} type="button" className={chip(a.angle === id)} onClick={() => setA((x) => ({ ...x, angle: id }))}>
                  {ANGLE_LABELS[id]}
                </button>
              ))}
            </div>
          )}

          {key === "format" && (
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setFormat("designer")}
                className={cn(
                  "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                  format === "designer" ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:border-foreground/40",
                )}
              >
                <div className="text-[14px] font-bold">Дизайнерская</div>
                <div className={cn("mt-0.5 text-[12px]", format === "designer" ? "opacity-80" : "text-muted-foreground")}>
                  Текст на оформленных фонах - быстро и бесплатно
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (aiAllowed === false) { toast("Фоны от нейросети доступны в подписке"); return; }
                  setFormat("ai");
                }}
                className={cn(
                  "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                  format === "ai" ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:border-foreground/40",
                  aiAllowed === false && "opacity-55",
                )}
                data-testid="carousel-format-ai"
              >
                <div className="text-[14px] font-bold">Свой фон от нейросети</div>
                <div className={cn("mt-0.5 text-[12px]", format === "ai" ? "opacity-80" : "text-muted-foreground")}>
                  {aiAllowed === false
                    ? "Доступно в подписке"
                    : carouselBackgroundsCost(a.slidesCount) + " кредитов - рисуем после текста"}
                </div>
              </button>
            </div>
          )}

          {key === "show" && (
            <div className="mt-2.5 flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(a.showNumbers)} onClick={() => setA((x) => ({ ...x, showNumbers: !x.showNumbers }))}>
                  Нумерация слайдов
                </button>
                <button type="button" className={chip(a.showUsername)} onClick={() => setA((x) => ({ ...x, showUsername: !x.showUsername }))}>
                  Ник на слайдах
                </button>
                <button type="button" className={chip(a.ctaLast)} onClick={() => setA((x) => ({ ...x, ctaLast: !x.ctaLast }))}>
                  Кнопка-призыв на последнем
                </button>
              </div>
              {a.showUsername && (
                <input
                  className="h-11 rounded-xl border border-border bg-background px-3 text-[15px]"
                  placeholder="@твой_ник"
                  value={a.username}
                  maxLength={40}
                  onChange={(e) => setA((x) => ({ ...x, username: e.target.value }))}
                />
              )}
            </div>
          )}

          {key === "count" && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {[5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                <button key={n} type="button" className={chip(a.slidesCount === n)} onClick={() => setA((x) => ({ ...x, slidesCount: n }))}>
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
                  const v = input.trim();
                  if (!v) return skip(key);
                  setA((x) => ({ ...x, topic: v }));
                  return answer(key, v);
                }
                if (key === "notes") {
                  const v = input.trim();
                  if (!v) return skip(key);
                  setA((x) => ({ ...x, notes: v }));
                  return answer(key, v);
                }
                if (key === "angle") return answer(key, ANGLE_LABELS[a.angle]);
                if (key === "format") return answer(key, format === "designer" ? "Дизайнерская" : "Фон от нейросети на каждый слайд");
                if (key === "count") return answer(key, String(a.slidesCount));
                const shown = [a.showNumbers && "нумерация", a.showUsername && (a.username.trim() || "ник"), a.ctaLast && "кнопка-призыв"]
                  .filter(Boolean)
                  .join(", ");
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
            <button
              type="button"
              className={ghost}
              onClick={() => {
                setAnswered({});
                setQ(0);
                setPhase("asking");
              }}
            >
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
        <div className="self-stretch rounded-2xl border border-border bg-card p-3.5 text-[14px]" data-testid="carousel-plan">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">План карусели: {plan.slides.length} слайдов</p>
              <p className="text-[12px] text-muted-foreground">Править, удалять и переставлять слайды можно прямо здесь - без перезапуска ИИ.</p>
            </div>
            {authorLabel && (
              <p className="text-[12px] text-muted-foreground" data-testid="carousel-author-source">
                {authorLabel}
              </p>
            )}
          </div>

          <ol className="mt-3 flex flex-col gap-2.5">
            {plan.slides.map((s, i) => (
              <li key={i} className="flex min-w-0 items-start gap-2.5 rounded-xl border border-border bg-background/60 p-2.5" data-testid={"carousel-plan-item-" + i}>
                <div className="w-[56px] shrink-0">
                  <SlideCanvas doc={previewDoc} index={i} scale={0.14} />
                  <p className="mt-1 text-center text-[10px] font-semibold text-muted-foreground">
                    {i === 0 ? "Обложка" : "#" + (i + 1)}
                  </p>
                </div>

                {phase === "plan" ? (
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        Слайд {i + 1}
                        {i === 0 ? " · Обложка" : ""}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={i <= 1}
                          onClick={() => setPlan((cur) => cur && { ...cur, slides: movePlanSlide(cur.slides, i, i - 1) })}
                          aria-label={"Поднять слайд " + (i + 1)}
                          title={i === 0 ? "Обложка всегда первая" : "Поднять выше"}
                          data-testid={"carousel-plan-up-" + i}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={i === 0 || i >= plan.slides.length - 1}
                          onClick={() => setPlan((cur) => cur && { ...cur, slides: movePlanSlide(cur.slides, i, i + 1) })}
                          aria-label={"Опустить слайд " + (i + 1)}
                          title={i === 0 ? "Обложка всегда первая" : "Опустить ниже"}
                          data-testid={"carousel-plan-down-" + i}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={plan.slides.length <= 1}
                          onClick={() => {
                            setPlan((cur) => {
                              if (!cur) return cur;
                              const next = removePlanSlide(cur.slides, i);
                              return next ? { ...cur, slides: next } : cur;
                            });
                          }}
                          aria-label={"Удалить слайд " + (i + 1)}
                          title="Удалить слайд"
                          data-testid={"carousel-plan-remove-" + i}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <input
                      aria-label={"Заголовок слайда " + (i + 1)}
                      className="w-full min-w-0 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px] font-semibold"
                      maxLength={140}
                      value={s.title}
                      onChange={(ev) => setSlideText(i, { title: ev.target.value })}
                    />
                    <textarea
                      aria-label={"Текст слайда " + (i + 1)}
                      className="w-full min-w-0 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px]"
                      rows={2}
                      maxLength={400}
                      value={s.subtitle}
                      onChange={(ev) => setSlideText(i, { subtitle: ev.target.value })}
                    />
                  </div>
                ) : (
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">{s.title}</span>
                    {s.subtitle ? <span className="text-muted-foreground"> - {s.subtitle}</span> : null}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {phase === "plan" && (
            <>
              <button
                type="button"
                disabled={plan.slides.length >= SLIDES_MAX}
                onClick={() => {
                  setPlan((cur) => {
                    if (!cur) return cur;
                    const next = insertPlanSlide(cur.slides);
                    return next ? { ...cur, slides: next } : cur;
                  });
                }}
                data-testid="carousel-plan-add"
                className="mt-2.5 inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-background/60 text-[13px] font-semibold text-foreground hover:border-foreground/50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="size-4" aria-hidden="true" /> Добавить слайд ({plan.slides.length}/{SLIDES_MAX})
              </button>

              <div className="mt-3 flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted-foreground">
                  Метка серии
                  <input
                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[13px] text-foreground"
                    maxLength={40}
                    value={plan.label}
                    onChange={(ev) => setPlan({ ...plan, label: ev.target.value })}
                  />
                </label>
                {a.ctaLast && (
                  <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted-foreground">
                    Призыв на последнем слайде
                    <input
                      className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[13px] text-foreground"
                      maxLength={40}
                      value={plan.cta}
                      onChange={(ev) => setPlan({ ...plan, cta: ev.target.value })}
                    />
                  </label>
                )}
                <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted-foreground">
                  Подпись к посту
                  <textarea
                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[13px] text-foreground"
                    rows={3}
                    maxLength={2200}
                    value={plan.caption}
                    onChange={(ev) => setPlan({ ...plan, caption: ev.target.value })}
                  />
                </label>
              </div>
            </>
          )}
        </div>
      )}

      {phase === "plan" && (
        <div className="flex flex-wrap justify-end gap-1.5" data-testid="carousel-quick-replies">
          <button
            type="button"
            className={cn(primary, "h-10")}
            onClick={() => void generate()}
            disabled={plan?.slides.some((slide) => !slide.title.trim())}
            data-testid="carousel-generate"
          >
            Подходит, генерируй
          </button>
          <button type="button" className={chip(false)} onClick={restyle} data-testid="carousel-restyle">
            Поменяй стиль
          </button>
          <button
            type="button"
            className={chip(false)}
            onClick={() => {
              say({ from: "me", text: "Перепиши текст" });
              void send(true);
            }}
          >
            Перепиши текст
          </button>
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

      {phase === "done" && doc && activeSlide && (
        <div className="flex min-w-0 flex-col gap-3.5" data-testid="carousel-result">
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

          {/* Основная рабочая область: слева крупное превью (~360px на десктопе) + лента миниатюр, справа панель редактирования */}
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
            {/* Левая колонка: крупное превью, навигация, порядок слайдов, лента миниатюр */}
            <div className="flex min-w-0 flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[13px] font-bold" data-testid="carousel-slide-counter">
                  {safeActiveIdx + 1} / {doc.slides.length}
                </span>
                <span className="text-[11px] text-muted-foreground">Листай стрелками ← → или свайпом</span>
              </div>

              {/* Крупное превью активного слайда со стрелками и свайпом */}
              <div
                className="relative overflow-hidden rounded-2xl border border-border bg-card"
                onTouchStart={(e) => {
                  touchStartX.current = e.touches[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  if (touchStartX.current === null) return;
                  const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
                  touchStartX.current = null;
                  if (dx > 40) setActiveIdx((x) => Math.max(0, x - 1));
                  else if (dx < -40) setActiveIdx((x) => Math.min(doc.slides.length - 1, x + 1));
                }}
                data-testid="carousel-active-preview"
              >
                <SlideCanvas
                  doc={doc}
                  index={safeActiveIdx}
                  scale={0.55}
                  aspect={aspect}
                  bg={effectiveBg(safeActiveIdx)}
                  status={statuses[safeActiveIdx]}
                  className="rounded-none"
                />

                {safeActiveIdx > 0 && (
                  <button
                    type="button"
                    aria-label="Предыдущий слайд"
                    data-testid="carousel-nav-prev"
                    onClick={() => setActiveIdx((x) => Math.max(0, x - 1))}
                    className="absolute top-1/2 left-2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-background/80 text-foreground backdrop-blur transition-colors hover:bg-background"
                  >
                    <ChevronLeft className="size-5" aria-hidden="true" />
                  </button>
                )}

                {safeActiveIdx < doc.slides.length - 1 && (
                  <button
                    type="button"
                    aria-label="Следующий слайд"
                    data-testid="carousel-nav-next"
                    onClick={() => setActiveIdx((x) => Math.min(doc.slides.length - 1, x + 1))}
                    className="absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-background/80 text-foreground backdrop-blur transition-colors hover:bg-background"
                  >
                    <ChevronRight className="size-5" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewPngIdx(safeActiveIdx)}
                  aria-label="Открыть PNG в полном качестве"
                  className="absolute right-2.5 bottom-2.5 inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-background/85 px-2.5 text-[11px] font-semibold text-foreground backdrop-blur hover:bg-background"
                >
                  <Eye className="size-3" aria-hidden="true" /> PNG
                </button>
              </div>

              {/* Панель действий с активным слайдом: перестановка ← →, вставить после, удалить */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-border bg-card p-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!canMoveSlide(doc.slides, safeActiveIdx, safeActiveIdx - 1)}
                    onClick={() => handleMoveSlide(safeActiveIdx, safeActiveIdx - 1)}
                    aria-label="Переместить слайд влево"
                    title={
                      isCoverLocked(safeActiveIdx)
                        ? "Обложка всегда первая"
                        : isCtaLocked(doc.slides, safeActiveIdx)
                          ? "Слайд с призывом всегда последний"
                          : "Переместить влево"
                    }
                    data-testid="carousel-move-left"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[var(--pill)] text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!canMoveSlide(doc.slides, safeActiveIdx, safeActiveIdx + 1)}
                    onClick={() => handleMoveSlide(safeActiveIdx, safeActiveIdx + 1)}
                    aria-label="Переместить слайд вправо"
                    title={
                      isCoverLocked(safeActiveIdx)
                        ? "Обложка всегда первая"
                        : isCtaLocked(doc.slides, safeActiveIdx)
                          ? "Слайд с призывом всегда последний"
                          : "Переместить вправо"
                    }
                    data-testid="carousel-move-right"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[var(--pill)] text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={doc.slides.length >= SLIDES_MAX}
                    onClick={() => handleAddSlide(safeActiveIdx)}
                    data-testid="carousel-insert-after"
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-[var(--pill)] px-2.5 text-[12px] font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="size-3.5" aria-hidden="true" /> Вставить после
                  </button>
                  <button
                    type="button"
                    disabled={doc.slides.length <= 1}
                    onClick={() => handleDeleteSlide(safeActiveIdx)}
                    aria-label="Удалить текущий слайд"
                    data-testid="carousel-delete-slide"
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[12px] font-semibold text-muted-foreground hover:border-foreground/40 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" /> Удалить
                  </button>
                </div>
              </div>

              {/* Горизонтальная лента миниатюр с drag-and-drop + кнопка «+ Слайд» */}
              <div className="flex flex-col gap-1">
                <div
                  className="flex min-w-0 items-stretch gap-2 overflow-x-auto pb-1"
                  role="list"
                  aria-label="Миниатюры слайдов"
                  data-testid="carousel-thumb-strip"
                >
                  {doc.slides.map((s, i) => {
                    const active = i === safeActiveIdx;
                    const locked = isCoverLocked(i) || isCtaLocked(doc.slides, i);
                    return (
                      <button
                        key={i}
                        type="button"
                        role="listitem"
                        draggable={!locked}
                        onDragStart={() => setDragFrom(i)}
                        onDragOver={(e) => {
                          if (dragFrom !== null && canMoveSlide(doc.slides, dragFrom, i)) {
                            e.preventDefault();
                            setDragOver(i);
                          }
                        }}
                        onDragLeave={() => setDragOver((cur) => (cur === i ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragFrom !== null) handleMoveSlide(dragFrom, i);
                          setDragFrom(null);
                          setDragOver(null);
                        }}
                        onDragEnd={() => {
                          setDragFrom(null);
                          setDragOver(null);
                        }}
                        onClick={() => setActiveIdx(i)}
                        aria-current={active ? "true" : undefined}
                        aria-label={"Слайд " + (i + 1) + ": " + (s.title || "без заголовка")}
                        data-testid={"carousel-thumb-" + i}
                        className={cn(
                          "relative w-[62px] shrink-0 cursor-pointer overflow-hidden rounded-xl border bg-card transition-all",
                          active ? "border-2 border-foreground" : "border-border opacity-75 hover:opacity-100",
                          dragOver === i && "ring-2 ring-foreground/60",
                        )}
                      >
                        <SlideCanvas doc={doc} index={i} scale={0.14} aspect={aspect} bg={effectiveBg(i)} className="rounded-none" />
                        <span className="absolute top-1 left-1 inline-flex h-4 min-w-4 items-center justify-center rounded bg-background/85 px-1 text-[10px] font-bold text-foreground">
                          {i + 1}
                        </span>
                      </button>
                    );
                  })}

                  {doc.slides.length < SLIDES_MAX && (
                    <button
                      type="button"
                      onClick={() => handleAddSlide()}
                      data-testid="carousel-add-slide"
                      className="flex w-[62px] shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-card text-[11px] font-semibold text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      Слайд
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Обложка всегда первая, призыв - последний. Перетащи слайд или используй ← →.
                </p>
              </div>
            </div>

            {/* Правая колонка: встроенная панель редактирования активного слайда */}
            <SlideEditorPanel
              slide={activeSlide}
              index={safeActiveIdx}
              total={doc.slides.length}
              hasPhoto={Boolean(effectiveBg(safeActiveIdx))}
              rewriting={rewriting}
              saving={saving}
              onPrev={() => setActiveIdx((x) => Math.max(0, x - 1))}
              onNext={() => setActiveIdx((x) => Math.min(doc.slides.length - 1, x + 1))}
              onChange={handlePatchActiveSlide}
              onRewrite={() => void handleRewriteActiveSlide()}
              onSelectPhotoUrl={handleSelectPhotoUrl}
              onUploadPhotoFile={handleUploadPhotoFile}
              onClearPhoto={handleClearPhoto}
            />
          </div>

          {/* Подпись к посту */}
          {doc.caption && (
            <div className="rounded-2xl border border-border bg-card p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[14px] font-semibold">Подпись к посту</p>
                <button
                  type="button"
                  onClick={() => void copyText(doc.caption)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-[12px] font-semibold hover:border-foreground/40"
                  data-testid="carousel-copy-caption"
                >
                  <Copy className="size-3.5" aria-hidden="true" /> Копировать
                </button>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-[13px] text-muted-foreground">{doc.caption}</p>
            </div>
          )}

          {/* Финальная панель действий: «Опубликовать», «В медиаплан», «Скачать» (единое меню), «В готовый контент» */}
          <div
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-2.5 max-lg:sticky max-lg:bottom-2 max-lg:z-20 max-lg:bg-card/95 max-lg:backdrop-blur"
            data-testid="carousel-final-actions"
          >
            {savedId ? (
              <button
                type="button"
                className={cn(primary, "h-10 flex-1 px-4 text-[13px] lg:flex-none")}
                disabled={bgPending}
                onClick={() => setPublishOpen(true)}
                data-testid="carousel-publish-btn"
              >
                <Send className="size-4 shrink-0" aria-hidden="true" /> Опубликовать
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setMediaplanOpen(true)}
              data-testid="carousel-to-mediaplan"
              data-planned={plannedAt ? "true" : "false"}
              className={cn(savedId ? ghost : primary, "h-10 flex-1 px-4 text-[13px] lg:flex-none")}
            >
              {plannedAt ? <CalendarCheck className="size-4 shrink-0" aria-hidden="true" /> : <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />}
              <span className="truncate">{mpLabel}</span>
            </button>

            <div className="relative" ref={downloadMenuRef}>
              <button
                type="button"
                disabled={bgPending || exportingPng}
                onClick={() => setDownloadMenuOpen((v) => !v)}
                aria-expanded={downloadMenuOpen}
                data-testid="carousel-download-menu"
                className={cn(ghost, "h-10 px-3.5 text-[13px]")}
              >
                {exportingPng ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
                Скачать
                <ChevronDown className={cn("size-3.5 transition-transform", downloadMenuOpen && "rotate-180")} aria-hidden="true" />
              </button>

              {downloadMenuOpen && (
                <div
                  className="absolute right-0 bottom-12 z-30 flex w-56 flex-col gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-lg lg:top-12 lg:bottom-auto"
                  role="menu"
                  data-testid="carousel-download-options"
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="carousel-download-slide"
                    onClick={() => {
                      setDownloadMenuOpen(false);
                      void runPngExport("slide", doc, safeActiveIdx, aspect, effectiveBgs);
                    }}
                    className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-3 text-left text-[13px] font-semibold text-foreground hover:bg-muted"
                  >
                    <Download className="size-4" aria-hidden="true" /> PNG слайда {safeActiveIdx + 1}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="carousel-archive"
                    onClick={async () => {
                      setDownloadMenuOpen(false);
                      setExportingPng(true);
                      try {
                        await runPngExport("archive", doc, 0, aspect, effectiveBgs);
                      } finally {
                        setExportingPng(false);
                      }
                    }}
                    className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-3 text-left text-[13px] font-semibold text-foreground hover:bg-muted"
                  >
                    <FolderDown className="size-4" aria-hidden="true" /> Архив PNG (все)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="carousel-pdf"
                    onClick={() => {
                      setDownloadMenuOpen(false);
                      void runExport("pdf", doc, 0, effectiveBgs);
                    }}
                    className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-3 text-left text-[13px] font-semibold text-foreground hover:bg-muted"
                  >
                    <FileDown className="size-4" aria-hidden="true" /> Сохранить PDF
                  </button>
                </div>
              )}
            </div>

            <button type="button" className={cn(ghost, "h-10 px-3.5 text-[13px]")} onClick={onOpenReady} data-testid="carousel-open-ready">
              В готовый контент
            </button>
          </div>

          <button
            type="button"
            className="self-start text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setPlan(null);
              setDoc(null);
              setSavedId(null);
              setPlannedAt(null);
              setPublishOpen(false);
              setPublishParams({});
              setAnswered({});
              setQ(0);
              setMsgs([{ from: "agent", text: CAROUSEL_INTRO }]);
              setPhase("asking");
            }}
          >
            Новая карусель
          </button>
        </div>
      )}

      <div ref={endRef} />

      {doc && (
        <>
          <SlidePngPreviewDialog doc={doc} index={previewPngIdx} aspect={aspect} onClose={() => setPreviewPngIdx(null)} />
          <ToMediaplanDialog
            open={mediaplanOpen}
            plannedAt={plannedAt}
            title={doc.topic || doc.slides[0]?.title}
            locale={lang}
            nowMs={Date.now()}
            onClose={() => setMediaplanOpen(false)}
            onSave={async (iso) => {
              if (!savedId) return { ok: false as const };
              const res = await scheduleGeneratedContent({ data: { id: savedId, scheduledFor: iso } }).catch(() => null);
              if (res?.ok) {
                setPlannedAt(res.scheduledFor ?? iso);
                toast("Карусель добавлена в медиаплан");
                return { ok: true as const, scheduledFor: res.scheduledFor ?? iso };
              }
              return { ok: false as const };
            }}
            onUnplan={
              plannedAt
                ? async () => {
                    if (!savedId) return { ok: false as const };
                    const res = await scheduleGeneratedContent({ data: { id: savedId, scheduledFor: null } }).catch(() => null);
                    if (res?.ok) {
                      setPlannedAt(null);
                      toast("Убрано из медиаплана");
                      return { ok: true as const, scheduledFor: null };
                    }
                    return { ok: false as const };
                  }
                : undefined
            }
            onOpenMediaplan={onOpenMediaplan}
          />
          {savedId ? (
            <CarouselPublishDialog
              open={publishOpen}
              contentId={savedId}
              doc={doc}
              params={publishParams}
              aspect={aspect}
              onClose={() => setPublishOpen(false)}
              onPublished={(next) => {
                setPublishParams(next);
                const mp = next["mediaplan_at"];
                if (typeof mp === "string") setPlannedAt(mp);
                else if (mp === null) setPlannedAt(null);
              }}
            />
          ) : null}
        </>
      )}
    </section>
  );
}
