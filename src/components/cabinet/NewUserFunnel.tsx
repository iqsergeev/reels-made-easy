import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import {
  Button,
  buttonVariants,
  cabinetCtaClass,
  funnelStickyBarClass,
} from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Eyebrow } from "./ChoiceChip";
import { BackingExamples } from "./BackingExamples";
import { HookPreview } from "./HookPreview";
import { BackingThumb } from "./BackingThumb";
import { ReelPosterPreview } from "./ReelPosterPreview";
import type { BackingLibrary } from "./SharedBackings";
import type { UploadedClip } from "./StartStep";
import type { Brief } from "@/lib/cabinet-content";
import { OnboardingChat } from "./OnboardingChat";
import type { CabinetBatch, CabinetOutput } from "@/lib/cabinet.functions";
import { isReadableVideo, partitionVideoFiles } from "@/lib/upload-queue";
import { probeVideoMetadata } from "@/lib/video-preview";
import { isShortBacking } from "@/lib/backing-trim";
import {
  FUNNEL_MAX_BACKINGS,
  FUNNEL_TOTAL,
  backingRoom,
  buildOutcome,
  canLeaveBackings,
  funnelStepNumber,
  type FunnelState,
  type FunnelStep,
} from "@/lib/new-user-funnel";
import { SHOW_TREND_AND_EXPERT_REELS, visibleFunnelBenefits } from "@/lib/features";
import { useT } from "@/lib/cabinet-i18n";

type LocalUpload = {
  id: string;
  name: string;
  previewUrl: string;
  percent: number;
  status: "uploading" | "error";
  file: File;
};

export type NewUserFunnelProps = {
  state: FunnelState;
  onState: Dispatch<SetStateAction<FunnelState>>;
  store: BackingLibrary;
  brief: Brief;
  onBriefChange: (patch: Partial<Brief>) => void;
  /** Сохранить бриф (направление и разбор профиля) в профиль. */
  onBriefSave: (brief: Brief) => void;
  activeBatches: CabinetBatch[];
  readyBatch: CabinetBatch | null;
  latest: CabinetBatch | null;
  outputs: CabinetOutput[];
  /** Сборка поставлена в очередь: кабинет перечитывает состояние. */
  onQueued: () => void;
  /** Воронка закончилась: дальше обычный кабинет. */
  onFinish: () => void;
  /** Есть активная подписка: полная распаковка и сборка трёх роликов. */
  paid?: boolean;
  onOpenPlan?: (() => void) | undefined;
};

/**
 * Воронка нового пользователя - семь экранов по порядку:
 * подложки → направление → «Сгенерировать хуки» → хуки → сборка → готовые ролики.
 */
export function NewUserFunnel(props: NewUserFunnelProps) {
  const { state, onState, paid = false, onOpenPlan, onFinish } = props;
  const t = useT();
  const go = (step: FunnelStep) => {
    onState((s) => ({ ...s, step }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };
  const eyebrow = t.funnel.step(funnelStepNumber(state.step), FUNNEL_TOTAL);

  return (
    <div data-funnel-step={state.step}>
      {state.step === "backings" && (
        <BackingsStep {...props} eyebrow={eyebrow} onNext={() => go("niche")} />
      )}
      {state.step === "niche" && (
        <NicheStep
          {...props}
          paid={paid}
          onOpenPlan={onOpenPlan}
          eyebrow={eyebrow}
          onBack={state.paths.length ? () => go("backings") : undefined}
          onNext={() => go(paid && state.paths.length === 0 ? "backings" : "generate")}
          onFinish={onFinish}
        />
      )}
      {state.step === "generate" && (
        <GenerateStep
          {...props}
          eyebrow={eyebrow}
          onBack={() => go("niche")}
          onNext={() => go("hooks")}
          onRestart={() => go("backings")}
        />
      )}
      {state.step === "hooks" && (
        <HooksStep
          {...props}
          eyebrow={eyebrow}
          onBack={() => {
            void props.store.reload();
            go("backings");
          }}
          onBuilt={() => {
            onState((s) => ({
              ...s,
              step: "build",
              readyBefore: props.readyBatch?.id ?? null,
              latestBefore: props.latest?.id ?? null,
            }));
            props.onQueued();
          }}
        />
      )}
      {state.step === "build" && (
        <BuildStep
          {...props}
          eyebrow={eyebrow}
          onReady={() => go("final")}
          onRetry={() => {
            void props.store.reload();
            go("backings");
          }}
        />
      )}
      {state.step === "final" && <FinalStep {...props} eyebrow={eyebrow} />}
    </div>
  );
}

function StepHead({
  eyebrow,
  title,
  lead,
}: {
  eyebrow: string;
  title: string;
  lead?: string | undefined;
}) {
  return (
    <>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[28px] leading-tight sm:text-[32px]">{title}</h1>
      {lead && <p className="mt-2 text-muted-foreground">{lead}</p>}
    </>
  );
}

function BackButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const t = useT();
  return (
    <Button
      type="button"
      variant="ghost"
      size="lg"
      className="mt-3 px-0 text-muted-foreground"
      disabled={disabled}
      onClick={onClick}
    >
      <ArrowLeft aria-hidden="true" />
      {t.funnel.back}
    </Button>
  );
}

/** Шаг 1: только «Загрузить видео» и примеры подложек. Нужно от 1 до 3 видео. */
function BackingsStep({
  state,
  onState,
  store,
  eyebrow,
  onNext,
}: NewUserFunnelProps & { eyebrow: string; onNext: () => void }) {
  const t = useT();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const byPath = new Map(store.backings.map((b) => [b.path, b]));
  const done = state.paths.filter((p) => byPath.has(p));
  const uploading = uploads.filter((u) => u.status === "uploading").length;
  const room = backingRoom(done.length, uploads.length);
  const canPick = room > 0;

  useEffect(() => () => uploads.forEach((u) => URL.revokeObjectURL(u.previewUrl)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (item: LocalUpload) => {
    const patch = (p: Partial<LocalUpload>) =>
      setUploads((list) => list.map((u) => (u.id === item.id ? { ...u, ...p } : u)));
    void store
      .upload(item.file, (percent) => patch({ percent }), { folder: "funnel" })
      .then((saved) => {
        // Короче 6 секунд - мягкое предупреждение, дальше пускаем.
        if (isShortBacking(saved.durationSec)) setNotice(t.backings.short);
        onState((s) => ({
          ...s,
          paths: [...s.paths.filter((p) => p !== saved.path), saved.path].slice(
            0,
            FUNNEL_MAX_BACKINGS,
          ),
        }));
        setUploads((list) => {
          const gone = list.find((u) => u.id === item.id);
          if (gone) URL.revokeObjectURL(gone.previewUrl);
          return list.filter((u) => u.id !== item.id);
        });
      })
      .catch(() => {
        patch({ status: "error" });
        setError(t.backings.uploadError);
      });
  };

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    // FileList «живой»: копируем до очистки поля.
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const split = partitionVideoFiles(files);
    if (!split.videos.length) return setError(t.backings.videoOnly);
    const messages: string[] = [];
    if (split.rejected.length) messages.push(t.backings.someSkipped(split.rejected.length));
    let videos = split.videos;
    if (videos.length > room) {
      videos = videos.slice(0, room);
      messages.push(t.funnel.tooMany(FUNNEL_MAX_BACKINGS));
    }
    const checks = await Promise.all(videos.map((f) => isReadableVideo(f, probeVideoMetadata)));
    const broken = videos.filter((_, i) => !checks[i]);
    if (broken.length) messages.push(t.backings.broken(broken.map((f) => f.name).join(", ")));
    setError(messages.join(" ") || null);
    const items: LocalUpload[] = videos
      .filter((_, i) => checks[i])
      .map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        percent: 0,
        status: "uploading",
        file,
      }));
    if (!items.length) return;
    setUploads((list) => [...list, ...items]);
    items.forEach(start);
  };

  const onKey = (e: KeyboardEvent<HTMLLabelElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    input.current?.click();
  };

  return (
    <section className="max-w-[760px]">
      <StepHead eyebrow={eyebrow} title={t.funnel.backingsTitle} lead={t.funnel.backingsLead} />

      {/* Кнопка - <label htmlFor> у скрытого поля: так окно выбора открывается и в Safari на iPhone. */}
      <input
        ref={input}
        id={inputId}
        type="file"
        tabIndex={-1}
        accept="video/*,.mov,.mp4"
        multiple
        className="sr-only"
        disabled={!canPick}
        onChange={(e) => void pick(e)}
      />
      <label
        htmlFor={canPick ? inputId : undefined}
        role="button"
        tabIndex={canPick ? 0 : -1}
        aria-disabled={!canPick}
        onKeyDown={onKey}
        className={cn(
          buttonVariants({ variant: "hero", size: "xl" }),
          "mt-6 cursor-pointer sm:w-auto",
          cabinetCtaClass,
          !canPick && "pointer-events-none opacity-50",
        )}
      >
        <Upload className="size-5" aria-hidden="true" />
        {t.funnel.upload}
      </label>

      {(done.length > 0 || uploads.length > 0) && (
        <>
          <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
            {t.funnel.uploaded(done.length, FUNNEL_MAX_BACKINGS)}
          </p>
          <div className="mt-3 grid max-w-[420px] grid-cols-3 gap-2">
            {done.map((p) => {
              const b = byPath.get(p)!;
              return (
                <div
                  key={p}
                  className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-stage"
                >
                  <BackingThumb key={b.url} backing={b} />
                  <button
                    type="button"
                    aria-label={t.funnel.remove(b.name)}
                    onClick={() =>
                      onState((s) => ({ ...s, paths: s.paths.filter((x) => x !== p) }))
                    }
                    className="absolute right-1 top-1 inline-flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            {uploads.map((u) => (
              <div
                key={u.id}
                className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-stage"
              >
                <BackingThumb backing={{ url: u.previewUrl }} save={false} />
                {/* Тёмная подложка под белым текстом: читается и в светлой теме. */}
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 p-2 text-center text-xs font-semibold text-white">
                  {u.status === "uploading" ? (
                    <>
                      <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                      {t.funnel.uploading(u.percent)}
                      <div
                        className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/25"
                        role="progressbar"
                        aria-label={t.upload.fileProgress(u.name)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={u.percent}
                      >
                        <div
                          className="h-full rounded-full bg-peach transition-[width] duration-300"
                          style={{ width: `${Math.max(3, u.percent)}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
                      <button
                        type="button"
                        className="rounded-full bg-white/20 px-2 py-1"
                        onClick={() => {
                          setError(null);
                          setUploads((list) =>
                            list.map((x) =>
                              x.id === u.id ? { ...x, status: "uploading", percent: 0 } : x,
                            ),
                          );
                          start(u);
                        }}
                      >
                        {t.backings.uploadRetry}
                      </button>
                      <button
                        type="button"
                        aria-label={t.backings.dismissUpload(u.name)}
                        className="rounded-full bg-white/20 px-2 py-1"
                        onClick={() => setUploads((list) => list.filter((x) => x.id !== u.id))}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {notice}
        </p>
      )}

      <BackingExamples className="mt-8" />

      {/* «Дальше» всегда на виду у низа экрана: активна, когда загружено хотя бы одно видео и ничего не грузится. */}
      <div className={funnelStickyBarClass} data-sticky-cta="">
        <Button
          variant="hero"
          size="xl"
          className={`sm:w-auto ${cabinetCtaClass}`}
          disabled={!canLeaveBackings(done.length) || uploading > 0}
          onClick={onNext}
        >
          {t.funnel.next}
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}

/** Шаг 2: «Выбери своё направление». */
/**
 * Шаг 2: онбординг-чат вместо выбора ниши. Вопросы по одному, направление чат
 * определяет сам и сохраняет в профиль вместе с брифом.
 */
function NicheStep({
  state,
  onBriefChange,
  eyebrow,
  onBack,
  onNext,
  onFinish,
  paid,
  onOpenPlan,
}: NewUserFunnelProps & {
  eyebrow: string;
  onBack?: (() => void) | undefined;
  onNext: () => void;
}) {
  return (
    <section className="max-w-[640px]">
      <OnboardingChat
        variant="funnel"
        eyebrow={eyebrow}
        onOpenPlan={onOpenPlan}
        onDone={(b) => {
          onBriefChange(b);
          // Без подписки и без уже загруженных подложек чат на этом заканчивается.
          // Если подложки уже есть (старая воронка), продолжаем к сборке демо-роликов.
          if (!paid && !state.paths.length) onFinish();
          else onNext();
        }}
      />
      {onBack && (
        <div>
          <BackButton onClick={onBack} />
        </div>
      )}
    </section>
  );
}

function clipsFrom(state: FunnelState, store: BackingLibrary): UploadedClip[] {
  const byPath = new Map(store.backings.map((b) => [b.path, b]));
  return state.paths
    .map((p) => byPath.get(p))
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .slice(0, FUNNEL_MAX_BACKINGS)
    .map((b) => ({
      path: b.path,
      name: b.name,
      size: b.size,
      contentType: b.contentType,
      previewUrl: b.url,
    }));
}

/** Шаг 3: «Сгенерировать хуки» - генерация начинается по кнопке. */
function GenerateStep({
  state,
  store,
  eyebrow,
  onBack,
  onNext,
  onRestart,
}: NewUserFunnelProps & {
  eyebrow: string;
  onBack: () => void;
  onNext: () => void;
  onRestart: () => void;
}) {
  const t = useT();
  const clips = clipsFrom(state, store);
  const waiting = !store.loaded;
  return (
    <section className="max-w-[560px]">
      <StepHead
        eyebrow={eyebrow}
        title={t.funnel.generateTitle}
        lead={t.funnel.generateLead(Math.max(1, clips.length))}
      />
      {!waiting && clips.length === 0 ? (
        <>
          <p className="mt-6 text-sm text-destructive" role="alert">
            {t.funnel.noBackings}
          </p>
          <Button
            variant="hero"
            size="xl"
            className={`mt-4 sm:w-auto ${cabinetCtaClass}`}
            onClick={onRestart}
          >
            {t.funnel.upload}
          </Button>
        </>
      ) : (
        <Button
          variant="hero"
          size="xl"
          className={`mt-6 sm:w-auto ${cabinetCtaClass}`}
          disabled={waiting}
          onClick={onNext}
        >
          {waiting ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {t.funnel.generate}
        </Button>
      )}
      <div>
        <BackButton onClick={onBack} />
      </div>
    </section>
  );
}

/** Шаг 4: хуки для подложек (тот же экран, что в «Студии»), кнопка «Собрать видео» - шаг 5. */
function HooksStep({
  state,
  store,
  brief,
  eyebrow,
  onBack,
  onBuilt,
}: NewUserFunnelProps & { eyebrow: string; onBack: () => void; onBuilt: () => void }) {
  const t = useT();
  // Снимок подложек на момент входа: HookPreview пишет хуки один раз при открытии.
  const [clips] = useState(() => clipsFrom(state, store));
  if (!clips.length) return null;
  return (
    <HookPreview
      clips={clips}
      brief={brief}
      // Кодовых слов в воронке нет: добавляются потом в кабинете.
      onCodeWord={() => undefined}
      onQueued={onBuilt}
      onBack={onBack}
      eyebrow={eyebrow}
      title={t.funnel.hooksTitle}
      confirmLabel={t.funnel.build}
      codeWords={false}
      stickyBarClassName={funnelStickyBarClass}
    />
  );
}

/** Шаг 5: сборка роликов воркером, статус из базы (realtime + опрос в кабинете). */
function BuildStep({
  state,
  activeBatches,
  readyBatch,
  latest,
  eyebrow,
  onReady,
  onRetry,
}: NewUserFunnelProps & { eyebrow: string; onReady: () => void; onRetry: () => void }) {
  const t = useT();
  const outcome = buildOutcome(state, {
    activeBatches: activeBatches.length,
    readyId: readyBatch?.id ?? null,
    latestId: latest?.id ?? null,
    latestStatus: latest?.status ?? null,
  });
  useEffect(() => {
    if (outcome === "ready") onReady();
  }, [outcome]); // eslint-disable-line react-hooks/exhaustive-deps
  const processing = activeBatches.some((b) => b.status === "processing");

  return (
    <section className="max-w-[560px]">
      <StepHead
        eyebrow={eyebrow}
        title={t.funnel.buildTitle}
        lead={outcome === "failed" ? undefined : t.funnel.buildLead}
      />
      {outcome === "failed" ? (
        <>
          <p
            className="mt-6 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
            role="alert"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            {t.funnel.buildFailed}
          </p>
          <Button
            variant="hero"
            size="xl"
            className={`mt-4 sm:w-auto ${cabinetCtaClass}`}
            onClick={onRetry}
          >
            <RotateCcw aria-hidden="true" />
            {t.funnel.retry}
          </Button>
        </>
      ) : (
        <div className="mt-6 rounded-lg border border-border bg-card p-4" role="status">
          <div className="flex items-center gap-3 text-sm font-semibold">
            <LoaderCircle className="size-5 animate-spin text-brand" aria-hidden="true" />
            {processing ? t.funnel.buildMontage : t.funnel.buildQueued}
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className={cn(
                "h-full rounded-full bg-brand",
                processing ? "w-2/3 animate-pulse" : "w-1/6 animate-pulse",
              )}
            />
          </div>
        </div>
      )}
      {outcome !== "failed" && (
        <BuildBenefits
          items={visibleFunnelBenefits(t.funnel.benefits, SHOW_TREND_AND_EXPERT_REELS)}
        />
      )}
    </section>
  );
}

const BENEFIT_MS = 4000;
const BENEFIT_FADE_MS = 300;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Пока ролики собираются - что ещё умеет платформа: по одному тезису, плавная смена раз в ~4 с по кругу.
 * С prefers-reduced-motion - обычный список без анимации.
 */
export function BuildBenefits({ items }: { items: readonly string[] }) {
  const t = useT();
  const [reduced] = useState(prefersReducedMotion);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (reduced || items.length < 2) return;
    let fade: number | undefined;
    const timer = window.setInterval(() => {
      setShown(false);
      fade = window.setTimeout(() => {
        setIndex((i) => (i + 1) % items.length);
        setShown(true);
      }, BENEFIT_FADE_MS);
    }, BENEFIT_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fade);
    };
  }, [reduced, items.length]);

  return (
    <aside className="mt-6" aria-label={t.funnel.benefitsTitle} data-build-benefits="">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {t.funnel.benefitsTitle}
      </p>
      {reduced ? (
        <ul className="mt-2 space-y-2 text-sm">
          {items.map((text) => (
            <li key={text} className="flex gap-2">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <ul className="sr-only">
            {items.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <p
            aria-hidden="true"
            data-benefit={index}
            className={cn(
              "mt-2 flex min-h-[4.5rem] gap-2 text-base font-semibold leading-snug transition-opacity duration-300 motion-reduce:transition-none",
              shown ? "opacity-100" : "opacity-0",
            )}
          >
            <Sparkles className="mt-1 size-4 shrink-0 text-brand" />
            <span>{items[index]}</span>
          </p>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {items.map((text, i) => (
              <span
                key={text}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none",
                  i === index ? "w-4 bg-brand" : "w-1.5 bg-foreground/20",
                )}
              />
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

/** Шаг 6: готовые ролики - как они выглядят. Дальше обычный кабинет. */
function FinalStep({
  outputs,
  readyBatch,
  eyebrow,
  onFinish,
}: NewUserFunnelProps & { eyebrow: string }) {
  const t = useT();
  const shown = outputs.filter((o) => o.url);
  const skipped = readyBatch?.skippedSources ?? 0;
  return (
    <section className="max-w-[760px]">
      <StepHead
        eyebrow={eyebrow}
        title={t.funnel.finalTitle}
        lead={shown.length ? t.funnel.finalLead : undefined}
      />
      {skipped > 0 && (
        <p
          className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm leading-snug"
          role="alert"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{t.ready.skippedBroken(skipped)}</span>
        </p>
      )}
      {shown.length ? (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((o) => (
            <div
              key={o.id}
              className="aspect-[9/16] overflow-hidden rounded-lg border border-border bg-stage"
            >
              <ReelPosterPreview outputId={o.id} src={o.url} posterUrl={o.posterUrl} />
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {t.funnel.finalEmpty}
        </p>
      )}
      <Button
        variant="hero"
        size="xl"
        className={`mt-6 sm:w-auto ${cabinetCtaClass}`}
        onClick={onFinish}
      >
        {t.funnel.toCabinet}
        <ArrowRight aria-hidden="true" />
      </Button>
    </section>
  );
}
