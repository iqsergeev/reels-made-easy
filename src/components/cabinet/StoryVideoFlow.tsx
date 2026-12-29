import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle, Play, RefreshCw, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createStoryVideo,
  getStoryPlanAccounts,
  getStoryVideo,
  getStoryVoiceSample,
  parseStoryVideoBrief,
  planStoryVideo,
  replaceStoryVideoScene,
  startStoryVideo,
  updateStoryVideo,
} from "@/lib/story-video.functions";
import {
  missingStoryBrief,
  STORY_DURATIONS,
  STORY_MUSIC,
  STORY_QC_LABELS,
  STORY_VOICES,
  storyScript,
  storySpeechBudget,
  type StoryAssetView,
  type StoryBrief,
  type StoryCrop,
  type StoryProjectView,
  type StoryScene,
} from "@/lib/story-video";
import {
  confirmOverlayUpload,
  deleteOverlay,
  importChatAttachmentAsOverlay,
  listOverlays,
  uploadOverlay,
} from "@/lib/overlays.functions";
import type { UserOverlayItem } from "@/lib/overlays.server";
import {
  extractOverlayVideoMeta,
  isOverlayPhotoMime,
  OVERLAY_ACCEPT,
  resolveOverlayMime,
  uploadFileWithProgress,
  validateOverlayFileBeforeUpload,
} from "@/lib/overlay-upload-client";
import { OverlayThumb } from "./OverlayThumb";

const field =
  "w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none disabled:opacity-60";
const ghost =
  "inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:border-foreground/40 disabled:opacity-50";
const primary =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-40";
const chip = (on: boolean) =>
  cn(
    "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
    on
      ? "border-foreground bg-foreground text-background"
      : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
  );

const BRIEF_FIELDS: { key: Exclude<keyof StoryBrief, "duration">; label: string }[] = [
  { key: "niche", label: "Ниша" },
  { key: "topic", label: "Тема" },
  { key: "cta", label: "Призыв в конце" },
  { key: "product", label: "Продукт и факты" },
  { key: "audience", label: "Аудитория" },
  { key: "pain", label: "Боль аудитории" },
  { key: "goal", label: "Цель ролика" },
  { key: "style", label: "Стиль" },
];
const ASK: Record<string, string> = {
  niche: "чем занимается бизнес",
  topic: "о чём ролик",
  cta: "что зритель должен сделать в конце",
};
const CROPS: { id: StoryCrop; label: string; pos: string }[] = [
  { id: "center", label: "Центр", pos: "50% 50%" },
  { id: "left", label: "Слева", pos: "0% 50%" },
  { id: "right", label: "Справа", pos: "100% 50%" },
  { id: "top", label: "Сверху", pos: "50% 0%" },
  { id: "bottom", label: "Снизу", pos: "50% 100%" },
];
const STAGE: Record<string, string> = {
  script: "Сценарий и подбор кадров",
  voice: "Озвучка",
  subtitles: "Субтитры по словам",
  render: "Монтаж и проверка",
};
const STATUS: Record<string, string> = {
  voicing: "Записываю озвучку...",
  queued: "Ролик в очереди на сборку...",
  processing: "Собираю ролик и проверяю результат...",
};

function SceneFrame({
  asset,
  crop,
  className,
}: {
  asset: StoryAssetView | undefined;
  crop: StoryCrop;
  className?: string;
}) {
  const pos = CROPS.find((c) => c.id === crop)?.pos ?? "50% 50%";
  return (
    <div className={cn("relative aspect-[9/16] overflow-hidden rounded-xl bg-muted", className)}>
      {asset?.url && asset.kind === "image" && (
        <img
          src={asset.url}
          alt=""
          loading="lazy"
          className="size-full object-cover"
          style={{ objectPosition: pos }}
        />
      )}
      {asset?.url && asset.kind === "video" && (
        <video
          src={asset.url + "#t=0.5"}
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover"
          style={{ objectPosition: pos }}
        />
      )}
    </div>
  );
}

export function StoryVideoFlow({
  request,
  projectId,
  media,
  ownIds,
  onOwn,
  onProject,
  onMissing,
}: {
  request: string;
  projectId?: string | undefined;
  media?: { chatPath: string; name: string }[] | undefined;
  ownIds?: string[] | undefined;
  onOwn?: ((ids: string[]) => void) | undefined;
  onProject?: ((id: string) => void) | undefined;
  onMissing?: ((m: boolean) => void) | undefined;
}) {
  const parseFn = useServerFn(parseStoryVideoBrief);
  const createFn = useServerFn(createStoryVideo);
  const getFn = useServerFn(getStoryVideo);
  const updateFn = useServerFn(updateStoryVideo);
  const replaceFn = useServerFn(replaceStoryVideoScene);
  const sampleFn = useServerFn(getStoryVoiceSample);
  const startFn = useServerFn(startStoryVideo);
  const accountsFn = useServerFn(getStoryPlanAccounts);
  const planFn = useServerFn(planStoryVideo);
  const listFn = useServerFn(listOverlays);
  const upFn = useServerFn(uploadOverlay);
  const confFn = useServerFn(confirmOverlayUpload);
  const delFn = useServerFn(deleteOverlay);
  const importFn = useServerFn(importChatAttachmentAsOverlay);

  const [brief, setBrief] = useState<StoryBrief | null>(null);
  const [project, setProject] = useState<StoryProjectView | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [source, setSource] = useState<"stock" | "own">("stock");
  const [own, setOwn] = useState<UserOverlayItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sample, setSample] = useState<string | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<
    { id: string; platform: string; username: string }[] | null
  >(null);
  const [accountId, setAccountId] = useState("");
  const [mode, setMode] = useState<"trial" | "feed" | "reels" | "">("");
  const [at, setAt] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const onProjectRef = useRef(onProject);
  onProjectRef.current = onProject;

  const act = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch {
      setError("Связь прервалась. Попробуй ещё раз.");
    } finally {
      setBusy("");
    }
  }, []);

  const take = (r: { ok: true; project: StoryProjectView } | { ok: false; error: string }) => {
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    setProject(r.project);
    setDirty(false);
    return true;
  };

  const loadOwn = useCallback(async () => {
    const r = await listFn().catch(() => null);
    setOwn(r?.ok ? r.items : []);
  }, [listFn]);

  const create = async (b: StoryBrief, ids: string[]) =>
    act("Пишу сценарий и подбираю кадры. Это займёт до минуты...", async () => {
      const r = await createFn({ data: { brief: b, overlayIds: ids } });
      if (take(r) && r.ok) onProjectRef.current?.(r.project.id);
    });

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (projectId) {
      void act("Открываю проект...", async () => {
        take(await getFn({ data: { id: projectId } }));
      });
      return;
    }
    void act("Разбираю бриф...", async () => {
      const r = await parseFn({ data: { text: request.slice(0, 3000) } });
      if (!r.ok) return setError(r.error);
      setBrief(r.brief);
      if (media?.length || ownIds?.length) {
        setSource("own");
        const ids: string[] = [...(ownIds ?? [])];
        for (const m of media ?? []) {
          const im = await importFn({ data: m }).catch(() => null);
          if (im?.ok) ids.push(im.overlay.id);
          else if (im && !im.ok) setError(im.error);
        }
        setPicked(ids);
        if (media?.length) onOwn?.(ids);
        await loadOwn();
        return;
      }
      if (
        /(мои|моих|своих|свои|загруж)\S*\s+(видео|исходник|клип|фото|кадр)/i.test(request) &&
        !/(без|нет)\s+(своих|моих)|(своих|моих)\s+\S+\s+нет/i.test(request)
      ) {
        setSource("own");
        void loadOwn();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = project ? ["voicing", "queued", "processing"].includes(project.status) : false;
  useEffect(() => {
    if (!project || !running) return;
    const t = setInterval(() => {
      void getFn({ data: { id: project.id } })
        .then((r) => {
          if (r.ok) setProject(r.project);
        })
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(t);
  }, [project?.id, running, getFn]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    await act("Загружаю исходники...", async () => {
      for (const file of Array.from(files).slice(0, 12)) {
        const bad = validateOverlayFileBeforeUpload(file);
        if (bad) {
          setError(bad);
          break;
        }
        const mime = resolveOverlayMime(file);
        const meta = isOverlayPhotoMime(mime)
          ? Promise.resolve({ duration: null, previewDataUrl: null })
          : extractOverlayVideoMeta(file).catch(() => ({ duration: null, previewDataUrl: null }));
        const init = await upFn({
          data: { fileName: file.name || "video.mp4", size: file.size || 1, mime },
        });
        if (!init.ok) {
          setError(init.error);
          break;
        }
        const put = await uploadFileWithProgress(init.uploadUrl, file);
        if (!put.ok) {
          await delFn({ data: { overlayId: init.overlayId } }).catch(() => undefined);
          setError("Не получилось загрузить файл. Попробуй ещё раз.");
          break;
        }
        const m = await meta;
        const c = await confFn({
          data: {
            overlayId: init.overlayId,
            ...(m.duration !== null ? { duration: m.duration } : {}),
            ...(m.previewDataUrl !== null ? { previewDataUrl: m.previewDataUrl } : {}),
          },
        });
        if (!c.ok) {
          setError(c.error);
          break;
        }
        setOwn((o) => [c.overlay, ...(o ?? []).filter((x) => x.id !== c.overlay.id)]);
        setPicked((p) => [...p, c.overlay.id].slice(-12));
      }
    });
    if (fileRef.current) fileRef.current.value = "";
  };

  const patch = (p: Partial<StoryProjectView>) => {
    setProject((cur) => (cur ? { ...cur, ...p } : cur));
    setDirty(true);
    setConfirm(false);
  };
  const patchScene = (id: string, p: Partial<StoryScene>) => {
    if (project) patch({ scenes: project.scenes.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  };
  const save = async (): Promise<StoryProjectView | null> => {
    if (!project) return null;
    if (!dirty) return project;
    const r = await updateFn({
      data: {
        id: project.id,
        hook: project.hook,
        caption: project.caption,
        scenes: project.scenes,
        voiceId: project.voiceId,
        musicId: project.musicId,
      },
    });
    return take(r) && r.ok ? r.project : null;
  };

  const ownGrid = (onPick: (id: string) => void, isOn: (id: string) => boolean) => (
    <div
      className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5"
      data-testid="story-own-grid"
    >
      {(own ?? []).map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={isOn(o.id)}
          onClick={() => onPick(o.id)}
          data-testid={"story-own-" + o.id}
          className={cn(
            "min-w-0 cursor-pointer overflow-hidden rounded-xl border text-left",
            isOn(o.id) ? "border-foreground ring-1 ring-foreground" : "border-border",
          )}
        >
          <div className="aspect-[9/16] w-full overflow-hidden bg-muted">
            <OverlayThumb
              previewUrl={o.previewUrl}
              videoUrl={o.videoUrl}
              fileName={o.fileName}
              iconClassName="size-5"
            />
          </div>
          <span className="block truncate px-1.5 py-1 text-[10px] text-foreground">
            {o.fileName}
          </span>
        </button>
      ))}
    </div>
  );

  const assetOf = (id: string) => project?.assets.find((a) => a.id === id);
  const locked = Boolean(busy) || running;
  const missing = brief ? missingStoryBrief(brief) : [];
  const needsMore = !project && missing.length > 0;
  useEffect(() => {
    onMissing?.(needsMore);
  }, [needsMore]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3.5"
      data-testid="story-flow"
      data-status={project?.status ?? "brief"}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
          Сюжетный ролик
        </span>
        {project && (
          <span className="text-[11px] text-muted-foreground">
            Проект сохранён в «Мой контент» на вкладке «Подложки»
          </span>
        )}
      </div>
      {busy && (
        <p
          className="flex items-center gap-2 text-xs text-muted-foreground"
          data-testid="story-busy"
        >
          <LoaderCircle className="size-3.5 animate-spin" />
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-foreground" data-testid="story-error">
          {error}
        </p>
      )}

      {!project && !brief && !busy && !projectId && (
        <button
          type="button"
          className={ghost}
          onClick={() =>
            void act("Разбираю бриф...", async () => {
              const r = await parseFn({ data: { text: request.slice(0, 3000) } });
              if (r.ok) setBrief(r.brief);
              else setError(r.error);
            })
          }
        >
          Повторить
        </button>
      )}

      {!project && brief && (
        <div className="min-w-0 space-y-3" data-testid="story-brief">
          <p className="text-xs text-foreground" data-testid="story-brief-hint">
            {missing.length
              ? "Чтобы продолжить, уточни: " + missing.map((m) => ASK[m]).join(", ") + "."
              : "Бриф собран. Проверь его и выбери, откуда взять кадры."}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {BRIEF_FIELDS.map((f) => (
              <label key={f.key} className="min-w-0 space-y-1 text-[11px] text-muted-foreground">
                <span>{f.label}</span>
                <input
                  className={field}
                  value={brief[f.key]}
                  disabled={Boolean(busy)}
                  data-testid={"story-brief-" + f.key}
                  onChange={(e) => setBrief({ ...brief, [f.key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Длительность</span>
            {STORY_DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                className={chip(brief.duration === d)}
                onClick={() => setBrief({ ...brief, duration: d })}
                data-testid={"story-duration-" + d}
              >
                {d} с
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Источник кадров">
            <button
              type="button"
              role="radio"
              aria-checked={source === "stock"}
              className={chip(source === "stock")}
              onClick={() => setSource("stock")}
              data-testid="story-source-stock"
            >
              Кадры из свободной библиотеки
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={source === "own"}
              className={chip(source === "own")}
              onClick={() => {
                setSource("own");
                if (!own) void loadOwn();
              }}
              data-testid="story-source-own"
            >
              Мои видео и фото
            </button>
          </div>
          {source === "stock" && (
            <p className="text-[11px] text-muted-foreground">
              Подберу фото со свободной лицензией. Генерации изображений не будет.
            </p>
          )}
          {source === "own" && (
            <div className="space-y-2">
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={OVERLAY_ACCEPT}
                className="hidden"
                data-testid="story-file-input"
                onChange={(e) => void upload(e.target.files)}
              />
              <button
                type="button"
                className={ghost}
                disabled={Boolean(busy)}
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="size-3.5" />
                Загрузить видео или фото
              </button>
              {own && own.length === 0 && (
                <p className="text-[11px] text-muted-foreground">Пока ничего не загружено.</p>
              )}
              {ownGrid(
                (id) =>
                  setPicked((p) =>
                    p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-12),
                  ),
                (id) => picked.includes(id),
              )}
            </div>
          )}
          <button
            type="button"
            className={primary}
            data-testid="story-create"
            disabled={
              Boolean(busy) || missing.length > 0 || (source === "own" && picked.length === 0)
            }
            onClick={() => void create(brief, source === "own" ? picked : [])}
          >
            Подготовить сценарий и кадры - бесплатно
          </button>
        </div>
      )}

      {project && (
        <div className="min-w-0 space-y-3">
          {running && (
            <p
              className="flex items-center gap-2 text-xs text-foreground"
              data-testid="story-progress"
            >
              <LoaderCircle className="size-3.5 animate-spin" />
              {STATUS[project.status]}
            </p>
          )}
          {project.status === "failed" && project.error && (
            <p role="alert" className="text-xs text-foreground" data-testid="story-failed">
              {project.error}
            </p>
          )}

          {project.videoUrl && !running && (
            <div className="min-w-0 space-y-2" data-testid="story-result">
              <video
                src={project.videoUrl}
                controls
                playsInline
                className="mx-auto aspect-[9/16] w-full max-w-[260px] rounded-xl bg-black"
                data-testid="story-video"
              />
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={project.videoUrl}
                  download="xreels-story.mp4"
                  target="_blank"
                  rel="noreferrer"
                  className={ghost}
                  data-testid="story-download"
                >
                  <Download className="size-3.5" />
                  Скачать MP4
                </a>
                <span className="text-[11px] text-muted-foreground">
                  {project.durationSec?.toFixed(1)} с · лежит в «Мой контент» как черновик, без
                  публикации
                </span>
              </div>
              {project.qc && (
                <ul
                  className="grid grid-cols-1 gap-1 text-[11px] text-muted-foreground sm:grid-cols-2"
                  data-testid="story-qc"
                >
                  {project.qc.checks.map((c) => (
                    <li key={c.id}>
                      {c.ok ? "✓" : "!"} {STORY_QC_LABELS[c.id] ?? c.id}
                    </li>
                  ))}
                </ul>
              )}
              {project.status === "ready" &&
                (project.plannedAt ? (
                  <p className="text-xs text-foreground" data-testid="story-planned">
                    В медиаплане: {new Date(project.plannedAt).toLocaleString("ru-RU")}
                  </p>
                ) : !accounts ? (
                  <button
                    type="button"
                    className={ghost}
                    data-testid="story-plan-open"
                    onClick={() =>
                      void act("Загружаю аккаунты...", async () =>
                        setAccounts((await accountsFn()).accounts),
                      )
                    }
                  >
                    Добавить в медиаплан
                  </button>
                ) : accounts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Нет подключённых аккаунтов. Ролик остаётся черновиком.
                  </p>
                ) : (
                  <div
                    className="space-y-2 rounded-xl border border-border p-3"
                    data-testid="story-plan"
                  >
                    <p className="text-[11px] text-muted-foreground">Аккаунт</p>
                    <div className="flex flex-wrap gap-1.5">
                      {accounts.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          className={chip(accountId === a.id)}
                          onClick={() => setAccountId(a.id)}
                        >
                          {a.username ? "@" + a.username.replace(/^@/, "") : a.platform} ·{" "}
                          {a.platform}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground">Режим публикации</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["feed", "В ленту"],
                          ["trial", "Пробный рилс"],
                        ] as const
                      ).map(([m, l]) => (
                        <button
                          key={m}
                          type="button"
                          className={chip(mode === m)}
                          onClick={() => setMode(m)}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    <input
                      type="datetime-local"
                      className={field}
                      value={at}
                      onChange={(e) => setAt(e.target.value)}
                      aria-label="Время публикации"
                    />
                    <button
                      type="button"
                      className={primary}
                      disabled={!accountId || !mode || !at || Boolean(busy)}
                      data-testid="story-plan-confirm"
                      onClick={() =>
                        void act("Добавляю в медиаплан...", async () => {
                          if (!mode) return;
                          if (!(await save())) return;
                          take(
                            await planFn({
                              data: {
                                id: project.id,
                                accountId,
                                mode,
                                at: new Date(at).toISOString(),
                                confirmed: true,
                              },
                            }),
                          );
                        })
                      }
                    >
                      Подтвердить и добавить
                    </button>
                  </div>
                ))}
            </div>
          )}

          <label className="block space-y-1 text-[11px] text-muted-foreground">
            <span>Заголовок с первого кадра</span>
            <input
              className={field}
              value={project.hook}
              maxLength={80}
              disabled={locked}
              data-testid="story-hook"
              onChange={(e) => patch({ hook: e.target.value })}
            />
          </label>

          <div className="space-y-2" data-testid="story-scenes">
            {project.scenes.map((s, i) => {
              const a = assetOf(s.assetId);
              return (
                <div
                  key={s.id}
                  className="flex min-w-0 gap-2.5 rounded-xl border border-border p-2.5"
                  data-testid={"story-scene-" + i}
                >
                  <div className="w-20 shrink-0 space-y-1 sm:w-24">
                    <SceneFrame asset={a} crop={s.crop} />
                    <p className="text-[10px] leading-tight text-muted-foreground">{a?.license}</p>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-[11px] font-medium text-foreground">
                      Сцена {i + 1}
                      {i === project.scenes.length - 1 ? " · призыв" : ""} · {s.duration.toFixed(1)}{" "}
                      с
                    </p>
                    <textarea
                      className={field}
                      rows={3}
                      maxLength={400}
                      value={s.voice}
                      disabled={locked}
                      aria-label={"Текст озвучки сцены " + (i + 1)}
                      data-testid={"story-scene-voice-" + i}
                      onChange={(e) => patchScene(s.id, { voice: e.target.value })}
                    />
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <input
                        className={field}
                        value={s.plate}
                        maxLength={40}
                        disabled={locked}
                        placeholder="Плашка на экране"
                        aria-label="Плашка"
                        onChange={(e) => patchScene(s.id, { plate: e.target.value })}
                      />
                      <select
                        className={field}
                        value={s.crop}
                        disabled={locked}
                        aria-label="Кадрирование"
                        onChange={(e) => patchScene(s.id, { crop: e.target.value as StoryCrop })}
                      >
                        {CROPS.map((c) => (
                          <option key={c.id} value={c.id}>
                            Кадр: {c.label.toLowerCase()}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        className={ghost}
                        disabled={locked}
                        data-testid={"story-scene-swap-" + i}
                        onClick={() =>
                          void act("Ищу другой кадр...", async () => {
                            if (await save())
                              take(await replaceFn({ data: { id: project.id, sceneId: s.id } }));
                          })
                        }
                      >
                        <RefreshCw className="size-3" />
                        Другой кадр
                      </button>
                      <button
                        type="button"
                        className={ghost}
                        disabled={locked}
                        onClick={() => {
                          setSwapFor(swapFor === s.id ? null : s.id);
                          if (!own) void loadOwn();
                        }}
                      >
                        Свой файл
                      </button>
                    </div>
                    {swapFor === s.id &&
                      ownGrid(
                        (oid) =>
                          void act("Меняю кадр...", async () => {
                            if (await save())
                              take(
                                await replaceFn({
                                  data: { id: project.id, sceneId: s.id, overlayId: oid },
                                }),
                              );
                            setSwapFor(null);
                          }),
                        () => false,
                      )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Озвучка: {storyScript(project.scenes).length} из примерно{" "}
            {storySpeechBudget(project.brief.duration)} знаков для {project.brief.duration} с.
          </p>

          <div className="space-y-1.5">
            <p className="text-[11px] text-muted-foreground">Голос</p>
            <div className="flex flex-wrap gap-1.5">
              {STORY_VOICES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  disabled={locked}
                  className={chip(project.voiceId === v.id)}
                  title={v.hint}
                  data-testid={"story-voice-" + v.id}
                  onClick={() => {
                    patch({ voiceId: v.id });
                    setSample(null);
                  }}
                >
                  {v.name} · {v.hint}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={ghost}
              disabled={Boolean(busy)}
              data-testid="story-voice-sample"
              onClick={() =>
                void act("Готовлю образец голоса...", async () => {
                  const r = await sampleFn({ data: { voiceId: project.voiceId } });
                  if (r.ok) setSample(r.url);
                  else setError(r.error);
                })
              }
            >
              <Play className="size-3" />
              Послушать голос
            </button>
            {sample && (
              <audio
                src={sample}
                controls
                autoPlay
                className="h-9 w-full max-w-xs"
                data-testid="story-sample-audio"
              />
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] text-muted-foreground">
              Музыка · свободная лицензия, приглушается под голос
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STORY_MUSIC.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={locked}
                  className={chip(project.musicId === m.id)}
                  data-testid={"story-music-" + m.id}
                  onClick={() => patch({ musicId: m.id })}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1 text-[11px] text-muted-foreground">
            <span>Описание к публикации</span>
            <textarea
              className={field}
              rows={3}
              maxLength={800}
              value={project.caption}
              disabled={locked}
              onChange={(e) => patch({ caption: e.target.value })}
            />
          </label>

          {dirty && !running && (
            <button
              type="button"
              className={ghost}
              disabled={Boolean(busy)}
              data-testid="story-save"
              onClick={() =>
                void act("Сохраняю...", async () => {
                  await save();
                })
              }
            >
              Сохранить изменения
            </button>
          )}

          {!running && (
            <div
              className="space-y-2 rounded-xl border border-border bg-muted p-3"
              data-testid="story-estimate"
            >
              <p className="text-xs font-semibold text-foreground">Стоимость сборки</p>
              <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                {project.estimate.stages.map((st) => (
                  <li key={st.id} className="flex justify-between gap-2">
                    <span>{STAGE[st.id]}</span>
                    <span>{st.credits ? st.credits + " кр." : "бесплатно"}</span>
                  </li>
                ))}
                <li className="flex justify-between gap-2 pt-1 font-semibold text-foreground">
                  <span>Итого</span>
                  <span data-testid="story-total">{project.estimate.total} кр.</span>
                </li>
              </ul>
              {!confirm ? (
                <button
                  type="button"
                  className={primary}
                  disabled={Boolean(busy)}
                  data-testid="story-build"
                  onClick={() =>
                    void act("Проверяю смету...", async () => {
                      if (await save()) setConfirm(true);
                    })
                  }
                >
                  {project.status === "failed"
                    ? "Повторить сборку"
                    : project.status === "ready"
                      ? "Пересобрать ролик"
                      : "Собрать ролик"}
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-foreground">
                    Спишется {project.estimate.total} кр. Если сборка не удастся, кредиты вернутся.
                    Ролик никуда не публикуется.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={primary}
                      disabled={Boolean(busy)}
                      data-testid="story-confirm"
                      onClick={() =>
                        void act("Запускаю сборку...", async () => {
                          setConfirm(false);
                          take(
                            await startFn({
                              data: {
                                id: project.id,
                                credits: project.estimate.total,
                                confirmed: true,
                              },
                            }),
                          );
                        })
                      }
                    >
                      Подтвердить за {project.estimate.total} кр.
                    </button>
                    <button type="button" className={ghost} onClick={() => setConfirm(false)}>
                      Отмена
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default StoryVideoFlow;
