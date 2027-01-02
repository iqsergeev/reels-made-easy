import { InChatSubscriptionChoice } from "./InChatSubscriptionChoice";
import { InlineCreditTopup } from "@/components/cabinet/CreditTopupDialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FolderDown,
  ImagePlus,
  Layers,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  CAROUSEL_PRESETS,
  isCarouselBackground,
  parseDoc,
  type CarouselAspect,
  type CarouselDoc,
  type CarouselFormat,
  type CarouselPresetId,
  type CarouselPresetMeta,
  carouselBackgroundsCost,
} from "@/lib/carousel";
import { CAROUSEL_STYLE_TEMPLATES } from "@/lib/carousel-style-templates";
import { createCarouselFromChat, updateCarousel } from "@/lib/carousel.functions";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { listCommunityTemplates } from "@/lib/community-templates.functions";
import type { CommunityVideoTemplate } from "@/lib/community-templates";
import { checkChatAttachment, storageRef, uploadChatAttachment } from "@/lib/chat-attachments";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import {
  CAROUSEL_CHAT_FORMATS,
  CAROUSEL_CHAT_TOOLS,
  buildCarouselDocFromScript,
  parseOkiCarouselScript,
  type ParsedCarouselScript,
} from "@/lib/oki-carousel-script";
import type { SlideBg } from "@/lib/carousel-render";
import {
  BgProgress,
  CarouselThemeBar,
  SlideCanvas,
  copyText,
  runPngExport,
  useCarouselBackgrounds,
} from "./CarouselParts";

type AttachedMedia = {
  ref: string;
  previewUrl: string | null;
  label: string;
  sourceTemplateId?: string | undefined;
};

type PickerTab = "myContent" | "templates" | "styles";

const RU = {
  title: "Создать карусель",
  subtitle: "Сценарий уже подставлен - выбери стиль, формат и запускай прямо здесь.",
  slidesWord: (n: number) => {
    const m = n % 100;
    const d = m % 10;
    if (m > 10 && m < 20) return n + " слайдов";
    if (d === 1) return n + " слайд";
    if (d >= 2 && d <= 4) return n + " слайда";
    return n + " слайдов";
  },
  creditsCost: (n: number) => n + " кредитов",
  collapse: "Свернуть",
  expand: "Открыть форму",
  scriptLabel: "Сценарий карусели (текстовый референс)",
  scriptHint: "Можно подправить любой слайд перед генерацией - текст подставится сам.",
  toolLabel: "Инструмент",
  formatLabel: "Формат",
  styleLabel: "Стиль карусели",
  photoLabel: "Своё фото",
  photoHint: "Необязательно - фото попадёт на фон слайдов",
  photoUpload: "Загрузить фото",
  photoUploading: "Загружаю...",
  refLabel: "Референс или похожий шаблон",
  refHint: "Выбери шаблон из «Моего контента» или загрузи свой пример",
  refPick: "Из «Моего контента» и шаблонов",
  refUpload: "Загрузить референс",
  pickerMyContent: "Мой контент",
  pickerTemplates: "Шаблоны",
  pickerStyles: "Стили xReels",
  pickerLoading: "Загружаю твои материалы...",
  pickerEmptyContent: "В «Моём контенте» пока нет сохранённых каруселей и картинок.",
  pickerEmptyTemplates: "Шаблонов пока нет.",
  pickerClose: "Закрыть выбор",
  createBtn: "Создать карусель",
  creatingBtn: "Создаю карусель...",
  invalidScript: "В сценарии должно быть минимум 3 слайда.",
  uploadBadType: "Подходят только картинки (JPG, PNG, WebP).",
  uploadTooBig: "Файл слишком большой - максимум 20 МБ.",
  uploadFailed: "Не получилось загрузить файл. Попробуй ещё раз.",
  createFailed: "Не получилось создать карусель. Попробуй ещё раз.",
  noCreditsTitle: "Не хватает кредитов для создания карусели",
  noCreditsBody: (cost: number, balance: number) =>
    "Нужно " + cost + " кредитов, а сейчас на балансе " + balance + ". Пополни баланс прямо здесь - сценарий останется в чате.",
  readyBadge: "Карусель готова",
  savedNote: (cost: number) =>
    "Сохранено в «Мой контент» - раздел «Карусели». Списано " + cost + " кредитов.",
  bgFallbackNote: "Фоны от нейросети сейчас недоступны - собрал дизайнерскую карусель.",
  downloadPng: "Скачать PNG",
  downloadZip: "Скачать ZIP",
  copyCaption: "Скопировать подпись",
  captionCopied: "Подпись скопирована",
  createAnother: "Создать ещё вариант",
  prevSlide: "Предыдущий слайд",
  nextSlide: "Следующий слайд",
  remove: "Убрать",
  carouselKind: "Карусель",
  imageKind: "Картинка",
  ownTemplate: "Твой шаблон",
};

const EN: typeof RU = {
  title: "Create carousel",
  subtitle: "Your script is already filled in - pick a style and format to build it right here.",
  slidesWord: (n: number) => n + (n === 1 ? " slide" : " slides"),
  creditsCost: (n: number) => n + " credits",
  collapse: "Collapse",
  expand: "Open form",
  scriptLabel: "Carousel script (text reference)",
  scriptHint: "You can edit any slide before generating - it stays synced automatically.",
  toolLabel: "Tool",
  formatLabel: "Format",
  styleLabel: "Carousel style",
  photoLabel: "Your photo",
  photoHint: "Optional - your photo will be used on slide backgrounds",
  photoUpload: "Upload photo",
  photoUploading: "Uploading...",
  refLabel: "Reference or similar template",
  refHint: "Pick a template from My Content or upload your own reference",
  refPick: "From My Content & templates",
  refUpload: "Upload reference",
  pickerMyContent: "My Content",
  pickerTemplates: "Templates",
  pickerStyles: "xReels styles",
  pickerLoading: "Loading your library...",
  pickerEmptyContent: "No carousels or images in My Content yet.",
  pickerEmptyTemplates: "No templates yet.",
  pickerClose: "Close picker",
  createBtn: "Create carousel",
  creatingBtn: "Creating carousel...",
  invalidScript: "The script needs at least 3 slides.",
  uploadBadType: "Images only (JPG, PNG, WebP).",
  uploadTooBig: "File is too large - max 20 MB.",
  uploadFailed: "Couldn't upload the file. Try again.",
  createFailed: "Couldn't create the carousel. Try again.",
  noCreditsTitle: "Not enough credits to create a carousel",
  noCreditsBody: (cost: number, balance: number) =>
    "This takes " + cost + " credits, and your balance is " + balance + ". Top up right here - your script stays in chat.",
  readyBadge: "Carousel ready",
  savedNote: (cost: number) =>
    "Saved to My Content - Carousels tab. Spent " + cost + " credits.",
  bgFallbackNote: "AI backgrounds are unavailable right now - built a designer carousel instead.",
  downloadPng: "Download PNG",
  downloadZip: "Download ZIP",
  copyCaption: "Copy caption",
  captionCopied: "Caption copied",
  createAnother: "Create another version",
  prevSlide: "Previous slide",
  nextSlide: "Next slide",
  remove: "Remove",
  carouselKind: "Carousel",
  imageKind: "Image",
  ownTemplate: "Your template",
};

const styleTitleMap: Record<CarouselPresetId, { ru: string; en: string }> = Object.fromEntries(
  CAROUSEL_STYLE_TEMPLATES.map((tpl) => [tpl.preset, tpl.title]),
) as Record<CarouselPresetId, { ru: string; en: string }>;

function useLoadedImage(url: string | null): SlideBg | null {
  const [img, setImg] = useState<SlideBg | null>(null);
  useEffect(() => {
    if (!url) {
      setImg(null);
      return;
    }
    let alive = true;
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => {
      if (alive && el.naturalWidth > 0) setImg(el);
    };
    el.onerror = () => {
      if (alive) setImg(null);
    };
    el.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return img;
}

/**
 * Монохромный блок создания карусели прямо в чате OKI под готовым сценарием.
 * Никуда не уводит пользователя: форма, генерация и готовый просмотр живут в этом окне.
 */
export function OkiCarouselCard({
  userPrompt,
  script,
  lang = "ru",
  username = "",
  defaultExpanded = true,
}: {
  userPrompt: string;
  script: ParsedCarouselScript;
  lang?: "ru" | "en";
  username?: string | undefined;
  defaultExpanded?: boolean;
}) {
  const t = lang === "en" ? EN : RU;
  const createFn = useServerFn(createCarouselFromChat);
  const updateFn = useServerFn(updateCarousel);
  const listContentFn = useServerFn(listGeneratedContent);
  const listTemplatesFn = useServerFn(listCommunityTemplates);

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [scriptText, setScriptText] = useState(script.rawText);
  const [tool, setTool] = useState<CarouselFormat>("designer");
  const [aspect, setAspect] = useState<CarouselAspect>("3:4");
  const [preset, setPreset] = useState<CarouselPresetId>("editorial");
  const [ownPhoto, setOwnPhoto] = useState<AttachedMedia | null>(null);
  const [reference, setReference] = useState<AttachedMedia | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingRef, setUploadingRef] = useState(false);

  // Встроенный выбор референса / шаблона из «Моего контента» и библиотеки шаблонов
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<PickerTab>("myContent");
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerLoaded, setPickerLoaded] = useState(false);
  const [myItems, setMyItems] = useState<GeneratedItem[]>([]);
  const [templates, setTemplates] = useState<CommunityVideoTemplate[]>([]);

  // Состояние создания и результата
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [noCredits, setNoCredits] = useState<{ balance: number; cost: number } | null>(null);
  const [created, setCreated] = useState<{
    id: string;
    doc: CarouselDoc;
    aspect: CarouselAspect;
    creditsCharged: number;
    bgFallback?: boolean;
  } | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [exporting, setExporting] = useState<"slide" | "archive" | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);

  const liveParsed = useMemo(
    () => parseOkiCarouselScript(userPrompt, scriptText) ?? script,
    [userPrompt, scriptText, script],
  );
  const carouselSlides = created ? created.doc.slides.length : liveParsed.slides.length;
  const carouselCost = tool === "ai" ? carouselBackgroundsCost(carouselSlides) : 0;

  const ownPhotoBg = useLoadedImage(ownPhoto?.previewUrl ?? null);
  const { bgs: aiBgs, statuses: aiStatuses } = useCarouselBackgrounds(
    created?.doc.format === "ai" ? created.id : null,
    created?.doc.format === "ai" ? created.doc : null,
  );

  const loadPickerData = async () => {
    if (pickerLoaded || pickerLoading) return;
    setPickerLoading(true);
    try {
      const [contentRes, tplRes] = await Promise.all([
        listContentFn().catch(() => null),
        listTemplatesFn().catch(() => null),
      ]);
      if (contentRes && "items" in contentRes && Array.isArray(contentRes.items)) {
        setMyItems(
          contentRes.items.filter(
            (g) => !isCarouselBackground(g) && g.status !== "failed" && (g.kind === "carousel" || g.kind === "image"),
          ),
        );
      }
      if (tplRes && "templates" in tplRes && Array.isArray(tplRes.templates)) {
        setTemplates(tplRes.templates);
      }
      setPickerLoaded(true);
    } finally {
      setPickerLoading(false);
    }
  };

  const togglePicker = () => {
    const next = !pickerOpen;
    setPickerOpen(next);
    if (next) void loadPickerData();
  };

  const handleUploadImage = async (file: File | undefined, target: "photo" | "ref") => {
    if (!file) return;
    const problem = checkChatAttachment("image", file);
    if (problem === "type") {
      toast.error(t.uploadBadType);
      return;
    }
    if (problem === "size") {
      toast.error(t.uploadTooBig);
      return;
    }
    const setLoad = target === "photo" ? setUploadingPhoto : setUploadingRef;
    setLoad(true);
    try {
      const uploaded = await uploadChatAttachment(file);
      const localUrl = uploaded.url ?? URL.createObjectURL(file);
      const media: AttachedMedia = {
        ref: storageRef(uploaded.path),
        previewUrl: localUrl,
        label: file.name,
      };
      if (target === "photo") setOwnPhoto(media);
      else setReference(media);
    } catch {
      toast.error(t.uploadFailed);
    } finally {
      setLoad(false);
    }
  };

  const handleCreate = async () => {
    if (busy) return;
    const parsedNow = parseOkiCarouselScript(userPrompt, scriptText);
    if (!parsedNow || parsedNow.slides.length < 3) {
      setError(t.invalidScript);
      return;
    }
    setBusy(true);
    setError("");
    setNoCredits(null);
    try {
      const doc = buildCarouselDocFromScript({
        script: parsedNow,
        preset,
        tool,
        username,
      });
      const res = await createFn({
        data: {
          doc,
          aspect,
          tool,
          ...(ownPhoto ? { photoRef: ownPhoto.ref } : {}),
          ...(reference ? { referenceRef: reference.ref, referenceLabel: reference.label.slice(0, 120) } : {}),
          ...(reference?.sourceTemplateId ? { sourceTemplateId: reference.sourceTemplateId } : {}),
        },
      });
      if (!res?.ok) {
        if (res?.error === "no_credits") {
          setNoCredits({ balance: res.balance, cost: res.cost });
          return;
        }
        setError(t.createFailed);
        return;
      }
      if (typeof res.creditsBalance === "number") {
        updateLiveCredits({ balance: res.creditsBalance });
      }
      setCreated({
        id: res.id,
        doc: res.doc,
        aspect: res.aspect,
        creditsCharged: res.creditsCharged,
        bgFallback: res.bgFallback,
      });
      setActiveSlide(0);
      setPickerOpen(false);
    } catch {
      setError(t.createFailed);
    } finally {
      setBusy(false);
    }
  };

  const persistCreatedDoc = async (nextDoc: CarouselDoc) => {
    if (!created) return;
    setCreated((cur) => (cur ? { ...cur, doc: nextDoc } : cur));
    await updateFn({ data: { id: created.id, doc: nextDoc } }).catch(() => null);
  };

  const handlePresetSwitch = (meta: CarouselPresetMeta) => {
    if (!created) return;
    void persistCreatedDoc({
      ...created.doc,
      preset: meta.id,
      palette: meta.palette,
      font: meta.font,
    });
  };

  const handleExport = async (kind: "slide" | "archive") => {
    if (!created || exporting) return;
    setExporting(kind);
    try {
      const effectiveBgs = created.doc.slides.map((_, i) => aiBgs[i] ?? ownPhotoBg ?? null);
      await runPngExport(kind, created.doc, activeSlide, created.aspect, effectiveBgs);
    } finally {
      setExporting(null);
    }
  };

  const currentBg = created ? (aiBgs[activeSlide] ?? ownPhotoBg ?? null) : null;

  return (
    <section
      data-testid="oki-carousel-card"
      className="ml-5 mr-1 mt-2 min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-card p-3.5 text-foreground sm:p-4"
    >
      {/* Заголовок блока */}
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold leading-snug text-foreground">
              <Layers className="size-4 shrink-0" aria-hidden="true" />
              {created ? t.readyBadge : t.title}
            </span>
            <span className="inline-flex items-center rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {t.slidesWord(created ? created.doc.slides.length : liveParsed.slides.length)} · {t.creditsCost(created ? created.creditsCharged : carouselCost)}
            </span>
          </div>
          {!created && (
            <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{t.subtitle}</p>
          )}
        </div>
        {!created && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary"
            data-testid="oki-carousel-toggle"
          >
            {expanded ? (
              <>
                <span className="hidden sm:inline">{t.collapse}</span>
                <ChevronUp className="size-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                <span>{t.expand}</span>
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        )}
      </div>

      {/* Недостаточно кредитов - понятная карточка прямо в чате */}
      {noCredits && (
        <div
          data-testid="oki-carousel-no-credits"
          className="mt-3 rounded-xl border border-border bg-background p-3.5"
        >
          <p className="text-[14px] font-semibold text-foreground">{t.noCreditsTitle}</p>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            {t.noCreditsBody(noCredits.cost, noCredits.balance)}
          </p>
          <InlineCreditTopup />
          <InChatSubscriptionChoice />
        </div>
      )}

      {/* Готовая карусель прямо в чате */}
      {created ? (
        <div className="mt-3 flex min-w-0 flex-col gap-3" data-testid="oki-carousel-result">
          <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
            <span>{t.savedNote(created.creditsCharged)}</span>
          </div>
          {created.bgFallback && (
            <p className="text-[12px] text-muted-foreground">{t.bgFallbackNote}</p>
          )}
          {created.doc.format === "ai" && <BgProgress statuses={aiStatuses} />}

          {/* Активный слайд */}
          <div className="mx-auto w-full max-w-[340px]">
            <SlideCanvas
              doc={created.doc}
              index={activeSlide}
              scale={0.5}
              aspect={created.aspect}
              bg={currentBg}
              status={aiStatuses[activeSlide]}
              className="border border-border"
            />
          </div>

          {/* Навигация по слайдам */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveSlide((i) => Math.max(0, i - 1))}
              disabled={activeSlide <= 0}
              aria-label={t.prevSlide}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>{activeSlide + 1} / {created.doc.slides.length}</span>
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-1 py-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {created.doc.slides.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveSlide(idx)}
                  className={cn(
                    "h-7 min-w-7 shrink-0 cursor-pointer rounded-full border px-2 text-[12px] font-semibold transition-colors",
                    idx === activeSlide
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-foreground hover:border-foreground/40",
                  )}
                  aria-label={s.title || String(idx + 1)}
                >
                  {idx + 1}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setActiveSlide((i) => Math.min(created.doc.slides.length - 1, i + 1))}
              disabled={activeSlide >= created.doc.slides.length - 1}
              aria-label={t.nextSlide}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* Быстрая смена стиля и формата */}
          <CarouselThemeBar
            palette={created.doc.palette}
            preset={created.doc.preset}
            aspect={created.aspect}
            onPalette={(p) => void persistCreatedDoc({ ...created.doc, palette: p })}
            onPreset={handlePresetSwitch}
            onAspect={(a) => setCreated((cur) => (cur ? { ...cur, aspect: a } : cur))}
          />

          {/* Действия с готовой каруселью */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport("slide")}
              disabled={exporting !== null}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {exporting === "slide" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              {t.downloadPng}
            </button>
            <button
              type="button"
              onClick={() => void handleExport("archive")}
              disabled={exporting !== null}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
            >
              {exporting === "archive" ? <Loader2 className="size-4 animate-spin" /> : <FolderDown className="size-4" />}
              {t.downloadZip}
            </button>
            <button
              type="button"
              onClick={() => {
                void copyText(created.doc.caption);
                toast(t.captionCopied);
              }}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-secondary"
            >
              <Copy className="size-4" aria-hidden="true" />
              {t.copyCaption}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreated(null);
                setExpanded(true);
              }}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-transparent px-3.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {t.createAnother}
            </button>
          </div>
        </div>
      ) : (
        expanded && (
          <div className="mt-3 flex min-w-0 flex-col gap-3.5" data-testid="oki-carousel-form">
            {/* 1. Предзаполненный сценарий */}
            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor={"oki-carousel-script-" + script.slides.length}
                className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground"
              >
                {t.scriptLabel}
              </label>
              <textarea
                id={"oki-carousel-script-" + script.slides.length}
                data-testid="oki-carousel-script-input"
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                rows={4}
                className="w-full min-w-0 resize-y rounded-xl border border-border bg-background px-3 py-2 text-[13px] leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <span className="text-[11px] text-muted-foreground">{t.scriptHint}</span>
            </div>

            {/* 2. Инструмент и Формат (по умолчанию «Пост (4:5)») */}
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.toolLabel}
                </span>
                <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label={t.toolLabel}>
                  {CAROUSEL_CHAT_TOOLS.map((opt) => {
                    const active = tool === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTool(opt.id)}
                        data-testid={"oki-carousel-tool-" + opt.id}
                        className={cn(
                          "inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-background text-foreground hover:border-foreground/40",
                        )}
                      >
                        {opt.label[lang]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.formatLabel}
                </span>
                <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label={t.formatLabel}>
                  {CAROUSEL_CHAT_FORMATS.map((opt) => {
                    const active = aspect === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAspect(opt.id)}
                        data-testid={"oki-carousel-format-" + opt.id.replace(":", "x")}
                        className={cn(
                          "inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-background text-foreground hover:border-foreground/40",
                        )}
                      >
                        {opt.label[lang]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 3. Стиль карусели */}
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t.styleLabel}
              </span>
              <div
                className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="group"
                aria-label={t.styleLabel}
              >
                {CAROUSEL_PRESETS.map((p) => {
                  const active = preset === p.id;
                  const title = styleTitleMap[p.id]?.[lang] ?? p.name;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPreset(p.id)}
                      data-testid={"oki-carousel-style-" + p.id}
                      className={cn(
                        "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border pr-3 pl-1.5 text-[12px] font-semibold whitespace-nowrap transition-colors",
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background text-foreground hover:border-foreground/40",
                      )}
                    >
                      <img
                        src={p.previewSrc}
                        alt=""
                        loading="lazy"
                        aria-hidden="true"
                        className="h-8 w-6 shrink-0 rounded-md border border-border/60 object-cover"
                      />
                      <span>{title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Своё фото и Референс / похожий шаблон */}
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Своё фото */}
              <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-background p-2.5">
                <span className="text-[12px] font-semibold text-foreground">{t.photoLabel}</span>
                <span className="text-[11px] leading-snug text-muted-foreground">{t.photoHint}</span>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  data-testid="oki-carousel-photo-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void handleUploadImage(f, "photo");
                  }}
                />
                {ownPhoto ? (
                  <div className="mt-1 flex min-w-0 items-center gap-2 rounded-lg bg-[var(--pill)] p-1.5">
                    {ownPhoto.previewUrl && (
                      <img
                        src={ownPhoto.previewUrl}
                        alt=""
                        className="size-9 shrink-0 rounded-md border border-border object-cover"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">{ownPhoto.label}</span>
                    <button
                      type="button"
                      onClick={() => setOwnPhoto(null)}
                      aria-label={t.remove}
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={uploadingPhoto}
                    data-testid="oki-carousel-photo-btn"
                    className="mt-1 inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                    )}
                    {uploadingPhoto ? t.photoUploading : t.photoUpload}
                  </button>
                )}
              </div>

              {/* Референс или похожий шаблон */}
              <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-background p-2.5">
                <span className="text-[12px] font-semibold text-foreground">{t.refLabel}</span>
                <span className="text-[11px] leading-snug text-muted-foreground">{t.refHint}</span>
                <input
                  ref={refInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  data-testid="oki-carousel-ref-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void handleUploadImage(f, "ref");
                  }}
                />
                {reference ? (
                  <div className="mt-1 flex min-w-0 items-center gap-2 rounded-lg bg-[var(--pill)] p-1.5" data-testid="oki-carousel-ref-selected">
                    {reference.previewUrl && (
                      <img
                        src={reference.previewUrl}
                        alt=""
                        className="size-9 shrink-0 rounded-md border border-border object-cover"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">{reference.label}</span>
                    <button
                      type="button"
                      onClick={() => setReference(null)}
                      aria-label={t.remove}
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="mt-1 flex min-w-0 flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={togglePicker}
                      data-testid="oki-carousel-ref-picker-btn"
                      className="inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary"
                    >
                      <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t.refPick}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => refInputRef.current?.click()}
                      disabled={uploadingRef}
                      data-testid="oki-carousel-ref-upload-btn"
                      className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
                      title={t.refUpload}
                    >
                      {uploadingRef ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Встроенный пикер референсов и шаблонов пользователя */}
            {pickerOpen && (
              <div
                data-testid="oki-carousel-ref-picker"
                className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-background p-3"
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap gap-1.5" role="tablist">
                    {(
                      [
                        ["myContent", t.pickerMyContent],
                        ["templates", t.pickerTemplates],
                        ["styles", t.pickerStyles],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={pickerTab === id}
                        onClick={() => setPickerTab(id)}
                        className={cn(
                          "inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-[12px] font-semibold transition-colors",
                          pickerTab === id
                            ? "bg-foreground text-background"
                            : "bg-[var(--pill)] text-foreground hover:bg-secondary",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(false)}
                    aria-label={t.pickerClose}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>

                {pickerLoading ? (
                  <div className="flex items-center gap-2 py-4 text-[12px] text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {t.pickerLoading}
                  </div>
                ) : pickerTab === "myContent" ? (
                  myItems.length === 0 ? (
                    <p className="py-3 text-[12px] text-muted-foreground">{t.pickerEmptyContent}</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {myItems.slice(0, 12).map((item) => {
                        const doc = item.kind === "carousel" ? parseDoc(item.params["carousel"]) : null;
                        const presetMeta = doc?.preset
                          ? CAROUSEL_PRESETS.find((p) => p.id === doc.preset)
                          : null;
                        const preview = item.url || item.posterUrl || presetMeta?.previewSrc || null;
                        const title = (doc?.slides[0]?.title || item.prompt || t.carouselKind).slice(0, 60);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (doc?.preset) setPreset(doc.preset);
                              setReference({
                                ref: item.kind === "carousel" ? "carousel:" + item.id : item.url || "content:" + item.id,
                                previewUrl: preview,
                                label: title,
                              });
                              setPickerOpen(false);
                            }}
                            className="flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card text-left transition-colors hover:border-foreground/50"
                          >
                            {preview ? (
                              <img src={preview} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" />
                            ) : (
                              <div className="flex aspect-[3/4] w-full items-center justify-center bg-secondary text-[11px] text-muted-foreground">
                                {item.kind === "carousel" ? t.carouselKind : t.imageKind}
                              </div>
                            )}
                            <span className="truncate px-2 py-1.5 text-[11px] font-medium text-foreground">{title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : pickerTab === "templates" ? (
                  templates.length === 0 ? (
                    <p className="py-3 text-[12px] text-muted-foreground">{t.pickerEmptyTemplates}</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {templates.slice(0, 12).map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setReference({
                              ref: "template:" + tpl.id,
                              previewUrl: tpl.posterUrl,
                              label: tpl.title,
                              sourceTemplateId: tpl.id,
                            });
                            setPickerOpen(false);
                          }}
                          className="flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card text-left transition-colors hover:border-foreground/50"
                        >
                          {tpl.posterUrl ? (
                            <img src={tpl.posterUrl} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" />
                          ) : (
                            <div className="flex aspect-[3/4] w-full items-center justify-center bg-secondary text-[11px] text-muted-foreground">
                              {tpl.title}
                            </div>
                          )}
                          <div className="flex min-w-0 flex-col px-2 py-1.5">
                            <span className="truncate text-[11px] font-medium text-foreground">{tpl.title}</span>
                            {tpl.isOwn && (
                              <span className="text-[10px] text-muted-foreground">{t.ownTemplate}</span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {CAROUSEL_STYLE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setPreset(tpl.preset);
                          setReference({
                            ref: "style:" + tpl.preset,
                            previewUrl: tpl.previewSrc,
                            label: tpl.title[lang],
                          });
                          setPickerOpen(false);
                        }}
                        className="flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card text-left transition-colors hover:border-foreground/50"
                      >
                        <img src={tpl.previewSrc} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" />
                        <span className="truncate px-2 py-1.5 text-[11px] font-medium text-foreground">
                          {tpl.title[lang]}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="text-[13px] text-destructive">
                {error}
              </p>
            )}

            {/* Кнопка создания */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={busy || uploadingPhoto || uploadingRef}
                data-testid="oki-carousel-submit"
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-[14px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {t.creatingBtn}
                  </>
                ) : (
                  <>
                    <Check className="size-4" aria-hidden="true" />
                    {t.createBtn} · {t.creditsCost(carouselCost)}
                  </>
                )}
              </button>
            </div>
          </div>
        )
      )}
    </section>
  );
}
