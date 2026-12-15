import { useEffect, useRef, useState } from "react";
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
} from "@/lib/podlozhka-project";
import { setPodlozhkaMode, startPodlozhkaFromChat, type PodlozhkaResult } from "@/lib/podlozhka-project.functions";
import { buildWorkshopDrafts, getWorkshopPlayback, updateWorkshopDraft, type WorkshopPlayback } from "@/lib/workshop-drafts.functions";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";

export type PodlozhkaVideo = { name: string; url: string | null };

/** Сеть флоу: по умолчанию серверные функции, в тестах и на макете - подмена. */
export type PodlozhkaApi = {
  start: (d: { chatPath: string; name: string; hookText: string; style: HookMode }) => Promise<PodlozhkaResult>;
  setMode: (d: { id: string; style: HookMode; hookText: string }) => Promise<PodlozhkaResult>;
  setHook: (d: { id: string; hookText: string }) => Promise<{ ok: boolean }>;
  build: (d: { id: string; lang: "ru" | "en" }) => Promise<{ ok: boolean; error?: string }>;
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
    build: async (d) => {
      const res = await build({ data: { ids: [d.id], niche: null, lang: d.lang } });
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
  api: injected,
}: {
  draftId: string;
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
      if (next?.state === "ready" || next?.state === "failed") {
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
              : lang === "en" ? "I couldn’t open the reel here. Check it in Production." : "Не удалось открыть ролик в чате. Проверь его в «Производстве»."}
          </OkiLine>
        )}
        {onOpenWorkshop && (
          <button
            type="button"
            onClick={onOpenWorkshop}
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
  onPersist,
  api: injected,
}: {
  video: PodlozhkaVideo;
  request: string;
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
  const hooks = stubHookSuggestions(topic, mode);
  const [picked, setPicked] = useState(0);
  const [draft, setDraft] = useState<WorkshopDraft | null>(null);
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
      .then((res) => (res.ok ? setDraft(res.draft) : setError(res.error)))
      .catch(() => setError("Не удалось создать проект. Попробуй ещё раз."));
  }, [video.url, video.name, request]);

  const switchMode = (next: HookMode) => {
    setMode(next);
    setPicked(0);
    const nextText = stubHookSuggestions(topic, next)[0]!;
    if (draft) void api.setMode({ id: draft.id, style: next, hookText: nextText }).then((r) => r.ok && setDraft(r.draft));
  };
  const pick = (i: number) => {
    setPicked(i);
    if (draft) void api.setHook({ id: draft.id, hookText: hooks[i] ?? "" });
  };
  const assemble = async () => {
    if (!draft || (stage !== "draft" && stage !== "error")) return;
    setStage("building");
    setError("");
    try {
      if (onPersist && !(await onPersist(draft.id))) {
        setStage("error");
        setError(lang === "en" ? "I couldn’t save the project in this chat. Try again." : "Не получилось сохранить проект в этом чате. Попробуй ещё раз.");
        return;
      }
      const res = await api.build({ id: draft.id, lang: lang === "en" ? "en" : "ru" });
      if (res.ok) setStage("queued");
      else {
        setStage("error");
        setError(res.error || "Не удалось собрать. Попробуй ещё раз.");
      }
    } catch {
      setStage("error");
      setError("Не удалось собрать. Попробуй ещё раз.");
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

  const locked = stage !== "draft" && stage !== "error";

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

      <OkiLine testId="oki-podlozhka-hooks-lead">
        {mode === "scenario" ? "Беру сценарный хук. Вот три варианта:" : "Беру простой хук. Вот три варианта:"}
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
        <HookModeSwitch value={mode} onChange={switchMode} disabled={locked} testId="oki-podlozhka-mode" />
      </div>

      {stage === "building" ? (
        <div className="flex min-w-0 items-center gap-2 rounded-2xl bg-muted px-3 py-2.5 text-sm" data-testid="oki-podlozhka-progress" aria-live="polite">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          Работает… Пишу текст на видео - в очереди - монтаж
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
            disabled={!draft}
            onClick={() => void assemble()}
            className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background disabled:opacity-50"
            data-testid="oki-podlozhka-build"
          >
            Собрать
          </button>
          {onOpenWorkshop && draft && (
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
