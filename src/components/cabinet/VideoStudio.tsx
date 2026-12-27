import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, Download, Loader2, Repeat2, RotateCcw, Sparkles, X } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import type { ContentSlot } from "@/lib/content-models";
import {
  createGeneration,
  listGeneratedContent,
  type GeneratedItem,
} from "@/lib/content.functions";
import type { ChatAccount } from "@/lib/chat-account";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { CONFIRMED_AUTHOR_SOURCE } from "./ProductionAuthorPicker";
import { expandVideoPrompt } from "@/lib/video-studio.functions";
import {
  loadVideoStudioConversation,
  saveVideoStudioConversation,
} from "@/lib/oki-conversations.functions";
import { notifyOkiConversationChanged } from "@/lib/chat-session";
import type { VideoChatEntry, VideoChatGenerationStatus } from "@/lib/video-chat-turns";
import type { PromptTemplate } from "@/lib/prompt-templates";
import { ReelLinkToPrompt } from "./ReelLinkToPrompt";
import {
  clampVideoSettings,
  defaultVideoSettings,
  type VideoCardSettings,
} from "@/lib/video-studio";
import { videoStudioEn, videoStudioRu, type VideoStudioCopy } from "@/lib/video-studio-copy";

type SlotRef = { name: string; ref: string };
type Entry = {
  id: string;
  user: string;
  reply: string;
  prompt: string;
  settings: VideoCardSettings;
  refs: Partial<Record<ContentSlot, SlotRef>>;
  /** draft - карточка ждёт «Создать»; sent - задача создана, ждём itemId. */
  state: "thinking" | "draft" | "creating" | "sent";
  itemId?: string;
  videoUrl?: string;
  status?: VideoChatGenerationStatus;
  error?: string | undefined;
  /** Черновики из Памяти видны только в точном источнике и не сохраняются в localStorage. */
  memoryScope?: string;
  /** ID пользовательского шаблона, если генерация запущена как ремикс. */
  sourceTemplateId?: string;
};

function toStoredEntries(list: readonly Entry[]): VideoChatEntry[] {
  return list
    .filter((entry) => !entry.memoryScope)
    .map((entry): VideoChatEntry => ({
      id: entry.id,
      user: entry.user,
      reply: entry.reply,
      prompt: entry.prompt,
      settings: entry.settings,
      refs: entry.refs,
      state: entry.state === "sent" ? "sent" : "draft",
      ...(entry.itemId ? { itemId: entry.itemId } : {}),
      ...(entry.videoUrl ? { videoUrl: entry.videoUrl } : {}),
      ...(entry.status ? { status: entry.status } : {}),
      ...(entry.error ? { error: entry.error } : {}),
    }));
}

const STORE_KEY = "xreels:video-studio:v1";

function useCopy(): VideoStudioCopy {
  const t = useT();
  return String(t.locale).startsWith("en") ? videoStudioEn : videoStudioRu;
}

function ratio(aspect: string): string {
  const m = /^(\d+):(\d+)$/.exec(aspect);
  return m ? m[1] + " / " + m[2] : "9 / 16";
}

function ResultBlock({ entry, item, onRetry }: { entry: Entry; item: GeneratedItem | undefined; onRetry?: () => void }) {
  const c = useCopy();
  const aspect = entry.settings.aspect;
  const status = item?.status ?? entry.status;
  const url = item?.url ?? entry.videoUrl;
  if (
    entry.state === "creating" ||
    (entry.state === "sent" && (!status || status === "processing" || status === "queued"))
  )
    return (
      <div className="w-full max-w-[240px]" data-testid="video-pending">
        <div
          className="w-full animate-pulse rounded-2xl bg-muted"
          style={{ aspectRatio: ratio(aspect) }}
        />
        <p className="mt-1.5 text-[12px] leading-snug text-muted-foreground">{c.generating}</p>
      </div>
    );
  if (status === "failed")
    return (
      <div data-testid="video-failed-block">
        <p className="text-[13px] font-semibold text-destructive" data-testid="video-failed">
          {entry.error || item?.error || c.failed}
        </p>
        {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          data-testid="video-regenerate"
          className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold text-foreground hover:bg-white/5"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" /> {c.regenerate}
        </button>
        ) : null}
      </div>
    );
  if (entry.state === "draft" && entry.error)
    return (
      <div>
        <p className="text-[13px] font-semibold text-destructive" data-testid="video-error">
          {entry.error}
        </p>
        {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          data-testid="video-regenerate"
          className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold text-foreground hover:bg-white/5"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" /> {c.regenerate}
        </button>
        ) : null}
      </div>
    );
  if (!url) return null;
  return (
    <div className="w-full max-w-[300px]" data-testid="video-result">
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        className="w-full rounded-2xl bg-black"
        style={{ aspectRatio: ratio(aspect) }}
      />
      <div className="mt-1.5 flex items-center gap-2">
        <a
          href={url}
          download
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold"
        >
          <Download className="size-3.5" aria-hidden="true" /> {c.download}
        </a>
        <span className="min-w-0 text-[12px] text-muted-foreground">{c.ready}</span>
      </div>
    </div>
  );
}

/**
 * Редактор «Видео с нейросетями»: пустой чат при открытии, запрос сразу уходит в генерацию, без карточки.
 * Сохранённый чат открывается только по id из списка. Статус задачи - на сервере.
 */
export function VideoStudio({
  authorAccounts = [],
  conversationId = null,
  onConversationIdChange,
  initialTemplate = null,
  onCreated,
}: {
  authorAccounts?: readonly ChatAccount[];
  conversationId?: string | null;
  onConversationIdChange?: ((id: string | null) => void) | undefined;
  initialTemplate?: PromptTemplate | null;
  onCreated?: (() => void) | undefined;
}) {
  const c = useCopy();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [items, setItems] = useState<GeneratedItem[]>([]);
  const [text, setText] = useState("");
  const [loadingThread, setLoadingThread] = useState(false);
  const [memoryScope] = useState("");
  const activeMemoryScope =
    memoryScope === CONFIRMED_AUTHOR_SOURCE
      ? memoryScope
      : (selectedProductionAccount(authorAccounts, memoryScope)?.id ?? "");
  const visibleEntries = entries.filter(
    (entry) => !entry.memoryScope || entry.memoryScope === activeMemoryScope,
  );
  const endRef = useRef<HTMLDivElement>(null);
  const loadedRef = useRef(false);
  const entriesRef = useRef<Entry[]>([]);
  const convIdRef = useRef<string | null>(conversationId);
  const loadedConvIdRef = useRef<string | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const sessionGenRef = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const presetRef = useRef<{ aspect: string; duration?: number; model?: string } | null>(null);
  const [remixSource, setRemixSource] = useState<{
    id: string;
    title: string;
    aspect: string;
    duration?: number;
    model?: string;
  } | null>(null);

  entriesRef.current = entries;

  const persistThread = (nextEntries: readonly Entry[]) => {
    const stored = toStoredEntries(nextEntries);
    if (stored.length === 0) return;
    const gen = sessionGenRef.current;
    saveChainRef.current = saveChainRef.current
      .catch(() => undefined)
      .then(async () => {
        if (sessionGenRef.current !== gen) return;
        const res = await saveVideoStudioConversation({
          data: { id: convIdRef.current, entries: stored },
        }).catch(() => null);
        if (!res?.ok || !res.id || sessionGenRef.current !== gen) return;
        const changed = convIdRef.current !== res.id;
        convIdRef.current = res.id;
        loadedConvIdRef.current = res.id;
        if (changed) onConversationIdChange?.(res.id);
        notifyOkiConversationChanged({ id: res.id });
      });
  };

  // Prefill only - never auto-send: the user edits and presses «Отправить» themselves.
  const prefillPrompt = (prompt: string) => {
    setText(prompt);
    window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(prompt.length, prompt.length);
      el.scrollTop = el.scrollHeight;
    }, 0);
  };
  const pickTemplate = (tpl: PromptTemplate) => {
    presetRef.current = { aspect: tpl.aspect, ...(tpl.duration ? { duration: tpl.duration } : {}) };
    prefillPrompt(tpl.prompt[c === videoStudioEn ? "en" : "ru"]);
  };

  const sendRef = useRef<(value?: string) => Promise<void>>(async () => {});
  const appliedInitialRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialTemplate) {
      appliedInitialRef.current = null;
      return;
    }
    if (appliedInitialRef.current === initialTemplate.id) return;
    appliedInitialRef.current = initialTemplate.id;
    const langKey = c === videoStudioEn ? "en" : "ru";
    const prompt = initialTemplate.prompt[langKey];
    presetRef.current = {
      aspect: initialTemplate.aspect,
      ...(initialTemplate.duration ? { duration: initialTemplate.duration } : {}),
      ...(initialTemplate.model ? { model: initialTemplate.model } : {}),
    };
    if (initialTemplate.communityTemplateId) {
      // Ремикс пользовательского шаблона: предзаполняем промпт и параметры, не автоотправляем.
      setRemixSource({
        id: initialTemplate.communityTemplateId,
        title: initialTemplate.title[langKey],
        aspect: initialTemplate.aspect,
        ...(initialTemplate.duration ? { duration: initialTemplate.duration } : {}),
        ...(initialTemplate.model ? { model: initialTemplate.model } : {}),
      });
      prefillPrompt(prompt);
      return;
    }
    if (initialTemplate.inputSlots?.length) {
      // Шаблон требует загрузку фото/кадров: предзаполняем промпт и модель без автоотправки.
      prefillPrompt(prompt);
      return;
    }
    // «Хочу такое же» из «Контент-завода»: сразу отправляем промпт как сообщение пользователя.
    // После загрузки ленты: иначе восстановление истории перезапишет новое сообщение.
    window.setTimeout(() => void sendRef.current(prompt), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplate]);

  useEffect(() => {
    if (!conversationId) {
      // Открытие «Видео с нейросетями» начинает пустой чат: прошлые реплики не поднимаем.
      setEntries([]);
      loadedRef.current = true;
      try {
        window.localStorage.removeItem(STORE_KEY);
      } catch {
        /* приватный режим */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!conversationId) {
      if (loadedConvIdRef.current !== null) {
        sessionGenRef.current += 1;
        convIdRef.current = null;
        loadedConvIdRef.current = null;
        setEntries([]);
        setLoadingThread(false);
      }
      return;
    }
    if (conversationId === loadedConvIdRef.current) return;
    let alive = true;
    sessionGenRef.current += 1;
    convIdRef.current = conversationId;
    setLoadingThread(true);
    setEntries([]);
    void Promise.resolve()
      .then(() => loadVideoStudioConversation({ data: { id: conversationId } }))
      .then((res) => {
        if (!alive) return;
        loadedConvIdRef.current = conversationId;
        loadedRef.current = true;
        setEntries(res?.ok ? res.entries : []);
      })
      .catch(() => {
        if (!alive) return;
        loadedConvIdRef.current = conversationId;
        loadedRef.current = true;
        setEntries([]);
      })
      .finally(() => {
        if (alive) setLoadingThread(false);
      });
    return () => {
      alive = false;
    };
  }, [conversationId]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const waiting = entries.some(
    (e) =>
      e.state === "sent" &&
      e.itemId &&
      (!byId.get(e.itemId) || ["processing", "queued"].includes(byId.get(e.itemId)!.status)),
  );

  useEffect(() => {
    let alive = true;
    const load = () =>
      listGeneratedContent()
        .then((r) => alive && r.ok && setItems(r.items))
        .catch(() => undefined);
    void load();
    if (!waiting)
      return () => {
        alive = false;
      };
    const id = window.setInterval(load, 5000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [waiting]);

  // Синхронизируем статус и ссылку готового видео в сохранённый чат, чтобы история открывалась сразу с результатом.
  useEffect(() => {
    if (items.length === 0 || entriesRef.current.length === 0) return;
    let changed = false;
    const next = entriesRef.current.map((e) => {
      if (e.state !== "sent" || !e.itemId) return e;
      const item = byId.get(e.itemId);
      if (!item) return e;
      const nextStatus = item.status as VideoChatGenerationStatus;
      const nextUrl = item.url ?? undefined;
      if (e.status === nextStatus && e.videoUrl === nextUrl) return e;
      changed = true;
      return {
        ...e,
        status: nextStatus,
        ...(nextUrl ? { videoUrl: nextUrl } : {}),
        ...(nextStatus === "failed" && !e.error ? { error: c.failed } : {}),
      };
    });
    if (changed) {
      entriesRef.current = next;
      setEntries(next);
      persistThread(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId]);

  const patch = (id: string, p: Partial<Entry>, persist = false) => {
    const next = entriesRef.current.map((e) => (e.id === id ? { ...e, ...p } : e));
    entriesRef.current = next;
    setEntries(next);
    if (persist) persistThread(next);
  };
  const scrollEnd = () =>
    window.setTimeout(
      () => endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" }),
      60,
    );

  const send = async (value?: string) => {
    const user = (value ?? text).trim();
    if (!user) return;
    setText("");
    const preset = presetRef.current;
    presetRef.current = null;
    const activeRemixId = remixSource?.id;
    if (activeRemixId) setRemixSource(null);
    const settings = preset
      ? clampVideoSettings({ ...defaultVideoSettings(user), ...preset })
      : defaultVideoSettings(user);
    const id = crypto.randomUUID();
    const gen = sessionGenRef.current;
    const appended: Entry[] = [
      ...entriesRef.current,
      {
        id,
        user,
        reply: "",
        prompt: user,
        settings,
        refs: {},
        state: "thinking",
        ...(activeRemixId ? { sourceTemplateId: activeRemixId } : {}),
      },
    ];
    entriesRef.current = appended;
    setEntries(appended);
    persistThread(appended);
    scrollEnd();
    const res = await expandVideoPrompt({
      data: { prompt: user, duration: settings.duration, aspect: settings.aspect },
    }).catch(() => null);
    if (sessionGenRef.current !== gen) return;
    const prompt = res?.prompt || user;
    patch(id, { state: "draft", prompt, reply: "" }, true);
    scrollEnd();
    const ready = entriesRef.current.find((entry) => entry.id === id);
    if (ready) await create({ ...ready, prompt, state: "draft" });
  };

  sendRef.current = send;

  const create = async (e: Entry) => {
    if (e.memoryScope && e.memoryScope !== activeMemoryScope) return;
    const gen = sessionGenRef.current;
    patch(e.id, { state: "creating", error: undefined });
    scrollEnd();
    const params: Record<string, string | number | boolean> = {
      duration: e.settings.duration,
      quality: e.settings.quality,
      sound: e.settings.sound,
    };
    for (const [slot, v] of Object.entries(e.refs)) if (v) params["ref_" + slot] = v.ref;
    try {
      const res = await createGeneration({
        data: {
          model: e.settings.model,
          prompt: e.prompt.trim(),
          aspect: e.settings.aspect,
          params,
          ...(e.sourceTemplateId ? { sourceTemplateId: e.sourceTemplateId } : {}),
        },
      });
      if (sessionGenRef.current !== gen) return;
      if (!res.ok) {
        const msg =
          res.error === "subscription"
            ? c.needSubscription
            : res.error === "insufficient_credits"
              ? c.insufficientCredits
              : res.error === "already_in_progress"
                ? c.alreadyInProgress
                : res.error === "save" || res.error === "refs"
                ? c.error
                : c.unavailable;
        patch(e.id, { state: "draft", error: msg }, !e.memoryScope);
        toast.error(msg);
        return;
      }
      if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") {
        updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
      }
      setItems((list) => [res.item, ...list.filter((x) => x.id !== res.item.id)]);
      patch(
        e.id,
        {
          state: "sent",
          itemId: res.item.id,
          status: res.item.status as VideoChatGenerationStatus,
          ...(res.item.url ? { videoUrl: res.item.url } : {}),
          error: undefined,
        },
        !e.memoryScope,
      );
    } catch {
      if (sessionGenRef.current !== gen) return;
      patch(e.id, { state: "draft", error: c.error }, !e.memoryScope);
      toast.error(c.error);
    }
  };

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col" data-testid="video-studio">
      <div className="mx-auto flex w-full min-w-0 max-w-[760px] flex-1 flex-col gap-4 pb-4">
        <ReelLinkToPrompt onCreated={onCreated} />
        {loadingThread ? (
          <div
            className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted-foreground"
            data-testid="video-thread-loading"
          >
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {c.loadingChat}
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="py-6 text-center lg:py-10" data-testid="video-studio-empty">
            <Sparkles className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-2 text-[18px] font-bold lg:text-[22px]">{c.emptyTitle}</h2>
            <p className="mx-auto mt-1 max-w-[440px] text-[13px] leading-snug text-muted-foreground">
              {c.emptyLead}
            </p>
            <div className="mt-4 flex flex-col items-center gap-1.5">
              {c.examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => prefillPrompt(ex)}
                  className="max-w-full cursor-pointer rounded-full border border-border px-3 py-1.5 text-[13px] hover:border-foreground/40"
                  data-testid="video-example"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {visibleEntries.map((e) => (
              <div key={e.id} className="flex min-w-0 flex-col gap-2" data-testid="video-entry">
                <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-3.5 py-2 text-[14px]">
                  {e.user}
                </div>
                {e.state === "thinking" ? (
                  <div
                    className="flex items-center gap-2 text-[13px] text-muted-foreground"
                    data-testid="video-thinking"
                  >
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {c.thinking}
                  </div>
                ) : null}
                {e.state === "draft" && e.error ? (
                  <p
                    className="text-[13px] font-semibold text-destructive"
                    data-testid="video-error"
                  >
                    {e.error}
                  </p>
                ) : null}
                <ResultBlock
                  entry={e}
                  item={e.itemId ? byId.get(e.itemId) : undefined}
                  onRetry={() => {
                    const { itemId: _i, status: _s, videoUrl: _v, error: _e, ...rest } = e;
                    void create({ ...rest, state: "draft" });
                  }}
                />
              </div>
            ))}
          </>
        )}
        <div ref={endRef} />
      </div>
      <div
        className="sticky bottom-0 z-30 -mx-1 mt-auto bg-gradient-to-t from-background from-70% to-transparent px-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
        data-testid="video-composer-dock"
      >
        {remixSource ? (
          <div
            data-testid="video-remix-banner"
            className="mx-auto mb-2 flex w-full min-w-0 max-w-[760px] items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2 text-[12.5px] text-foreground shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Repeat2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate font-medium">
                {c === videoStudioEn ? "Remix of template: " : "Ремикс шаблона: "}
                <strong className="font-semibold text-foreground">{remixSource.title}</strong>
              </span>
              <span className="hidden shrink-0 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] text-muted-foreground sm:inline-flex">
                {remixSource.aspect}
                {remixSource.duration ? ` · ${remixSource.duration}s` : ""}
              </span>
            </div>
            <button
              type="button"
              aria-label={c === videoStudioEn ? "Cancel remix" : "Отменить ремикс"}
              onClick={() => {
                setRemixSource(null);
                presetRef.current = null;
              }}
              className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--pill)] text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <form
          className="mx-auto flex w-full min-w-0 max-w-[760px] items-end gap-2 rounded-[26px] border border-border bg-card p-2 shadow-lg"
          onSubmit={(ev) => {
            ev.preventDefault();
            void send();
          }}
          data-testid="video-composer"
        >
          <textarea
            ref={inputRef}
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter" && !ev.shiftKey) {
                ev.preventDefault();
                void send();
              }
            }}
            rows={1}
            placeholder={c.placeholder}
            aria-label={c.placeholder}
            className="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-[14px] outline-none max-lg:text-[16px]"
            data-testid="video-composer-input"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label={c.send}
            title={c.send}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3.5 text-[14px] font-semibold text-background disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="video-send"
          >
            <span>{c.send}</span>
            <ArrowUp className="size-[18px]" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
