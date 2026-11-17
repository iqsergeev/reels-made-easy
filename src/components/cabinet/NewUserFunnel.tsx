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
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  ImageUp,
  Instagram,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { Button, buttonVariants, cabinetCtaClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChoiceChip, Eyebrow } from "./ChoiceChip";
import { BackingExamples } from "./BackingExamples";
import { HookPreview } from "./HookPreview";
import { ProfileScanCard, type ProfileScanHandle } from "./ProfileScanCard";
import { ReadyReelPreview } from "./ReadyReelPreview";
import type { BackingLibrary } from "./SharedBackings";
import type { UploadedClip } from "./StartStep";
import { NICHES, type Brief } from "@/lib/cabinet-content";
import type { CabinetBatch, CabinetOutput } from "@/lib/cabinet.functions";
import { finishInstagramConnect, startInstagramConnect } from "@/lib/instagram.functions";
import type { ConnectReturn } from "@/lib/instagram-connect";
import { isReadableVideo, partitionVideoFiles } from "@/lib/upload-queue";
import { probeVideoMetadata } from "@/lib/video-preview";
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
import { useLang } from "@/lib/i18n";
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
  /** Сохранить бриф (ниша и разбор профиля) в профиль. */
  onBriefSave: (brief: Brief) => void;
  /** Вернулись с OAuth Instagram, начатого из воронки. */
  igReturn: ConnectReturn | null;
  onIgReturnHandled: () => void;
  instagramName: string | null;
  onInstagram: (username: string) => void;
  rewardPersistable: boolean;
  onCodeWord: (patch: Pick<Brief, "codeWord" | "codeWordMode" | "codeWordReward">) => void;
  activeBatches: CabinetBatch[];
  readyBatch: CabinetBatch | null;
  latest: CabinetBatch | null;
  outputs: CabinetOutput[];
  /** Сборка поставлена в очередь: кабинет перечитывает состояние. */
  onQueued: () => void;
  /** Воронка закончилась: дальше обычный кабинет. */
  onFinish: () => void;
};

/**
 * Воронка нового пользователя - семь экранов по порядку:
 * подложки → ниша → Instagram → «Сгенерировать хуки» → хуки → сборка → готовые ролики.
 */
export function NewUserFunnel(props: NewUserFunnelProps) {
  const { state, onState } = props;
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
          eyebrow={eyebrow}
          onBack={() => go("backings")}
          onNext={() => go("instagram")}
        />
      )}
      {state.step === "instagram" && (
        <InstagramStep
          {...props}
          eyebrow={eyebrow}
          onBack={() => go("niche")}
          onNext={() => go("generate")}
        />
      )}
      {state.step === "generate" && (
        <GenerateStep
          {...props}
          eyebrow={eyebrow}
          onBack={() => go("instagram")}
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
      .upload(item.file, (percent) => patch({ percent }))
      .then((saved) => {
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
                  <ReadyReelPreview src={b.url} controls={false} />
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
                <video
                  src={u.previewUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="size-full object-cover opacity-50"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-2 text-center text-xs font-semibold text-white">
                  {u.status === "uploading" ? (
                    <>
                      <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                      {t.funnel.uploading(u.percent)}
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

      {canLeaveBackings(done.length) && (
        <Button
          variant="hero"
          size="xl"
          className={`mt-6 sm:w-auto ${cabinetCtaClass}`}
          disabled={uploading > 0}
          onClick={onNext}
        >
          {t.funnel.next}
          <ArrowRight aria-hidden="true" />
        </Button>
      )}

      <BackingExamples className="mt-8" />
    </section>
  );
}

/** Шаг 2: «Выбери свою нишу». */
function NicheStep({
  brief,
  onBriefChange,
  onBriefSave,
  eyebrow,
  onBack,
  onNext,
}: NewUserFunnelProps & { eyebrow: string; onBack: () => void; onNext: () => void }) {
  const t = useT();
  return (
    <section className="max-w-[640px]">
      <StepHead eyebrow={eyebrow} title={t.funnel.nicheTitle} lead={t.funnel.nicheLead} />
      <div
        className="mt-6 grid gap-2.5 sm:grid-cols-2"
        role="group"
        aria-label={t.funnel.nicheTitle}
      >
        {NICHES.map((n) => (
          <ChoiceChip
            key={n.id}
            active={brief.niche === n.id}
            onClick={() => onBriefChange({ niche: n.id })}
            className="min-h-[52px] py-3"
          >
            {t.niches[n.id].label}
          </ChoiceChip>
        ))}
      </div>
      <Button
        variant="hero"
        size="xl"
        className={`mt-6 sm:w-auto ${cabinetCtaClass}`}
        disabled={!brief.niche}
        onClick={() => {
          onBriefSave(brief);
          onNext();
        }}
      >
        {t.funnel.next}
        <ArrowRight aria-hidden="true" />
      </Button>
      <div>
        <BackButton onClick={onBack} />
      </div>
    </section>
  );
}

/** Шаг 3: скриншот профиля, подключение Instagram или «Позже». */
function InstagramStep({
  brief,
  onBriefChange,
  onBriefSave,
  igReturn,
  onIgReturnHandled,
  instagramName,
  onInstagram,
  eyebrow,
  onBack,
  onNext,
}: NewUserFunnelProps & { eyebrow: string; onBack: () => void; onNext: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const startConnect = useServerFn(startInstagramConnect);
  const finishConnect = useServerFn(finishInstagramConnect);
  const scanRef = useRef<ProfileScanHandle>(null);
  const [scanning, setScanning] = useState(false);
  const [ig, setIg] = useState<"idle" | "opening" | "reading" | "error">(
    igReturn ? (igReturn.ok ? "reading" : "error") : "idle",
  );
  const handled = useRef(false);
  const locked = scanning || ig === "opening" || ig === "reading";

  // Вернулись с Instagram: сохраняем аккаунт, уточняем бриф (нишу оставляем выбранную) и идём дальше.
  useEffect(() => {
    if (!igReturn || handled.current) return;
    handled.current = true;
    onIgReturnHandled();
    if (!igReturn.ok) return;
    void finishConnect({ data: { accountId: igReturn.accountId, lang } })
      .then((res) => {
        if (!res.ok) return setIg("error");
        onInstagram(res.username);
        if (res.brief) {
          const next: Brief = {
            ...brief,
            product: brief.product || res.brief.product,
            audience: brief.audience || res.brief.audience,
            tone: res.brief.tone,
            notes: brief.notes.length ? brief.notes : res.brief.notes,
            about: brief.about || res.about,
          };
          onBriefChange(next);
          onBriefSave(next);
        }
        onNext();
      })
      .catch(() => setIg("error"));
  }, [igReturn]); // eslint-disable-line react-hooks/exhaustive-deps

  async function connect() {
    setIg("opening");
    try {
      const res = await startConnect({ data: { origin: window.location.origin, from: "onboard" } });
      if (!res.ok) return setIg("error");
      window.location.assign(res.url);
    } catch {
      setIg("error");
    }
  }

  return (
    <section className="max-w-[560px]">
      <StepHead eyebrow={eyebrow} title={t.funnel.igTitle} lead={t.funnel.igLead} />
      {instagramName && (
        <p className="mt-3 text-sm font-semibold text-brand" role="status">
          {t.funnel.igConnected(instagramName)}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <Button
          type="button"
          variant="outline"
          size="xl"
          className={cabinetCtaClass}
          disabled={locked}
          onClick={() => scanRef.current?.open()}
        >
          {scanning ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <ImageUp aria-hidden="true" />
          )}
          {scanning ? t.scan.reading : t.onboard.shotTitle}
        </Button>
        {!instagramName && (
          <Button
            type="button"
            variant="outline"
            size="xl"
            className={cabinetCtaClass}
            disabled={locked}
            onClick={() => void connect()}
          >
            {ig === "opening" || ig === "reading" ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : ig === "error" ? (
              <RotateCcw aria-hidden="true" />
            ) : (
              <Instagram aria-hidden="true" />
            )}
            {ig === "opening"
              ? t.onboard.igOpening
              : ig === "reading"
                ? t.onboard.igReading
                : t.onboard.igConnect}
          </Button>
        )}
        {ig === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {t.onboard.igError}
          </p>
        )}
        <Button
          type="button"
          variant="hero"
          size="xl"
          className={cabinetCtaClass}
          disabled={locked}
          onClick={onNext}
        >
          {instagramName ? t.funnel.next : t.funnel.later}
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>

      <ProfileScanCard
        ref={scanRef}
        disabled={locked && !scanning}
        onBusy={setScanning}
        onDone={(scan) => {
          // Нишу человек уже выбрал сам: из скриншота берём продукт, аудиторию, обращение и заметки.
          const next: Brief = {
            ...brief,
            niche: brief.niche || scan.niche,
            product: scan.product || brief.product,
            audience: scan.audience || brief.audience,
            tone: scan.tone,
            notes: scan.notes.length ? scan.notes : brief.notes,
          };
          onBriefChange(next);
          onBriefSave(next);
          onNext();
        }}
      />
      <div>
        <BackButton onClick={onBack} disabled={locked} />
      </div>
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

/** Шаг 4: «Сгенерировать хуки» - генерация начинается по кнопке. */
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

/** Шаг 5: хуки для подложек (тот же экран, что в «Студии»), кнопка «Собрать видео» - шаг 6. */
function HooksStep({
  state,
  store,
  brief,
  rewardPersistable,
  onCodeWord,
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
      rewardPersistable={rewardPersistable}
      onCodeWord={onCodeWord}
      onQueued={onBuilt}
      onBack={onBack}
      eyebrow={eyebrow}
      title={t.funnel.hooksTitle}
      confirmLabel={t.funnel.build}
    />
  );
}

/** Шаг 6: сборка роликов воркером, статус из базы (realtime + опрос в кабинете). */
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
    </section>
  );
}

/** Шаг 7: готовые ролики - как они выглядят. Дальше обычный кабинет. */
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
              <ReadyReelPreview src={o.url} />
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
