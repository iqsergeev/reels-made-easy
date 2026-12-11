import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, Check, ChevronDown, Coins, Film, Image as ImageIcon, ImagePlus, Loader2, Mic, Plus, Search, Upload, UserRound, Volume2, VolumeX, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import {
  COUNT_OPTIONS,
  IMAGE_ASPECTS,
  IMAGE_QUALITIES,
  VIDEO_ASPECTS,
  VIDEO_QUALITIES,
  adaptSettings,
  contentModel,
  defaultSettings,
  estimateCost,
  filterModels,
  DEFAULT_MODEL_ID,
  type ContentModelGroup,
  type ContentSlot,
  type GenerationSettings,
} from "@/lib/content-models";
import { uploadChatAttachment, storageRef } from "@/lib/chat-attachments";
import { createGeneration, type GeneratedItem } from "@/lib/content.functions";

const BANNER_KEY = "xreels:content-oki-banner-hidden";

type SlotRef = { name: string; ref: string };

const chipClass =
  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-foreground/40";

function Option({ active, onClick, title, hint }: { active: boolean; onClick: () => void; title: string; hint?: string | undefined }) {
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

function Chip({ label, aria, children }: { label: string; aria: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={chipClass} aria-label={`${aria}: ${label}`}>
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-64 p-1.5" onClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-close-chip]")) setOpen(false);
      }}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function ContentGenerationPanel({
  onCreated,
  onOpenChat,
  galleryImages,
}: {
  onCreated: (item: GeneratedItem) => void;
  onOpenChat: () => void;
  /** Готовые картинки из «Моего контента» для выбора референса. */
  galleryImages: GeneratedItem[];
}) {
  const t = useT();
  const c = t.myContent;
  const [modelId, setModelId] = useState(DEFAULT_MODEL_ID);
  const model = contentModel(modelId);
  const [settings, setSettings] = useState<GenerationSettings>(() => defaultSettings(model));
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [refs, setRefs] = useState<Partial<Record<ContentSlot, SlotRef>>>({});
  const [slotOpen, setSlotOpen] = useState<ContentSlot | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickFilter, setPickFilter] = useState<"all" | "images" | "series" | "carousels">("all");
  const [uploading, setUploading] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(BANNER_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [modelOpen, setModelOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [modelTab, setModelTab] = useState<ContentModelGroup>(model.group);
  const fileRef = useRef<HTMLInputElement>(null);

  const cost = estimateCost(model, settings);
  const models = useMemo(() => filterModels(modelQuery, modelTab, (id) => c.modelDesc[id] ?? ""), [modelQuery, modelTab, c.modelDesc]);
  const placeholder = model.group === "image" ? c.placeholderImage : model.group === "video" ? c.placeholderVideo : c.placeholderAvatar;
  const canGenerate = prompt.trim().length > 0 && !busy && !model.later;

  const pickModel = (id: string) => {
    const next = contentModel(id);
    setModelId(next.id);
    setSettings((s) => adaptSettings(s, next));
    setRefs((r) => Object.fromEntries(Object.entries(r).filter(([k]) => next.slots.includes(k as ContentSlot))));
    setModelOpen(false);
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

  const onFile = async (file: File | undefined) => {
    if (!file || !slotOpen) return;
    const slot = slotOpen;
    setUploading(true);
    try {
      const { path } = await uploadChatAttachment(file);
      setRefs((r) => ({ ...r, [slot]: { name: file.name, ref: storageRef(path) } }));
      setSlotOpen(null);
    } catch {
      toast.error(c.uploadError);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submit = async () => {
    if (!canGenerate) return;
    setBusy(true);
    try {
      const params: Record<string, string | number | boolean | string[]> =
        model.group === "image"
          ? { size: settings.size, count: settings.count, ...(model.quality ? { quality: settings.quality } : {}) }
          : { duration: settings.duration, quality: settings.videoQuality, sound: settings.sound };
      for (const [slot, v] of Object.entries(refs)) if (v) params[`ref_${slot}`] = v.ref;
      const res = await createGeneration({ data: { model: model.id, prompt: prompt.trim(), aspect: settings.aspect, params } });
      if (!res.ok) {
        toast.error(res.error === "later" ? c.avatarLater : c.error);
        return;
      }
      onCreated(res.item);
      setPrompt("");
      toast(c.queuedToast);
    } catch {
      toast.error(c.error);
    } finally {
      setBusy(false);
    }
  };

  const slotIcon = (s: ContentSlot) =>
    s === "audioRefs" || s === "speech" ? Mic : s === "videoRefs" ? Film : s === "speaker" ? UserRound : ImagePlus;

  const groupIcon = (g: ContentModelGroup) => (g === "image" ? ImageIcon : g === "video" ? Film : UserRound);
  const ModelIcon = groupIcon(model.group);

  const pickList = galleryImages.filter((it) =>
    pickFilter === "all" || pickFilter === "images" ? it.kind === "image" : pickFilter === "carousels" ? it.kind === "carousel" : false,
  ).filter((it) => it.url);

  return (
    <div className="pointer-events-none sticky bottom-0 z-30 mt-4 w-full min-w-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]" data-testid="content-panel">
      <div className="pointer-events-auto mx-auto w-full max-w-[760px] rounded-3xl border border-border bg-card/95 p-2.5 shadow-lg backdrop-blur" role="region" aria-label={c.panelAria}>
        {!bannerHidden && (
          <div className="mb-2 flex min-w-0 items-center gap-2 rounded-2xl bg-muted px-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate font-semibold">{c.banner}</span>
            <button type="button" onClick={onOpenChat} className="shrink-0 cursor-pointer font-semibold underline underline-offset-2">
              {c.bannerLink}
            </button>
            <button type="button" onClick={hideBanner} className="shrink-0 cursor-pointer text-muted-foreground hover:text-foreground">
              {c.bannerHide}
            </button>
          </div>
        )}

        <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {model.slots.map((s) => {
            const Icon = slotIcon(s);
            const v = refs[s];
            return v ? (
              <span key={s} className="inline-flex h-9 max-w-[180px] shrink-0 items-center gap-1 rounded-xl border border-foreground/40 bg-background px-2 text-[12px] font-semibold">
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate">{v.name}</span>
                <button type="button" aria-label={c.removeRef} className="shrink-0 cursor-pointer" onClick={() => setRefs((r) => ({ ...r, [s]: undefined }))}>
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </span>
            ) : (
              <button
                key={s}
                type="button"
                onClick={() => setSlotOpen(s)}
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-dashed border-border px-2.5 text-[12px] font-semibold text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                data-testid={`content-slot-${s}`}
              >
                <Plus className="size-3.5" aria-hidden="true" /> {c.slots[s]}
              </button>
            );
          })}
        </div>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder={placeholder}
          rows={2}
          className="mt-1 block w-full min-w-0 resize-none bg-transparent px-1.5 py-1 text-[16px] leading-snug outline-none placeholder:text-muted-foreground"
          data-testid="content-prompt"
        />

        <div className="mt-1 flex min-w-0 items-center gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
            <Popover open={modelOpen} onOpenChange={(o) => { setModelOpen(o); if (o) { setModelTab(model.group); setModelQuery(""); } }}>
              <PopoverTrigger asChild>
                <button type="button" className={cn(chipClass, "bg-foreground text-background hover:border-foreground")} aria-label={`${c.modelAria}: ${model.name}`} data-testid="content-model">
                  <ModelIcon className="size-3.5" aria-hidden="true" />
                  {model.name}
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="w-[min(340px,calc(100vw-1.5rem))] p-2">
                <label className="flex items-center gap-2 rounded-lg border border-border px-2.5">
                  <Search className="size-4 text-muted-foreground" aria-hidden="true" />
                  <input
                    value={modelQuery}
                    onChange={(e) => setModelQuery(e.target.value)}
                    placeholder={c.modelSearch}
                    aria-label={c.modelSearch}
                    className="h-9 min-w-0 flex-1 bg-transparent text-[16px] outline-none sm:text-[14px]"
                  />
                </label>
                {!modelQuery.trim() && (
                  <div className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-muted p-1" role="tablist">
                    {(["image", "video", "avatar"] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="tab"
                        aria-selected={modelTab === g}
                        onClick={() => setModelTab(g)}
                        className={cn("h-8 cursor-pointer rounded-full text-[13px] font-semibold", modelTab === g ? "bg-background shadow-sm" : "text-muted-foreground")}
                      >
                        {c.modelTabs[g]}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 max-h-[min(360px,50dvh)] overflow-y-auto" data-testid="content-model-list">
                  {models.length === 0 ? (
                    <p className="p-3 text-[13px] text-muted-foreground">{c.modelNone}</p>
                  ) : (
                    models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => pickModel(m.id)}
                        className={cn("flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted", m.id === model.id && "bg-muted")}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold">
                            {m.name}
                            {m.later ? (
                              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{c.laterBadge}</span>
                            ) : null}
                          </span>
                          <span className="block text-[12px] text-muted-foreground">{c.modelDesc[m.id]}</span>
                        </span>
                        {m.id === model.id ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : null}
                      </button>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {model.group === "image" && (
              <>
                {model.quality && (
                  <Chip label={c.qualities[settings.quality]} aria={c.quality}>
                    {IMAGE_QUALITIES.map((q) => (
                      <div key={q} data-close-chip>
                        <Option active={settings.quality === q} onClick={() => set({ quality: q })} title={c.qualities[q]} hint={c.qualityHints[q]} />
                      </div>
                    ))}
                  </Chip>
                )}
                <Chip label={settings.size} aria={c.size}>
                  {(model.sizes ?? []).map((s) => (
                    <div key={s} data-close-chip>
                      <Option active={settings.size === s} onClick={() => set({ size: s })} title={s} />
                    </div>
                  ))}
                </Chip>
                <Chip label={settings.aspect} aria={c.aspect}>
                  {IMAGE_ASPECTS.map((a) => (
                    <div key={a} data-close-chip>
                      <Option active={settings.aspect === a} onClick={() => set({ aspect: a })} title={a} hint={c.aspectHints[a]} />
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
                        className={cn("h-9 cursor-pointer rounded-lg border text-[14px] font-semibold", settings.count === n ? "border-foreground bg-foreground text-background" : "border-border")}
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
                    <div className="mb-2 text-[14px] font-semibold">{c.seconds(settings.duration)}</div>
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
                  {VIDEO_ASPECTS.map((a) => (
                    <div key={a} data-close-chip>
                      <Option active={settings.aspect === a} onClick={() => set({ aspect: a })} title={a} hint={c.aspectHints[a]} />
                    </div>
                  ))}
                </Chip>
                <Chip label={settings.videoQuality} aria={c.quality}>
                  {VIDEO_QUALITIES.map((q) => (
                    <div key={q} data-close-chip>
                      <Option active={settings.videoQuality === q} onClick={() => set({ videoQuality: q })} title={q} />
                    </div>
                  ))}
                </Chip>
                <button
                  type="button"
                  className={chipClass}
                  title={c.soundHint}
                  aria-label={`${c.soundHint}: ${settings.sound ? c.soundOn : c.soundOff}`}
                  aria-pressed={settings.sound}
                  onClick={() => set({ sound: !settings.sound })}
                >
                  {settings.sound ? <Volume2 className="size-3.5" aria-hidden="true" /> : <VolumeX className="size-3.5" aria-hidden="true" />}
                  {settings.sound ? c.soundOn : c.soundOff}
                </button>
              </>
            )}

            {model.group === "avatar" && (
              <>
                <span className={cn(chipClass, "cursor-default")}>{c.approx(5)}</span>
                <span className={cn(chipClass, "cursor-default")}>9:16</span>
                <span className={cn(chipClass, "cursor-default")}>1080p</span>
              </>
            )}
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-muted-foreground" title={c.costHint} aria-label={c.costAria(cost)} data-testid="content-cost">
            <Coins className="size-3.5" aria-hidden="true" /> {cost}
          </span>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canGenerate}
            aria-label={c.generate}
            title={model.later ? c.avatarLater : c.generate}
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
            data-testid="content-generate"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="size-4" aria-hidden="true" />}
          </button>
        </div>
        {model.later && <p className="mt-1.5 px-1.5 text-[12px] text-muted-foreground">{c.avatarLater}</p>}
      </div>

      <Dialog open={slotOpen !== null} onOpenChange={(o) => !o && setSlotOpen(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl sm:max-w-[440px]">
          <DialogTitle>{slotOpen ? c.slotTitle[slotOpen] : ""}</DialogTitle>
          <DialogDescription>{c.slotLead}</DialogDescription>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-border p-4 text-center hover:border-foreground/40"
            >
              {uploading ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Upload className="size-5" aria-hidden="true" />}
              <span className="text-[14px] font-semibold">{uploading ? c.uploading : c.upload}</span>
              <span className="text-[12px] text-muted-foreground">{c.uploadHint}</span>
            </button>
            <button
              type="button"
              onClick={() => setPickOpen(true)}
              className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-border p-4 text-center hover:border-foreground/40"
            >
              <ImageIcon className="size-5" aria-hidden="true" />
              <span className="text-[14px] font-semibold">{c.fromGallery}</span>
              <span className="text-[12px] text-muted-foreground">{c.fromGalleryHint}</span>
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            accept={
              slotOpen === "audioRefs" || slotOpen === "speech"
                ? "audio/*"
                : slotOpen === "videoRefs"
                  ? "video/mp4,video/quicktime,video/webm"
                  : "image/jpeg,image/png,image/webp,image/heic"
            }
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </DialogContent>
      </Dialog>

      <Sheet open={pickOpen} onOpenChange={setPickOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-3xl px-4 pb-6 pt-4" aria-describedby={undefined}>
          <SheetTitle className="text-[16px] font-semibold">{c.pickTitle}</SheetTitle>
          <div className="mt-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {(["all", "images", "series", "carousels"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPickFilter(f)}
                className={cn("h-9 shrink-0 cursor-pointer rounded-full border px-4 text-[13px] font-semibold", pickFilter === f ? "border-foreground bg-foreground text-background" : "border-border")}
              >
                {c.pickFilters[f]}
              </button>
            ))}
          </div>
          {pickList.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-muted-foreground">{c.pickEmpty}</p>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {pickList.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className="aspect-square cursor-pointer overflow-hidden rounded-xl bg-muted"
                  onClick={() => {
                    if (slotOpen && it.url) setRefs((r) => ({ ...r, [slotOpen]: { name: it.prompt.slice(0, 24) || it.model, ref: it.url! } }));
                    setPickOpen(false);
                    setSlotOpen(null);
                  }}
                >
                  <img src={it.url!} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
