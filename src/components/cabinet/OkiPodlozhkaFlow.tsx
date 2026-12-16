import { useEffect, useId, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Film, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { STORAGE_REF_PREFIX, resolveAttachmentUrl } from "@/lib/chat-attachments";
import {
  detectHookMode,
  hookTopic,
  stubHookSuggestions,
  type HookMode,
  type WorkshopDraftFocus,
} from "@/lib/podlozhka-project";
import { setPodlozhkaMode, startPodlozhkaFromChat, type PodlozhkaResult } from "@/lib/podlozhka-project.functions";
import { buildWorkshopDrafts, getWorkshopPlayback, updateWorkshopDraft, type WorkshopPlayback } from "@/lib/workshop-drafts.functions";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { cleanScenarioText } from "@/lib/scenario-samples";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";

type OpenDraft = (draft: Omit<WorkshopDraftFocus, "accountId">) => void;

export type PodlozhkaVideo = { name: string; url: string | null };

/** Сеть флоу: по умолчанию серверные функции, в тестах и на макете - подмена. */
export type PodlozhkaApi = {
  start: (d: { chatPath: string; name: string; hookText: string; style: HookMode }) => Promise<PodlozhkaResult>;
  setMode: (d: { id: string; style: HookMode; hookText: string; caption?: string }) => Promise<PodlozhkaResult>;
  setHook: (d: { id: string; hookText: string }) => Promise<{ ok: boolean }>;
  setCaption?: (d: { id: string; caption: string }) => Promise<PodlozhkaResult>;
  build: (d: {
    id: string; lang: "ru" | "en"; approvedScenario?: { hookText: string; caption: string };
  }) => Promise<{ ok: boolean; error?: string }>;
  playback?: (id: string) => Promise<WorkshopPlayback>;
  saveTurn?: (data: import("@/lib/oki-conversations.server").OkiWorkshopTurn) => Promise<{ ok: boolean }>;
  resolveUrl: (ref: string | null) => Promise<string | null>;
};

function useDefaultApi(): PodlozhkaApi {
  const start = useServerFn(startPodlozhkaFromChat);
  const setMode = useServerFn(setPodlozhkaMode);
  const update = useServerFn(updateWorkshopDraft);
  const build = useServerFn(buildWorkshopDrafts);
  const playback = useServerFn(getWorkshopPlayback);
  return {
    start: (d) => start({ data: { ...d, contentType: "video/mp4" } }),
    setMode: (d) => setMode({ data: d }),
    setHook: (d) => update({ data: d }),
    setCaption: (d) => update({ data: d }),
    build: async (d) => {
      const res = await build({ data: {
        ids: [d.id], niche: null, lang: d.lang,
        ...(d.approvedScenario ? { approvedScenarios: { [d.id]: d.approvedScenario } } : {}),
      } });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    playback: (id) => playback({ data: { id } }),
    resolveUrl: resolveAttachmentUrl,
  };
}

type Stage = "draft" | "building" | "queued" | "ready" | "checking-ended" | "error";

function OkiLine({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p className="min-w-0 text-[15px] leading-relaxed text-foreground" data-testid={testId}>
      {children}
    </p>
  );
}

function ReadyPlayback({ url, lang }: { url: string; lang: string }) {
  return (
    <>
      <OkiLine>{lang === "en" ? "Your reel is ready." : "Ролик готов. Посмотри, как читается хук."}</OkiLine>
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label={lang === "en" ? "Finished reel" : "Готовый ролик"}
        className="aspect-[9/16] w-full max-w-[240px] rounded-2xl bg-black object-contain"
        data-testid="oki-podlozhka-playback"
      />
    </>
  );
}

/** История читает результат из того же проекта. Нет загрузки подложки, создания проекта или повторной сборки. */
export function OkiRestoredPodlozhka({
  draftId,
  onOpenWorkshop,
  onOpenDraft,
  api: injected,
}: {
  draftId: string;
  onOpenDraft?: OpenDraft | undefined;
  onOpenWorkshop?: (() => void) | undefined;
  api?: PodlozhkaApi | undefined;
}) {
  const { lang } = useLang();
  const fallback = useDefaultApi();
  const apiRef = useRef(injected ?? fallback);
  apiRef.current = injected ?? fallback;
  const [result, setResult] = useState<WorkshopPlayback>({ state: "pending" });
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function poll() {
      const playback = apiRef.current.playback;
      let next: WorkshopPlayback | undefined;
      try {
        next = await playback?.(draftId);
      } catch {
        // Недоступное соединение не считаем потерей проекта.
      }
      if (stopped) return;
      if (next?.state === "ready" || next?.state === "failed" || next?.state === "draft") {
        setResult(next);
      } else if (!playback || ++attempts >= 45 || (next?.state === "unavailable" && attempts >= 2)) {
        setResult({ state: "unavailable" });
      } else {
        timer = setTimeout(poll, 4000);
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [draftId]);
  return (
    <div className="min-w-0 space-y-3 pl-10" data-testid="oki-podlozhka-restored" data-project={draftId}>
      <div className="min-w-0 space-y-2" data-testid="oki-podlozhka-done" aria-live="polite">
        {result.state === "ready" ? (
          <ReadyPlayback url={result.url} lang={lang} />
        ) : (
          <OkiLine>
            {result.state === "pending"
              ? lang === "en" ? "Checking your reel…" : "Проверяю ролик…"
              : result.state === "draft"
                ? lang === "en" ? "The draft is saved in Production. It hasn’t been rendered yet." : "Черновик сохранён в «Производстве». Ролик ещё не собран."
                : lang === "en" ? "I couldn’t open the reel here. Check it in Production." : "Не удалось открыть ролик в чате. Проверь его в «Производстве»."}
          </OkiLine>
        )}
        {((result.state === "draft" || result.state === "failed") ? onOpenDraft ?? onOpenWorkshop : onOpenWorkshop) && (
          <button
            type="button"
            onClick={() => {
              if ((result.state === "draft" || result.state === "failed") && onOpenDraft) {
                onOpenDraft({ id: draftId, topic: "" });
              } else onOpenWorkshop?.();
            }}
            className="min-h-11 rounded-full border border-border px-4 text-sm font-medium"
            data-testid="oki-podlozhka-open-workshop"
          >
            {lang === "en" ? "Open in Production" : "Открыть в «Производстве»"}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Чат с OKI (этап 1 «Подложки»): видео из «+» - карточки «Подложка», «Хуки», «Превью», «Прогресс», «Готово».
 * OKI сам создаёт заготовку «Цеха» (одна запись на чат и раздел) и запускает ту же сборку.
 * Хуки здесь - заглушка без генерации: платные генерации на этом этапе не подключаем.
 */
export function OkiPodlozhkaFlow({
  video,
  request,
  onOpenWorkshop,
  onOpenDraft,
  onPersist,
  api: injected,
}: {
  video: PodlozhkaVideo;
  request: string;
  onOpenDraft?: OpenDraft | undefined;
  onPersist?: ((draftId: string) => Promise<boolean>) | undefined;
  onOpenWorkshop?: (() => void) | undefined;
  api?: PodlozhkaApi | undefined;
}) {
  const { lang } = useLang();
  const fallback = useDefaultApi();
  const api = injected ?? fallback;
  const apiRef = useRef(api);
  apiRef.current = api;
  const [mode, setMode] = useState<HookMode>(() => detectHookMode(request));
  const topic = hookTopic(request);
  const examples = stubHookSuggestions(topic, mode);
  const hooks = mode === "scenario" ? examples.map(cleanScenarioText) : examples;
  const captionId = useId();
  const captionRef = useRef<HTMLTextAreaElement>(null);
  const [caption, setCaption] = useState("");
  const [captionError, setCaptionError] = useState(false);
  const editTail = useRef<Promise<void>>(Promise.resolve());
  const submitting = useRef(false);
  const [openingDraft, setOpeningDraft] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const [picked, setPicked] = useState(0);
  const [draft, setDraft] = useState<WorkshopDraft | null>(null);
  const storedDraft = useRef<WorkshopDraft | null>(null);
  const keepDraft = (next: WorkshopDraft) => {
    storedDraft.current = next;
    setDraft(next);
  };
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [finishedUrl, setFinishedUrl] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("draft");
  const [error, setError] = useState("");
  const started = useRef(false);
  const text = hooks[picked] ?? hooks[0]!;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const a = apiRef.current;
    void a.resolveUrl(video.url).then(setVideoUrl).catch(() => setVideoUrl(null));
    const chatPath = video.url?.startsWith(STORAGE_REF_PREFIX)
      ? video.url.slice(STORAGE_REF_PREFIX.length)
      : "";
    if (!chatPath) {
      setError("Не получилось взять видео. Загрузи его ещё раз через «+».");
      return;
    }
    const first = stubHookSuggestions(hookTopic(request), detectHookMode(request))[0]!;
    void a
      .start({ chatPath, name: video.name, hookText: first, style: detectHookMode(request) })
      .then((res) => (res.ok ? keepDraft(res.draft) : setError(res.error)))
      .catch(() => setError("Не удалось создать проект. Попробуй ещё раз."));
  }, [video.url, video.name, request]);

  const editError = lang === "en" ? "Couldn’t save the hook. Try again." : "Не удалось сохранить хук. Попробуй ещё раз.";
  const enqueueEdit = (work: () => Promise<void>) => {
    // Быстрые смены режима и хука не должны перезаписывать выбор из более позднего клика.
    const next = editTail.current.then(work);
    editTail.current = next.catch(() => setError(editError));
  };
  const switchMode = (next: HookMode) => {
    if (submitting.current) return;
    setMode(next);
    setPicked(0);
    setCaptionError(false);
    const nextText = stubHookSuggestions(topic, next)[0]!;
    if (draft) enqueueEdit(async () => {
      const result = await apiRef.current.setMode({ id: draft.id, style: next, hookText: nextText });
      if (!result.ok) throw new Error(editError);
      keepDraft(result.draft);
    });
  };
  const pick = (i: number) => {
    if (submitting.current) return;
    setPicked(i);
    if (draft) enqueueEdit(async () => {
      const result = await apiRef.current.setHook({ id: draft.id, hookText: hooks[i] ?? "" });
      if (!result.ok) throw new Error(editError);
    });
  };
  const openDraft = async () => {
    if (!draft || !onOpenDraft || submitting.current || mode !== "scenario" || (stage !== "draft" && stage !== "error")) return;
    submitting.current = true;
    setOpeningDraft(true);
    setError("");
    try {
      await editTail.current;
      if (!alive.current) return;
      if (storedDraft.current?.style !== "scenario") {
        setError(editError);
        return;
      }
      if (caption.trim()) {
        // The owner wrote something new in this chat. Save only that field, never
        // overwrite scenario text that may already have been edited in Production.
        const saved = await apiRef.current.setCaption?.({ id: draft.id, caption });
        if (!alive.current) return;
        if (!saved?.ok) {
          setError(saved?.error || editError);
          return;
        }
        keepDraft(saved.draft);
      }
      setError("");
      if (onPersist && !(await onPersist(draft.id))) {
        if (alive.current) setError(lang === "en" ? "Couldn’t link the draft to this chat. Try again." : "Не получилось связать черновик с этим чатом. Попробуй ещё раз.");
        return;
      }
      if (alive.current) onOpenDraft({ id: draft.id, topic, previewUrl: videoUrl });
    } catch {
      if (alive.current) setError(editError);
    } finally {
      submitting.current = false;
      if (alive.current) setOpeningDraft(false);
    }
  };
  const assemble = async () => {
    if (!draft || submitting.current || (stage !== "draft" && stage !== "error")) return;
    // This is the exact manual text displayed at the moment of confirmation, not
    // a new AI completion or a caption regenerated after the user clicked Build.
    const approvedScenario = mode === "scenario" ? { hookText: text, caption } : undefined;
    if (approvedScenario && !approvedScenario.caption.trim()) {
      setCaptionError(true);
      captionRef.current?.focus();
      return;
    }
    submitting.current = true;
    setCaptionError(false);
    setStage("building");
    setError("");
    try {
      await editTail.current;
      // Один серверный апдейт подтверждает именно показанные хук, режим и описание до очереди.
      // Важно и для простого режима: выбор мог измениться до ответа о создании заготовки.
      const saved = await apiRef.current.setMode({
        id: draft.id, style: mode, hookText: text,
        ...(approvedScenario ? { caption: approvedScenario.caption } : {}),
      });
      if (!saved.ok) {
        setStage("error");
        setError(saved.error || editError);
        return;
      }
      keepDraft(saved.draft);
      setError("");
      if (onPersist && !(await onPersist(draft.id))) {
        setStage("error");
        setError(lang === "en" ? "I couldn’t save the project in this chat. Try again." : "Не получилось сохранить проект в этом чате. Попробуй ещё раз.");
        return;
      }
      const res = await apiRef.current.build({
        id: draft.id, lang: lang === "en" ? "en" : "ru",
        ...(approvedScenario ? { approvedScenario } : {}),
      });
      if (res.ok) setStage("queued");
      else {
        setStage("error");
        setError(res.error || (lang === "en" ? "Couldn’t start the render. Try again." : "Не удалось собрать. Попробуй ещё раз."));
      }
    } catch {
      setStage("error");
      setError(lang === "en" ? "Couldn’t start the render. Try again." : "Не удалось собрать. Попробуй ещё раз.");
    } finally {
      submitting.current = false;
    }
  };
  const draftId = draft?.id;
  useEffect(() => {
    if (stage !== "queued" || !draftId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const poll = async () => {
      const playback = apiRef.current.playback;
      let result: WorkshopPlayback | undefined;
      try {
        result = await playback?.(draftId);
      } catch {
        // A temporary connection failure does not mean the build failed.
      }
      if (stopped) return;
      if (result?.state === "ready") {
        setFinishedUrl(result.url);
        setStage("ready");
      } else if (result?.state === "failed") {
        setError(lang === "en" ? "The render failed. Try again." : "Ролик не собрался. Попробуй ещё раз.");
        setStage("error");
      } else if (!playback || ++attempts >= 45) {
        setStage("checking-ended");
      } else {
        timer = setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [stage, draftId, lang]);

  const locked = openingDraft || (stage !== "draft" && stage !== "error");

  return (
    <div className="min-w-0 space-y-3 pl-10" data-testid="oki-podlozhka" data-stage={stage} data-project={draft?.id ?? ""}>
      <div
        className="flex min-w-0 items-center gap-3 rounded-2xl bg-muted p-2.5"
        data-testid="oki-podlozhka-video"
      >
        <span className="flex aspect-[9/16] w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#1f1f1f]">
          <Film className="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{video.name}</span>
          <span className="block text-xs text-muted-foreground">
            {draft ? "Подложка в проекте - он уже есть в «Производстве»" : error ? "Видео не взято" : "Сохраняю подложку…"}
          </span>
        </span>
        {draft && <Check className="size-4 shrink-0" aria-hidden="true" />}
      </div>

      {mode === "scenario" && onOpenDraft && (stage === "draft" || stage === "error") && (
        <div className="min-w-0 space-y-2 rounded-2xl bg-muted p-3">
          <OkiLine>
            {lang === "en"
              ? "Write a scenario and caption in Production. You can review or edit both before building the Reel."
              : "В «Производстве» можно написать сценарий и описание. Перед сборкой проверь и поправь оба текста."}
          </OkiLine>
          <button type="button" onClick={() => void openDraft()} disabled={!draft || locked}
            className="min-h-11 rounded-full bg-foreground px-4 text-sm font-semibold text-background disabled:opacity-50"
            data-testid="oki-podlozhka-prepare" aria-busy={openingDraft}>
            {openingDraft
              ? lang === "en" ? "Opening Production…" : "Открываю «Производство»…"
              : lang === "en" ? "Prepare a scenario and caption" : "Подготовить сценарий и описание"}
          </button>
        </div>
      )}
      <OkiLine testId="oki-podlozhka-hooks-lead">
        {mode === "scenario"
          ? lang === "en" ? "Example text for the manual option:" : "Примеры текста для ручного варианта:"
          : lang === "en" ? "Three simple hook options:" : "Беру простой хук. Вот три варианта:"}
      </OkiLine>
      <div role="radiogroup" aria-label="Варианты хука" className="min-w-0 space-y-2" data-testid="oki-podlozhka-hooks">
        {hooks.map((h, i) => (
          <button
            key={`${mode}-${i}`}
            type="button"
            role="radio"
            aria-checked={picked === i}
            disabled={locked}
            onClick={() => pick(i)}
            className={cn(
              "block w-full min-w-0 whitespace-pre-line rounded-xl border px-3 py-2 text-left text-sm [overflow-wrap:anywhere] disabled:opacity-60",
              picked === i ? "border-foreground bg-foreground/5 font-medium" : "border-border",
            )}
            data-testid={`oki-podlozhka-hook-${i}`}
          >
            {h}
          </button>
        ))}
      </div>

      <OkiLine>Так будет выглядеть:</OkiLine>
      <div className="w-full max-w-[240px] min-w-0 space-y-2">
        <PodlozhkaPreview videoUrl={videoUrl} text={text} mode={mode} testId="oki-podlozhka-preview" />
        <HookModeSwitch value={mode} onChange={switchMode} disabled={locked || !draft} testId="oki-podlozhka-mode" />
      </div>

      {mode === "scenario" && (
        <div className="min-w-0 max-w-md space-y-1">
          <label htmlFor={captionId} className="block text-sm font-medium">
            {onOpenDraft
              ? lang === "en" ? "Your caption (manual option)" : "Своё описание (ручной вариант)"
              : lang === "en" ? "Reel caption (required)" : "Описание ролика (обязательно)"}
          </label>
          <textarea
            id={captionId}
            ref={captionRef}
            data-testid="oki-scenario-caption"
            rows={3}
            maxLength={SCENARIO_CAPTION_MAX}
            aria-required={onOpenDraft ? undefined : true}
            aria-invalid={captionError}
            aria-describedby={captionError ? `${captionId}-error` : undefined}
            disabled={locked}
            value={caption}
            placeholder={lang === "en" ? "Tell viewers what the story is about." : "Расскажи своими словами, о чём история."}
            onChange={(event) => {
              setCaption(event.target.value);
              if (captionError) setCaptionError(false);
            }}
            className="block w-full min-w-0 resize-y rounded-xl border border-border bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
          {captionError && (
            <p id={`${captionId}-error`} role="alert" className="text-sm text-destructive">
              {lang === "en" ? "Add a caption to build a story Reel, or switch to Simple." : "Добавь описание для сценарного ролика или выбери «Простой»."}
            </p>
          )}
        </div>
      )}

      {stage === "building" ? (
        <div className="flex min-w-0 items-center gap-2 rounded-2xl bg-muted px-3 py-2.5 text-sm" data-testid="oki-podlozhka-progress" aria-live="polite">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          {lang === "en" ? "Saving the selected text and sending the Reel to render…" : "Сохраняю выбранный текст и отправляю ролик в сборку…"}
        </div>
      ) : stage === "queued" || stage === "ready" || stage === "checking-ended" ? (
        <div className="min-w-0 space-y-2" data-testid="oki-podlozhka-done" aria-live="polite">
          {stage === "ready" && finishedUrl ? (
            <ReadyPlayback url={finishedUrl} lang={lang} />
          ) : (
            <OkiLine>
              {stage === "queued"
                ? lang === "en" ? "Rendering your reel. I’ll show it here once it’s ready." : "Собираю ролик. Покажу здесь, когда он будет готов."
                : lang === "en" ? "I couldn’t confirm the result here. Check your reel in Production." : "Не удалось подтвердить результат в чате. Проверь ролик в «Производстве»."}
            </OkiLine>
          )}
          {onOpenWorkshop && (
            <button
              type="button"
              onClick={onOpenWorkshop}
              className="min-h-11 rounded-full border border-border px-4 text-sm font-medium"
              data-testid="oki-podlozhka-open-workshop"
            >
              Открыть в «Производстве»
            </button>
          )}
        </div>
      ) : (
        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={!draft || openingDraft}
            onClick={() => void assemble()}
            className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background disabled:opacity-50"
            data-testid="oki-podlozhka-build"
          >
            {mode === "scenario" && onOpenDraft
              ? lang === "en" ? "Build with my caption" : "Собрать со своим описанием"
              : lang === "en" ? "Build" : "Собрать"}
          </button>
          {onOpenWorkshop && draft && (mode !== "scenario" || !onOpenDraft) && (
            <button
              type="button"
              onClick={onOpenWorkshop}
              className="min-h-11 rounded-full border border-border px-4 text-sm font-medium"
              data-testid="oki-podlozhka-open-workshop"
            >
              Открыть в «Производстве»
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive" data-testid="oki-podlozhka-error">
          {error}
        </p>
      )}
    </div>
  );
}
