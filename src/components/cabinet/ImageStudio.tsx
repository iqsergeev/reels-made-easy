import type { PromptTemplate } from "@/lib/prompt-templates";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUp, Check, ChevronLeft, ChevronRight, Download, Image as ImageIcon, ImagePlus, Info, Layers, Loader2, Maximize2,
  Plus, RectangleHorizontal, RectangleVertical, Sparkles, Square, Upload, X, Coins,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { COMPOSER_BTN } from "@/lib/composer-buttons";
import {
  COUNT_OPTIONS,
  CONTENT_MODELS,
  IMAGE_ASPECTS,
  IMAGE_QUALITIES,
  contentModel,
  estimateCost,
  IMAGE_STUDIO_DEFAULT_MODEL,
  imageStudioDefaults,
  imageStudioSwitchModel,
  type GenerationSettings,
} from "@/lib/content-models";
import { uploadChatAttachment, storageRef } from "@/lib/chat-attachments";
import { createGeneration, listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { VoiceDictationButton, cancelVoiceDictation } from "./VoiceDictationButton";
import { CONFIRMED_AUTHOR_SOURCE, ProductionAuthorPicker } from "./ProductionAuthorPicker";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { accountHandle, type ChatAccount } from "@/lib/chat-account";
import { prepareImagePrompt } from "@/lib/production-author-copy.functions";
import { useLang } from "@/lib/i18n";

/**
 * Редактор «Картинки» (1.442): лента как в чате.
 * Запрос в поле ввода -> короткий пересказ и карточка генерации (референс, запрос, модель, качество, размер,
 * формат, количество, цена) -> «Создать» -> картинки появляются в ленте, по нажатию - просмотр во весь экран.
 * Генерация та же, что раньше (createGeneration: подписка или админ, лимит в сутки), готовое - в «Готовом контенте».
 */

export type StudioRef = { name: string; ref: string; preview?: string | undefined };

type Draft = { modelId: string; settings: GenerationSettings; prompt: string; ref: StudioRef | null };

export type StudioTurn = {
  key: string;
  prompt: string;
  /** Формат на момент отправки - для пересказа. */
  aspect: string;
  phase: "draft" | "creating" | "sent";
  draft: Draft;
  ids: string[];
  authorLabel?: string;
};

const IMAGE_MODELS = CONTENT_MODELS.filter((m) => m.group === "image");
const HISTORY_TURNS = 5;

/** Последние генерации картинок -> ходы ленты (один запуск = один ход). */
export function historyTurns(items: GeneratedItem[], limit = HISTORY_TURNS): StudioTurn[] {
  const imgs = items
    .filter((i) => i.kind === "image" && !i.hidden && i.live)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const turns: (StudioTurn & { at: number; sig: string })[] = [];
  for (const it of imgs) {
    const at = Date.parse(it.createdAt) || 0;
    const sig = [it.model, it.prompt, it.aspect, String(it.params["size"] ?? "")].join("|");
    const last = turns[turns.length - 1];
    if (last && last.sig === sig && at - last.at < 120_000 && last.ids.length < 4) {
      last.ids.push(it.id);
      last.at = at;
      last.draft.settings.count = last.ids.length;
      continue;
    }
    const model = contentModel(it.model);
    const base = imageStudioDefaults(it.prompt);
    const size = typeof it.params["size"] === "string" ? (it.params["size"] as string) : base.size;
    turns.push({
      key: "h-" + it.id,
      prompt: it.prompt,
      aspect: it.aspect ?? base.aspect,
      phase: "sent",
      draft: { modelId: model.id, prompt: it.prompt, ref: null, settings: { ...base, size, aspect: it.aspect ?? base.aspect, count: 1 } },
      ids: [it.id],
      at,
      sig,
    });
  }
  return turns.slice(-limit).map(({ at: _a, sig: _s, ...t }) => t);
}

function ratio(aspect: string | null | undefined): string {
  const m = /^(\d+):(\d+)$/.exec(aspect ?? "");
  return m ? m[1] + " / " + m[2] : "4 / 5";
}

function AspectIcon({ aspect, className }: { aspect: string; className?: string }) {
  const m = /^(\d+):(\d+)$/.exec(aspect);
  const w = m ? Number(m[1]) : 1;
  const h = m ? Number(m[2]) : 1;
  const Icon = w === h ? Square : w > h ? RectangleHorizontal : RectangleVertical;
  return <Icon className={className ?? "size-3.5"} aria-hidden="true" />;
}

const chip =
  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-foreground/40 disabled:cursor-default disabled:hover:border-border";

function ChipMenu({
  label,
  icon,
  aria,
  title,
  disabled,
  testId,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  aria: string;
  title?: string;
  disabled?: boolean;
  testId?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (disabled)
    return (
      <span className={cn(chip, "cursor-default hover:border-border")} aria-label={aria + ": " + label} data-testid={testId}>
        {icon}
        {label}
      </span>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={chip} aria-label={aria + ": " + label} data-testid={testId}>
          {icon}
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" collisionPadding={12} className="w-[min(300px,calc(100vw-1.5rem))] p-1.5">
        {title ? <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div> : null}
        <div className="max-h-[min(360px,55dvh)] overflow-y-auto">{children(() => setOpen(false))}</div>
      </PopoverContent>
    </Popover>
  );
}

function MenuRow({ active, onClick, title, hint, icon, testId }: { active: boolean; onClick: () => void; title: string; hint?: string | undefined; icon?: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-testid={testId}
      className={cn("flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-muted", active && "bg-muted")}
    >
      {icon ? <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{title}</span>
        {hint ? <span className="block text-[12px] text-muted-foreground">{hint}</span> : null}
      </span>
      {active ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}

/** Выбор референса: загрузить файл или взять готовую картинку. */
function RefPicker({ open, onClose, onPick, gallery }: { open: boolean; onClose: () => void; onPick: (r: StudioRef) => void; gallery: GeneratedItem[] }) {
  const t = useT();
  const c = t.myContent;
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const { path } = await uploadChatAttachment(file);
      let preview: string | undefined;
      try {
        preview = URL.createObjectURL(file);
      } catch {
        preview = undefined;
      }
      onPick({ name: file.name, ref: storageRef(path), preview });
      onClose();
    } catch {
      toast.error(c.uploadError);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const list = gallery.filter((g) => g.kind === "image" && g.url && !g.hidden);
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl sm:max-w-[440px]">
          <DialogTitle>{c.slotTitle.refs}</DialogTitle>
          <DialogDescription>{c.slotLead}</DialogDescription>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-border p-4 text-center hover:border-foreground/40"
              data-testid="studio-ref-upload"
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
          <input ref={fileRef} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,image/heic" onChange={(e) => void onFile(e.target.files?.[0])} />
        </DialogContent>
      </Dialog>
      <Sheet open={pickOpen} onOpenChange={setPickOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-3xl px-4 pb-6 pt-4" aria-describedby={undefined}>
          <SheetTitle className="text-[16px] font-semibold">{c.pickTitle}</SheetTitle>
          {list.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-muted-foreground">{c.pickEmpty}</p>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {list.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className="aspect-square cursor-pointer overflow-hidden rounded-xl bg-muted"
                  onClick={() => {
                    onPick({ name: it.prompt.slice(0, 24) || contentModel(it.model).name, ref: it.url!, preview: it.url! });
                    setPickOpen(false);
                    onClose();
                  }}
                >
                  <img src={it.url!} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

function RefThumb({ value, onRemove, className }: { value: StudioRef; onRemove?: (() => void) | undefined; className?: string }) {
  const t = useT();
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted", className)} title={value.name}>
      {value.preview ? <img src={value.preview} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5 text-muted-foreground" aria-hidden="true" />}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t.myContent.studio.attachRemove}
          className="absolute right-1 top-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}

/** Карточка генерации: до «Создать» - всё правится, после - сворачивается в строку запроса и параметры. */
export function ImageGenerationCard({
  turn,
  gallery,
  onChange,
  onCreate,
}: {
  turn: StudioTurn;
  gallery: GeneratedItem[];
  onChange: (d: Draft) => void;
  onCreate: () => void;
}) {
  const t = useT();
  const c = t.myContent;
  const s = c.studio;
  const d = turn.draft;
  const model = contentModel(d.modelId);
  const cost = estimateCost(model, d.settings);
  const sent = turn.phase === "sent";
  const creating = turn.phase === "creating";
  const locked = sent || creating;
  const [refOpen, setRefOpen] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  // Поле промпта растёт под текст, чтобы строки не подрезались.
  useEffect(() => {
    const el = promptRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight + 2, 320) + "px";
  }, [d.prompt]);
  const setS = (patch: Partial<GenerationSettings>) => onChange({ ...d, settings: { ...d.settings, ...patch } });
  const sizes = model.sizes ?? ["1K"];
  return (
    <div className="w-full min-w-0 rounded-2xl border border-border bg-card" data-testid="studio-card" data-phase={turn.phase}>
      <div className="px-3 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{s.cardTitle}</div>
      <div className="flex min-w-0 flex-col gap-2 p-3 pt-2">
        {!sent && (
          <div className="flex justify-center gap-2" data-testid="studio-card-ref-row">
            {d.ref ? (
              <RefThumb value={d.ref} className="size-24" onRemove={locked ? undefined : () => onChange({ ...d, ref: null })} />
            ) : (
              <button
                type="button"
                disabled={locked}
                onClick={() => setRefOpen(true)}
                className="inline-flex size-24 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/50 text-[12px] font-semibold text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                aria-label={s.refAdd}
                data-testid="studio-card-ref"
              >
                <ImagePlus className="size-5" aria-hidden="true" />
                {s.refSlot}
              </button>
            )}
          </div>
        )}
        {sent ? (
          <p className="rounded-xl bg-muted px-3 py-2 text-[14px] text-muted-foreground [overflow-wrap:anywhere]" data-testid="studio-card-prompt-text">
            {d.prompt}
          </p>
        ) : (
          <textarea
            ref={promptRef}
            value={d.prompt}
            disabled={locked}
            maxLength={4000}
            onChange={(e) => onChange({ ...d, prompt: e.target.value })}
            aria-label={s.promptAria}
            rows={4}
            className="block min-h-[6.5rem] w-full min-w-0 resize-none overflow-y-auto rounded-xl bg-muted px-3 py-2.5 text-[16px] leading-normal outline-none lg:text-[14px]"
            data-testid="studio-card-prompt"
          />
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ChipMenu
            label={model.name}
            icon={<Sparkles className="size-3.5" aria-hidden="true" />}
            aria={c.modelAria}
            disabled={locked}
            testId="studio-chip-model"
          >
            {(close) =>
              IMAGE_MODELS.map((m) => (
                <MenuRow
                  key={m.id}
                  active={m.id === model.id}
                  title={m.name}
                  hint={c.modelDesc[m.id]}
                  testId={"studio-model-" + m.id}
                  onClick={() => {
                    if (m.id !== model.id) onChange({ ...d, modelId: m.id, settings: imageStudioSwitchModel(d.settings, m) });
                    close();
                  }}
                />
              ))
            }
          </ChipMenu>
          {model.quality && (
            <ChipMenu label={c.qualities[d.settings.quality]} icon={<Sparkles className="size-3.5" aria-hidden="true" />} aria={c.quality} disabled={locked} testId="studio-chip-quality">
              {(close) =>
                IMAGE_QUALITIES.map((q) => (
                  <MenuRow key={q} active={d.settings.quality === q} title={c.qualities[q]} hint={c.qualityHints[q]} onClick={() => { setS({ quality: q }); close(); }} />
                ))
              }
            </ChipMenu>
          )}
          <ChipMenu label={d.settings.size} icon={<Maximize2 className="size-3.5" aria-hidden="true" />} aria={c.size} disabled={locked} title={c.sizeSection} testId="studio-chip-size">
            {(close) =>
              sizes.map((sz) => (
                <MenuRow key={sz} active={d.settings.size === sz} title={sz} testId={"studio-size-" + sz} onClick={() => { setS({ size: sz }); close(); }} />
              ))
            }
          </ChipMenu>
          <ChipMenu
            label={d.settings.aspect}
            icon={<AspectIcon aspect={d.settings.aspect} />}
            aria={c.aspect}
            disabled={locked}
            title={c.aspectSection}
            testId="studio-chip-aspect"
          >
            {(close) =>
              IMAGE_ASPECTS.map((a) => (
                <MenuRow
                  key={a}
                  active={d.settings.aspect === a}
                  icon={<AspectIcon aspect={a} className="size-4" />}
                  title={a + " · " + (s.aspectNames[a] ?? "")}
                  hint={(s.aspectUses[a] ?? "").replace(/^./, (ch) => ch.toUpperCase())}
                  testId={"studio-aspect-" + a}
                  onClick={() => { setS({ aspect: a }); close(); }}
                />
              ))
            }
          </ChipMenu>
          <ChipMenu label={String(d.settings.count)} icon={<Layers className="size-3.5" aria-hidden="true" />} aria={s.count} disabled={locked} title={c.countSection} testId="studio-chip-count">
            {(close) => (
              <div className="grid grid-cols-4 gap-1 p-1">
                {COUNT_OPTIONS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={d.settings.count === n}
                    data-testid={"studio-count-" + n}
                    onClick={() => { setS({ count: n }); close(); }}
                    className={cn("h-9 cursor-pointer rounded-lg border text-[14px] font-semibold", d.settings.count === n ? "border-foreground bg-foreground text-background" : "border-border")}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
          </ChipMenu>
          {!sent && (
            <div className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-muted p-0.5">
              <span
                className="inline-flex h-8 items-center gap-1 pl-2.5 pr-1.5 text-[13px] font-semibold"
                title={c.costHint}
                aria-label={c.costAria(cost)}
                data-testid="studio-cost"
              >
                <Coins className="size-3.5" aria-hidden="true" />
                {cost}
              </span>
              <button
                type="button"
                onClick={onCreate}
                disabled={locked || !d.prompt.trim()}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-peach px-3.5 text-[13px] font-semibold text-peach-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
                data-testid="studio-create"
              >
                {creating ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                {s.create}
                {creating ? null : <ArrowUp className="size-3.5" aria-hidden="true" />}
              </button>
            </div>
          )}
        </div>
      </div>
      <RefPicker open={refOpen} onClose={() => setRefOpen(false)} onPick={(r) => onChange({ ...d, ref: r })} gallery={gallery} />
    </div>
  );
}

/** Просмотр во весь экран: «Скачать», «Инфо», «Закрыть»; Esc и клик по фону закрывают, стрелки листают. */
export function ImageLightbox({ list, index, onIndex, onClose }: { list: GeneratedItem[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  const t = useT();
  const s = t.myContent.studio;
  const [info, setInfo] = useState(false);
  const item = index !== null ? list[index] : undefined;
  const many = list.length > 1;
  useEffect(() => {
    if (index === null || !many) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onIndex((index + 1) % list.length);
      if (e.key === "ArrowLeft") onIndex((index - 1 + list.length) % list.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, many, list.length, onIndex]);
  const btn = "inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20";
  return (
    <Dialog open={Boolean(item)} onOpenChange={(o) => { if (!o) { setInfo(false); onClose(); } }}>
      <DialogContent
        className="left-0 top-0 flex h-[100dvh] w-full max-w-full translate-x-0 translate-y-0 items-center justify-center border-0 bg-transparent p-0 shadow-none sm:rounded-none data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 [&>button:last-child]:hidden"
        aria-describedby={undefined}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        data-testid="studio-lightbox"
      >
        <DialogTitle className="sr-only">{s.open}</DialogTitle>
        {item?.url ? (
          <img src={item.url} alt="" className="max-h-[calc(100dvh-7rem)] max-w-[calc(100vw-1.5rem)] rounded-xl object-contain lg:max-h-[calc(100dvh-3rem)] lg:max-w-[calc(100vw-10rem)]" />
        ) : null}
        <div className="absolute right-3 top-3 flex gap-2 pt-[env(safe-area-inset-top)]">
          <a href={item?.url ?? undefined} download target="_blank" rel="noreferrer" className={btn} aria-label={s.download} title={s.download} data-testid="studio-lightbox-download">
            <Download className="size-[18px]" aria-hidden="true" />
          </a>
          <button type="button" className={cn(btn, info && "bg-white/30")} aria-label={s.info} title={s.info} aria-pressed={info} onClick={() => setInfo((v) => !v)} data-testid="studio-lightbox-info">
            <Info className="size-[18px]" aria-hidden="true" />
          </button>
          <button type="button" className={btn} aria-label={s.close} title={s.close} onClick={onClose} data-testid="studio-lightbox-close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {many && index !== null ? (
          <>
            <button type="button" className={cn(btn, "absolute left-3 top-1/2 -translate-y-1/2")} aria-label={s.prev} onClick={() => onIndex((index - 1 + list.length) % list.length)}>
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button type="button" className={cn(btn, "absolute right-3 top-1/2 -translate-y-1/2")} aria-label={s.next} onClick={() => onIndex((index + 1) % list.length)}>
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </>
        ) : null}
        {info && item ? (
          <div className="absolute inset-x-3 bottom-3 max-h-[40dvh] overflow-y-auto rounded-2xl bg-black/80 p-4 text-[13px] text-white lg:left-auto lg:right-3 lg:top-16 lg:bottom-auto lg:w-[320px]" data-testid="studio-lightbox-panel">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-white/60">{s.infoPrompt}</div>
            <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.prompt}</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-white/60">{s.infoModel}</dt>
              <dd>{contentModel(item.model).name}</dd>
              <dt className="text-white/60">{s.infoSize}</dt>
              <dd>{String(item.params["size"] ?? "1K")}</dd>
              <dt className="text-white/60">{s.infoFormat}</dt>
              <dd>{item.aspect ?? ""}</dd>
            </dl>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ResultTiles({ turn, items, onOpen }: { turn: StudioTurn; items: Record<string, GeneratedItem>; onOpen: (id: string) => void }) {
  const t = useT();
  const s = t.myContent.studio;
  const list = turn.ids.map((id) => items[id]).filter((x): x is GeneratedItem => Boolean(x));
  if (!list.length) return null;
  return (
    <div className={cn("grid w-full max-w-[420px] gap-2", list.length === 1 ? "max-w-[260px] grid-cols-1" : "grid-cols-2")} data-testid="studio-results">
      {list.map((it) => {
        const ready = it.status === "ready" && it.url;
        const failed = it.status === "failed";
        return ready ? (
          <button
            key={it.id}
            type="button"
            onClick={() => onOpen(it.id)}
            aria-label={s.open}
            className="block w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted"
            style={{ aspectRatio: ratio(it.aspect) }}
            data-testid="studio-result"
          >
            <img src={it.url!} alt="" className="size-full object-cover" />
          </button>
        ) : (
          <div
            key={it.id}
            className={cn("flex w-full flex-col items-center justify-center gap-1.5 rounded-xl bg-muted p-3 text-center text-[12px] font-semibold text-muted-foreground", !failed && "animate-pulse")}
            style={{ aspectRatio: ratio(it.aspect) }}
            data-testid={failed ? "studio-result-failed" : "studio-result-pending"}
          >
            {failed ? null : <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
            {failed ? s.failed : s.generating}
          </div>
        );
      })}
    </div>
  );
}

export function ImageStudio({
  authorAccounts = [],
  initialTemplate = null,
}: {
  authorAccounts?: readonly ChatAccount[];
  initialTemplate?: PromptTemplate | null;
}) {
  const t = useT();
  const { lang } = useLang();
  const c = t.myContent;
  const s = c.studio;
  const [turns, setTurns] = useState<StudioTurn[]>([]);
  const [items, setItems] = useState<Record<string, GeneratedItem>>({});
  const [all, setAll] = useState<GeneratedItem[]>([]);
  const [text, setText] = useState("");
  const [authorId, setAuthorId] = useState("");
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const availableAccounts = useRef(authorAccounts);
  availableAccounts.current = authorAccounts;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [attach, setAttach] = useState<StudioRef | null>(null);
  const [refOpen, setRefOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ list: GeneratedItem[]; index: number } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const presetRef = useRef<string | null>(null);
  const pickTemplate = (tpl: PromptTemplate) => {
    const prompt = tpl.prompt[lang === "en" ? "en" : "ru"];
    setText(prompt);
    presetRef.current = tpl.aspect;
    window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(prompt.length, prompt.length);
      el.scrollTop = el.scrollHeight;
    }, 0);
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
    presetRef.current = initialTemplate.aspect;
    window.setTimeout(() => void sendRef.current(initialTemplate.prompt[lang === "en" ? "en" : "ru"]), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplate]);

  const applyList = useCallback((list: GeneratedItem[], initial: boolean) => {
    setAll(list);
    setItems((prev) => {
      const next = { ...prev };
      for (const it of list) next[it.id] = it;
      return next;
    });
    if (initial) setTurns((cur) => [...historyTurns(list), ...cur]);
  }, []);

  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok && !loaded.current) {
          loaded.current = true;
          applyList(res.items, true);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [applyList]);

  const pending = turns.some((tr) => tr.ids.some((id) => {
    const it = items[id];
    return !it || it.status === "queued" || it.status === "processing";
  }));
  useEffect(() => {
    if (!pending) return;
    let alive = true;
    const id = window.setInterval(() => {
      listGeneratedContent()
        .then((res) => {
          if (alive && res.ok) applyList(res.items, false);
        })
        .catch(() => undefined);
    }, 4000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pending, applyList]);

  const scrollEnd = () => window.setTimeout(() => endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" }), 50);

  const send = async (value?: string) => {
    const prompt = (value ?? text).trim();
    const ownMemory = authorId === CONFIRMED_AUTHOR_SOURCE;
    const account = selectedProductionAccount(authorAccounts, authorId);
    if ((!prompt && !ownMemory && !account) || preparingRef.current) return;
    cancelVoiceDictation();
    let editablePrompt = prompt;
    const source = ownMemory ? { kind: "author" as const }
      : account ? { kind: "instagram" as const, accountId: account.id }
      : null;
    if (source) {
      preparingRef.current = true;
      setPreparing(true);
      try {
        const draft = await prepareImagePrompt({ data: { source, brief: prompt, lang } });
        if (!mounted.current || (account && !selectedProductionAccount(availableAccounts.current, account.id))) return;
        if (!draft.ok) {
          toast.error(ownMemory
            ? lang === "en" ? "Confirm your author profile in the knowledge base about you first." : "Сначала подтверди профиль автора в «Базе знаний о тебе»."
            : lang === "en" ? "No usable knowledge base for this account. Select “Do not use” to continue with your text." : "Для этого аккаунта пока нет подходящей базы знаний о тебе. Выбери «Не использовать», чтобы продолжить со своим текстом.");
          return;
        }
        editablePrompt = draft.prompt;
      } catch {
        if (mounted.current) toast.error(c.error);
        return;
      } finally {
        preparingRef.current = false;
        if (mounted.current) setPreparing(false);
      }
    }
    const presetAspect = presetRef.current;
    presetRef.current = null;
    const base = imageStudioDefaults(prompt);
    const settings = presetAspect ? { ...base, aspect: presetAspect } : base;
    const turn: StudioTurn = {
      key: "t-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      prompt: prompt || (lang === "en" ? "Prepare a draft from the knowledge base about you" : "Подготовь черновик по базе знаний о тебе"),
      aspect: settings.aspect,
      phase: "draft",
      draft: { modelId: IMAGE_STUDIO_DEFAULT_MODEL, settings, prompt: editablePrompt, ref: attach },
      ids: [],
      ...(source ? { authorLabel: account
        ? (lang === "en" ? "Draft from the knowledge base of " : "Черновик по базе знаний о тебе ") + accountHandle(account)
        : lang === "en" ? "Draft from your author profile" : "Черновик по твоему профилю автора" } : {}),
    };
    setTurns((cur) => [...cur, turn]);
    setText("");
    setAttach(null);
    scrollEnd();
  };

  const update = (key: string, patch: Partial<StudioTurn>) => setTurns((cur) => cur.map((tr) => (tr.key === key ? { ...tr, ...patch } : tr)));

  const create = async (turn: StudioTurn) => {
    const d = turn.draft;
    const model = contentModel(d.modelId);
    const prompt = d.prompt.trim();
    if (!prompt || turn.phase !== "draft") return;
    update(turn.key, { phase: "creating" });
    try {
      const params: Record<string, string | number | boolean | string[]> = {
        size: d.settings.size,
        count: d.settings.count,
        ...(model.quality ? { quality: d.settings.quality } : {}),
        ...(d.ref ? { ref_refs: d.ref.ref } : {}),
      };
      const res = await createGeneration({ data: { model: model.id, prompt, aspect: d.settings.aspect, params } });
      if (!res.ok) {
        const msg =
          res.error === "subscription"
            ? c.needSubscription
            : res.error === "insufficient_credits"
              ? c.insufficientCredits
              : res.error === "already_in_progress"
                ? c.alreadyInProgress
                : res.error === "unavailable" || res.error === "not_configured" || res.error === "busy" || res.error === "later"
                ? c.unavailable
                : c.error;
        toast.error(msg);
        update(turn.key, { phase: "draft" });
        return;
      }
      if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") {
        updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
      }
      setItems((prev) => {
        const next = { ...prev };
        for (const it of res.items) next[it.id] = it;
        return next;
      });
      update(turn.key, { phase: "sent", ids: res.items.map((it) => it.id), draft: { ...d, prompt } });
      scrollEnd();
    } catch {
      toast.error(c.error);
      update(turn.key, { phase: "draft" });
    }
  };

  const openImage = (turn: StudioTurn, id: string) => {
    const list = turn.ids.map((x) => items[x]).filter((x): x is GeneratedItem => Boolean(x && x.status === "ready" && x.url));
    const index = list.findIndex((x) => x.id === id);
    if (index >= 0) setLightbox({ list, index });
  };

  const gallery = useMemo(() => all.filter((g) => g.kind === "image" && g.url && !g.hidden), [all]);
  const authorSelected = authorId === CONFIRMED_AUTHOR_SOURCE || Boolean(selectedProductionAccount(authorAccounts, authorId));
  sendRef.current = send;
  const sendLabel = authorSelected ? (lang === "en" ? "Prepare draft" : "Подготовить черновик") : s.send;

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col" data-testid="image-studio">
      <div className="flex min-w-0 flex-1 flex-col gap-4 pb-4" data-testid="studio-feed">
        {turns.length === 0 ? (
          <div className="mx-auto flex w-full max-w-[520px] flex-col items-center py-8 text-center" data-testid="studio-empty">
            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-muted">
              <ImageIcon className="size-6" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-[18px] font-bold lg:text-[22px]">{s.emptyTitle}</h2>
            <p className="mt-1 text-[13px] text-muted-foreground lg:text-[14px]">{s.emptyLead}</p>
            <div className="mt-4 flex w-full flex-col gap-2">
              {s.examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setText(ex)}
                  className="w-full cursor-pointer rounded-2xl border border-border bg-card px-3 py-2.5 text-left text-[13px] hover:border-foreground/30"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((tr) => (
            <div key={tr.key} className="flex min-w-0 flex-col gap-2" data-testid="studio-turn">
              <div className="ml-auto flex max-w-[85%] flex-col items-end gap-1.5">
                {tr.draft.ref && tr.phase === "sent" ? <RefThumb value={tr.draft.ref} className="size-16" /> : null}
                <p className="rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-[14px] [overflow-wrap:anywhere]" data-testid="studio-user-msg">
                  {tr.prompt}
                </p>
              </div>
              <p className="text-[14px] [overflow-wrap:anywhere]" data-testid="studio-restate">
                {s.restate(tr.aspect, s.aspectUses[tr.aspect] ?? "")}
              </p>
              {tr.authorLabel && (
                <p className="text-[13px] text-muted-foreground" data-testid="studio-author-source">
                  {tr.authorLabel}
                </p>
              )}
              <ImageGenerationCard
                turn={tr}
                gallery={gallery}
                onChange={(d) => update(tr.key, { draft: d })}
                onCreate={() => void create(tr)}
              />
              <ResultTiles turn={tr} items={items} onOpen={(id) => openImage(tr, id)} />
              {tr.phase === "sent" && tr.ids.length > 0 && !tr.key.startsWith("h-") ? (
                <p className="text-[12px] text-muted-foreground">{s.saved}</p>
              ) : null}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-0 z-30 -mx-1 bg-gradient-to-t from-background from-70% to-transparent px-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3" data-testid="studio-composer">
        <div className="mx-auto w-full max-w-[760px] rounded-[26px] border border-border bg-card p-2 shadow-lg">
          <ProductionAuthorPicker accounts={authorAccounts} value={authorId} onChange={setAuthorId} disabled={preparing} includeOwnAuthor />
          {attach ? (
            <div className="mb-1.5 flex px-1">
              <RefThumb value={attach} className="size-14" {...(!preparing ? { onRemove: () => setAttach(null) } : {})} />
            </div>
          ) : null}
          <textarea
            ref={inputRef}
            value={text}
            disabled={preparing}
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={s.placeholder}
            aria-label={s.placeholder}
            rows={1}
            className="block max-h-40 min-h-10 w-full min-w-0 resize-none bg-transparent px-2 py-2 text-[16px] leading-snug outline-none placeholder:text-muted-foreground [field-sizing:content]"
            data-testid="studio-input"
          />
          <div className="mt-1 flex items-center gap-1.5">
            <button type="button" className={COMPOSER_BTN} aria-label={s.attach} title={s.attach} onClick={() => setRefOpen(true)} disabled={preparing} data-testid="studio-attach">
              <Plus className="size-[18px]" aria-hidden="true" />
            </button>
            <div className="ml-auto flex items-center gap-1.5">
              {!preparing && <VoiceDictationButton value={text} onChange={setText} compact />}
              <button type="button" className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3.5 text-[14px] font-semibold text-background disabled:cursor-not-allowed disabled:opacity-40" aria-label={sendLabel} title={sendLabel} disabled={preparing || (!text.trim() && !authorSelected)} onClick={() => void send()} data-testid="studio-send">
                <span>{lang === "en" ? "Send" : "Отправить"}</span>
                <ArrowUp className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          </div>
          {preparing && <p role="status" className="mt-1 px-2 text-[13px] text-muted-foreground">{lang === "en" ? "Preparing your draft" : "Готовлю черновик"}</p>}
        </div>
      </div>

      <RefPicker open={refOpen} onClose={() => setRefOpen(false)} onPick={setAttach} gallery={gallery} />
      <ImageLightbox
        list={lightbox?.list ?? []}
        index={lightbox ? lightbox.index : null}
        onIndex={(i) => setLightbox((lb) => (lb ? { ...lb, index: i } : lb))}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
