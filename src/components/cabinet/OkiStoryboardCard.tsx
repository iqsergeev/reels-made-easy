import { InChatSubscriptionChoice } from "./InChatSubscriptionChoice";
import { InlineCreditTopup } from "./CreditTopupDialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Film,
  ImagePlus,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  STORYBOARD_ASPECTS,
  STORYBOARD_DEFAULT_VIDEO_MODEL_ID,
  STORYBOARD_FRAME_COUNTS,
  STORYBOARD_SPLIT_COST,
  STORYBOARD_STYLES,
  estimateStoryboardFramesCost,
  estimateStoryboardTotalCreateCost,
  estimateStoryboardVideoCost,
  getStoryboardVideoModels,
  storyboardFrameUnitCost,
  storyboardVideoDisplayName,
  storyboardVideoDurationPresets,
  type StoryboardAspect,
  type StoryboardFrameCount,
  type StoryboardStyleId,
} from "@/lib/oki-storyboard";
import { contentModel, maxSlotItems, videoQualities } from "@/lib/content-models";
import {
  createStoryboardAndGenerateFrames,
  generateStoryboardVideo,
  getStoryboardForMessage,
  regenerateStoryboardFrame,
  toggleAllStoryboardFrames,
  updateStoryboardFrame,
  type StoryboardDTO,
  type StoryboardFrameDTO,
} from "@/lib/storyboard.functions";
import { checkChatAttachment, storageRef, uploadChatAttachment } from "@/lib/chat-attachments";
import { updateLiveCredits } from "@/lib/oki-chat-activity";

type Props = {
  chatId: string | null;
  messageId: string;
  initialScript: string;
  lang: "ru" | "en";
  defaultExpanded?: boolean;
};

export function OkiStoryboardCard({
  chatId,
  messageId,
  initialScript,
  lang,
  defaultExpanded = false,
}: Props) {
  const isEn = lang === "en";
  const getFn = useServerFn(getStoryboardForMessage);
  const createFn = useServerFn(createStoryboardAndGenerateFrames);
  const updateFrameFn = useServerFn(updateStoryboardFrame);
  const toggleAllFn = useServerFn(toggleAllStoryboardFrames);
  const regenFn = useServerFn(regenerateStoryboardFrame);
  const genVideoFn = useServerFn(generateStoryboardVideo);

  const videoModels = useMemo(() => getStoryboardVideoModels(), []);
  const frameUnitCost = useMemo(() => storyboardFrameUnitCost(), []);

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [storyboard, setStoryboard] = useState<StoryboardDTO | null>(null);

  // Форма создания раскадровки
  const [framesCount, setFramesCount] = useState<StoryboardFrameCount>(12);
  const [aspect, setAspect] = useState<StoryboardAspect>("9:16");
  const [style, setStyle] = useState<StoryboardStyleId>("cinematic");
  const [scriptText, setScriptText] = useState(initialScript);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [heroPhoto, setHeroPhoto] = useState<{ ref: string; preview: string; name: string } | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Состояния действий
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [noCredits, setNoCredits] = useState<{ balance: number; cost: number } | null>(null);

  // Модалка/лист редактирования одного кадра
  const [editingFrameId, setEditingFrameId] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState("");
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);

  // Настройки генерации видео
  const [videoModelId, setVideoModelId] = useState<string>(STORYBOARD_DEFAULT_VIDEO_MODEL_ID);
  const [videoDuration, setVideoDuration] = useState<number>(12);
  const [videoQuality, setVideoQuality] = useState<string>("720p");
  const [videoBusy, setVideoBusy] = useState(false);

  // Восстановление состояния при возврате в чат
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getFn({ data: { chatId, messageId } });
        if (!cancelled && res?.ok && res.storyboard) {
          setStoryboard(res.storyboard);
          setExpanded(true);
          setVideoModelId(res.storyboard.videoModel || STORYBOARD_DEFAULT_VIDEO_MODEL_ID);
          setVideoDuration(res.storyboard.videoDuration || 12);
          setVideoQuality(res.storyboard.videoQuality || "720p");
        }
      } catch {
        // Игнорируем ошибку начальной загрузки
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chatId, messageId, getFn]);

  // Автоопрос, пока хотя бы один кадр или видео в статусе processing
  const hasProcessing = useMemo(() => {
    if (!storyboard) return false;
    if (storyboard.video?.status === "processing") return true;
    return storyboard.frames.some((f) => f.status === "processing");
  }, [storyboard]);

  const pollOnce = useCallback(async () => {
    if (!storyboard) return;
    try {
      const res = await getFn({ data: { storyboardId: storyboard.id } });
      if (res?.ok && res.storyboard) {
        setStoryboard(res.storyboard);
      }
    } catch {
      // Тихо повторим на следующем тике
    }
  }, [storyboard, getFn]);

  useEffect(() => {
    if (!hasProcessing || !storyboard) return;
    const timer = setInterval(() => {
      void pollOnce();
    }, 4500);
    return () => clearInterval(timer);
  }, [hasProcessing, storyboard, pollOnce]);

  const selectedModel = useMemo(() => contentModel(videoModelId), [videoModelId]);
  const modelMaxRefs = useMemo(() => maxSlotItems(selectedModel, "imageRefs"), [selectedModel]);
  const durationPresets = useMemo(() => storyboardVideoDurationPresets(selectedModel), [selectedModel]);
  const allowedQualities = useMemo(() => videoQualities(selectedModel), [selectedModel]);

  const handleModelChange = (nextId: string) => {
    const m = contentModel(nextId);
    setVideoModelId(m.id);
    const d = m.duration ?? { min: 4, max: 15, def: 6 };
    setVideoDuration((cur) => Math.min(d.max, Math.max(d.min, cur)));
    const qs = videoQualities(m);
    if (!qs.includes(videoQuality)) setVideoQuality(qs[0] ?? "720p");
  };

  const handleUploadHero = async (file: File | undefined) => {
    if (!file) return;
    const problem = checkChatAttachment("image", file);
    if (problem) {
      toast.error(
        problem === "size"
          ? isEn
            ? "File is too large - max 20 MB."
            : "Файл слишком большой - максимум 20 МБ."
          : isEn
            ? "Images only (JPG, PNG, WebP)."
            : "Подходят только картинки (JPG, PNG, WebP).",
      );
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadChatAttachment(file);
      const preview = uploaded.url ?? URL.createObjectURL(file);
      setHeroPhoto({ ref: storageRef(uploaded.path), preview, name: file.name });
    } catch {
      toast.error(isEn ? "Couldn't upload the photo. Try again." : "Не получилось загрузить фото. Попробуй ещё раз.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const createTotalCost = estimateStoryboardTotalCreateCost(framesCount);
  const createFramesCost = estimateStoryboardFramesCost(framesCount);

  const handleCreate = async () => {
    if (creating) return;
    const trimmed = scriptText.trim();
    if (trimmed.length < 10) {
      setError(isEn ? "Add a short script first." : "Добавь хотя бы пару предложений сценария.");
      return;
    }
    setCreating(true);
    setError("");
    setNoCredits(null);
    try {
      const res = await createFn({
        data: {
          chatId,
          messageId,
          script: trimmed,
          framesCount,
          aspect,
          style,
          characterRef: heroPhoto?.ref ?? null,
        },
      });
      if (!res?.ok) {
        if (res?.error === "no_credits") {
          setNoCredits({ balance: res.balance ?? 0, cost: res.cost ?? createTotalCost });
          if ("storyboard" in res && res.storyboard) setStoryboard(res.storyboard);
          return;
        }
        if (res?.error === "subscription") {
          setError(isEn ? "Active subscription required for generation." : "Для генерации нужна активная подписка.");
          return;
        }
        setError(isEn ? "Couldn't create storyboard. Try again." : "Не получилось запустить раскадровку. Попробуй ещё раз.");
        return;
      }
      if (typeof res.creditsBalance === "number") {
        updateLiveCredits({ balance: res.creditsBalance });
      }
      setStoryboard(res.storyboard);
      setExpanded(true);
    } catch {
      setError(isEn ? "Couldn't create storyboard. Try again." : "Не получилось запустить раскадровку. Попробуй ещё раз.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleFrame = async (frame: StoryboardFrameDTO) => {
    if (!storyboard) return;
    const nextSelected = !frame.selected;
    setStoryboard((cur) =>
      cur
        ? { ...cur, frames: cur.frames.map((f) => (f.id === frame.id ? { ...f, selected: nextSelected } : f)) }
        : cur,
    );
    await updateFrameFn({
      data: { storyboardId: storyboard.id, frameId: frame.id, selected: nextSelected },
    }).catch(() => undefined);
  };

  const handleToggleAll = async (selected: boolean) => {
    if (!storyboard) return;
    setStoryboard((cur) =>
      cur ? { ...cur, frames: cur.frames.map((f) => ({ ...f, selected })) } : cur,
    );
    await toggleAllFn({ data: { storyboardId: storyboard.id, selected } }).catch(() => undefined);
  };

  const editingFrame = useMemo(
    () => (storyboard && editingFrameId ? storyboard.frames.find((f) => f.id === editingFrameId) ?? null : null),
    [storyboard, editingFrameId],
  );

  const openFrameEditor = (frame: StoryboardFrameDTO) => {
    setEditingFrameId(frame.id);
    setEditPrompt(frame.prompt);
  };

  const handleSavePrompt = async () => {
    if (!storyboard || !editingFrame || savingPrompt) return;
    const trimmed = editPrompt.trim();
    if (!trimmed) return;
    setSavingPrompt(true);
    try {
      const res = await updateFrameFn({
        data: { storyboardId: storyboard.id, frameId: editingFrame.id, prompt: trimmed },
      });
      if (res?.ok) {
        setStoryboard((cur) =>
          cur
            ? {
                ...cur,
                frames: cur.frames.map((f) => (f.id === editingFrame.id ? { ...f, prompt: trimmed } : f)),
              }
            : cur,
        );
        toast.success(isEn ? "Prompt saved" : "Промт сохранён");
      }
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleRegenerateFrame = async () => {
    if (!storyboard || !editingFrame || regenBusy) return;
    const trimmed = editPrompt.trim();
    if (!trimmed) return;
    setRegenBusy(true);
    setError("");
    setNoCredits(null);
    try {
      const res = await regenFn({
        data: { storyboardId: storyboard.id, frameId: editingFrame.id, prompt: trimmed },
      });
      if (!res?.ok) {
        if (res?.error === "no_credits") {
          setNoCredits({ balance: res.balance ?? 0, cost: res.cost ?? frameUnitCost });
          return;
        }
        toast.error(isEn ? "Couldn't regenerate frame." : "Не получилось перегенерировать кадр.");
        return;
      }
      if (typeof res.creditsBalance === "number") {
        updateLiveCredits({ balance: res.creditsBalance });
      }
      setStoryboard(res.storyboard);
      setEditingFrameId(null);
      toast.success(isEn ? "Frame regeneration started" : "Перегенерация кадра запущена");
    } catch {
      toast.error(isEn ? "Couldn't regenerate frame." : "Не получилось перегенерировать кадр.");
    } finally {
      setRegenBusy(false);
    }
  };

  const readyCount = storyboard ? storyboard.frames.filter((f) => f.status === "ready").length : 0;
  const selectedFrames = storyboard ? storyboard.frames.filter((f) => f.selected) : [];
  const selectedReadyFrames = selectedFrames.filter((f) => f.status === "ready" && Boolean(f.imageUrl));
  const videoCost = estimateStoryboardVideoCost(videoModelId, videoDuration, videoQuality);
  const tooManyForModel = selectedReadyFrames.length > modelMaxRefs;

  const handleGenerateVideo = async () => {
    if (!storyboard || videoBusy || !selectedReadyFrames.length || tooManyForModel) return;
    setVideoBusy(true);
    setError("");
    setNoCredits(null);
    try {
      const res = await genVideoFn({
        data: {
          storyboardId: storyboard.id,
          model: videoModelId,
          duration: videoDuration,
          quality: videoQuality,
        },
      });
      if (!res?.ok) {
        if (res?.error === "no_credits") {
          setNoCredits({ balance: res.balance ?? 0, cost: res.cost ?? videoCost });
          return;
        }
        if (res?.error === "too_many_frames") {
          setError(
            isEn
              ? `This model accepts up to ${res.maxFrames ?? modelMaxRefs} frames.`
              : `Эта модель принимает до ${res.maxFrames ?? modelMaxRefs} кадров.`,
          );
          return;
        }
        setError(isEn ? "Couldn't start video generation." : "Не получилось запустить генерацию видео.");
        return;
      }
      if (typeof res.creditsBalance === "number") {
        updateLiveCredits({ balance: res.creditsBalance });
      }
      setStoryboard(res.storyboard);
      toast.success(isEn ? "Video generation started" : "Генерация видео запущена");
    } catch {
      setError(isEn ? "Couldn't start video generation." : "Не получилось запустить генерацию видео.");
    } finally {
      setVideoBusy(false);
    }
  };

  if (loadingInitial) return null;

  return (
    <section
      data-testid="oki-storyboard-card"
      className="ml-5 mr-1 mt-2 min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-card p-3.5 text-foreground sm:p-4"
    >
      {/* Шапка карточки */}
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold leading-snug text-foreground">
              <Clapperboard className="size-4 shrink-0" aria-hidden="true" />
              {storyboard
                ? storyboard.title || (isEn ? "Storyboard" : "Раскадровка")
                : isEn
                  ? "Create storyboard"
                  : "Создать раскадровку"}
            </span>
            <span className="inline-flex items-center rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {storyboard
                ? isEn
                  ? `${readyCount}/${storyboard.frames.length} frames`
                  : `Готово ${readyCount} из ${storyboard.frames.length}`
                : isEn
                  ? `${framesCount} frames · ${createTotalCost} cr.`
                  : `${framesCount} кадров · ${createTotalCost} кр.`}
            </span>
          </div>
          {!expanded && (
            <p className="mt-1 text-xs text-muted-foreground">
              {isEn
                ? "Split your script into editable frames and build a video right here"
                : "Разобьём сценарий на кадры с правкой промтов и соберём видео прямо здесь"}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:bg-muted"
        >
          {expanded ? (isEn ? "Hide" : "Свернуть") : isEn ? "Open" : "Открыть"}
          {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </button>
      </div>

      {expanded && !storyboard && (
        <div className="mt-3.5 space-y-3.5">
          {/* Число кадров */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {isEn ? "Number of frames" : "Количество кадров"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STORYBOARD_FRAME_COUNTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  data-testid={`storyboard-count-${cnt}`}
                  onClick={() => setFramesCount(cnt)}
                  className={`min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-medium transition-colors ${
                    framesCount === cnt
                      ? "bg-foreground text-background"
                      : "bg-[var(--pill)] text-foreground hover:bg-muted"
                  }`}
                >
                  {isEn ? `${cnt} frames` : `${cnt} кадров`}
                </button>
              ))}
            </div>
          </div>

          {/* Формат */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {isEn ? "Aspect ratio" : "Формат кадра"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STORYBOARD_ASPECTS.map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => setAspect(ar)}
                  className={`min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-medium transition-colors ${
                    aspect === ar
                      ? "bg-foreground text-background"
                      : "bg-[var(--pill)] text-foreground hover:bg-muted"
                  }`}
                >
                  {ar === "9:16"
                    ? isEn
                      ? "9:16 Vertical"
                      : "9:16 Вертикальный"
                    : isEn
                      ? "16:9 Horizontal"
                      : "16:9 Горизонтальный"}
                </button>
              ))}
            </div>
          </div>

          {/* Стиль */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {isEn ? "Visual style" : "Стиль"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STORYBOARD_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStyle(st.id)}
                  className={`min-h-9 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors ${
                    style === st.id
                      ? "bg-foreground text-background"
                      : "bg-[var(--pill)] text-foreground hover:bg-muted"
                  }`}
                >
                  {st.label[lang]}
                </button>
              ))}
            </div>
          </div>

          {/* Фото героя (по желанию) */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {isEn ? "Character photo (optional)" : "Фото героя (по желанию)"}
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void handleUploadHero(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {heroPhoto ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-border bg-background/50 p-2">
                <img
                  src={heroPhoto.preview}
                  alt=""
                  className="size-10 shrink-0 rounded-lg object-cover"
                />
                <span className="min-w-0 flex-1 truncate text-xs text-foreground">{heroPhoto.name}</span>
                <button
                  type="button"
                  onClick={() => setHeroPhoto(null)}
                  className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--pill)] text-foreground hover:bg-muted"
                  aria-label={isEn ? "Remove photo" : "Убрать фото"}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--pill)] px-3.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                {uploadingPhoto ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
                {uploadingPhoto
                  ? isEn
                    ? "Uploading..."
                    : "Загружаю..."
                  : isEn
                    ? "Upload character photo"
                    : "Загрузить фото героя"}
              </button>
            )}
          </div>

          {/* Сценарий (сворачиваемый) */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setScriptOpen((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {scriptOpen
                ? isEn
                  ? "Hide script text"
                  : "Скрыть текст сценария"
                : isEn
                  ? "Edit script text"
                  : "Посмотреть или поправить сценарий"}
              {scriptOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
            {scriptOpen && (
              <textarea
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                rows={4}
                className="w-full rounded-xl border border-border bg-background p-2.5 text-xs leading-relaxed text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            )}
          </div>

          {/* Прозрачный расчёт цены */}
          <div className="rounded-xl border border-border bg-background/50 px-3 py-2 text-xs text-muted-foreground">
            {isEn
              ? `Breakdown: ${STORYBOARD_SPLIT_COST} cr. + ${framesCount} frames × ${frameUnitCost} cr. (Nano Banana 2, 1K) = ${createTotalCost} credits`
              : `Разбивка: ${STORYBOARD_SPLIT_COST} кр. + ${framesCount} кадров × ${frameUnitCost} кр. (Nano Banana 2, 1K) = ${createTotalCost} кр. (кадры: ${createFramesCost} кр.)`}
          </div>

          {noCredits && (
            <div className="rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-xs text-foreground">
              {isEn
                ? `Not enough credits: need ${noCredits.cost}, available ${noCredits.balance}.`
                : `Не хватает кредитов: нужно ${noCredits.cost}, доступно ${noCredits.balance}.`}
              <InlineCreditTopup />
              <InChatSubscriptionChoice />
            </div>
          )}

          {error && <div className="text-xs text-muted-foreground">{error}</div>}

          <button
            type="button"
            data-testid="storyboard-create-btn"
            disabled={creating}
            onClick={handleCreate}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {creating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {creating
              ? isEn
                ? "Splitting script & starting frames..."
                : "Делю сценарий и запускаю кадры..."
              : isEn
                ? `Create storyboard · ${createTotalCost} credits`
                : `Создать раскадровку · ${createTotalCost} кредитов`}
          </button>
        </div>
      )}

      {expanded && storyboard && (
        <div className="mt-3.5 space-y-3.5">
          {/* Панель выбора кадров */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              {isEn
                ? `Selected: ${selectedFrames.length} of ${storyboard.frames.length} · Tap a frame to edit prompt`
                : `Отмечено: ${selectedFrames.length} из ${storyboard.frames.length} · Нажми на кадр, чтобы править промт`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleToggleAll(true)}
                className="cursor-pointer rounded-full bg-[var(--pill)] px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
              >
                {isEn ? "All" : "Выбрать все"}
              </button>
              <button
                type="button"
                onClick={() => void handleToggleAll(false)}
                className="cursor-pointer rounded-full bg-[var(--pill)] px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
              >
                {isEn ? "None" : "Снять все"}
              </button>
            </div>
          </div>

          {/* Сетка кадров: 2 в ряд на мобильном 390px, 4 в ряд на ПК */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="storyboard-frames-grid">
            {storyboard.frames.map((frame) => {
              const isPortrait = storyboard.aspect === "9:16";
              return (
                <div
                  key={frame.id}
                  data-testid="storyboard-frame-card"
                  data-frame-idx={frame.idx}
                  className={`group relative flex min-w-0 flex-col overflow-hidden rounded-xl border transition-colors ${
                    frame.selected ? "border-foreground/60 bg-background" : "border-border bg-background/40 opacity-65"
                  }`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => openFrameEditor(frame)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openFrameEditor(frame);
                      }
                    }}
                    className={`relative w-full cursor-pointer overflow-hidden bg-muted/40 ${
                      isPortrait ? "aspect-[9/16]" : "aspect-video"
                    }`}
                  >
                    {frame.imageUrl ? (
                      <img
                        src={frame.imageUrl}
                        alt={frame.sceneText}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : frame.status === "processing" ? (
                      <div className="flex size-full flex-col items-center justify-center gap-1.5 p-2 text-center text-[11px] text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        <span>{isEn ? "Generating..." : "Генерируется..."}</span>
                      </div>
                    ) : frame.status === "failed" ? (
                      <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-muted-foreground">
                        <RefreshCw className="size-4" />
                        <span>{isEn ? "Failed - tap to retry" : "Ошибка - нажми"}</span>
                      </div>
                    ) : (
                      <div className="flex size-full items-center justify-center p-2 text-center text-[11px] text-muted-foreground">
                        {isEn ? "Draft" : "Черновик"}
                      </div>
                    )}

                    {/* Номер кадра */}
                    <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium leading-none text-white">
                      #{frame.idx}
                    </span>

                    {/* Галочка выбора кадра */}
                    <button
                      type="button"
                      data-testid="storyboard-frame-checkbox"
                      aria-label={
                        frame.selected
                          ? isEn
                            ? `Uncheck frame ${frame.idx}`
                            : `Снять кадр ${frame.idx}`
                          : isEn
                            ? `Check frame ${frame.idx}`
                            : `Выбрать кадр ${frame.idx}`
                      }
                      aria-pressed={frame.selected}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleFrame(frame);
                      }}
                      className={`absolute right-1.5 top-1.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                        frame.selected
                          ? "border-white bg-foreground text-background"
                          : "border-white/60 bg-black/55 text-transparent hover:border-white"
                      }`}
                    >
                      <Check className="size-3.5" />
                    </button>
                  </div>

                  {/* Подпись сцены */}
                  <button
                    type="button"
                    onClick={() => openFrameEditor(frame)}
                    className="min-w-0 cursor-pointer px-2 py-1.5 text-left"
                  >
                    <p className="line-clamp-2 text-[11px] leading-snug text-foreground">{frame.sceneText}</p>
                  </button>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-muted-foreground">
            {isEn
              ? "All frames are saved to My Content - Images. Regenerating one frame costs 5 credits."
              : "Готовые кадры сохраняются в «Мой контент» - «Картинки». Перегенерация одного кадра стоит 5 кредитов."}
          </p>

          {/* Настройки генерации видео */}
          <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Film className="size-3.5" />
              {isEn ? "Video from checked frames" : "Сборка видео по отмеченным кадрам"}
            </div>

            {/* Видеомодель */}
            <div className="space-y-1">
              <div className="text-[11px] text-muted-foreground">
                {isEn ? "Video model" : "Видеомодель"}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {videoModels.map((m) => {
                  const lim = maxSlotItems(m, "imageRefs");
                  const active = m.id === videoModelId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`storyboard-video-model-${m.id}`}
                      onClick={() => handleModelChange(m.id)}
                      className={`min-h-8 cursor-pointer rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                        active
                          ? "bg-foreground text-background"
                          : "bg-[var(--pill)] text-foreground hover:bg-muted"
                      }`}
                    >
                      {storyboardVideoDisplayName(m)} · {isEn ? `up to ${lim}` : `до ${lim}`}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Длительность и качество */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="space-y-1">
                <div className="text-[11px] text-muted-foreground">
                  {isEn ? "Duration" : "Длительность"}
                </div>
                <div className="flex flex-wrap gap-1">
                  {durationPresets.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      data-testid={`storyboard-duration-${sec}`}
                      onClick={() => setVideoDuration(sec)}
                      className={`min-h-8 cursor-pointer rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                        videoDuration === sec
                          ? "bg-foreground text-background"
                          : "bg-[var(--pill)] text-foreground hover:bg-muted"
                      }`}
                    >
                      {sec} {isEn ? "s" : "с"}
                    </button>
                  ))}
                </div>
              </div>

              {allowedQualities.length > 1 && (
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground">
                    {isEn ? "Quality" : "Качество"}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {allowedQualities.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setVideoQuality(q)}
                        className={`min-h-8 cursor-pointer rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                          videoQuality === q
                            ? "bg-foreground text-background"
                            : "bg-[var(--pill)] text-foreground hover:bg-muted"
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {tooManyForModel && (
              <div className="text-xs text-muted-foreground">
                {isEn
                  ? `Selected ${selectedReadyFrames.length} frames, but ${storyboardVideoDisplayName(selectedModel)} accepts up to ${modelMaxRefs}. Uncheck extra frames or switch model.`
                  : `Отмечено ${selectedReadyFrames.length} кадров, а ${storyboardVideoDisplayName(selectedModel)} принимает до ${modelMaxRefs}. Сними лишние галочки или выбери другую модель.`}
              </div>
            )}
          </div>

          {noCredits && (
            <div className="rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-xs text-foreground">
              {isEn
                ? `Not enough credits: need ${noCredits.cost}, available ${noCredits.balance}.`
                : `Не хватает кредитов: нужно ${noCredits.cost}, доступно ${noCredits.balance}.`}
              <InlineCreditTopup />
              <InChatSubscriptionChoice />
            </div>
          )}

          {error && <div className="text-xs text-muted-foreground">{error}</div>}

          {/* Готовое или генерируемое видео прямо в чате */}
          {storyboard.video && (
            <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3">
              {storyboard.video.status === "ready" && storyboard.video.videoUrl ? (
                <>
                  <video
                    data-testid="storyboard-video-player"
                    src={storyboard.video.videoUrl}
                    controls
                    playsInline
                    className="max-h-[420px] w-full rounded-lg bg-black"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {isEn
                      ? "Video saved to My Content - Videos."
                      : "Видео готово и сохранено в «Мой контент» - «Видео»."}
                  </p>
                </>
              ) : storyboard.video.status === "processing" ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="storyboard-video-processing">
                  <Loader2 className="size-4 animate-spin" />
                  <span>
                    {isEn
                      ? "Video is generating - it will appear here automatically."
                      : "Видео генерируется - появится прямо здесь, как только будет готово."}
                  </span>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  {isEn
                    ? "Video generation failed - credits were refunded. You can try again."
                    : "Не получилось собрать видео - кредиты вернулись на баланс. Попробуй запустить ещё раз."}
                </div>
              )}
            </div>
          )}

          {/* Закреплённая нижняя кнопка генерации видео */}
          <div className="sticky bottom-2 z-10 pt-1">
            <button
              type="button"
              data-testid="storyboard-generate-video-btn"
              disabled={
                videoBusy ||
                storyboard.video?.status === "processing" ||
                selectedReadyFrames.length === 0 ||
                tooManyForModel
              }
              onClick={handleGenerateVideo}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background shadow-md transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {videoBusy || storyboard.video?.status === "processing" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Film className="size-4" />
              )}
              {videoBusy || storyboard.video?.status === "processing"
                ? isEn
                  ? "Generating video..."
                  : "Генерирую видео..."
                : isEn
                  ? `Generate video (${selectedReadyFrames.length} frames - ${videoCost} credits)`
                  : `Сгенерировать видео (${selectedReadyFrames.length} кадров - ${videoCost} кредитов)`}
            </button>
          </div>
        </div>
      )}

      {/* Лист редактирования и перегенерации одного кадра */}
      {editingFrame && (
        <div
          data-testid="storyboard-frame-modal"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-2 sm:items-center sm:p-4"
          onClick={() => setEditingFrameId(null)}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-card p-4 text-foreground shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">
                {isEn ? `Frame #${editingFrame.idx}` : `Кадр #${editingFrame.idx}`}
              </span>
              <button
                type="button"
                onClick={() => setEditingFrameId(null)}
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-[var(--pill)] text-foreground hover:bg-muted"
                aria-label={isEn ? "Close" : "Закрыть"}
              >
                <X className="size-4" />
              </button>
            </div>

            {editingFrame.imageUrl && (
              <img
                src={editingFrame.imageUrl}
                alt={editingFrame.sceneText}
                className="max-h-56 w-full rounded-xl bg-black/40 object-contain"
              />
            )}

            <p className="text-xs text-muted-foreground">{editingFrame.sceneText}</p>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                {isEn ? "Frame prompt" : "Промт кадра"}
              </label>
              <textarea
                data-testid="storyboard-frame-prompt-input"
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                rows={4}
                className="w-full rounded-xl border border-border bg-background p-2.5 text-xs leading-relaxed text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="storyboard-save-prompt-btn"
                disabled={savingPrompt || regenBusy}
                onClick={handleSavePrompt}
                className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-full bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                {savingPrompt ? <Loader2 className="size-3.5 animate-spin" /> : isEn ? "Save prompt" : "Сохранить промт"}
              </button>
              <button
                type="button"
                data-testid="storyboard-regen-btn"
                disabled={regenBusy || savingPrompt}
                onClick={handleRegenerateFrame}
                className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {regenBusy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                {isEn
                  ? `Regenerate · ${frameUnitCost} cr.`
                  : `Перегенерировать · ${frameUnitCost} кр.`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
