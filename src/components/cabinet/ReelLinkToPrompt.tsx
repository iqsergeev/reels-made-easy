import { CreditTopupButton } from "@/components/cabinet/CreditTopupDialog";
import { isLowCreditsText } from "@/lib/credit-topup-detect";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Film,
  ImagePlus,
  Link2,
  Loader2,
  Mic,
  Sparkles,
  Upload,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { uploadChatAttachment, storageRef } from "@/lib/chat-attachments";
import { createGeneration } from "@/lib/content.functions";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import {
  analyzeReelLinkFn,
  getReelLinkCapabilitiesFn,
} from "@/lib/reel-link-prompt.functions";
import {
  CINEMATIC_VIDEO_MODELS,
  MAX_MP4_UPLOAD_BYTES,
  START_FRAME_MODELS,
  buildStartFramePrompt,
  parseInstagramReelUrl,
  type CinematicVideoModelId,
  type FaceGenerationMode,
  type ReelAnalysisStage,
  type ReelPromptResult,
  type StartFrameModelId,
  type TalkingHeadProvider,
} from "@/lib/reel-link-prompt";

export const OPEN_REEL_LINK_FLAG = "xreels:open-reel-link:v1";

const STAGES: readonly { id: Exclude<ReelAnalysisStage, "idle" | "error">; label: string }[] = [
  { id: "downloading", label: "Скачиваю ролик" },
  { id: "analyzing", label: "Разбираю кадры и стиль" },
  { id: "prompting", label: "Собираю промпт" },
  { id: "ready", label: "Готово" },
];

function stageOrder(stage: ReelAnalysisStage): number {
  if (stage === "downloading") return 0;
  if (stage === "analyzing") return 1;
  if (stage === "prompting") return 2;
  if (stage === "ready") return 3;
  return -1;
}

function errorCopy(code: string): string {
  switch (code) {
    case "empty":
      return "Вставь ссылку на Instagram Reels или загрузи mp4-файл.";
    case "invalid_url":
      return "Нужна ссылка вида instagram.com/reel/... или instagram.com/p/...";
    case "file_too_large":
      return "Файл слишком большой - загрузи видео до 45 МБ.";
    case "download_failed":
      return "Не удалось скачать ролик по ссылке - попробуй загрузить его как mp4 ниже.";
    case "unavailable":
      return "Этот ролик по ссылке недоступен - проверь ссылку или загрузи mp4 ниже.";
    case "no_frames":
      return "Не получилось извлечь кадры из видео - проверь файл и попробуй снова.";
    case "subscription":
      return "Разбор роликов и генерация доступны по активной подписке.";
    case "insufficient_credits":
      return "Недостаточно кредитов для генерации. Пополни баланс, чтобы продолжить.";
    case "later":
      return "Этот инструмент пока недоступен.";
    default:
      return "Не удалось разобрать ролик - попробуй ещё раз через минуту.";
  }
}

type UploadedRef = { name: string; ref: string; previewUrl?: string | undefined };

export function ReelLinkToPrompt({
  defaultOpen = false,
  initialResult = null,
  initialStage = "idle",
  initialHeygenConnected,
  onCreated,
}: {
  defaultOpen?: boolean;
  /** Для превью/тестов: предзаполненный результат разбора. */
  initialResult?: ReelPromptResult | null;
  initialStage?: ReelAnalysisStage;
  initialHeygenConnected?: boolean;
  onCreated?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(defaultOpen || Boolean(initialResult));
  const [url, setUrl] = useState(initialResult ? "https://www.instagram.com/reel/DKx9demo123/" : "");
  const [consent, setConsent] = useState(true);
  const [stage, setStage] = useState<ReelAnalysisStage>(initialResult ? "ready" : initialStage);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReelPromptResult | null>(initialResult);
  const [prompt, setPrompt] = useState(initialResult?.prompt ?? "");
  const [script, setScript] = useState(initialResult?.adaptedScript ?? "");

  // Режим генерации с лицом
  const [faceMode, setFaceMode] = useState<FaceGenerationMode>(
    initialResult?.recommendedMode ?? "cinematic",
  );
  const [videoModel, setVideoModel] = useState<CinematicVideoModelId>(
    initialResult?.targetModel ?? "seedance-2-pro",
  );
  const [startFrameModel, setStartFrameModel] = useState<StartFrameModelId>("nano-banana-pro");
  const [duration, setDuration] = useState<number>(6);
  const [talkingProvider, setTalkingProvider] = useState<TalkingHeadProvider>("kling-avatar");
  const [heygenConnected, setHeygenConnected] = useState<boolean>(initialHeygenConnected ?? false);

  // Загруженные референсы
  const [facePhoto, setFacePhoto] = useState<UploadedRef | null>(null);
  const [startFrameRef, setStartFrameRef] = useState<UploadedRef | null>(null);
  const [speechAudio, setSpeechAudio] = useState<UploadedRef | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [buildingFrame, setBuildingFrame] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [createdItemId, setCreatedItemId] = useState<string | null>(null);

  const mp4InputRef = useRef<HTMLInputElement>(null);
  const faceInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const stageTimersRef = useRef<number[]>([]);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(OPEN_REEL_LINK_FLAG) === "1") {
        window.sessionStorage.removeItem(OPEN_REEL_LINK_FLAG);
        setOpen(true);
      }
    } catch {
      /* приватный режим */
    }
  }, []);

  useEffect(() => {
    if (initialHeygenConnected !== undefined) return;
    if (!open) return;
    let alive = true;
    getReelLinkCapabilitiesFn()
      .then((res) => {
        if (alive && res?.ok) setHeygenConnected(res.heygenConnected);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, initialHeygenConnected]);

  useEffect(() => {
    return () => {
      for (const id of stageTimersRef.current) window.clearTimeout(id);
    };
  }, []);

  const clearStageTimers = () => {
    for (const id of stageTimersRef.current) window.clearTimeout(id);
    stageTimersRef.current = [];
  };

  const startStageProgress = () => {
    clearStageTimers();
    setStage("downloading");
    stageTimersRef.current = [
      window.setTimeout(() => setStage((s) => (s === "downloading" ? "analyzing" : s)), 1800),
      window.setTimeout(() => setStage((s) => (s === "analyzing" ? "prompting" : s)), 5500),
    ];
  };

  const runAnalysis = async (payload: { url?: string; mp4Base64?: string }) => {
    if (!consent) {
      setError("Подтверди, что ролик используется только как референс стиля.");
      return;
    }
    if (!payload.mp4Base64) {
      const check = parseInstagramReelUrl(payload.url ?? "");
      if (!check.ok) {
        setError(errorCopy(check.error));
        return;
      }
    }

    setError(null);
    setCreatedItemId(null);
    startStageProgress();

    try {
      const res = await analyzeReelLinkFn({
        data: {
          ...(payload.url ? { url: payload.url } : {}),
          ...(payload.mp4Base64 ? { mp4Base64: payload.mp4Base64 } : {}),
          targetModel: videoModel,
          styleReferenceConsent: true,
        },
      });
      clearStageTimers();
      if (!res.ok) {
        setStage("error");
        setError(errorCopy(res.error));
        return;
      }
      setResult(res.result);
      setPrompt(res.result.prompt);
      setScript(res.result.adaptedScript);
      setFaceMode(res.result.recommendedMode);
      setStage("ready");
    } catch {
      clearStageTimers();
      setStage("error");
      setError(errorCopy("unknown"));
    }
  };

  const handleMp4Pick = async (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_MP4_UPLOAD_BYTES) {
      setError(errorCopy("file_too_large"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      void runAnalysis({ mp4Base64: dataUrl });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadRef = async (slot: "face" | "audio", file: File | null) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const uploaded = await uploadChatAttachment(file);
      const ref = storageRef(uploaded.path);
      const previewUrl = slot === "face" ? URL.createObjectURL(file) : undefined;
      if (slot === "face") {
        setFacePhoto({ name: file.name, ref, previewUrl });
      } else {
        setSpeechAudio({ name: file.name, ref });
      }
      toast.success(slot === "face" ? "Фото лица загружено" : "Аудио загружено");
    } catch {
      toast.error("Не удалось загрузить файл - попробуй ещё раз");
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleBuildStartFrame = async () => {
    if (!result) return;
    if (!facePhoto) {
      toast.error("Сначала загрузи фото лица");
      return;
    }
    setBuildingFrame(true);
    try {
      const framePrompt = buildStartFramePrompt(prompt.trim() || result.prompt, result.analysis);
      const res = await createGeneration({
        data: {
          model: startFrameModel,
          prompt: framePrompt,
          aspect: "9:16",
          params: {
            size: "1K",
            count: 1,
            ref_refs: facePhoto.ref,
          },
        },
      });
      if (!res.ok) {
        toast.error(errorCopy(res.error));
        return;
      }
      if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
      if (res.item.url) {
        setStartFrameRef({ name: "Стартовый кадр с лицом", ref: res.item.url, previewUrl: res.item.url });
      }
      toast.success("Стартовый кадр отправлен в генерацию - появится в «Моём контенте»");
    } catch {
      toast.error("Не удалось запустить генерацию стартового кадра");
    } finally {
      setBuildingFrame(false);
    }
  };

  const handleGenerateVideo = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      toast.error("Добавь промпт для генерации видео");
      return;
    }

    if (faceMode === "talking_head") {
      if (talkingProvider === "heygen" && !heygenConnected) {
        toast.error("Подключи свой ключ HeyGen в разделе «Модули» или выбери Kling Avatar");
        return;
      }
      if (talkingProvider === "kling-avatar" && (!facePhoto || !speechAudio)) {
        toast.error("Для Kling Avatar загрузи фото лица и аудио с речью");
        return;
      }
    }

    setGenerating(true);
    try {
      if (faceMode === "cinematic") {
        const params: Record<string, string | number | boolean> = {
          duration,
          quality: "720p",
          sound: true,
        };
        if (startFrameRef) params["ref_firstFrame"] = startFrameRef.ref;
        if (facePhoto) params["ref_imageRefs"] = facePhoto.ref;
        const res = await createGeneration({
          data: {
            model: videoModel,
            prompt: cleanPrompt,
            aspect: "9:16",
            params,
          },
        });
        if (!res.ok) {
          toast.error(errorCopy(res.error));
          return;
        }
        if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
        setCreatedItemId(res.item.id);
        toast.success("Видео запущено - готовый ролик появится в «Моём контенте»");
      } else {
        // Говорящая голова: Kling Avatar через общий каталог (HeyGen при подключённом ключе ведёт в Модули/генерацию)
        const params: Record<string, string | number | boolean> = {};
        if (facePhoto) params["ref_speaker"] = facePhoto.ref;
        if (speechAudio) params["ref_speech"] = speechAudio.ref;
        const res = await createGeneration({
          data: {
            model: "kling-avatar",
            prompt: script.trim() || cleanPrompt,
            aspect: "9:16",
            params,
          },
        });
        if (!res.ok) {
          toast.error(errorCopy(res.error));
          return;
        }
        if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
        setCreatedItemId(res.item.id);
        toast.success("Видео с говорящей головой запущено - появится в «Моём контенте»");
      }
    } catch {
      toast.error("Не удалось запустить генерацию видео");
    } finally {
      setGenerating(false);
    }
  };

  const busy = stage === "downloading" || stage === "analyzing" || stage === "prompting";
  const currentOrder = stageOrder(stage);

  return (
    <section
      className="w-full min-w-0 max-w-full overflow-x-hidden rounded-[22px] border border-border bg-card text-foreground"
      data-testid="reel-link-to-prompt"
      aria-label="Повторить ролик по ссылке"
    >
      {/* Шапка-аккордеон блока */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/40"
        data-testid="reel-link-toggle"
        aria-expanded={open}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-[var(--pill)] text-foreground">
            <Link2 className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold leading-tight text-foreground">
                Повторить ролик по ссылке
              </span>
              <span className="rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Reels -&gt; промпт
              </span>
            </div>
            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
              Вставь ссылку на Instagram Reels - разберём сцены и соберём промпт для видео с твоим лицом
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="space-y-4 border-t border-border px-4 py-4">
          {/* Шаг 1: Поле ссылки + загрузка mp4 + согласие */}
          <div className="space-y-2.5">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="https://www.instagram.com/reel/..."
                aria-label="Ссылка на Instagram Reels"
                disabled={busy}
                className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none max-lg:text-[16px]"
                data-testid="reel-link-url-input"
              />
              <button
                type="button"
                disabled={busy || !url.trim() || !consent}
                onClick={() => void runAnalysis({ url })}
                className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                data-testid="reel-link-analyze-btn"
              >
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
                <span>Разобрать ролик</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
              <label className="flex min-w-0 cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 size-3.5 shrink-0 accent-foreground"
                  data-testid="reel-link-consent"
                />
                <span className="leading-snug">
                  Ролик используется только как референс стиля - исходный файл удаляется сразу после разбора
                </span>
              </label>

              <button
                type="button"
                disabled={busy || !consent}
                onClick={() => mp4InputRef.current?.click()}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-[var(--pill)] px-2.5 py-1 text-[12px] font-medium text-foreground transition-colors hover:border-foreground/40 disabled:opacity-40"
                data-testid="reel-link-upload-mp4-btn"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                <span>или загрузить mp4</span>
              </button>
              <input
                ref={mp4InputRef}
                type="file"
                accept="video/mp4,video/quicktime"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  void handleMp4Pick(file);
                }}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-border bg-muted px-3 py-2 text-[12.5px] text-foreground"
                data-testid="reel-link-error"
              >
                {error}
              </p>
            )}
            {error && isLowCreditsText(error) ? <div><CreditTopupButton primary /></div> : null}
          </div>

          {/* Шаг 2: Индикатор этапов */}
          {stage !== "idle" && (
            <ol
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              aria-label="Этапы разбора ролика"
              data-testid="reel-link-stages"
            >
              {STAGES.map((st, idx) => {
                const done = currentOrder > idx || (stage === "ready" && idx === 3);
                const active = currentOrder === idx && stage !== "ready" && stage !== "error";
                return (
                  <li
                    key={st.id}
                    className={cn(
                      "flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-[12px] transition-colors",
                      done
                        ? "border-foreground/30 bg-[var(--pill)] text-foreground"
                        : active
                          ? "border-foreground/50 bg-muted text-foreground"
                          : "border-border bg-background text-muted-foreground",
                    )}
                  >
                    <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-border bg-background text-[10px]">
                      {done ? (
                        <Check className="size-2.5 text-foreground" aria-hidden="true" />
                      ) : active ? (
                        <Loader2 className="size-2.5 animate-spin text-foreground" aria-hidden="true" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <span className="truncate font-medium">{st.label}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Шаг 3: Карточка разбора + редактируемый промпт */}
          {result && (
            <div className="space-y-4" data-testid="reel-link-result">
              <div className="rounded-2xl border border-border bg-background p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-foreground">Разбор ролика</h3>
                  <span className="rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {result.analysis.durationSec} с · {result.analysis.scenes.length} сцен
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-1 gap-2.5 text-[12.5px] sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-card p-2.5">
                    <dt className="text-[11px] font-medium text-muted-foreground">Стиль и свет</dt>
                    <dd className="mt-0.5 leading-snug text-foreground">{result.analysis.visualStyle}</dd>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-2.5">
                    <dt className="text-[11px] font-medium text-muted-foreground">Движение камеры</dt>
                    <dd className="mt-0.5 leading-snug text-foreground">{result.analysis.cameraMotion}</dd>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-2.5">
                    <dt className="text-[11px] font-medium text-muted-foreground">Хук и ритм</dt>
                    <dd className="mt-0.5 leading-snug text-foreground">
                      {result.analysis.hook} - {result.analysis.pacing}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-2.5">
                    <dt className="text-[11px] font-medium text-muted-foreground">Сюжет</dt>
                    <dd className="mt-0.5 leading-snug text-foreground">{result.analysis.storyArc}</dd>
                  </div>
                </dl>

                {result.analysis.scenes.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <p className="text-[11.5px] font-medium text-muted-foreground">Ключевые сцены</p>
                    <ul className="space-y-1.5" data-testid="reel-link-scenes">
                      {result.analysis.scenes.slice(0, 5).map((sc) => (
                        <li
                          key={sc.index}
                          className="flex flex-col gap-0.5 rounded-xl border border-border bg-card px-3 py-2 text-[12px] sm:flex-row sm:items-baseline sm:gap-2.5"
                        >
                          <span className="shrink-0 rounded-md bg-[var(--pill)] px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                            {sc.startSec}-{sc.endSec} с
                          </span>
                          <span className="min-w-0 text-foreground">
                            <strong>{sc.shotType}</strong> - {sc.action}{" "}
                            <span className="text-muted-foreground">({sc.cameraMotion})</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-3.5 space-y-1.5">
                  <label htmlFor="reel-link-prompt-field" className="block text-[12px] font-semibold text-foreground">
                    Промпт для генерации (можно править)
                  </label>
                  <textarea
                    id="reel-link-prompt-field"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={4}
                    className="w-full min-w-0 rounded-xl border border-border bg-card p-3 text-[13px] leading-relaxed text-foreground focus:border-foreground/50 focus:outline-none max-lg:text-[16px]"
                    data-testid="reel-link-prompt-textarea"
                  />
                </div>

                {script && (
                  <div className="mt-3 space-y-1.5">
                    <label htmlFor="reel-link-script-field" className="block text-[12px] font-semibold text-foreground">
                      Адаптированный текст под твою нишу
                    </label>
                    <textarea
                      id="reel-link-script-field"
                      value={script}
                      onChange={(e) => setScript(e.target.value)}
                      rows={2}
                      className="w-full min-w-0 rounded-xl border border-border bg-card p-3 text-[13px] leading-relaxed text-foreground focus:border-foreground/50 focus:outline-none max-lg:text-[16px]"
                      data-testid="reel-link-script-textarea"
                    />
                  </div>
                )}
              </div>

              {/* Шаг 4: Переключатель режима с лицом + генерация */}
              <div className="rounded-2xl border border-border bg-background p-3.5 space-y-3.5" data-testid="reel-link-face-modes">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-foreground">Видео с твоим лицом</h3>
                  <div
                    role="tablist"
                    aria-label="Режим генерации с лицом"
                    className="inline-flex rounded-xl border border-border bg-card p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={faceMode === "cinematic"}
                      onClick={() => setFaceMode("cinematic")}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                        faceMode === "cinematic"
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      data-testid="reel-mode-cinematic"
                    >
                      <Clapperboard className="size-3.5" aria-hidden="true" />
                      <span>Кино / lifestyle</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={faceMode === "talking_head"}
                      onClick={() => setFaceMode("talking_head")}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                        faceMode === "talking_head"
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      data-testid="reel-mode-talking-head"
                    >
                      <UserRound className="size-3.5" aria-hidden="true" />
                      <span>Говорящая голова</span>
                    </button>
                  </div>
                </div>

                {/* Общая загрузка фото лица */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={uploadingSlot === "face"}
                    onClick={() => faceInputRef.current?.click()}
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-border bg-[var(--pill)] px-3 text-[12.5px] font-medium text-foreground transition-colors hover:border-foreground/40"
                    data-testid="reel-upload-face-btn"
                  >
                    {uploadingSlot === "face" ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                    )}
                    <span>{facePhoto ? `Фото: ${facePhoto.name}` : "Загрузи фото лица"}</span>
                  </button>
                  <input
                    ref={faceInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      e.target.value = "";
                      void handleUploadRef("face", f);
                    }}
                  />
                  {facePhoto?.previewUrl && (
                    <img
                      src={facePhoto.previewUrl}
                      alt="Загруженное фото лица"
                      className="size-9 rounded-lg border border-border object-cover"
                    />
                  )}
                </div>

                {faceMode === "cinematic" ? (
                  <div className="space-y-3" data-testid="reel-panel-cinematic">
                    {/* Стартовый кадр с лицом */}
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2.5">
                      <span className="text-[12px] text-muted-foreground">Стартовый кадр:</span>
                      <select
                        value={startFrameModel}
                        onChange={(e) => setStartFrameModel(e.target.value as StartFrameModelId)}
                        aria-label="Модель стартового кадра"
                        className="h-8 max-w-full rounded-lg border border-border bg-background px-2 text-[12px] text-foreground"
                        data-testid="reel-start-frame-model"
                      >
                        {START_FRAME_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={buildingFrame || !facePhoto}
                        onClick={() => void handleBuildStartFrame()}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-[var(--pill)] px-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-40"
                        data-testid="reel-build-start-frame-btn"
                      >
                        {buildingFrame ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Film className="size-3.5" aria-hidden="true" />}
                        <span>Сделать стартовый кадр с лицом</span>
                      </button>
                    </div>

                    {/* Модель видео + длительность */}
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={videoModel}
                        onChange={(e) => setVideoModel(e.target.value as CinematicVideoModelId)}
                        aria-label="Модель генерации видео"
                        className="h-9 w-full max-w-full min-w-0 rounded-xl border border-border bg-card px-3 text-[12.5px] font-medium text-foreground sm:w-auto"
                        data-testid="reel-cinematic-model-select"
                      >
                        {CINEMATIC_VIDEO_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} - {m.hint}
                          </option>
                        ))}
                      </select>

                      <div className="inline-flex rounded-xl border border-border bg-card p-0.5">
                        {[6, 10].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setDuration(sec)}
                            className={cn(
                              "cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors",
                              duration === sec ? "bg-[var(--pill)] text-foreground" : "text-muted-foreground",
                            )}
                          >
                            {sec} с
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3" data-testid="reel-panel-talking-head">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] text-muted-foreground">Аватар:</span>
                      {(
                        [
                          { id: "kling-avatar", label: "Kling Avatar" },
                          { id: "heygen", label: "HeyGen" },
                        ] as const
                      ).map((prov) => (
                        <button
                          key={prov.id}
                          type="button"
                          onClick={() => setTalkingProvider(prov.id)}
                          className={cn(
                            "cursor-pointer rounded-xl border px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                            talkingProvider === prov.id
                              ? "border-foreground/50 bg-[var(--pill)] text-foreground"
                              : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                          data-testid={"reel-talking-provider-" + prov.id}
                        >
                          {prov.label}
                        </button>
                      ))}
                    </div>

                    {talkingProvider === "kling-avatar" ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingSlot === "audio"}
                          onClick={() => audioInputRef.current?.click()}
                          className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-border bg-[var(--pill)] px-3 text-[12.5px] font-medium text-foreground transition-colors hover:border-foreground/40"
                          data-testid="reel-upload-audio-btn"
                        >
                          {uploadingSlot === "audio" ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Mic className="size-3.5" aria-hidden="true" />
                          )}
                          <span>{speechAudio ? `Аудио: ${speechAudio.name}` : "Загрузи аудио с речью"}</span>
                        </button>
                        <input
                          ref={audioInputRef}
                          type="file"
                          accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0] ?? null;
                            e.target.value = "";
                            void handleUploadRef("audio", f);
                          }}
                        />
                      </div>
                    ) : !heygenConnected ? (
                      <div
                        className="rounded-xl border border-border bg-card p-3 text-[12.5px] leading-snug text-muted-foreground"
                        data-testid="reel-heygen-connect-hint"
                      >
                        Чтобы запускать видео через HeyGen, подключи свой ключ в разделе «Модули» - или переключись на Kling Avatar выше.
                      </div>
                    ) : (
                      <div className="rounded-xl border border-border bg-card p-3 text-[12.5px] text-foreground">
                        Ключ HeyGen подключён - ролик будет собран на твоём аватаре и появится в «Моём контенте».
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={generating || !prompt.trim()}
                    onClick={() => void handleGenerateVideo()}
                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    data-testid="reel-generate-video-btn"
                  >
                    {generating ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
                    <span>Сгенерировать видео</span>
                  </button>

                  {createdItemId && onCreated && (
                    <button
                      type="button"
                      onClick={onCreated}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-[var(--pill)] px-3 text-[12.5px] font-medium text-foreground hover:border-foreground/40"
                      data-testid="reel-open-my-content-btn"
                    >
                      <span>Открыть в «Моём контенте»</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
