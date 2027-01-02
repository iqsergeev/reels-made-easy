import { useTypewriterOnce } from "@/hooks/use-typewriter-once";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PushNotifyHint, signalVideoGenerationStarted } from "./PushNotifyHint";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Settings2,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Mic,
  Plus,
  Search,
  Sparkles,
  Upload,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { resolveBrowserStorageUrl, resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";
import { useCollapsibleBar } from "@/lib/use-collapsible-bar";
import { useT } from "@/lib/cabinet-i18n";
import {
  COUNT_OPTIONS,
  IMAGE_ASPECTS,
  IMAGE_QUALITIES,
  VIDEO_ASPECTS,
  videoAspects,
  videoQualities,
  adaptSettings,
  CONTENT_MODELS,
  contentModel,
  defaultSettings,
  billedVideoRefs,
  estimateCost,
  filterModels,
  hasFrameRefConflict,
  isMultiSlot,
  maxSlotItems,
  DEFAULT_MODEL_ID,
  type ContentModel,
  type ContentModelGroup,
  type ContentSlot,
  type GenerationSettings,
} from "@/lib/content-models";
import { uploadChatAttachment, storageRef, resolveAttachmentUrl } from "@/lib/chat-attachments";
import { isAudioAttachmentFile } from "@/lib/audio-refs";
import { uploadAudioAttachment } from "@/lib/audio-upload-client";
import { createGeneration, type AudioRefItem, type GeneratedItem } from "@/lib/content.functions";
import { listImageReferences, type ImageRefItem } from "@/lib/image-refs.functions";
import { parseDoc, type CarouselDoc } from "@/lib/carousel";
import { SlideCanvas } from "./CarouselParts";

import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { requestOpenPlan } from "@/lib/plan-limit";
import { writeContentPrompt } from "@/lib/content-prompt.functions";
import { planAvatarReference, type UserAvatar } from "@/lib/user-avatars";

/** Элемент галереи референсов: refUri - стабильный адрес, который уходит в слот (если отличается от url миниатюры). */
type GalleryPickItem = GeneratedItem & {
  refUri?: string;
  carouselDoc?: CarouselDoc;
  slideIndex?: number;
};

function galleryRefOf(it: GalleryPickItem): string | null {
  return it.refUri ?? it.url;
}

const BANNER_KEY = "xreels:content-oki-banner-hidden";

/**
 * Телефон и планшет (уже lg): клавиатура должна подниматься только по тапу в поле ввода.
 * Radix при открытии Popover/Dialog/Sheet ставит фокус на первый элемент внутри (поле «Поиск моделей»),
 * а при закрытии возвращает фокус на кнопку-триггер или на то, что было в фокусе раньше (поле промпта).
 * На сенсорном экране и то и другое может поднять клавиатуру, поэтому на мобиле гасим оба автофокуса.
 */
const MOBILE_FOCUS_QUERY = "(max-width: 1023px), (pointer: coarse)";

function isMobileFocus(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(MOBILE_FOCUS_QUERY).matches
  );
}

function noMobileAutoFocus(e: Event) {
  if (isMobileFocus()) e.preventDefault();
}

/** Тап по модели, чипу или слоту не должен оставлять фокус в поле промпта: иначе клавиатура остаётся открытой. */
function blurPromptOnMobile() {
  if (!isMobileFocus()) return;
  const ae = document.activeElement;
  if (ae instanceof HTMLElement && ae.matches("textarea, input:not([type=file])")) ae.blur();
}

/** Аватары из панели убраны (1.439): они живут только в «Модулях». */
const ALL_GROUPS: readonly ContentModelGroup[] = ["video", "image"];

function creditWord(n: number): string {
  const last = n % 10;
  const lastTwo = n % 100;
  if (last === 1 && lastTwo !== 11) return "кредит";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "кредита";
  return "кредитов";
}

function useIsMobileLayout(): boolean {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return mobile;
}

type SlotRef = { id: string; name: string; ref: string; previewUrl?: string | undefined; durationSec?: number | undefined };
type RefsMap = Partial<Record<ContentSlot, SlotRef[]>>;
type AtMentionState = { start: number; end: number; query: string };
type AtRefOption =
  | {
      kind: "attached";
      id: string;
      slot: ContentSlot;
      mediaKind: "image" | "video" | "audio";
      title: string;
      subtitle: string;
      token: string;
      previewUrl?: string | undefined;
    }
  | {
      kind: "gallery";
      id: string;
      item: GalleryPickItem;
      mediaKind: "image" | "video";
      title: string;
      subtitle: string;
      token: string;
      previewUrl?: string | undefined;
    }
  | {
      kind: "audioRef";
      id: string;
      item: AudioRefItem;
      mediaKind: "audio";
      title: string;
      subtitle: string;
      token: string;
      previewUrl?: undefined;
    }
  | { kind: "upload"; id: "upload"; title: string };

let refItemSeq = 0;
function makeSlotRef(name: string, ref: string, previewUrl?: string, durationSec?: number): SlotRef {
  refItemSeq += 1;
  return {
    id: `ref-${refItemSeq}`,
    name,
    ref,
    previewUrl: previewUrl ?? (/^https?:\/\//.test(ref) ? ref : undefined),
    ...(durationSec && durationSec > 0 ? { durationSec } : {}),
  };
}

/** Длина видеофайла в секундах (для цены видео-референсов). null - определить не удалось. */
function videoFileDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || typeof URL === "undefined") return resolve(null);
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = window.setTimeout(() => done(null), 8000);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    video.src = url;
  });
}

/** Длина видео по ссылке (референс из галереи или «Моего контента»). */
function videoUrlDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") return resolve(null);
    const video = document.createElement("video");
    const done = (v: number | null) => {
      video.removeAttribute("src");
      resolve(v);
    };
    const timer = window.setTimeout(() => done(null), 10000);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    video.src = url;
  });
}

/** Длина аудиофайла в секундах (для цены аватара). null - определить не удалось. */
function audioFileDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof Audio === "undefined" || typeof URL === "undefined") return resolve(null);
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = window.setTimeout(() => done(null), 5000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    audio.src = url;
  });
}



function reorderList<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length)
    return [...list];
  const next = [...list];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

function detectAtMention(value: string, caret: number): AtMentionState | null {
  const safeCaret = Math.max(0, Math.min(caret, value.length));
  const before = value.slice(0, safeCaret);
  const match = before.match(/(?:^|[\s\n])@([^\s@]*)$/);
  if (!match) return null;
  const query = match[1] ?? "";
  const start = safeCaret - query.length - 1;
  return { start, end: safeCaret, query };
}

function slotMediaKind(slot: ContentSlot): "image" | "video" | "audio" {
  if (slot === "videoRefs") return "video";
  if (slot === "audioRefs" || slot === "speech") return "audio";
  return "image";
}

function tokenPrefix(kind: "image" | "video" | "audio"): string {
  return kind === "video" ? "@Video" : kind === "audio" ? "@Audio" : "@Image";
}

function tokenForItem(
  slots: readonly ContentSlot[],
  refs: RefsMap,
  targetSlot: ContentSlot,
  targetIndex: number,
): string {
  const kind = slotMediaKind(targetSlot);
  let idx = 0;
  for (const s of slots) {
    if (slotMediaKind(s) !== kind) continue;
    const list = refs[s] ?? [];
    if (s === targetSlot) {
      return `${tokenPrefix(kind)}${idx + targetIndex + 1}`;
    }
    idx += list.length;
  }
  return `${tokenPrefix(kind)}${Math.max(1, idx + 1)}`;
}

function candidateSlotsForKind(
  model: ContentModel,
  kind: "image" | "video" | "audio",
): ContentSlot[] {
  if (kind === "video") return model.slots.includes("videoRefs") ? ["videoRefs"] : [];
  if (kind === "audio")
    return (["audioRefs", "speech"] as ContentSlot[]).filter((s) => model.slots.includes(s));
  if (model.group === "image") return model.slots.includes("refs") ? ["refs"] : [];
  if (model.group === "avatar") return model.slots.includes("speaker") ? ["speaker"] : [];
  const order: ContentSlot[] = model.framesExclusiveWithRefs
    ? ["imageRefs", "firstFrame", "lastFrame"]
    : ["firstFrame", "imageRefs", "lastFrame"];
  return order.filter((s) => model.slots.includes(s));
}

function freeSlotForKind(
  model: ContentModel,
  refs: RefsMap,
  kind: "image" | "video" | "audio",
): ContentSlot | null {
  const candidates = candidateSlotsForKind(model, kind);
  return candidates.find((s) => (refs[s]?.length ?? 0) < maxSlotItems(model, s)) ?? null;
}

function createPreviewUrl(file: File): string | undefined {
  if (!file.type.startsWith("image/")) return undefined;
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return undefined;
  try {
    return URL.createObjectURL(file);
  } catch {
    return undefined;
  }
}
export type IncomingContentPrompt = {
  seq: number;
  item: Pick<GeneratedItem, "model" | "prompt" | "aspect" | "params">;
  /** Ремикс шаблона сообщества: id и название исходного шаблона. */
  remix?: { id: string; title: string } | undefined;
  /** Выбранный видеошаблон из каталога: подсказка по слотам загрузки. */
  template?:
    | {
        id: string;
        title: string;
        inputSlots?: readonly ContentSlot[] | undefined;
        inputHint?: string | undefined;
      }
    | undefined;
};
export type IncomingContentRef = {
  seq: number;
  kind: "image" | "video";
  name: string;
  ref: string;
};
/** Паспорт из «Моих аватаров»: файлы и описание подставляются в форму генерации. */
export type IncomingAvatarRef = {
  seq: number;
  avatar: UserAvatar;
  target: "image" | "video";
};
const AVATAR_QUALITIES = ["720p", "1080p"] as const;
const PICK_ASPECTS = ["all", "9:16", "16:9", "1:1", "4:5"] as const;

const chipClass =
  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-foreground/40";

function Option({
  active,
  onClick,
  title,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  hint?: string | undefined;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted",
        active && "bg-muted",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{title}</span>
        {hint ? <span className="block text-[12px] text-muted-foreground">{hint}</span> : null}
      </span>
      {active ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}

function Chip({
  label,
  aria,
  children,
}: {
  label: string;
  aria: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={chipClass} aria-label={`${aria}: ${label}`}>
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-64 p-1.5"
        onOpenAutoFocus={noMobileAutoFocus}
        onCloseAutoFocus={noMobileAutoFocus}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-close-chip]")) setOpen(false);
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function ContentGenerationPanel({
  onCreated,
  onOpenChat,
  galleryImages,
  galleryItems,
  audioRefs,
  groups = ALL_GROUPS,
  showBannerLink = true,
  incomingRef,
  incomingPrompt,
  hidden = false,
  onHide,
  incomingAvatar,
  inlineChat = false,
  onOpenSubscription,
}: {
  /** Редактор прямо в ленте чата OKI: не липнет к низу и сразу развёрнут. */
  inlineChat?: boolean;
  onOpenSubscription?: (() => void) | undefined;
  /** Скрыть панель, сохранив её состояние (вкладка «Шаблоны»). */
  hidden?: boolean;
  /** Если передан, показывает кнопку скрытия панели. */
  onHide?: (() => void) | undefined;
  /** Какие группы моделей доступны (1.439): редактор «Картинки» - только image, «Видео с нейросетями» - только video. */
  groups?: readonly ContentModelGroup[];
  onCreated: (item: GeneratedItem) => void;
  onOpenChat: () => void;
  /** Готовые картинки из «Моего контента» для выбора референса. */
  galleryImages: GeneratedItem[];
  /** Полный список элементов «Моего контента» (картинки, карусели, видео) для галереи референсов. */
  galleryItems?: GeneratedItem[];
  /** Сохранённые аудио-референсы пользователя (например, голос из Telegram). */
  audioRefs?: AudioRefItem[];
  /** Показывать ли ссылку перехода в чат OKI в верхней подсказке (false в «Моём контенте», чтобы не уводить в чаты). */
  showBannerLink?: boolean;
  /** Внешний референс, отправленный с карточки «Моего контента» («Использовать как референс»). */
  incomingRef?: IncomingContentRef | null;
  /** «Использовать промпт» из окна просмотра: промпт, модель, параметры и референсы прошлой генерации. */
  incomingPrompt?: IncomingContentPrompt | null;
  incomingAvatar?: IncomingAvatarRef | null;
}) {
  const t = useT();
  const c = t.myContent;
  const [modelId, setModelId] = useState(() => {
    if (groups.includes(contentModel(DEFAULT_MODEL_ID).group)) return DEFAULT_MODEL_ID;
    if (groups.includes("image")) return "nano-banana-pro";
    if (groups.includes("video")) return "muse-video-2";
    return CONTENT_MODELS.find((m) => groups.includes(m.group))?.id ?? DEFAULT_MODEL_ID;
  });
  const model = contentModel(modelId);
  const [settings, setSettings] = useState<GenerationSettings>(() => defaultSettings(model));
  const [prompt, setPrompt] = useState("");
  const [launching, setLaunching] = useState(false);
  const [needFullAccess, setNeedFullAccess] = useState(false);
  const launchTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (launchTimerRef.current !== null) window.clearTimeout(launchTimerRef.current);
    },
    [],
  );
  const [refs, setRefs] = useState<RefsMap>({});
  const [dragRef, setDragRef] = useState<{ slot: ContentSlot; index: number } | null>(null);
  const [dragOverRef, setDragOverRef] = useState<{ slot: ContentSlot; index: number } | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const fileDragDepthRef = useRef(0);
  const objectUrlsRef = useRef<string[]>([]);
  useEffect(
    () => () => {
      if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
      }
      objectUrlsRef.current = [];
    },
    [],
  );
  const [slotOpen, setSlotOpen] = useState<ContentSlot | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickFilter, setPickFilter] = useState<"all" | "images" | "videos" | "carousels">("all");
  const [pickAspect, setPickAspect] = useState<(typeof PICK_ASPECTS)[number]>("all");
  const [uploading, setUploading] = useState(false);
  const [okiBusy, setOkiBusy] = useState(false);
  const askOki = async () => {
    if (okiBusy) return;
    setOkiBusy(true);
    try {
      const res = await writeContentPrompt({
        data: { model: model.id, draft: prompt, aspect: settings.aspect },
      });
      if (res.ok) setPrompt(res.prompt);
      else toast.error(res.error === "subscription" ? c.needSubscription : c.okiPromptError);
    } catch {
      toast.error(c.okiPromptError);
    } finally {
      setOkiBusy(false);
    }
  };
  const [bannerHidden, setBannerHidden] = useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(BANNER_KEY) === "1";
    } catch {
      return false;
    }
  });
  const mobile = useIsMobileLayout();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [modelTab, setModelTab] = useState<ContentModelGroup>(model.group);
  const fileRef = useRef<HTMLInputElement>(null);
  const atFileRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const atMenuRef = useRef<HTMLDivElement>(null);
  const [atMention, setAtMention] = useState<AtMentionState | null>(null);
  const [atIndex, setAtIndex] = useState(0);
  const pendingAtRangeRef = useRef<{ start: number; end: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Телефон: верхняя часть (подсказка про OKI и плитки референсов) сворачивается, остаётся полоска с промптом и строкой модели.
  const { collapsed, toggle: toggleCollapsed } = useCollapsibleBar(rootRef, mobile && !inlineChat, true);
  const refCount = Object.values(refs).reduce((sum, list) => sum + (list?.length ?? 0), 0);

  const speechSeconds = model.group === "avatar" ? refs.speech?.[0]?.durationSec : undefined;
  // Видео-референсы без известной длины (из галереи, повтор генерации): измеряем по ссылке.
  const [refDurations, setRefDurations] = useState<Record<string, number>>({});
  const videoRefKey = (refs.videoRefs ?? []).map((v) => v.ref + "|" + (v.previewUrl ?? "")).join(",");
  useEffect(() => {
    if (model.group !== "video") return;
    let cancelled = false;
    for (const v of refs.videoRefs ?? []) {
      if (v.durationSec || refDurations[v.ref] !== undefined) continue;
      void (async () => {
        let url = v.previewUrl ?? (/^https?:\/\//.test(v.ref) ? v.ref : undefined);
        if (!url) url = (await resolveAttachmentUrl(v.ref).catch(() => null)) ?? undefined;
        const d = url ? await videoUrlDuration(url) : null;
        if (!cancelled) setRefDurations((m) => (m[v.ref] !== undefined ? m : { ...m, [v.ref]: d ?? 0 }));
      })();
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoRefKey, model.group]);
  const inputVideoSeconds = billedVideoRefs(model, refs).reduce(
    (sum, v) => {
      const known = v.durationSec ?? refDurations[v.ref];
      // Длина ещё не измерена или не определилась - показываем как сервер: по максимуму модели.
      const measured = v.durationSec ?? refDurations[v.ref];
      return sum + (measured && measured > 0 ? measured : (model.duration?.max ?? 15));
    },
    0,
  );
  const cost = estimateCost(model, {
    ...settings,
    ...(speechSeconds ? { speechSeconds } : {}),
    ...(inputVideoSeconds > 0 ? { inputVideoSeconds } : {}),
  });
  const models = useMemo(
    () =>
      filterModels(modelQuery, modelTab, (id) => c.modelDesc[id] ?? "", groups).filter(
        (m) => !m.later,
      ),
    [modelQuery, modelTab, c.modelDesc, groups],
  );
  const placeholder =
    model.group === "image"
      ? c.placeholderImage
      : model.group === "video"
        ? c.placeholderVideo
        : c.placeholderAvatar;
  const [promptFocused, setPromptFocused] = useState(false);
  const typedPlaceholder = useTypewriterOnce(placeholder, promptFocused || prompt.length > 0);
  const promptLen = prompt.trim().length;
  const promptMax = model.promptMaxChars;
  const promptTooLong = promptLen > promptMax;
  const avatarMissingRefs =
    model.group === "avatar" && (!refs.speaker?.length || !refs.speech?.length);
  const canGenerate = promptLen > 0 && !promptTooLong && !model.later && !avatarMissingRefs;
  const isBuiltInSound = Boolean(model.builtInSound);
  const frameRefConflict = hasFrameRefConflict(model, refs);

  const addRefsToSlot = (
    slot: ContentSlot,
    entries: SlotRef[],
    targetModel: ContentModel = model,
  ) => {
    if (!entries.length) return;
    const max = maxSlotItems(targetModel, slot);
    setRefs((r) => {
      if (!isMultiSlot(targetModel, slot)) return { ...r, [slot]: [entries[0]!] };
      const cur = r[slot] ?? [];
      const seen = new Set(cur.map((x) => x.ref));
      const merged = [...cur];
      for (const entry of entries) {
        if (merged.length >= max) break;
        if (seen.has(entry.ref)) continue;
        seen.add(entry.ref);
        merged.push(entry);
      }
      return { ...r, [slot]: merged };
    });
  };

  const removeRefAt = (slot: ContentSlot, index: number) => {
    setRefs((r) => {
      const cur = r[slot];
      if (!cur?.length) return r;
      const next = cur.filter((_, i) => i !== index);
      return { ...r, [slot]: next.length ? next : undefined };
    });
  };

  const moveRef = (slot: ContentSlot, from: number, to: number) => {
    setRefs((r) => {
      const cur = r[slot];
      if (!cur || cur.length < 2) return r;
      if (from === to || from < 0 || to < 0 || from >= cur.length || to >= cur.length) return r;
      return { ...r, [slot]: reorderList(cur, from, to) };
    });
  };

  const lastIncomingSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!incomingRef || incomingRef.seq === lastIncomingSeq.current) return;
    lastIncomingSeq.current = incomingRef.seq;
    const entry = makeSlotRef(incomingRef.name, incomingRef.ref);
    if (incomingRef.kind === "video") {
      if (model.slots.includes("videoRefs")) {
        setRefs((r) => ({ ...r, videoRefs: [entry] }));
      } else if (groups.includes("video")) {
        const target =
          CONTENT_MODELS.find(
            (m) =>
              m.group === "video" &&
              !m.later &&
              m.slots.includes("videoRefs") &&
              m.id === "seedance-2-fast",
          ) ??
          CONTENT_MODELS.find(
            (m) => m.group === "video" && !m.later && m.slots.includes("videoRefs"),
          );
        if (target) {
          setModelId(target.id);
          setModelTab("video");
          setSettings((s) =>
            model.group === target.group ? adaptSettings(s, target) : defaultSettings(target),
          );
          setRefs((r) => ({
            ...Object.fromEntries(
              Object.entries(r)
                .filter(([k]) => target.slots.includes(k as ContentSlot))
                .map(([k, v]) => [k, v?.slice(0, maxSlotItems(target, k as ContentSlot))]),
            ),
            videoRefs: [entry],
          }));
        }
      }
    } else {
      const slot: ContentSlot | null =
        model.group === "image"
          ? "refs"
          : model.group === "avatar"
            ? "speaker"
            : !refs.firstFrame?.length && model.slots.includes("firstFrame")
              ? "firstFrame"
              : model.slots.includes("imageRefs")
                ? "imageRefs"
                : model.slots.includes("firstFrame")
                  ? "firstFrame"
                  : null;
      if (slot) addRefsToSlot(slot, [entry]);
    }
    if (mobile && collapsed) toggleCollapsed();
  }, [incomingRef, model, groups, refs.firstFrame, mobile, collapsed, toggleCollapsed]);

  const lastPromptSeq = useRef<number | null>(null);
  const [remix, setRemix] = useState<{ id: string; title: string } | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<NonNullable<IncomingContentPrompt["template"]> | null>(null);
  useEffect(() => {
    if (!incomingPrompt || incomingPrompt.seq === lastPromptSeq.current) return;
    lastPromptSeq.current = incomingPrompt.seq;
    const it = incomingPrompt.item;
    setRemix(incomingPrompt.remix ?? null);
    setActiveTemplate(incomingPrompt.template ?? null);
    const known = CONTENT_MODELS.some((m) => m.id === it.model);
    const target = known ? contentModel(it.model) : model;
    const usable = known && !target.later && groups.includes(target.group);
    const next = usable ? target : model;
    const p = it.params ?? {};
    if (usable) {
      setModelId(next.id);
      setModelTab(next.group);
      const base = defaultSettings(next);
      const patch: Partial<GenerationSettings> = {};
      if (it.aspect) patch.aspect = it.aspect;
      if (next.group === "image") {
        if (typeof p["size"] === "string") patch.size = p["size"];
        if (typeof p["count"] === "number") patch.count = p["count"];
        if (typeof p["quality"] === "string")
          patch.quality = p["quality"] as GenerationSettings["quality"];
      } else {
        if (typeof p["duration"] === "number") patch.duration = p["duration"];
        if (typeof p["quality"] === "string") patch.videoQuality = p["quality"];
        if (typeof p["sound"] === "boolean") patch.sound = p["sound"];
      }
      setSettings(adaptSettings({ ...base, ...patch }, next));
      const nextRefs: RefsMap = {};
      for (const [k, v] of Object.entries(p)) {
        if (!k.startsWith("ref_")) continue;
        const slot = k.slice(4) as ContentSlot;
        if (!next.slots.includes(slot)) continue;
        const list = (Array.isArray(v) ? v : [v]).filter(
          (x): x is string => typeof x === "string" && x.length > 0,
        );
        if (!list.length) continue;
        nextRefs[slot] = list
          .slice(0, maxSlotItems(next, slot))
          .map((ref, i) => makeSlotRef(String(i + 1), ref));
      }
      setRefs(nextRefs);
    }
    setPrompt(it.prompt ?? "");
    if (mobile && collapsed) toggleCollapsed();
    window.setTimeout(() => {
      rootRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
      const el = promptRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        const len = el.value.length;
        el.setSelectionRange?.(len, len);
      }
    }, 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingPrompt]);

  const lastAvatarSeq = useRef<number | null>(null);
  const lastAvatarPrompt = useRef<string>("");
  useEffect(() => {
    if (!incomingAvatar || incomingAvatar.seq === lastAvatarSeq.current) return;
    lastAvatarSeq.current = incomingAvatar.seq;
    if (!groups.includes(incomingAvatar.target)) return;
    const lang = String(t.locale).startsWith("en") ? "en" : "ru";
    const plan = planAvatarReference(incomingAvatar.avatar, incomingAvatar.target, model, lang);
    setRemix(null);
    setActiveTemplate(null);
    setModelId(plan.model.id);
    setModelTab(plan.model.group);
    setSettings((s) => (model.group === plan.model.group ? adaptSettings(s, plan.model) : defaultSettings(plan.model)));
    const nextRefs: RefsMap = {};
    for (const [slot, list] of Object.entries(plan.refs)) {
      nextRefs[slot as ContentSlot] = (list ?? []).map((r) =>
        makeSlotRef(r.name, r.ref, r.url ? resolveBrowserStorageUrl(r.url) : undefined),
      );
    }
    setRefs(nextRefs);
    const prev = lastAvatarPrompt.current;
    lastAvatarPrompt.current = plan.prompt;
    setPrompt((cur) => {
      const rest = (prev && cur.startsWith(prev) ? cur.slice(prev.length) : cur).trim();
      return rest ? plan.prompt + "\n\n" + rest : plan.prompt;
    });
    if (mobile && collapsed) toggleCollapsed();
    window.setTimeout(() => {
      rootRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
    }, 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingAvatar]);

  const pickModel = (id: string) => {
    const next = contentModel(id);
    setModelId(next.id);
    setSettings((s) =>
      model.group === next.group ? adaptSettings(s, next) : defaultSettings(next),
    );
    setRefs((r) =>
      Object.fromEntries(
        Object.entries(r)
          .filter(([k]) => next.slots.includes(k as ContentSlot))
          .map(([k, v]) => [k, v?.slice(0, maxSlotItems(next, k as ContentSlot))]),
      ),
    );
    setModelOpen(false);
    blurPromptOnMobile();
  };

  const set = (patch: Partial<GenerationSettings>) => setSettings((s) => ({ ...s, ...patch }));

  const hideBanner = () => {
    setBannerHidden(true);
    try {
      window.localStorage.setItem(BANNER_KEY, "1");
    } catch {
      /* приватный режим */
    }
  };

  const uploadFilesInOrder = async (
    files: File[],
    targetSlot?: ContentSlot,
  ): Promise<{ uploaded: SlotRef[]; failed: number }> => {
    const results = await Promise.all(
      files.map(async (file) => {
        try {
          const useAudioEndpoint =
            targetSlot === "audioRefs" || targetSlot === "speech" || isAudioAttachmentFile(file);
          const { path } = useAudioEndpoint
            ? await uploadAudioAttachment(file)
            : await uploadChatAttachment(file);
          const previewUrl = useAudioEndpoint ? undefined : createPreviewUrl(file);
          if (previewUrl) objectUrlsRef.current.push(previewUrl);
          const durationSec = useAudioEndpoint
            ? await audioFileDuration(file)
            : file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name)
              ? await videoFileDuration(file)
              : null;
          return makeSlotRef(file.name, storageRef(path), previewUrl, durationSec ?? undefined);
        } catch {
          return null;
        }
      }),
    );
    const uploaded: SlotRef[] = [];
    let failed = 0;
    for (const item of results) {
      if (item) uploaded.push(item);
      else failed += 1;
    }
    return { uploaded, failed };
  };

  const onFiles = async (
    fileList: FileList | File[] | null | undefined,
    explicitSlot?: ContentSlot,
  ) => {
    const files = Array.from(fileList ?? []);
    const slot = explicitSlot ?? slotOpen;
    if (!files.length || !slot) return;
    const multi = isMultiSlot(model, slot);
    const max = maxSlotItems(model, slot);
    const existingCount = refs[slot]?.length ?? 0;
    const available = multi ? Math.max(0, max - existingCount) : 1;
    if (multi && available === 0) {
      toast.error(c.atRefLimitReached);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    const batch = files.slice(0, available);
    const trimmed = multi && files.length > available;
    setUploading(true);
    try {
      const { uploaded, failed } = await uploadFilesInOrder(batch, slot);
      if (uploaded.length) {
        addRefsToSlot(slot, uploaded);
        if (!explicitSlot) setSlotOpen(null);
      }
      if (trimmed && uploaded.length) toast(c.refLimitPartial(max, uploaded.length));
      if (failed > 0) toast.error(c.uploadError);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onDropFilesToPanel = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    const audioFiles = files.filter((f) => isAudioAttachmentFile(f));
    const videoFiles = files.filter(
      (f) => !isAudioAttachmentFile(f) && f.type.startsWith("video/"),
    );
    const imageFiles = files.filter(
      (f) => !isAudioAttachmentFile(f) && (f.type.startsWith("image/") || !f.type),
    );

    if (imageFiles.length) {
      const multiSlot: ContentSlot | null = model.slots.includes("refs")
        ? "refs"
        : model.slots.includes("imageRefs")
          ? "imageRefs"
          : (freeSlotForKind(model, refs, "image") ??
            candidateSlotsForKind(model, "image")[0] ??
            null);
      if (multiSlot) await onFiles(imageFiles, multiSlot);
      else toast.error(c.atRefLimitReached);
    } else if (videoFiles.length) {
      const vSlot =
        freeSlotForKind(model, refs, "video") ?? candidateSlotsForKind(model, "video")[0] ?? null;
      if (vSlot) await onFiles(videoFiles, vSlot);
    } else if (audioFiles.length) {
      const aSlot =
        freeSlotForKind(model, refs, "audio") ?? candidateSlotsForKind(model, "audio")[0] ?? null;
      if (aSlot) await onFiles(audioFiles, aSlot);
    }
  };

  const submit = async () => {
    if (!canGenerate) return;
    const submittedPrompt = prompt.trim();
    const startedAt = Date.now();
    if (launchTimerRef.current !== null) {
      window.clearTimeout(launchTimerRef.current);
      launchTimerRef.current = null;
    }
    setLaunching(true);
    try {
      const params: Record<string, string | number | boolean | string[]> =
        model.group === "image"
          ? {
              size: settings.size,
              count: settings.count,
              ...(model.quality ? { quality: settings.quality } : {}),
            }
          : model.group === "avatar"
            ? { quality: settings.videoQuality }
            : {
                duration: settings.duration,
                quality: settings.videoQuality,
                sound: isBuiltInSound || Boolean(refs.audioRefs?.length) ? true : settings.sound,
              };
      for (const [slot, list] of Object.entries(refs)) {
        if (!list?.length) continue;
        params[`ref_${slot}`] = list.length === 1 ? list[0]!.ref : list.map((item) => item.ref);
      }
      const res = await createGeneration({
        data: {
          model: model.id,
          prompt: submittedPrompt,
          aspect: settings.aspect,
          params,
          ...(remix && model.group === "video" ? { sourceTemplateId: remix.id } : {}),
        },
      });
      if (!res.ok && res.error === "later") {
        setNeedFullAccess(true);
        return;
      }
      if (!res.ok) {
        const msg =
          res.error === "subscription"
              ? c.needSubscription
              : res.error === "insufficient_credits"
                ? c.insufficientCredits
                : res.error === "already_in_progress"
                  ? c.alreadyInProgress
                  : res.error === "prompt_too_long"
                    ? c.promptTooLong((res as { maxChars?: number }).maxChars ?? promptMax)
                    : res.error === "refs"
                      ? c.needAvatarFiles
                      : res.error === "unavailable" ||
                          res.error === "not_configured" ||
                          res.error === "busy"
                        ? c.unavailable
                        : c.error;
        toast.error(msg);
        return;
      }
      if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") {
        updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
      }
      for (const it of [...res.items].reverse()) onCreated(it);
      if (model.group !== "image") signalVideoGenerationStarted();
      setRemix(null);
      setPrompt((cur) => (cur.trim() === submittedPrompt ? "" : cur));
    } catch {
      toast.error(c.error);
    } finally {
      const remain = Math.max(0, 1000 - (Date.now() - startedAt));
      launchTimerRef.current = window.setTimeout(() => {
        setLaunching(false);
        launchTimerRef.current = null;
      }, remain);
    }
  };

  const slotIcon = (s: ContentSlot) =>
    s === "audioRefs" || s === "speech"
      ? Mic
      : s === "videoRefs"
        ? Film
        : s === "speaker"
          ? UserRound
          : ImagePlus;

  const groupIcon = (g: ContentModelGroup) =>
    g === "image" ? ImageIcon : g === "video" ? Film : UserRound;
  const ModelIcon = groupIcon(model.group);

  const isAudioSlot = slotOpen === "audioRefs" || slotOpen === "speech";
  const isVideoSlot = slotOpen === "videoRefs";
  // Ранее загруженные пользователем картинки (референсы и вложения) - тоже часть «твоего контента» для выбора референса.
  const [uploadedImages, setUploadedImages] = useState<ImageRefItem[]>([]);
  useEffect(() => {
    if (typeof listImageReferences !== "function") return;
    let alive = true;
    listImageReferences()
      .then((res) => {
        if (alive && res?.ok) setUploadedImages(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  // Слайды каруселей рисуются на клиенте и не имеют готового файла: рендерим JPEG при выборе и загружаем как вложение.
  const carouselSlideRefs = useRef(new Map<string, Promise<string | null>>());
  const [carouselThumbs, setCarouselThumbs] = useState<Record<string, string>>({});

  const allGallery = useMemo<GalleryPickItem[]>(() => {
    const base = galleryItems ?? galleryImages;
    const out: GalleryPickItem[] = [];
    for (const it of base) {
      if (it.kind === "carousel" && !it.url) {
        const doc = parseDoc(it.params["carousel"]);
        if (!doc || it.status === "failed") continue;
        doc.slides.forEach((_, i) => {
          out.push({
            ...it,
            id: `${it.id}-slide-${i}`,
            url: null,
            carouselDoc: doc,
            slideIndex: i,
          });
        });
        continue;
      }
      out.push(it);
    }
    const known = new Set(out.map((it) => it.url).filter(Boolean));
    for (const up of uploadedImages) {
      if (known.has(up.url)) continue;
      out.push({
        id: `upload-${up.id}`,
        kind: "image",
        model: "upload",
        prompt: up.name,
        params: {},
        status: "ready",
        url: up.url,
        refUri: up.ref,
        live: false,
        aspect: null,
        hidden: false,
        createdAt: up.createdAt,
      });
    }
    return out;
  }, [galleryItems, galleryImages, uploadedImages]);
  const atAcceptImage = candidateSlotsForKind(model, "image").length > 0;
  const atAcceptVideo = candidateSlotsForKind(model, "video").length > 0;
  const atAcceptAudio = candidateSlotsForKind(model, "audio").length > 0;

  const atOptions = useMemo<AtRefOption[]>(() => {
    if (!atMention) return [];
    const q = atMention.query.trim().toLowerCase();
    const out: AtRefOption[] = [];
    const attachedUrls = new Set<string>();

    for (const s of model.slots) {
      const list = refs[s];
      if (!list?.length) continue;
      const subtitle = c.slots[s];
      list.forEach((v, idx) => {
        attachedUrls.add(v.ref);
        const token = tokenForItem(model.slots, refs, s, idx);
        if (
          q &&
          !v.name.toLowerCase().includes(q) &&
          !token.toLowerCase().includes(q) &&
          !subtitle.toLowerCase().includes(q)
        )
          return;
        out.push({
          kind: "attached",
          id: !isMultiSlot(model, s) && idx === 0 ? `attached-${s}` : `attached-${s}-${idx}`,
          slot: s,
          mediaKind: slotMediaKind(s),
          title: v.name,
          subtitle,
          token,
          previewUrl: v.previewUrl ?? (/^https?:\/\//.test(v.ref) ? v.ref : undefined),
        });
      });
    }

    let galleryCount = 0;
    for (const it of allGallery) {
      if (galleryCount >= 12) break;
      if ((!it.url && !it.carouselDoc) || it.status === "failed") continue;
      const isVid = it.kind === "video" || it.kind === "avatar";
      const isImg = it.kind === "image";
      if (!isImg && !isVid) continue;
      if (isImg && !atAcceptImage) continue;
      if (isVid && !atAcceptVideo) continue;
      const itRef = galleryRefOf(it);
      if (!itRef && !it.carouselDoc) continue;
      if ((itRef && attachedUrls.has(itRef)) || (it.url && attachedUrls.has(it.url))) continue;
      const mediaKind: "image" | "video" = isVid ? "video" : "image";
      const title = it.prompt.trim().slice(0, 60) || (isVid ? c.typeVideo : c.typeImage);
      const subtitle = isVid ? c.typeVideo : c.typeImage;
      const nextSlot = freeSlotForKind(model, refs, mediaKind);
      const token = nextSlot
        ? (() => {
            const cur = refs[nextSlot] ?? [];
            const nextList = isMultiSlot(model, nextSlot)
              ? [...cur, makeSlotRef(title, itRef ?? it.url ?? "")]
              : [makeSlotRef(title, itRef ?? it.url ?? "")];
            return tokenForItem(
              model.slots,
              { ...refs, [nextSlot]: nextList },
              nextSlot,
              nextList.length - 1,
            );
          })()
        : `${tokenPrefix(mediaKind)}1`;
      if (
        q &&
        !title.toLowerCase().includes(q) &&
        !subtitle.toLowerCase().includes(q) &&
        !token.toLowerCase().includes(q)
      )
        continue;
      out.push({
        kind: "gallery",
        id: `gallery-${it.id}`,
        item: it,
        mediaKind,
        title,
        subtitle,
        token,
        previewUrl: it.posterUrl || (isImg ? it.url : undefined) || carouselThumbs[it.id],
      });
      galleryCount += 1;
    }

    if (atAcceptAudio && audioRefs?.length) {
      let audioCount = 0;
      for (const ar of audioRefs) {
        if (audioCount >= 12) break;
        if (!ar.ref || attachedUrls.has(ar.ref)) continue;
        const title = ar.name.trim().slice(0, 60) || c.typeAudio;
        const subtitle = c.typeAudio;
        const nextSlot = freeSlotForKind(model, refs, "audio");
        const token = nextSlot
          ? (() => {
              const nextList = [makeSlotRef(title, ar.ref)];
              return tokenForItem(
                model.slots,
                { ...refs, [nextSlot]: nextList },
                nextSlot,
                nextList.length - 1,
              );
            })()
          : `${tokenPrefix("audio")}1`;
        if (
          q &&
          !title.toLowerCase().includes(q) &&
          !subtitle.toLowerCase().includes(q) &&
          !token.toLowerCase().includes(q)
        )
          continue;
        out.push({
          kind: "audioRef",
          id: `audio-${ar.id}`,
          item: ar,
          mediaKind: "audio",
          title,
          subtitle,
          token,
        });
        audioCount += 1;
      }
    }

    out.push({ kind: "upload", id: "upload", title: c.atRefUpload });
    return out;
  }, [
    atMention,
    model,
    refs,
    allGallery,
    carouselThumbs,
    audioRefs,
    atAcceptImage,
    atAcceptVideo,
    atAcceptAudio,
    c.slots,
    c.typeImage,
    c.typeVideo,
    c.typeAudio,
    c.atRefUpload,
  ]);

  useEffect(() => {
    setAtIndex(0);
  }, [atMention?.query, atMention?.start]);

  useEffect(() => {
    if (!atMention) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (atMenuRef.current?.contains(target) || promptRef.current?.contains(target)) return;
      setAtMention(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [atMention]);

  const insertTokenAtRange = (start: number, end: number, token: string) => {
    setPrompt((cur) => {
      const safeStart = Math.max(0, Math.min(start, cur.length));
      const safeEnd = Math.max(safeStart, Math.min(end, cur.length));
      const after = cur.slice(safeEnd);
      const spacer = after.length > 0 && /^\s/.test(after) ? "" : " ";
      const next = cur.slice(0, safeStart) + token + spacer + after;
      const nextCaret = safeStart + token.length + spacer.length;
      window.requestAnimationFrame(() => {
        const el = promptRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      });
      return next;
    });
  };

  /** JPEG слайда карусели -> загрузка как вложение -> storage:// адрес для слота (с кешем на элемент). */
  const carouselSlideRef = (it: GalleryPickItem): Promise<string | null> => {
    const cached = carouselSlideRefs.current.get(it.id);
    if (cached) return cached;
    const job = (async () => {
      if (!it.carouselDoc) return null;
      try {
        const { renderSlideJpeg } = await import("@/lib/carousel-render");
        const bytes = await renderSlideJpeg(it.carouselDoc, it.slideIndex ?? 0);
        const file = new File([bytes as BlobPart], `carousel-${(it.slideIndex ?? 0) + 1}.jpg`, {
          type: "image/jpeg",
        });
        const { path, url } = await uploadChatAttachment(file);
        if (url) setCarouselThumbs((m) => ({ ...m, [it.id]: url }));
        return storageRef(path);
      } catch {
        return null;
      }
    })();
    carouselSlideRefs.current.set(it.id, job);
    void job.then((v) => {
      if (!v) carouselSlideRefs.current.delete(it.id);
    });
    return job;
  };

  const selectAtOption = async (opt: AtRefOption) => {
    if (!atMention) return;
    const { start, end } = atMention;
    if (opt.kind === "upload") {
      pendingAtRangeRef.current = { start, end };
      setAtMention(null);
      atFileRef.current?.click();
      return;
    }
    if (opt.kind === "attached") {
      insertTokenAtRange(start, end, opt.token);
      setAtMention(null);
      return;
    }
    let url: string | null =
      opt.kind === "audioRef"
        ? opt.item.ref
        : opt.kind === "gallery"
          ? galleryRefOf(opt.item)
          : null;
    if (!url && opt.kind === "gallery" && opt.item.carouselDoc) {
      url = await carouselSlideRef(opt.item);
      if (!url) {
        toast.error(c.error);
        setAtMention(null);
        return;
      }
    }
    if (!url) {
      setAtMention(null);
      return;
    }
    for (const s of model.slots) {
      const idx = (refs[s] ?? []).findIndex((x) => x.ref === url);
      if (idx !== -1) {
        const token = tokenForItem(model.slots, refs, s, idx);
        insertTokenAtRange(start, end, token);
        setAtMention(null);
        return;
      }
    }
    const targetSlot = freeSlotForKind(model, refs, opt.mediaKind);
    if (!targetSlot) {
      toast.error(c.atRefLimitReached);
      setAtMention(null);
      return;
    }
    const entry = makeSlotRef(opt.title.slice(0, 24), url, opt.previewUrl ?? url);
    const curList = refs[targetSlot] ?? [];
    const nextList = isMultiSlot(model, targetSlot) ? [...curList, entry] : [entry];
    const nextRefs: RefsMap = { ...refs, [targetSlot]: nextList };
    setRefs(nextRefs);
    const token = tokenForItem(model.slots, nextRefs, targetSlot, nextList.length - 1);
    insertTokenAtRange(start, end, token);
    setAtMention(null);
  };

  const onAtFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    const firstFile = files[0]!;
    const mediaKind: "image" | "video" | "audio" = isAudioAttachmentFile(firstFile)
      ? "audio"
      : firstFile.type.startsWith("video/")
        ? "video"
        : "image";
    const multiImageTarget: ContentSlot | null =
      mediaKind === "image" && files.length > 1
        ? model.slots.includes("refs")
          ? "refs"
          : model.slots.includes("imageRefs")
            ? "imageRefs"
            : null
        : null;
    const targetSlot =
      multiImageTarget ??
      freeSlotForKind(model, refs, mediaKind) ??
      candidateSlotsForKind(model, mediaKind)[0] ??
      model.slots[0];
    if (!targetSlot) {
      toast.error(c.atRefLimitReached);
      if (atFileRef.current) atFileRef.current.value = "";
      return;
    }
    const multi = isMultiSlot(model, targetSlot);
    const max = maxSlotItems(model, targetSlot);
    const existing = refs[targetSlot] ?? [];
    const available = multi ? Math.max(0, max - existing.length) : 1;
    if (multi && available === 0) {
      toast.error(c.atRefLimitReached);
      if (atFileRef.current) atFileRef.current.value = "";
      return;
    }
    const batch = files.slice(0, available);
    const trimmed = multi && files.length > available;
    setUploading(true);
    try {
      const { uploaded, failed } = await uploadFilesInOrder(batch, targetSlot);
      if (uploaded.length) {
        const nextList = multi ? [...existing, ...uploaded].slice(0, max) : [uploaded[0]!];
        const nextRefs: RefsMap = { ...refs, [targetSlot]: nextList };
        setRefs(nextRefs);
        const startIdx = multi ? existing.length : 0;
        const tokens = uploaded.map((_, i) =>
          tokenForItem(model.slots, nextRefs, targetSlot, startIdx + i),
        );
        const range = pendingAtRangeRef.current;
        pendingAtRangeRef.current = null;
        if (range) insertTokenAtRange(range.start, range.end, tokens.join(" "));
        if (trimmed) toast(c.refLimitPartial(max, uploaded.length));
      }
      if (failed > 0) toast.error(c.uploadError);
    } finally {
      setUploading(false);
      if (atFileRef.current) atFileRef.current.value = "";
    }
  };

  const atFileAccept =
    [
      ...(atAcceptImage ? ["image/jpeg", "image/png", "image/webp", "image/heic"] : []),
      ...(atAcceptVideo ? ["video/mp4", "video/quicktime", "video/webm"] : []),
      ...(atAcceptAudio ? ["audio/*"] : []),
    ].join(",") || "image/*";
  const pickList = allGallery
    .filter((it) => {
      if (!it.url && !it.carouselDoc) return false;
      if (isVideoSlot) return it.kind === "video" || it.kind === "avatar";
      if (pickFilter === "images") return it.kind === "image";
      if (pickFilter === "videos") return it.kind === "video" || it.kind === "avatar";
      if (pickFilter === "carousels") return it.kind === "carousel";
      return it.kind === "image" || it.kind === "carousel";
    })
    .filter((it) => pickAspect === "all" || it.aspect === pickAspect);

  return (
    <div
      ref={rootRef}
      // Нижний отступ main - max(2rem, safe-area): липкая граница считается от него, поэтому на телефоне сдвигаем панель
      // на этот отступ вниз (как в «Цехе»): она стоит вплотную к низу экрана, safe-area держит сама панель.
      className={cn(
        inlineChat
          ? "relative mt-2 w-full min-w-0 max-w-full"
          : "pointer-events-none sticky bottom-0 z-30 mt-auto pt-4 w-full min-w-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:bottom-[calc(-1*max(2rem,env(safe-area-inset-bottom)))] max-lg:-mx-4 max-lg:-mb-[max(2rem,env(safe-area-inset-bottom))] max-lg:w-[calc(100%+2rem)] max-lg:pb-0 sm:max-lg:-mx-6 sm:max-lg:w-[calc(100%+3rem)]",
        hidden && "hidden",
      )}
      data-testid="content-panel"
      data-collapsed={mobile ? String(collapsed) : undefined}
    >
      {onHide ? (
        <div className="mx-auto mb-1.5 flex w-full max-w-[760px] justify-end max-lg:max-w-none max-lg:px-4">
          <button
            type="button"
            onClick={onHide}
            data-testid="content-panel-hide"
            className="pointer-events-auto inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-[12px] font-medium text-foreground shadow-md hover:bg-muted"
          >
            {String(t.locale).startsWith("en") ? "Hide generation panel" : "Скрыть панель генерации"}
          </button>
        </div>
      ) : null}
      <div
        className={cn(
          inlineChat
            ? "relative mx-auto w-full min-w-0 max-w-full rounded-3xl border bg-[#111111] p-3 text-white transition-colors [&_input:not([type=file]):not([type=range])]:text-[16px] [&_textarea]:text-[16px]"
            : "pointer-events-auto relative mx-auto w-full max-w-[760px] rounded-3xl border bg-[#111111]/70 p-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-colors max-lg:max-w-none max-lg:rounded-b-none max-lg:rounded-t-[24px] max-lg:border-x-0 max-lg:border-b-0 max-lg:bg-[#111111]/70 max-lg:text-white max-lg:px-4 max-lg:pb-[calc(env(safe-area-inset-bottom)+0.375rem)] max-lg:pt-0",
          fileDragOver ? "border-white/60 bg-[#1a1a1a]/85" : "border-white/15",
        )}
        role="region"
        aria-label={c.panelAria}
        data-testid="content-panel-glass"
        onDragEnter={(e) => {
          if (dragRef || !e.dataTransfer?.types?.includes("Files")) return;
          e.preventDefault();
          fileDragDepthRef.current += 1;
          setFileDragOver(true);
        }}
        onDragOver={(e) => {
          if (dragRef || !e.dataTransfer?.types?.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          if (dragRef || !e.dataTransfer?.types?.includes("Files")) return;
          e.preventDefault();
          fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
          if (fileDragDepthRef.current === 0) setFileDragOver(false);
        }}
        onDrop={(e) => {
          if (dragRef || !e.dataTransfer?.files?.length) return;
          e.preventDefault();
          fileDragDepthRef.current = 0;
          setFileDragOver(false);
          void onDropFilesToPanel(e.dataTransfer.files);
        }}
      >
        {fileDragOver && (
          <div
            className="pointer-events-none absolute inset-1.5 z-40 flex items-center justify-center rounded-2xl border border-dashed border-white/50 bg-black/75 text-[13px] font-semibold text-white"
            data-testid="content-panel-drop-overlay"
          >
            {c.dropFilesHint}
          </div>
        )}
        <div className={cn("hidden justify-center pb-1.5", !inlineChat && "max-lg:flex")}>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? c.panelExpand : c.panelCollapse}
            className="inline-flex min-h-9 max-w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-4 py-1.5 text-[13px] font-semibold text-white/90 transition-colors hover:bg-white/[0.14] active:bg-white/[0.18]"
            data-testid="content-panel-toggle"
          >
            {collapsed ? (
              <ChevronUp className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate" data-testid="content-panel-toggle-label">
              {collapsed
                ? refCount > 0
                  ? c.panelToggleWithRefs.replace("{count}", String(refCount))
                  : c.panelToggleExpand
                : c.panelToggleCollapse}
            </span>
          </button>
        </div>

        {/* Телефон: эта часть сворачивается (0fr) и прячется от касаний и фокуса; на компьютере всегда на виду. */}
        <div
          className={cn(
            "grid transition-[grid-template-rows,visibility] duration-200 ease-out lg:grid-rows-[1fr]",
            collapsed ? "max-lg:invisible max-lg:grid-rows-[0fr]" : "max-lg:grid-rows-[1fr]",
          )}
          data-testid="content-panel-upper"
        >
          <div className="min-h-0 min-w-0 max-lg:overflow-hidden">
            {!bannerHidden && (
              <div
                className="mb-2 flex min-w-0 items-center gap-2 rounded-2xl bg-muted px-3 py-2 text-[13px] max-lg:mb-1.5 max-lg:gap-2 max-lg:rounded-none max-lg:bg-transparent max-lg:px-0 max-lg:py-1 max-lg:text-[12px] max-lg:text-white/60"
                data-testid="content-oki-banner"
              >
                {showBannerLink ? (
                  <span className="min-w-0 flex-1 truncate font-semibold max-lg:font-normal">
                    {c.banner}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void askOki()}
                    disabled={okiBusy}
                    aria-busy={okiBusy}
                    data-testid="content-oki-write"
                    className="inline-flex min-w-0 max-w-full shrink cursor-pointer items-center gap-1.5 truncate rounded-full border border-white/20 bg-white/[0.08] px-3 py-1.5 text-left text-[13px] font-semibold text-foreground shadow-sm transition-colors hover:border-white/35 hover:bg-white/[0.14] active:scale-[0.98] active:bg-white/[0.16] disabled:cursor-wait disabled:opacity-80 max-lg:text-[12px]"
                  >
                    {okiBusy ? (
                      <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{okiBusy ? c.okiWriting : c.bannerNoLink}</span>
                    <ChevronRight className="size-3.5 shrink-0 text-foreground/70" aria-hidden="true" />
                  </button>
                )}
                {showBannerLink ? (
                  <button
                    type="button"
                    onClick={onOpenChat}
                    className="shrink-0 cursor-pointer font-semibold underline underline-offset-2 max-lg:text-white"
                  >
                    {c.bannerLink}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={hideBanner}
                  aria-label={c.bannerHide}
                  data-testid="content-oki-banner-close"
                  className="ml-auto shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] max-lg:mb-1 max-lg:gap-2 max-lg:pb-1.5">
              {(model.framesExclusiveWithRefs && model.slots.includes("imageRefs")
                ? (["imageRefs", ...model.slots.filter((x) => x !== "imageRefs")] as ContentSlot[])
                : model.slots
              ).map((s) => {
                const Icon = slotIcon(s);
                const list = refs[s] ?? [];
                const multi = isMultiSlot(model, s);
                const max = maxSlotItems(model, s);
                if (!list.length) {
                  return (
                    <button
                      key={s}
                      type="button"
                      onPointerDown={blurPromptOnMobile}
                      onClick={() => {
                        blurPromptOnMobile();
                        setSlotOpen(s);
                      }}
                      className={cn(
                        "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-dashed border-border px-2.5 text-[12px] font-semibold text-muted-foreground hover:border-foreground/40 hover:text-foreground max-lg:size-20 max-lg:flex-col max-lg:justify-center max-lg:gap-1 max-lg:rounded-[8px] max-lg:border-0 max-lg:bg-white/[0.06] max-lg:px-1 max-lg:py-1.5 max-lg:text-[11px] max-lg:font-normal max-lg:text-white/70",
                        activeTemplate?.inputSlots?.includes(s) &&
                          "border-foreground/60 text-foreground max-lg:border max-lg:border-dashed max-lg:border-white/50 max-lg:text-white",
                      )}
                      data-template-expected={activeTemplate?.inputSlots?.includes(s) ? "true" : undefined}
                      data-testid={`content-slot-${s}`}
                    >
                      <Plus className="size-3.5 max-lg:hidden" aria-hidden="true" />
                      <Icon className="hidden size-4 max-lg:block" aria-hidden="true" />
                      <span className="max-lg:block max-lg:w-full max-lg:whitespace-normal max-lg:break-words max-lg:text-center max-lg:text-[10.5px] max-lg:leading-[1.15]">{c.slots[s]}</span>
                      {multi ? (
                        <span
                          data-testid={`content-slot-limit-${s}`}
                          className="rounded-md bg-white/[0.06] px-1 py-[1px] text-[10px] font-medium leading-none text-muted-foreground max-lg:bg-transparent max-lg:px-0 max-lg:text-[9.5px] max-lg:text-white/50"
                        >
                          {c.slotUpTo(max)}
                        </span>
                      ) : null}
                    </button>
                  );
                }

                if (multi) {
                  return (
                    <div
                      key={s}
                      className="flex shrink-0 items-center gap-1.5 max-lg:gap-2"
                      data-testid={`content-slot-list-${s}`}
                    >
                      {list.map((v, idx) => {
                        const token = tokenForItem(model.slots, refs, s, idx);
                        const isDragging = dragRef?.slot === s && dragRef.index === idx;
                        const isDragOver =
                          dragOverRef?.slot === s && dragOverRef.index === idx && !isDragging;
                        return (
                          <div
                            key={v.id}
                            draggable={list.length > 1}
                            onDragStart={(e) => {
                              if (list.length < 2) return;
                              setDragRef({ slot: s, index: idx });
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", String(idx));
                            }}
                            onDragOver={(e) => {
                              if (!dragRef || dragRef.slot !== s) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = "move";
                              if (dragOverRef?.slot !== s || dragOverRef.index !== idx) {
                                setDragOverRef({ slot: s, index: idx });
                              }
                            }}
                            onDragLeave={() => {
                              if (dragOverRef?.slot === s && dragOverRef.index === idx)
                                setDragOverRef(null);
                            }}
                            onDrop={(e) => {
                              if (!dragRef || dragRef.slot !== s) return;
                              e.preventDefault();
                              e.stopPropagation();
                              if (dragRef.index !== idx) moveRef(s, dragRef.index, idx);
                              setDragRef(null);
                              setDragOverRef(null);
                            }}
                            onDragEnd={() => {
                              setDragRef(null);
                              setDragOverRef(null);
                            }}
                            title={`${token} - ${v.name}`}
                            data-testid={`content-ref-item-${s}-${idx}`}
                            data-ref-name={v.name}
                            className={cn(
                              "group relative flex h-12 w-12 shrink-0 select-none items-center justify-center overflow-hidden rounded-xl border bg-white/[0.06] transition-all max-lg:size-20 max-lg:rounded-[8px]",
                              list.length > 1 && "cursor-grab active:cursor-grabbing",
                              isDragging && "opacity-45",
                              isDragOver
                                ? "border-white/80 ring-2 ring-white/75"
                                : "border-white/20",
                            )}
                          >
                            {v.previewUrl ? (
                              <img
                                src={v.previewUrl}
                                alt={v.name}
                                className="pointer-events-none size-full object-cover"
                              />
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-0.5 px-1 text-center text-white/75">
                                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                                <span className="max-w-full truncate text-[9px] leading-none">
                                  {v.name}
                                </span>
                              </div>
                            )}
                            <span
                              data-testid={`content-ref-badge-${s}-${idx}`}
                              className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-black/80 px-1 py-[1px] text-[9px] font-semibold leading-tight text-white"
                            >
                              {token}
                            </span>
                            <button
                              type="button"
                              aria-label={c.removeRef}
                              data-testid={`content-ref-remove-${s}-${idx}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                removeRefAt(s, idx);
                              }}
                              className="absolute right-0.5 top-0.5 inline-flex size-4 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white/90 hover:bg-white hover:text-black max-lg:right-1 max-lg:top-1 max-lg:size-5"
                            >
                              <X className="size-2.5 max-lg:size-3" aria-hidden="true" />
                            </button>
                            {list.length > 1 && (
                              <div className="pointer-events-none absolute inset-x-0.5 top-1/2 flex -translate-y-1/2 items-center justify-between opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-lg:opacity-100">
                                {idx > 0 ? (
                                  <button
                                    type="button"
                                    aria-label={c.moveRefLeft}
                                    data-testid={`content-ref-move-left-${s}-${idx}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      moveRef(s, idx, idx - 1);
                                    }}
                                    className="pointer-events-auto inline-flex size-4 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/85 text-white hover:bg-white hover:text-black max-lg:size-5"
                                  >
                                    <ChevronLeft className="size-3" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span />
                                )}
                                {idx < list.length - 1 ? (
                                  <button
                                    type="button"
                                    aria-label={c.moveRefRight}
                                    data-testid={`content-ref-move-right-${s}-${idx}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      moveRef(s, idx, idx + 1);
                                    }}
                                    className="pointer-events-auto inline-flex size-4 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/85 text-white hover:bg-white hover:text-black max-lg:size-5"
                                  >
                                    <ChevronRight className="size-3" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {list.length < max && (
                        <button
                          type="button"
                          onPointerDown={blurPromptOnMobile}
                          onClick={() => {
                            blurPromptOnMobile();
                            setSlotOpen(s);
                          }}
                          aria-label={c.addMoreRef}
                          title={`${c.addMoreRef} (${list.length}/${max})`}
                          data-testid={`content-slot-add-${s}`}
                          className="inline-flex h-12 w-10 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground max-lg:size-20 max-lg:rounded-[8px] max-lg:border-0 max-lg:bg-white/[0.06] max-lg:text-white/70"
                        >
                          <Plus className="size-4" aria-hidden="true" />
                          <span className="text-[9px] font-semibold leading-none">
                            {list.length}/{max}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                }

                const v = list[0]!;
                return (
                  <span
                    key={s}
                    className="inline-flex h-9 max-w-[180px] shrink-0 items-center gap-1 rounded-xl border border-foreground/40 bg-background px-2 text-[12px] font-semibold max-lg:relative max-lg:size-20 max-lg:max-w-none max-lg:flex-col max-lg:justify-center max-lg:rounded-[8px] max-lg:border-white/20 max-lg:bg-white/[0.06] max-lg:px-2 max-lg:text-center max-lg:text-[11px] max-lg:font-normal"
                  >
                    <Icon className="size-3.5 shrink-0 max-lg:size-4" aria-hidden="true" />
                    <span className="min-w-0 truncate max-lg:max-w-full">{v.name}</span>
                    <button
                      type="button"
                      aria-label={c.removeRef}
                      className="shrink-0 cursor-pointer max-lg:absolute max-lg:right-1.5 max-lg:top-1.5 max-lg:inline-flex max-lg:size-5 max-lg:items-center max-lg:justify-center max-lg:rounded-full max-lg:bg-black/60"
                      onClick={() => removeRefAt(s, 0)}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </span>
                );
              })}
            </div>
            {frameRefConflict ? (
              <p
                data-testid="content-frame-ref-conflict"
                className="mt-1 rounded-xl border border-border bg-muted/60 px-2.5 py-1.5 text-[11.5px] leading-snug text-muted-foreground"
              >
                {c.frameRefConflict}
              </p>
            ) : null}
            {model.id === "muse-video-2" && (refs.audioRefs?.length ?? 0) > 0 ? (
              <p
                data-testid="content-muse-audio-hint"
                className="mt-1 rounded-xl border border-border bg-muted/60 px-2.5 py-1.5 text-[11.5px] leading-snug text-muted-foreground"
              >
                {c.museAudioVoiceHint}
              </p>
            ) : null}
          </div>
        </div>

        <div className="relative mt-1 max-lg:mt-0">
          {atMention && (
            <div
              ref={atMenuRef}
              role="listbox"
              aria-label={c.atRefTitle}
              data-testid="content-at-menu"
              className="absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-2xl border border-white/15 bg-[#161616] text-white shadow-[0_12px_36px_rgba(0,0,0,0.6)]"
            >
              <div className="max-h-64 overflow-y-auto p-1.5">
                {(() => {
                  const attachedOpts = atOptions.filter((o) => o.kind === "attached");
                  const galleryOpts = atOptions.filter(
                    (o) => o.kind === "gallery" || o.kind === "audioRef",
                  );
                  const uploadOpt = atOptions.find((o) => o.kind === "upload");
                  const renderOption = (opt: AtRefOption) => {
                    const idx = atOptions.indexOf(opt);
                    const active = idx === Math.min(atIndex, Math.max(0, atOptions.length - 1));
                    if (opt.kind === "upload") {
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-testid="content-at-upload"
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setAtIndex(idx)}
                          onClick={() => selectAtOption(opt)}
                          className={cn(
                            "flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors",
                            active
                              ? "bg-white/10 text-white"
                              : "text-white/80 hover:bg-white/10 hover:text-white",
                          )}
                        >
                          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#1C1C1C] text-white/75">
                            <Upload className="size-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium">{opt.title}</span>
                        </button>
                      );
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-testid={`content-at-option-${opt.id}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setAtIndex(idx)}
                        onClick={() => selectAtOption(opt)}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors",
                          active
                            ? "bg-white/10 text-white"
                            : "text-white/85 hover:bg-white/10 hover:text-white",
                        )}
                      >
                        <span className="relative inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#1C1C1C] text-white/60">
                          {opt.previewUrl ? (
                            <img src={opt.previewUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                          ) : opt.mediaKind === "video" ? (
                            <Film className="size-4" aria-hidden="true" />
                          ) : opt.mediaKind === "audio" ? (
                            <Mic className="size-4" aria-hidden="true" />
                          ) : (
                            <ImageIcon className="size-4" aria-hidden="true" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-white">
                            {opt.title}
                          </span>
                          <span className="block truncate text-[11.5px] text-white/50">
                            {opt.subtitle}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white/80">
                          {opt.token}
                        </span>
                      </button>
                    );
                  };
                  return (
                    <>
                      {attachedOpts.length > 0 && (
                        <div className="mb-1">
                          <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-white/45">
                            {c.atRefAttached}
                          </div>
                          {attachedOpts.map(renderOption)}
                        </div>
                      )}
                      {galleryOpts.length > 0 && (
                        <div
                          className={cn(
                            attachedOpts.length > 0 && "mt-1 border-t border-white/10 pt-1",
                          )}
                        >
                          <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-white/45">
                            {c.atRefFromContent}
                          </div>
                          {galleryOpts.map(renderOption)}
                        </div>
                      )}
                      {attachedOpts.length === 0 && galleryOpts.length === 0 && (
                        <div className="px-2.5 py-2 text-[12.5px] text-white/50">
                          {c.atRefEmpty}
                        </div>
                      )}
                      {uploadOpt && (
                        <div className="mt-1 border-t border-white/10 pt-1">
                          {renderOption(uploadOpt)}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {needFullAccess ? (
            <div
              data-testid="content-full-access-hint"
              className="mb-2 flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-2xl border border-border bg-muted px-3 py-2 text-[12px] text-foreground"
            >
              <span className="min-w-0 flex-1">Генерация нейросетью открывается в подписке «Полный доступ». Оформи её - и сможешь создавать видео и картинки прямо здесь.</span>
              <button
                type="button"
                data-testid="content-full-access-subscribe"
                onClick={() => (inlineChat && onOpenSubscription ? onOpenSubscription() : requestOpenPlan())}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full bg-foreground px-3 text-[12px] font-semibold text-background hover:opacity-90"
              >
                Подписка
              </button>
              <button
                type="button"
                aria-label="Скрыть подсказку"
                onClick={() => setNeedFullAccess(false)}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
              >
                ×
              </button>
            </div>
          ) : null}
          {activeTemplate ? (
            <div
              data-testid="content-template-chip"
              data-template-id={activeTemplate.id}
              className="mb-2 flex min-w-0 max-w-full items-center justify-between gap-2 rounded-2xl border border-border bg-muted px-3 py-1.5 text-[12px] text-foreground"
            >
              <div className="min-w-0 flex-1">
                <span className="font-semibold">Шаблон: {activeTemplate.title}</span>
                {activeTemplate.inputHint ? (
                  <span className="ml-1.5 text-muted-foreground">- {activeTemplate.inputHint}</span>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Сбросить шаблон"
                data-testid="content-template-chip-clear"
                onClick={() => setActiveTemplate(null)}
                className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
              >
                ×
              </button>
            </div>
          ) : null}
          {remix ? (
            <div
              data-testid="content-remix-chip"
              className="mb-2 flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-full border border-border bg-muted px-3 py-1 text-[12px] font-medium text-foreground"
            >
              <span className="min-w-0 truncate">Ремикс: {remix.title}</span>
              <button
                type="button"
                aria-label="Сбросить ремикс"
                data-testid="content-remix-chip-clear"
                onClick={() => setRemix(null)}
                className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
              >
                ×
              </button>
            </div>
          ) : null}
          <textarea
            ref={promptRef}
            value={prompt}
            onChange={(e) => {
              const val = e.target.value;
              setPrompt(val);
              const caret = e.target.selectionStart ?? val.length;
              setAtMention(detectAtMention(val, caret));
            }}
            onClick={(e) => {
              const el = e.currentTarget;
              setAtMention(detectAtMention(el.value, el.selectionStart ?? el.value.length));
            }}
            onKeyDown={(e) => {
              if (atMention && atOptions.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setAtIndex((i) => (i + 1) % atOptions.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setAtIndex((i) => (i - 1 + atOptions.length) % atOptions.length);
                  return;
                }
                if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
                  e.preventDefault();
                  const chosen = atOptions[Math.min(atIndex, atOptions.length - 1)];
                  if (chosen) selectAtOption(chosen);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setAtMention(null);
                  return;
                }
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder={typedPlaceholder}
            onFocus={() => setPromptFocused(true)}
            rows={inlineChat ? 4 : 2}
            className={cn("block w-full min-w-0 resize-none bg-transparent px-1.5 py-1 text-[16px] leading-snug outline-none placeholder:text-muted-foreground max-lg:placeholder:text-white/50 max-lg:min-h-10 max-lg:px-0 max-lg:py-0 max-lg:leading-5", inlineChat && "min-h-24 max-lg:min-h-24 max-lg:px-1 max-lg:py-1 max-lg:leading-6")}
            data-testid="content-prompt"
          />

          <div className="mt-0.5 flex items-center justify-between gap-2 px-1.5 max-lg:px-0">
            {promptTooLong ? (
              <p
                role="alert"
                data-testid="content-prompt-too-long"
                className="min-w-0 flex-1 text-[11px] leading-snug text-foreground max-lg:text-white"
              >
                {c.promptTooLong(promptMax)}
              </p>
            ) : (
              <span />
            )}
            <span
              data-testid="content-prompt-counter"
              aria-live="polite"
              className={cn(
                "shrink-0 text-[11px] tabular-nums",
                promptTooLong
                  ? "font-semibold text-foreground max-lg:text-white"
                  : "text-muted-foreground max-lg:text-white/50",
              )}
            >
              {promptLen.toLocaleString(t.locale)} / {promptMax.toLocaleString(t.locale)}
            </span>
          </div>

          <input
            ref={atFileRef}
            type="file"
            multiple={model.slots.some((s) => isMultiSlot(model, s))}
            className="hidden"
            accept={atFileAccept}
            data-testid="content-at-file-input"
            onChange={(e) => void onAtFiles(e.target.files)}
          />
        </div>

        <div className="mt-1 flex min-w-0 items-center gap-1.5 max-lg:mt-1 max-lg:gap-1.5">
          <div className={cn("flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] max-lg:gap-2", inlineChat && "flex-wrap overflow-visible")}>
            <Popover
              open={modelOpen && !mobile}
              onOpenChange={(o) => {
                setModelOpen(o);
                if (o) {
                  setModelTab(model.group);
                  setModelQuery("");
                }
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  onPointerDown={blurPromptOnMobile}
                  onClick={() => {
                    blurPromptOnMobile();
                    if (mobile) {
                      setModelTab(model.group);
                      setModelQuery("");
                      setModelOpen(true);
                    }
                  }}
                  className={cn(
                    chipClass,
                    "bg-foreground text-background hover:border-foreground",
                    "max-lg:h-7 max-lg:gap-1 max-lg:rounded-[8px] max-lg:border-white/20 max-lg:bg-transparent max-lg:px-2.5 max-lg:text-[13px] max-lg:font-medium max-lg:text-white",
                  )}
                  aria-label={`${c.modelAria}: ${model.name}`}
                  aria-haspopup="dialog"
                  data-testid="content-model"
                >
                  <ModelIcon className="size-3.5 max-lg:size-[18px]" aria-hidden="true" />
                  {model.name}
                  <ChevronDown className="size-3.5 max-lg:hidden" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align="start"
                className="w-[min(340px,calc(100vw-1.5rem))] p-2"
                onOpenAutoFocus={noMobileAutoFocus}
                onCloseAutoFocus={noMobileAutoFocus}
              >
                <label className="flex items-center gap-2 rounded-lg border border-border px-2.5">
                  <Search className="size-4 text-muted-foreground" aria-hidden="true" />
                  <input
                    value={modelQuery}
                    onChange={(e) => setModelQuery(e.target.value)}
                    placeholder={c.modelSearch}
                    aria-label={c.modelSearch}
                    className={cn("h-9 min-w-0 flex-1 bg-transparent text-[16px] outline-none sm:text-[14px]", inlineChat && "sm:text-[16px]")}
                  />
                </label>
                {!modelQuery.trim() && groups.length > 1 && (
                  <div
                    className={cn(
                      "mt-2 grid gap-1 rounded-full bg-muted p-1",
                      groups.length === 2 ? "grid-cols-2" : "grid-cols-3",
                    )}
                    role="tablist"
                    data-testid="content-model-tabs"
                  >
                    {groups.map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="tab"
                        aria-selected={modelTab === g}
                        onClick={() => setModelTab(g)}
                        className={cn(
                          "h-8 cursor-pointer rounded-full text-[13px] font-semibold",
                          modelTab === g ? "bg-background shadow-sm" : "text-muted-foreground",
                        )}
                      >
                        {c.modelTabs[g]}
                      </button>
                    ))}
                  </div>
                )}
                <div
                  className="mt-2 max-h-[min(360px,50dvh)] overflow-y-auto"
                  data-testid="content-model-list"
                >
                  {models.length === 0 ? (
                    <p className="p-3 text-[13px] text-muted-foreground">{c.modelNone}</p>
                  ) : (
                    models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => pickModel(m.id)}
                        className={cn(
                          "flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted",
                          m.id === model.id && "bg-muted",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold">
                            {m.name}
                            {m.later ? (
                              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                                {c.laterBadge}
                              </span>
                            ) : null}
                          </span>
                          <span className="block text-[12px] text-muted-foreground">
                            {c.modelDesc[m.id]}
                          </span>
                        </span>
                        {m.id === model.id ? (
                          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* На телефоне настройки собраны в одну кнопку-шестерёнку (как в мобильной студии), на компьютере - чипы. */}
            <div className="contents max-lg:hidden" data-testid="content-chips-desktop">
              {model.group === "image" && (
                <>
                  {model.quality && (
                    <Chip label={c.qualities[settings.quality]} aria={c.quality}>
                      {IMAGE_QUALITIES.map((q) => (
                        <div key={q} data-close-chip>
                          <Option
                            active={settings.quality === q}
                            onClick={() => set({ quality: q })}
                            title={c.qualities[q]}
                            hint={c.qualityHints[q]}
                          />
                        </div>
                      ))}
                    </Chip>
                  )}
                  <Chip label={settings.size} aria={c.size}>
                    {(model.sizes ?? []).map((s) => (
                      <div key={s} data-close-chip>
                        <Option
                          active={settings.size === s}
                          onClick={() => set({ size: s })}
                          title={s}
                        />
                      </div>
                    ))}
                  </Chip>
                  <Chip label={settings.aspect} aria={c.aspect}>
                    {IMAGE_ASPECTS.map((a) => (
                      <div key={a} data-close-chip>
                        <Option
                          active={settings.aspect === a}
                          onClick={() => set({ aspect: a })}
                          title={a}
                          hint={c.aspectHints[a]}
                        />
                      </div>
                    ))}
                  </Chip>
                  <Chip label={`×${settings.count}`} aria={c.count}>
                    <div className="grid grid-cols-4 gap-1 p-1">
                      {COUNT_OPTIONS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          data-close-chip
                          onClick={() => set({ count: n })}
                          className={cn(
                            "h-9 cursor-pointer rounded-lg border text-[14px] font-semibold",
                            settings.count === n
                              ? "border-foreground bg-foreground text-background"
                              : "border-border",
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </Chip>
                </>
              )}

              {model.group === "video" && model.duration && (
                <>
                  <Chip label={c.seconds(settings.duration)} aria={c.duration}>
                    <div className="p-2">
                      <div className="mb-2 text-[14px] font-semibold">
                        {c.seconds(settings.duration)}
                      </div>
                      <input
                        type="range"
                        min={model.duration.min}
                        max={model.duration.max}
                        step={1}
                        value={settings.duration}
                        onChange={(e) => set({ duration: Number(e.target.value) })}
                        aria-label={c.duration}
                        className="w-full accent-foreground"
                      />
                      <div className="mt-1 flex justify-between text-[12px] text-muted-foreground">
                        <span>{c.seconds(model.duration.min)}</span>
                        <span>{c.seconds(model.duration.max)}</span>
                      </div>
                    </div>
                  </Chip>
                  <Chip label={settings.aspect} aria={c.aspect}>
                    {videoAspects(model).map((a) => (
                      <div key={a} data-close-chip>
                        <Option
                          active={settings.aspect === a}
                          onClick={() => set({ aspect: a })}
                          title={a}
                          hint={c.aspectHints[a]}
                        />
                      </div>
                    ))}
                  </Chip>
                  <Chip label={settings.videoQuality} aria={c.quality}>
                    {videoQualities(model).map((q) => (
                      <div key={q} data-close-chip>
                        <Option
                          active={settings.videoQuality === q}
                          onClick={() => set({ videoQuality: q })}
                          title={q}
                        />
                      </div>
                    ))}
                  </Chip>
                  {isBuiltInSound ? (
                    <span
                      className={cn(
                        chipClass,
                        "cursor-default bg-[var(--pill)] text-white border-border",
                      )}
                      data-testid="content-sound-builtin"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      {c.soundBuiltIn}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={chipClass}
                      title={c.soundHint}
                      aria-label={`${c.soundHint}: ${settings.sound ? c.soundOn : c.soundOff}`}
                      aria-pressed={settings.sound}
                      onClick={() => set({ sound: !settings.sound })}
                    >
                      {settings.sound ? (
                        <Volume2 className="size-3.5" aria-hidden="true" />
                      ) : (
                        <VolumeX className="size-3.5" aria-hidden="true" />
                      )}
                      {settings.sound ? c.soundOn : c.soundOff}
                    </button>
                  )}
                </>
              )}

              {model.group === "avatar" && (
                <>
                  <span
                    className={cn(chipClass, "cursor-default")}
                    data-testid="content-avatar-duration"
                  >
                    {c.approx(5)}
                  </span>
                  <Chip label={settings.aspect} aria={c.aspect}>
                    {VIDEO_ASPECTS.map((a) => (
                      <div key={a} data-close-chip>
                        <Option
                          active={settings.aspect === a}
                          onClick={() => set({ aspect: a })}
                          title={a}
                          hint={c.aspectHints[a]}
                        />
                      </div>
                    ))}
                  </Chip>
                  <Chip label={settings.videoQuality} aria={c.quality}>
                    {AVATAR_QUALITIES.map((q) => (
                      <div key={q} data-close-chip>
                        <Option
                          active={settings.videoQuality === q}
                          onClick={() => set({ videoQuality: q })}
                          title={q}
                        />
                      </div>
                    ))}
                  </Chip>
                </>
              )}
            </div>
            {inlineChat ? (
              <div className="contents lg:hidden" data-testid="content-inline-format">
                <Chip label={(String(t.locale).startsWith("en") ? "Format " : "Формат ") + settings.aspect} aria={c.aspect}>
                  {(model.group === "image" ? IMAGE_ASPECTS : videoAspects(model)).map((a) => (
                    <div key={a} data-close-chip>
                      <Option
                        active={settings.aspect === a}
                        onClick={() => set({ aspect: a })}
                        title={a}
                        hint={(c.aspectHints as Record<string, string>)[a]}
                      />
                    </div>
                  ))}
                </Chip>
              </div>
            ) : null}
            <button
              type="button"
              onPointerDown={blurPromptOnMobile}
              onClick={() => {
                blurPromptOnMobile();
                setSettingsOpen(true);
              }}
              aria-label={c.settingsAria}
              aria-haspopup="dialog"
              className={cn(
                "hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border text-foreground max-lg:size-7 max-lg:inline-flex max-lg:text-white",
                settingsOpen ? "border-white/30 bg-white/10" : "border-white/20",
              )}
              data-testid="content-settings-mobile"
            >
              <Settings2 className="size-[18px]" aria-hidden="true" />
            </button>
          </div>

          <div className={cn("flex shrink-0 items-center gap-1.5 max-lg:ml-auto max-lg:h-7 max-lg:gap-0 max-lg:rounded-full max-lg:bg-white/[0.08]", inlineChat && "hidden")}>
            <span
              className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-muted-foreground max-lg:h-7 max-lg:gap-1 max-lg:pl-2.5 max-lg:pr-2 max-lg:text-[12px] max-lg:text-white"
              title={c.costHint}
              aria-label={c.costAria(cost)}
              data-testid="content-cost"
            >
              <Coins className="size-3.5" aria-hidden="true" /> {cost}
            </span>
            {!inlineChat && (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!canGenerate}
              aria-label={c.generate}
              title={
                model.later ? c.avatarLater : avatarMissingRefs ? c.needAvatarFiles : c.generate
              }
              className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity disabled:cursor-not-allowed disabled:opacity-35 max-lg:size-7 max-lg:bg-white max-lg:text-[#111111] max-lg:disabled:bg-white/20 max-lg:disabled:text-white/50 max-lg:disabled:opacity-100"
              data-testid="content-generate"
            >
              {launching ? (
                <Loader2
                  className="size-4 animate-spin"
                  data-testid="content-generate-spinner"
                  aria-hidden="true"
                />
              ) : (
                <ArrowUp className="size-4" aria-hidden="true" />
              )}
            </button>
            )}
          </div>
        </div>
        {inlineChat ? (
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canGenerate}
            data-testid="content-generate"
            className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-3 py-2 text-center text-[14px] font-semibold text-black transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
          >
            {launching ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : null}
            <span>
              {String(t.locale).startsWith("en")
                ? `Generate · ${cost} credits`
                : `Сгенерировать · ${cost} ${creditWord(cost)}`}
            </span>
          </button>
        ) : null}
        {model.later && (
          <p className="mt-1.5 px-1.5 text-[12px] text-muted-foreground">{c.avatarLater}</p>
        )}
        {model.group !== "image" && <PushNotifyHint />}
      </div>

      <Dialog open={slotOpen !== null} onOpenChange={(o) => !o && setSlotOpen(null)}>
        <DialogContent
          className="max-w-[calc(100vw-2rem)] rounded-2xl sm:max-w-[440px]"
          onOpenAutoFocus={noMobileAutoFocus}
          onCloseAutoFocus={noMobileAutoFocus}
        >
          <DialogTitle>{slotOpen ? c.slotTitle[slotOpen] : ""}</DialogTitle>
          <DialogDescription>{isAudioSlot ? c.audioOnlyLead : c.slotLead}</DialogDescription>
          {isAudioSlot ? (
            <p
              data-testid="content-slot-audio-hint"
              className="rounded-xl border border-border bg-muted/50 px-3 py-2 text-[12px] leading-snug text-muted-foreground"
            >
              {slotOpen === "speech" ? c.speechSlotHint : c.audioRefHint}
            </p>
          ) : null}
          <div className={cn("mt-2 grid gap-2", isAudioSlot ? "grid-cols-1" : "grid-cols-2")}>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-border p-4 text-center hover:border-foreground/40"
              data-testid="content-slot-upload"
            >
              {uploading ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="size-5" aria-hidden="true" />
              )}
              <span className="text-[14px] font-semibold">
                {uploading ? c.uploading : c.upload}
              </span>
              <span className="text-[12px] text-muted-foreground">
                {slotOpen && isMultiSlot(model, slotOpen) ? c.uploadMultiLimitHint(maxSlotItems(model, slotOpen)) : c.uploadHint}
              </span>
            </button>
            {!isAudioSlot ? (
              <button
                type="button"
                onClick={() => {
                  setPickFilter(isVideoSlot ? "videos" : "all");
                  setPickAspect("all");
                  setPickOpen(true);
                }}
                className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-border p-4 text-center hover:border-foreground/40"
                data-testid="content-slot-gallery"
              >
                {isVideoSlot ? (
                  <Film className="size-5" aria-hidden="true" />
                ) : (
                  <ImageIcon className="size-5" aria-hidden="true" />
                )}
                <span className="text-[14px] font-semibold">{c.fromGallery}</span>
                <span className="text-[12px] text-muted-foreground">{c.fromGalleryHint}</span>
              </button>
            ) : null}
          </div>
          {isAudioSlot && audioRefs && audioRefs.length > 0 ? (
            <div className="mt-3 space-y-1.5" data-testid="content-slot-audio-list">
              <div className="text-[12px] font-medium text-muted-foreground">
                {c.savedAudioRefs}
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {audioRefs.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    data-testid={`content-slot-audio-item-${ar.id}`}
                    onClick={() => {
                      if (slotOpen) addRefsToSlot(slotOpen, [makeSlotRef(ar.name.slice(0, 24), ar.ref)]);
                      setSlotOpen(null);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-left text-[13px] transition-colors hover:border-foreground/40"
                  >
                    <Mic className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium">{ar.name}</span>
                    <span className="shrink-0 text-[11.5px] text-muted-foreground">
                      {c.typeAudio}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            multiple={slotOpen !== null && isMultiSlot(model, slotOpen)}
            className="hidden"
            data-testid="content-slot-file-input"
            accept={
              slotOpen === "audioRefs" || slotOpen === "speech"
                ? "audio/*,.ogg,.oga,.opus,.m4a,.mp3,.wav,.aac,.flac,.webm"
                : slotOpen === "videoRefs"
                  ? "video/mp4,video/quicktime,video/webm"
                  : "image/jpeg,image/png,image/webp,image/heic"
            }
            onChange={(e) => void onFiles(e.target.files)}
          />
        </DialogContent>
      </Dialog>

      <Sheet open={pickOpen} onOpenChange={setPickOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[80dvh] overflow-y-auto rounded-t-3xl px-4 pb-6 pt-4"
          aria-describedby={undefined}
          onOpenAutoFocus={noMobileAutoFocus}
          onCloseAutoFocus={noMobileAutoFocus}
        >
          <SheetTitle className="text-[16px] font-semibold">
            {isVideoSlot ? c.pickTitleVideo : c.pickTitle}
          </SheetTitle>
          {!isVideoSlot ? (
            <div className="mt-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {(["all", "images", "carousels"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setPickFilter(f)}
                  className={cn(
                    "h-8 shrink-0 cursor-pointer rounded-full border px-3.5 text-[12.5px] font-semibold",
                    pickFilter === f
                      ? "border-foreground bg-foreground text-background"
                      : "border-border",
                  )}
                >
                  {c.pickFilters[f]}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {PICK_ASPECTS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setPickAspect(a)}
                className={cn(
                  "h-7 shrink-0 cursor-pointer rounded-full border px-3 text-[12px] font-medium",
                  pickAspect === a
                    ? "border-foreground bg-[var(--pill)] text-white"
                    : "border-border text-muted-foreground",
                )}
              >
                {a === "all" ? c.pickAllAspects : a}
              </button>
            ))}
          </div>
          {pickList.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-muted-foreground">
              {isVideoSlot ? c.pickEmptyVideo : c.pickEmpty}
            </p>
          ) : (
            <div
              className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5"
              data-testid="content-gallery-grid"
            >
              {pickList.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  data-testid={`content-gallery-item-${it.id}`}
                  className="relative aspect-square cursor-pointer overflow-hidden rounded-xl border border-border bg-muted"
                  onClick={() => {
                    const target = slotOpen;
                    const ref = galleryRefOf(it);
                    if (target && ref) {
                      addRefsToSlot(target, [
                        makeSlotRef(
                          it.prompt.slice(0, 24) || it.model,
                          ref,
                          it.posterUrl ?? it.url ?? undefined,
                        ),
                      ]);
                    } else if (target && it.carouselDoc) {
                      void carouselSlideRef(it).then((uploaded) => {
                        if (uploaded)
                          addRefsToSlot(target, [
                            makeSlotRef(it.prompt.slice(0, 24) || it.model, uploaded, uploaded),
                          ]);
                        else toast.error(c.error);
                      });
                    }
                    setPickOpen(false);
                    setSlotOpen(null);
                  }}
                >
                  {it.kind === "video" || it.kind === "avatar" ? (
                    it.posterUrl ? (
                      <img src={it.posterUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                    ) : (
                      <video
                        src={resolveBrowserVideoUrl(it.url!)}
                        muted
                        playsInline
                        preload="metadata"
                        className="size-full object-cover"
                      />
                    )
                  ) : it.carouselDoc ? (
                    <SlideCanvas
                      doc={it.carouselDoc}
                      index={it.slideIndex ?? 0}
                      scale={0.12}
                      className="size-full"
                    />
                  ) : (
                    <img
                      src={it.posterUrl || it.url!}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        if (it.url && e.currentTarget.src !== it.url) e.currentTarget.src = it.url;
                      }}
                      className="size-full object-cover"
                    />
                  )}
                  {it.aspect ? (
                    <span className="absolute bottom-1 left-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {it.aspect}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Телефон: «Выбор модели» - нижняя шторка во всю ширину (поиск, вкладки, строки с иконкой). */}
      <Sheet open={modelOpen && mobile} onOpenChange={setModelOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[calc(100dvh-5rem)] flex-col gap-0 overflow-hidden rounded-t-[16px] border-border bg-[#1e1e1e] px-0 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 text-white [&>button]:hidden"
          aria-describedby={undefined}
          onOpenAutoFocus={noMobileAutoFocus}
          onCloseAutoFocus={noMobileAutoFocus}
          data-testid="content-model-sheet"
        >
          <div
            className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-white/30"
            aria-hidden="true"
          />
          <SheetTitle className="mt-3 px-4 text-center text-[16px] font-semibold leading-6 text-white">
            {c.pickModelTitle}
          </SheetTitle>
          <div className="mt-3 shrink-0 px-3 pt-2">
            <label className="flex h-8 items-center gap-2 rounded-[8px] bg-white/[0.05] px-2.5">
              <Search className="size-4 shrink-0 text-white/60" aria-hidden="true" />
              <input
                value={modelQuery}
                onChange={(e) => setModelQuery(e.target.value)}
                placeholder={c.modelSearch}
                aria-label={c.modelSearch}
                className="h-5 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
                data-testid="content-model-search"
              />
            </label>
            {!modelQuery.trim() && groups.length > 1 && (
              <div
                className={cn(
                  "mt-2 grid gap-0.5 rounded-[12px] bg-white/[0.06] p-1",
                  groups.length === 2 ? "grid-cols-2" : "grid-cols-3",
                )}
                role="tablist"
                data-testid="content-model-tabs"
              >
                {groups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    role="tab"
                    aria-selected={modelTab === g}
                    onClick={() => setModelTab(g)}
                    className={cn(
                      "h-8 cursor-pointer rounded-[8px] text-[13px] font-medium",
                      modelTab === g ? "bg-white text-[#111]" : "text-white/60",
                    )}
                  >
                    {c.modelTabs[g]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div
            className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2"
            data-testid="content-model-sheet-list"
          >
            {models.length === 0 ? (
              <p className="p-3 text-[13px] text-white/60">{c.modelNone}</p>
            ) : (
              <div className="flex flex-col gap-0.5">
                {models.map((m) => {
                  const Icon = groupIcon(m.group);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => pickModel(m.id)}
                      className={cn(
                        "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[8px] px-3 py-2 text-left",
                        m.id === model.id && "bg-white/10",
                      )}
                      data-testid={`content-model-option-${m.id}`}
                    >
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-white/[0.06]">
                        <Icon className="size-[22px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-medium leading-[17px]">
                          {m.name}
                          {m.later ? (
                            <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-white/60">
                              {c.laterBadge}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-[3px] block text-[12px] leading-[16px] text-white/60">
                          {c.modelDesc[m.id]}
                        </span>
                      </span>
                      {m.id === model.id ? (
                        <Check className="size-4 shrink-0 text-foreground" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Телефон: «Настройки» - шторка с разделами: соотношение сторон, размер, количество (у видео - длительность, качество, звук). */}
      <Sheet open={settingsOpen && mobile} onOpenChange={setSettingsOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[calc(100dvh-5rem)] flex-col gap-0 overflow-hidden rounded-t-[16px] border-border bg-[#1e1e1e] px-0 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1 text-white [&>button]:hidden"
          aria-describedby={undefined}
          onOpenAutoFocus={noMobileAutoFocus}
          onCloseAutoFocus={noMobileAutoFocus}
          data-testid="content-settings-sheet"
        >
          <div
            className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-white/30"
            aria-hidden="true"
          />
          <SheetTitle className="mt-3 px-4 text-center text-[16px] font-semibold leading-6 text-white">
            {c.settingsTitle}
          </SheetTitle>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
            {model.group === "image" && (
              <>
                <SettingsSection label={c.aspectSection}>
                  {IMAGE_ASPECTS.map((a) => (
                    <SettingsRow
                      key={a}
                      active={settings.aspect === a}
                      onClick={() => set({ aspect: a })}
                      title={a}
                      label={undefined}
                      hint={c.aspectHints[a]}
                      aspect={a}
                    />
                  ))}
                </SettingsSection>
                {model.quality && (
                  <SettingsSection label={c.qualitySection}>
                    {IMAGE_QUALITIES.map((q) => (
                      <SettingsRow
                        key={q}
                        active={settings.quality === q}
                        onClick={() => set({ quality: q })}
                        title={c.qualities[q]}
                        hint={c.qualityHints[q]}
                      />
                    ))}
                  </SettingsSection>
                )}
                <SettingsSection label={c.sizeSection}>
                  {(model.sizes ?? []).map((sz) => (
                    <SettingsRow
                      key={sz}
                      active={settings.size === sz}
                      onClick={() => set({ size: sz })}
                      title={sz}
                    />
                  ))}
                </SettingsSection>
                <SettingsSection label={c.countSection} last>
                  <div className="grid grid-cols-4 gap-1.5 py-1">
                    {COUNT_OPTIONS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={settings.count === n}
                        onClick={() => set({ count: n })}
                        className={cn(
                          "h-9 cursor-pointer rounded-[8px] border text-[14px] font-medium",
                          settings.count === n
                            ? "border-white/30 bg-white/10 text-white"
                            : "border-white/10 text-white/60",
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </SettingsSection>
              </>
            )}
            {model.group === "video" && model.duration && (
              <>
                <SettingsSection label={c.aspectSection}>
                  {videoAspects(model).map((a) => (
                    <SettingsRow
                      key={a}
                      active={settings.aspect === a}
                      onClick={() => set({ aspect: a })}
                      title={a}
                      hint={c.aspectHints[a]}
                      aspect={a}
                    />
                  ))}
                </SettingsSection>
                <SettingsSection label={c.durationSection}>
                  <div className="px-1 py-2">
                    <div className="mb-2 text-[14px] font-medium">
                      {c.seconds(settings.duration)}
                    </div>
                    <input
                      type="range"
                      min={model.duration.min}
                      max={model.duration.max}
                      step={1}
                      value={settings.duration}
                      onChange={(e) => set({ duration: Number(e.target.value) })}
                      aria-label={c.duration}
                      className="w-full accent-foreground"
                    />
                    <div className="mt-1 flex justify-between text-[12px] text-white/60">
                      <span>{c.seconds(model.duration.min)}</span>
                      <span>{c.seconds(model.duration.max)}</span>
                    </div>
                  </div>
                </SettingsSection>
                <SettingsSection label={c.qualitySection}>
                  {videoQualities(model).map((q) => (
                    <SettingsRow
                      key={q}
                      active={settings.videoQuality === q}
                      onClick={() => set({ videoQuality: q })}
                      title={q}
                    />
                  ))}
                </SettingsSection>
                <SettingsSection label={c.soundSection} last>
                  {isBuiltInSound ? (
                    <div className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-white/20 bg-[var(--pill)] px-3 text-[13px] font-medium text-white">
                      <Volume2 className="size-4" aria-hidden="true" />
                      {c.soundBuiltIn}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 py-1">
                      {[true, false].map((on) => (
                        <button
                          key={String(on)}
                          type="button"
                          aria-pressed={settings.sound === on}
                          onClick={() => set({ sound: on })}
                          className={cn(
                            "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border text-[14px] font-medium",
                            settings.sound === on
                              ? "border-white/30 bg-white/10 text-white"
                              : "border-white/10 text-white/60",
                          )}
                        >
                          {on ? (
                            <Volume2 className="size-4" aria-hidden="true" />
                          ) : (
                            <VolumeX className="size-4" aria-hidden="true" />
                          )}
                          {on ? c.soundOn : c.soundOff}
                        </button>
                      ))}
                    </div>
                  )}
                </SettingsSection>
              </>
            )}
            {model.group === "avatar" && (
              <>
                <SettingsSection label={c.aspectSection}>
                  {VIDEO_ASPECTS.map((a) => (
                    <SettingsRow
                      key={a}
                      active={settings.aspect === a}
                      onClick={() => set({ aspect: a })}
                      title={a}
                      hint={c.aspectHints[a]}
                      aspect={a}
                    />
                  ))}
                </SettingsSection>
                <SettingsSection label={c.qualitySection} last>
                  {AVATAR_QUALITIES.map((q) => (
                    <SettingsRow
                      key={q}
                      active={settings.videoQuality === q}
                      onClick={() => set({ videoQuality: q })}
                      title={q}
                    />
                  ))}
                </SettingsSection>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const sheetSectionLabel =
  "px-2 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wide text-white/60";

function SettingsSection({
  label,
  last,
  children,
}: {
  label: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("px-4 pb-3", !last && "mb-3 border-b border-white/[0.08]")}>
      <div className={sheetSectionLabel}>{label}</div>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  );
}

/** Строка настройки: маленькая иконка пропорции, значение, подсказка. Выбранная - светлее и с синей галочкой. */
function SettingsRow({
  active,
  onClick,
  title,
  hint,
  aspect,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  label?: string | undefined;
  hint?: string | undefined;
  aspect?: string | undefined;
}) {
  const m = aspect ? /^(\d+):(\d+)$/.exec(aspect) : null;
  const w = m ? Number(m[1]) : 1;
  const h = m ? Number(m[2]) : 1;
  const iw = w >= h ? 16 : Math.round((16 * w) / h);
  const ih = h >= w ? 16 : Math.round((16 * h) / w);
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-[52px] w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-2 text-left",
        active ? "bg-white/10" : "hover:bg-white/[0.05]",
      )}
    >
      {aspect ? (
        <span
          className="inline-flex size-[18px] shrink-0 items-center justify-center"
          aria-hidden="true"
        >
          <span
            className="block rounded-[2px] border-[1.5px] border-white/60"
            style={{ width: iw, height: ih }}
          />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium leading-[20px]">{title}</span>
        {hint ? (
          <span className="block text-[11px] leading-[15px] text-white/60">{hint}</span>
        ) : null}
      </span>
      {active ? <Check className="size-4 shrink-0 text-foreground" aria-hidden="true" /> : null}
    </button>
  );
}
