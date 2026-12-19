import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, Check, Clock, Coins, Download, Film, ImagePlus, Images, Loader2, Mic, Monitor, Plus, Sparkles, Upload, Volume2, VolumeX, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { contentModel, videoAspects, videoQualities, type ContentSlot } from "@/lib/content-models";
import { uploadChatAttachment, storageRef } from "@/lib/chat-attachments";
import { createGeneration, listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { getMyCredits } from "@/lib/credits.functions";
import type { ChatAccount } from "@/lib/chat-account";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { CONFIRMED_AUTHOR_SOURCE } from "./ProductionAuthorPicker";
import { expandVideoPrompt } from "@/lib/video-studio.functions";
import { loadVideoStudioConversation, saveVideoStudioConversation } from "@/lib/oki-conversations.functions";
import { notifyOkiConversationChanged } from "@/lib/chat-session";
import type { VideoChatEntry, VideoChatGenerationStatus } from "@/lib/video-chat-turns";
import { VIDEO_TEMPLATES, type PromptTemplate } from "@/lib/prompt-templates";
import { PromptTemplates } from "./PromptTemplates";
import { ReelLinkToPrompt } from "./ReelLinkToPrompt";
import {
  clampVideoSettings,
  defaultVideoSettings,
  slotsFor,
  soundSupported,
  videoPrice,
  videoStudioModels,
  videosLeft,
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

function loadEntries(): Entry[] {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const list = raw ? (JSON.parse(raw) as Entry[]) : [];
    return Array.isArray(list) ? list.filter((e) => !e.memoryScope).map((e) => (e.state === "thinking" || e.state === "creating" ? { ...e, state: "draft" as const } : e)) : [];
  } catch {
    return [];
  }
}

function useCopy(): VideoStudioCopy {
  const t = useT();
  return String(t.locale).startsWith("en") ? videoStudioEn : videoStudioRu;
}

function ratio(aspect: string): string {
  const m = /^(\d+):(\d+)$/.exec(aspect);
  return m ? m[1] + " / " + m[2] : "9 / 16";
}

const chip =
  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40 disabled:cursor-default disabled:opacity-70";

function Opt({ active, onClick, title, hint }: { active: boolean; onClick: () => void; title: string; hint?: string | undefined }) {
  return (
    <button type="button" data-close-chip onClick={onClick} className={cn("flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted", active && "bg-muted")}>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold">{title}</span>
        {hint ? <span className="block text-[12px] text-muted-foreground">{hint}</span> : null}
      </span>
      {active ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}

function ChipMenu({ label, icon, aria, testId, children }: { label: string; icon: React.ReactNode; aria: string; testId: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={chip} aria-label={aria + ": " + label} data-testid={testId}>
          {icon}
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-[min(18rem,calc(100vw-2rem))] p-1.5"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-close-chip]")) setOpen(false);
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

const slotIcon = (s: ContentSlot) => (s === "audioRefs" ? Mic : s === "videoRefs" ? Film : ImagePlus);

function SlotTile({
  slot,
  value,
  gallery,
  disabled,
  onChange,
}: {
  slot: ContentSlot;
  value: SlotRef | undefined;
  gallery: GeneratedItem[];
  disabled: boolean;
  onChange: (v: SlotRef | undefined) => void;
}) {
  const c = useCopy();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "gallery">("menu");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const Icon = slotIcon(slot);
  const accept = slot === "audioRefs" ? "audio/mpeg,audio/wav,audio/mp3,audio/x-wav" : slot === "videoRefs" ? "video/mp4,video/quicktime" : "image/jpeg,image/png,image/webp";
  const items = gallery.filter((g) => g.url && g.status === "ready" && (slot === "videoRefs" ? g.kind === "video" : slot === "audioRefs" ? false : g.kind === "image"));
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const { path } = await uploadChatAttachment(file);
      onChange({ name: file.name, ref: storageRef(path) });
      setOpen(false);
    } catch {
      toast.error(c.uploadError);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  if (value)
    return (
      <span className="relative flex h-[72px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-foreground/30 bg-muted px-1.5 text-center text-[11px] font-semibold" data-testid={"video-slot-" + slot}>
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="w-full truncate">{value.name}</span>
        {!disabled && (
          <button type="button" aria-label={c.slotRemove} onClick={() => onChange(undefined)} className="absolute right-1 top-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full bg-background">
            <X className="size-3" aria-hidden="true" />
          </button>
        )}
      </span>
    );
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setView("menu"); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="flex h-[72px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-muted px-0.5 text-center text-[11px] font-semibold text-muted-foreground hover:text-foreground disabled:cursor-default max-[359px]:px-0"
          data-testid={"video-slot-" + slot}
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
          <span className="line-clamp-2 w-full text-center leading-[1.15] [hyphens:none] [overflow-wrap:normal] max-[389px]:text-[10px] max-[359px]:text-[9px]">{c.slots[slot]}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-1.5" onOpenAutoFocus={(e) => e.preventDefault()}>
        <input ref={fileRef} type="file" accept={accept} className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        {view === "menu" ? (
          <>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-semibold hover:bg-muted">
              <Upload className="size-4" aria-hidden="true" /> {c.slotUpload}
            </button>
            {slot !== "audioRefs" && (
              <button type="button" onClick={() => setView("gallery")} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-semibold hover:bg-muted" data-testid="video-slot-gallery">
                <Images className="size-4" aria-hidden="true" /> {c.slotGallery}
              </button>
            )}
          </>
        ) : items.length ? (
          <div className="grid max-h-64 grid-cols-3 gap-1.5 overflow-y-auto">
            {items.slice(0, 30).map((g) => (
              <button
                key={g.id}
                type="button"
                className="relative aspect-square cursor-pointer overflow-hidden rounded-lg bg-muted"
                onClick={() => {
                  onChange({ name: contentModel(g.model).name, ref: g.url! });
                  setOpen(false);
                  setView("menu");
                }}
              >
                {g.kind === "video" ? <video src={g.url!} muted playsInline preload="metadata" className="size-full object-cover" /> : <img src={g.url!} alt="" className="size-full object-cover" />}
              </button>
            ))}
          </div>
        ) : (
          <p className="px-2.5 py-3 text-[13px] text-muted-foreground">{c.slotGalleryEmpty}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Карточка «Генерация видео»: слоты, промпт, строка настроек, цена и «Создать». После запуска - только чтение. */
function VideoCard({
  entry,
  gallery,
  balance,
  onChange,
  onCreate,
}: {
  entry: Entry;
  gallery: GeneratedItem[];
  balance: number | null;
  onChange: (patch: Partial<Entry>) => void;
  onCreate: () => void;
}) {
  const c = useCopy();
  const s = entry.settings;
  const model = contentModel(s.model);
  const locked = entry.state === "creating" || entry.state === "sent";
  const price = videoPrice(s);
  const left = balance === null ? null : videosLeft(balance, price);
  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const setS = (patch: Partial<VideoCardSettings>) => onChange({ settings: clampVideoSettings({ ...s, ...patch }) });
  const slots = slotsFor(s.model);
  const aspectLabel = (a: string) => c.aspects[a]?.[0] ?? a;

  if (locked)
    return (
      <div className="w-full rounded-2xl border border-border bg-card p-3" data-testid="video-card-summary">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.cardTitle}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className={chip}><Film className="size-3.5" aria-hidden="true" />{model.name}</span>
          <span className={chip}><Clock className="size-3.5" aria-hidden="true" />{c.sec(s.duration)}</span>
          <span className={chip}>{s.aspect}</span>
          <span className={chip}><Monitor className="size-3.5" aria-hidden="true" />{s.quality}</span>
          {soundSupported(s.model) && <span className={chip}>{s.sound ? <Volume2 className="size-3.5" aria-hidden="true" /> : <VolumeX className="size-3.5" aria-hidden="true" />}{s.sound ? c.soundOn : c.soundOff}</span>}
        </div>
      </div>
    );

  return (
    <div className="w-full min-w-0 rounded-2xl border border-border bg-card p-3" data-testid="video-card">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.cardTitle}</div>
      <div className="mt-2 grid min-w-0 gap-1.5" style={{ gridTemplateColumns: "repeat(" + slots.length + ", minmax(0, 1fr))" }}>
        {slots.map((slot) => (
          <SlotTile key={slot} slot={slot} value={entry.refs[slot]} gallery={gallery} disabled={false} onChange={(v) => onChange({ refs: { ...entry.refs, [slot]: v } })} />
        ))}
      </div>
      <textarea
        value={entry.prompt}
        onChange={(e) => onChange({ prompt: e.target.value })}
        aria-label={c.promptAria}
        rows={5}
        className="mt-2 block w-full resize-y rounded-xl bg-muted px-3 py-2 text-[14px] leading-snug outline-none focus:ring-1 focus:ring-foreground/30 max-lg:text-[16px]"
        data-testid="video-card-prompt"
      />
      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
        <ChipMenu label={model.name} icon={<Film className="size-3.5" aria-hidden="true" />} aria={c.model} testId="video-chip-model">
          <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.model}</div>
          {videoStudioModels().map((m) => (
            <Opt
              key={m.id}
              active={m.id === s.model}
              title={m.name}
              hint={c.modelDesc[m.id]}
              onClick={() => {
                const allowed = slotsFor(m.id);
                onChange({
                  settings: clampVideoSettings({ ...s, model: m.id }),
                  refs: Object.fromEntries(Object.entries(entry.refs).filter(([k]) => (allowed as readonly string[]).includes(k))),
                });
              }}
            />
          ))}
        </ChipMenu>
        <ChipMenu label={c.sec(s.duration)} icon={<Clock className="size-3.5" aria-hidden="true" />} aria={c.duration} testId="video-chip-duration">
          <div className="px-2.5 py-2">
            <div className="flex items-center justify-between text-[13px] font-semibold">
              <span>{c.duration}</span>
              <span data-testid="video-duration-value">{c.sec(s.duration)}</span>
            </div>
            <input
              type="range"
              min={d.min}
              max={d.max}
              step={1}
              value={s.duration}
              onChange={(e) => setS({ duration: Number(e.target.value) })}
              className="mt-2 w-full accent-foreground"
              aria-label={c.duration}
              data-testid="video-duration-slider"
            />
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
              <span>{c.sec(d.min)}</span>
              <span>{c.sec(d.max)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {[5, 10, 15, 30, 45]
                .filter((sec) => sec >= d.min && sec <= d.max)
                .map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setS({ duration: sec })}
                    className={cn(
                      "cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                      s.duration === sec ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/80",
                    )}
                    data-testid={"video-duration-preset-" + sec}
                  >
                    {c.sec(sec)}
                  </button>
                ))}
            </div>
          </div>
        </ChipMenu>
        <ChipMenu label={s.aspect} icon={null} aria={c.aspect} testId="video-chip-aspect">
          {videoAspects(model).map((a) => (
            <Opt key={a} active={a === s.aspect} title={aspectLabel(a) + " " + a} hint={c.aspects[a]?.[1]} onClick={() => setS({ aspect: a })} />
          ))}
        </ChipMenu>
        <ChipMenu label={s.quality} icon={<Monitor className="size-3.5" aria-hidden="true" />} aria={c.quality} testId="video-chip-quality">
          {videoQualities(model).map((q) => (
            <Opt key={q} active={q === s.quality} title={q} onClick={() => setS({ quality: q })} />
          ))}
        </ChipMenu>
        {soundSupported(s.model) && (
          <button type="button" role="switch" aria-checked={s.sound} aria-label={c.sound} onClick={() => setS({ sound: !s.sound })} className={chip} data-testid="video-chip-sound">
            {s.sound ? <Volume2 className="size-3.5" aria-hidden="true" /> : <VolumeX className="size-3.5" aria-hidden="true" />}
            {s.sound ? c.soundOn : c.soundOff}
          </button>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <span className="inline-flex h-8 items-center gap-1 rounded-full bg-muted px-2.5 text-[12.5px] font-semibold" title={c.priceTip(price, left)} aria-label={c.priceTip(price, left)} data-testid="video-price">
            <Coins className="size-3.5" aria-hidden="true" />
            {price}
          </span>
          <button
            type="button"
            onClick={onCreate}
            disabled={!entry.prompt.trim()}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-peach px-3.5 text-[13px] font-semibold text-peach-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="video-create"
          >
            {c.create}
            <ArrowUp className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      </div>
      <p className="mt-1.5 text-[11.5px] text-muted-foreground" data-testid="video-price-tip">{c.priceTip(price, left)}</p>
    </div>
  );
}

function ResultBlock({ entry, item }: { entry: Entry; item: GeneratedItem | undefined }) {
  const c = useCopy();
  const aspect = entry.settings.aspect;
  const status = item?.status ?? entry.status;
  const url = item?.url ?? entry.videoUrl;
  if (entry.state === "creating" || (entry.state === "sent" && (!status || status === "processing" || status === "queued")))
    return (
      <div className="w-full max-w-[240px]" data-testid="video-pending">
        <div className="w-full animate-pulse rounded-2xl bg-muted" style={{ aspectRatio: ratio(aspect) }} />
        <p className="mt-1.5 text-[12px] leading-snug text-muted-foreground">{c.generating}</p>
      </div>
    );
  if (status === "failed")
    return <p className="text-[13px] font-semibold text-destructive" data-testid="video-failed">{entry.error || c.failed}</p>;
  if (entry.state === "draft" && entry.error)
    return <p className="text-[13px] font-semibold text-destructive" data-testid="video-error">{entry.error}</p>;
  if (!url) return null;
  return (
    <div className="w-full max-w-[300px]" data-testid="video-result">
      <video src={url} controls playsInline preload="metadata" className="w-full rounded-2xl bg-black" style={{ aspectRatio: ratio(aspect) }} />
      <div className="mt-1.5 flex items-center gap-2">
        <a href={url} download className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold">
          <Download className="size-3.5" aria-hidden="true" /> {c.download}
        </a>
        <span className="min-w-0 text-[12px] text-muted-foreground">{c.ready}</span>
      </div>
    </div>
  );
}

/**
 * Редактор «Видео с нейросетями» (1.443): лента как в чате. Запрос -> одна строка ответа и карточка «Генерация видео»
 * (слоты, подробный промпт, модель, длительность, формат, качество, звук, цена) -> «Создать» -> сводка и серая заглушка,
 * потом плеер. Лента хранится в браузере, статус задачи - на сервере, поэтому перезагрузка не теряет видео.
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
  const activeMemoryScope = memoryScope === CONFIRMED_AUTHOR_SOURCE
    ? memoryScope
    : selectedProductionAccount(authorAccounts, memoryScope)?.id ?? "";
  const visibleEntries = entries.filter((entry) => !entry.memoryScope || entry.memoryScope === activeMemoryScope);
  const [balance, setBalance] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const loadedRef = useRef(false);
  const entriesRef = useRef<Entry[]>([]);
  const convIdRef = useRef<string | null>(conversationId);
  const loadedConvIdRef = useRef<string | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const sessionGenRef = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const presetRef = useRef<{ aspect: string; duration?: number } | null>(null);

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
    // «Хочу такое же» из «Контент-завода»: сразу отправляем промпт как сообщение пользователя.
    presetRef.current = { aspect: initialTemplate.aspect, ...(initialTemplate.duration ? { duration: initialTemplate.duration } : {}) };
    const prompt = initialTemplate.prompt[c === videoStudioEn ? "en" : "ru"];
    // После загрузки ленты: иначе восстановление истории перезапишет новое сообщение.
    window.setTimeout(() => void sendRef.current(prompt), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplate]);

  useEffect(() => {
    if (!conversationId) {
      setEntries(loadEntries());
      loadedRef.current = true;
    }
    getMyCredits()
      .then((r) => r.ok && setBalance(r.credits.balance))
      .catch(() => undefined);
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

  useEffect(() => {
    if (!loadedRef.current || convIdRef.current) return;
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(entries.filter((entry) => !entry.memoryScope).slice(-12)));
    } catch {
      /* приватный режим */
    }
  }, [entries]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const waiting = entries.some((e) => e.state === "sent" && e.itemId && (!byId.get(e.itemId) || ["processing", "queued"].includes(byId.get(e.itemId)!.status)));

  useEffect(() => {
    let alive = true;
    const load = () =>
      listGeneratedContent()
        .then((r) => alive && r.ok && setItems(r.items))
        .catch(() => undefined);
    void load();
    if (!waiting) return () => { alive = false; };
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
  const scrollEnd = () => window.setTimeout(() => endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" }), 60);

  const startNewChat = () => {
    sessionGenRef.current += 1;
    convIdRef.current = null;
    loadedConvIdRef.current = null;
    entriesRef.current = [];
    setEntries([]);
    setText("");
    setLoadingThread(false);
    try {
      window.localStorage.removeItem(STORE_KEY);
    } catch {
      /* приватный режим */
    }
    onConversationIdChange?.(null);
  };

  const send = async (value?: string) => {
    const user = (value ?? text).trim();
    if (!user) return;
    setText("");
    const preset = presetRef.current;
    presetRef.current = null;
    const settings = preset ? clampVideoSettings({ ...defaultVideoSettings(user), ...preset }) : defaultVideoSettings(user);
    const id = crypto.randomUUID();
    const gen = sessionGenRef.current;
    const appended: Entry[] = [...entriesRef.current, { id, user, reply: "", prompt: user, settings, refs: {}, state: "thinking" }];
    entriesRef.current = appended;
    setEntries(appended);
    persistThread(appended);
    scrollEnd();
    const res = await expandVideoPrompt({ data: { prompt: user, duration: settings.duration, aspect: settings.aspect } }).catch(() => null);
    if (sessionGenRef.current !== gen) return;
    patch(
      id,
      {
        state: "draft",
        prompt: res?.prompt || user,
        reply: res?.reply || c.restate(settings.duration, settings.aspect),
      },
      true,
    );
    scrollEnd();
  };

  sendRef.current = send;

  const create = async (e: Entry) => {
    if (e.memoryScope && e.memoryScope !== activeMemoryScope) return;
    const gen = sessionGenRef.current;
    patch(e.id, { state: "creating", error: undefined });
    scrollEnd();
    const params: Record<string, string | number | boolean> = { duration: e.settings.duration, quality: e.settings.quality, sound: e.settings.sound };
    for (const [slot, v] of Object.entries(e.refs)) if (v) params["ref_" + slot] = v.ref;
    try {
      const res = await createGeneration({ data: { model: e.settings.model, prompt: e.prompt.trim(), aspect: e.settings.aspect, params } });
      if (sessionGenRef.current !== gen) return;
      if (!res.ok) {
        const msg =
          res.error === "subscription" ? c.needSubscription : res.error === "limit" ? c.dailyLimit : res.error === "save" || res.error === "refs" ? c.error : c.unavailable;
        patch(e.id, { state: "draft", error: msg }, !e.memoryScope);
        toast.error(msg);
        return;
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

  const gallery = items.filter((i) => !i.hidden);

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col" data-testid="video-studio">
      <div className="mx-auto flex w-full min-w-0 max-w-[760px] flex-1 flex-col gap-4 pb-4">
        <ReelLinkToPrompt onCreated={onCreated} />
        {loadingThread ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted-foreground" data-testid="video-thread-loading">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {c.loadingChat}
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="py-6 text-center lg:py-10" data-testid="video-studio-empty">
            <Sparkles className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-2 text-[18px] font-bold lg:text-[22px]">{c.emptyTitle}</h2>
            <p className="mx-auto mt-1 max-w-[440px] text-[13px] leading-snug text-muted-foreground">{c.emptyLead}</p>
            <div className="mt-4 flex flex-col items-center gap-1.5">
              {c.examples.map((ex) => (
                <button key={ex} type="button" onClick={() => prefillPrompt(ex)} className="max-w-full cursor-pointer rounded-full border border-border px-3 py-1.5 text-[13px] hover:border-foreground/40" data-testid="video-example">
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={startNewChat}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40"
                data-testid="video-new-chat"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                {c.newChat}
              </button>
            </div>
            {visibleEntries.map((e) => (
              <div key={e.id} className="flex min-w-0 flex-col gap-2" data-testid="video-entry">
                <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-3.5 py-2 text-[14px]">{e.user}</div>
                {e.state === "thinking" ? (
                  <div className="flex items-center gap-2 text-[13px] text-muted-foreground" data-testid="video-thinking">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {c.thinking}
                  </div>
                ) : (
                  <>
                    <p className="text-[14px] leading-snug">{e.reply}</p>
                    <VideoCard entry={e} gallery={gallery} balance={balance} onChange={(p) => patch(e.id, p)} onCreate={() => void create(e)} />
                    <ResultBlock entry={e} item={e.itemId ? byId.get(e.itemId) : undefined} />
                  </>
                )}
              </div>
            ))}
          </>
        )}
        <div className="mb-2">
          <PromptTemplates
            key={visibleEntries.length === 0 ? "empty" : "busy"}
            templates={VIDEO_TEMPLATES}
            lang={c === videoStudioEn ? "en" : "ru"}
            defaultOpen={visibleEntries.length === 0}
            onPick={pickTemplate}
            sec={c.sec}
            testId="video-templates"
          />
        </div>
        <div ref={endRef} />
      </div>
      <div className="sticky bottom-0 z-30 -mx-1 mt-auto bg-gradient-to-t from-background from-70% to-transparent px-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3" data-testid="video-composer-dock">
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
        <button type="submit" disabled={!text.trim()} aria-label={c.send} title={c.send} className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3.5 text-[14px] font-semibold text-background disabled:cursor-not-allowed disabled:opacity-40" data-testid="video-send">
          <span>{c.send}</span>
          <ArrowUp className="size-[18px]" aria-hidden="true" />
        </button>
      </form>
      </div>
    </div>
  );
}
