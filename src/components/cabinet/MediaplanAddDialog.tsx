import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Film, FolderOpen, Images, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import {
  listGeneratedContent,
  scheduleGeneratedContent,
  type GeneratedItem,
} from "@/lib/content.functions";
import { rescheduleCalendarReel } from "@/lib/calendar-reel.functions";
import { isCarouselBackground, parseDoc } from "@/lib/carousel";
import { importedSlideUrls } from "@/lib/carousel-import-view";
import { readCarouselPublishMeta } from "@/lib/carousel-publish";
import {
  canPublishItem,
  defaultPublishTargets,
  type ConnectedNetworks,
  type PublishNetwork,
} from "@/lib/publish-targets";
import { accountCovered, lockedNetworks } from "@/lib/account-addons";
import {
  accountsFromPublications,
  hasAccountTimeConflict,
  platformAccount,
  type BusySlot,
} from "@/lib/account-time-conflict";
import {
  formatPlanLabel,
  generatedPlannedAt,
  isFutureSlot,
  mskDateKey,
  mskDayOffset,
  mskIso,
  mskParts,
} from "@/lib/mediaplan-send";
import { cleanGeneratedTitle } from "@/lib/mediaplan-generated-item";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { publishErrorMessage } from "@/lib/publish-status";
import { usePublishAccess } from "./publish-access-context";
import { CarouselImportDialog } from "./CarouselImportDialog";
import { CarouselPublishDialog } from "./CarouselPublishDialog";
import { errorLabels } from "./CalendarReelCard";

type Entry = {
  key: string;
  title: string;
  kind: "video" | "carousel";
  preview: string;
  video: string;
  plannedAt: string | null;
  createdAt: string;
} & ({ reel: CabinetCalendarItem; gen?: never } | { gen: GeneratedItem; reel?: never });

export type MediaplanAddPublish = (p: {
  id: string;
  batchId: string;
  platforms: PublishNetwork[];
  accountIds?: string[];
  mode: "schedule";
}) => Promise<{ ok: true } | { ok: false; error: string }>;

const NETWORK = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" } as const;
const PAGE = 20;

function Thumb({ entry }: { entry: Entry }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-[var(--pill)] text-muted-foreground">
      {entry.preview && !failed ? (
        <img
          src={resolveBrowserStorageUrl(entry.preview)}
          alt=""
          loading="lazy"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : entry.video && !failed ? (
        <video
          src={resolveBrowserStorageUrl(entry.video)}
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover"
          aria-hidden="true"
          onError={() => setFailed(true)}
        />
      ) : entry.kind === "carousel" ? (
        <Images className="size-5" aria-hidden="true" />
      ) : (
        <Film className="size-5" aria-hidden="true" />
      )}
    </span>
  );
}

export function MediaplanAddDialog({
  items,
  initialGenerated,
  day,
  slots,
  connected,
  onPublish,
  canUploadVideo,
  onUploadVideo,
  onClose,
  onReelPlanned,
  onGeneratedLoaded,
  onGeneratedUpdated,
}: {
  items: CabinetCalendarItem[];
  initialGenerated: GeneratedItem[];
  day: string | null;
  slots: readonly string[];
  connected?: ConnectedNetworks | undefined;
  onPublish?: MediaplanAddPublish | undefined;
  canUploadVideo: boolean;
  onUploadVideo: () => void;
  onClose: () => void;
  onReelPlanned: (id: string, scheduledFor: string) => void;
  onGeneratedLoaded: (items: GeneratedItem[]) => void;
  onGeneratedUpdated: (item: GeneratedItem) => void;
}) {
  const t = useT();
  const tr = (ru: string, en: string) => (t.locale.startsWith("en") ? en : ru);
  const access = usePublishAccess();
  const [view, setView] = useState<
    "menu" | "list" | "schedule" | "carousel" | "import" | "importLoading"
  >("menu");
  const [generated, setGenerated] = useState<GeneratedItem[]>(initialGenerated);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<"all" | "video" | "carousel">("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const alive = useRef(true);
  const imported = useRef(false);

  const networks = connected ?? { instagram: null, tiktok: null };
  const locked = lockedNetworks(networks, access);
  const accountChoices = (access.socialAccounts ?? []).filter(
    (acc) =>
      (acc.platform === "instagram" || acc.platform === "tiktok") &&
      Boolean(networks[acc.platform as "instagram" | "tiktok"] ?? true),
  );
  const choices = [
    ...accountChoices.map((acc) => ({
      key: "account:" + acc.id,
      id: acc.id as string | null,
      platform: acc.platform as PublishNetwork,
      username: acc.username,
      locked: !accountCovered(access, acc.id),
    })),
    ...defaultPublishTargets(networks)
      .filter((n) => n === "facebook" || !accountChoices.some((acc) => acc.platform === n))
      .map((n) => ({
        key: "network:" + n,
        id: null as string | null,
        platform: n,
        username: networks[n]?.username ?? "",
        locked: locked.includes(n),
      })),
  ];
  const [chosen, setChosen] = useState<string[]>(() =>
    choices.filter((c) => !c.locked).map((c) => c.key),
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await listGeneratedContent();
      if (!res?.ok) throw new Error("load failed");
      if (alive.current) {
        setGenerated(res.items);
        onGeneratedLoaded(res.items);
      }
      return res.items;
    } catch {
      if (alive.current) setLoadError(true);
      return null;
    } finally {
      if (alive.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    for (const it of items) {
      if (!it.url || it.approved === false || !canPublishItem(it.publishStatus)) continue;
      if (
        (it.publications ?? []).some((p) =>
          ["scheduled", "publishing", "published"].includes(p.status),
        )
      )
        continue;
      out.push({
        key: "reel:" + it.id,
        title: it.hook || it.caption || (t.locale.startsWith("en") ? "Video" : "Ролик"),
        kind: "video",
        preview: it.coverUrl || it.posterUrl || "",
        video: it.url,
        plannedAt: it.scheduledFor || null,
        createdAt: it.createdAt || "",
        reel: it,
      });
    }
    for (const g of generated) {
      if (g.hidden || isCarouselBackground(g)) continue;
      if (g.kind === "image") continue;
      const doc = g.kind === "carousel" ? parseDoc(g.params["carousel"]) : null;
      if (g.kind === "carousel") {
        if (g.status === "failed" || !doc) continue;
        const meta = readCarouselPublishMeta(g.params);
        if (["scheduled", "publishing", "published", "partial"].includes(meta.status)) continue;
      } else if (g.status !== "ready" || !g.url) continue;
      const fallback =
        g.kind === "carousel"
          ? t.locale.startsWith("en")
            ? "Carousel"
            : "Карусель"
          : t.locale.startsWith("en")
            ? "Video"
            : "Ролик";
      out.push({
        key: "gen:" + g.id,
        title: cleanGeneratedTitle(doc?.slides[0]?.title || g.prompt || fallback),
        kind: g.kind === "carousel" ? "carousel" : "video",
        preview:
          g.kind === "carousel"
            ? importedSlideUrls(g.params)[0] || g.posterUrl || doc?.slides[0]?.photoUrl || ""
            : g.posterUrl || "",
        video: g.kind === "carousel" ? "" : g.url || "",
        plannedAt: generatedPlannedAt(g.params),
        createdAt: g.createdAt || "",
        gen: g,
      });
    }
    const now = Date.now();
    const planned = (e: Entry) => Boolean(e.plannedAt && Date.parse(e.plannedAt) > now);
    return out.sort(
      (a, b) =>
        Number(planned(a)) - Number(planned(b)) ||
        (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
    );
  }, [items, generated, t.locale]);

  const filtered = entries.filter(
    (e) =>
      (filter === "all" || e.kind === filter) &&
      e.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const publishable = Boolean(selected?.reel?.batchId && onPublish);
  const chosenAccounts = choices.filter((c) => !c.locked && chosen.includes(c.key));
  const busySlots: BusySlot[] = items
    .filter((it) => it.id !== selected?.reel?.id && it.scheduledFor)
    .map((it) => ({ at: it.scheduledFor, accounts: accountsFromPublications(it.publications) }));
  const targetAccounts = chosenAccounts.length
    ? chosenAccounts.map((c) =>
        c.id ? { id: c.id, platform: c.platform } : platformAccount(c.platform),
      )
    : null;
  const conflict = (iso: string | null) =>
    Boolean(
      iso &&
      selected?.reel &&
      hasAccountTimeConflict({ at: iso, accounts: targetAccounts, busy: busySlots }),
    );

  function initTime(entry: Entry, publishing: boolean) {
    const now = Date.now();
    const today = mskDateKey(now);
    const preferred = day && day >= today ? day : null;
    const others: BusySlot[] = items
      .filter((it) => it.id !== entry.reel?.id && it.scheduledFor)
      .map((it) => ({ at: it.scheduledFor, accounts: accountsFromPublications(it.publications) }));
    const targets = choices
      .filter((c) => !c.locked && chosen.includes(c.key))
      .map((c) => (c.id ? { id: c.id, platform: c.platform } : platformAccount(c.platform)));
    const days = preferred
      ? [preferred]
      : Array.from({ length: 14 }, (_, i) => mskDayOffset(now, i));
    if (!preferred && entry.plannedAt && isFutureSlot(entry.plannedAt, now)) {
      const p = mskParts(entry.plannedAt);
      setDate(p.date);
      setTime(p.time);
      return;
    }
    for (const d of days) {
      for (const s of slots.length ? slots : ["12:00"]) {
        const iso = mskIso(d, s);
        if (!iso || !isFutureSlot(iso, now)) continue;
        if (
          entry.reel &&
          hasAccountTimeConflict({
            at: iso,
            accounts: publishing && targets.length ? targets : null,
            busy: others,
          })
        )
          continue;
        setDate(d);
        setTime(s);
        return;
      }
    }
    setDate(preferred ?? mskDayOffset(now, 1));
    setTime(preferred ? "" : "12:00");
  }

  function openList() {
    setView("list");
    setError("");
    void load();
  }

  function choose(entry: Entry) {
    setSelected(entry);
    setError("");
    if (entry.gen?.kind === "carousel") {
      setView("carousel");
      return;
    }
    initTime(entry, Boolean(entry.reel?.batchId && onPublish));
    setView("schedule");
  }

  async function afterImport(id: string) {
    imported.current = true;
    setView("importLoading");
    setError("");
    const list = await load();
    if (!alive.current) return;
    const g = list?.find((x) => x.id === id);
    const doc = g ? parseDoc(g.params["carousel"]) : null;
    if (g && doc) {
      const meta = readCarouselPublishMeta(g.params);
      if (["scheduled", "publishing", "published", "partial"].includes(meta.status)) {
        toast(
          tr(
            "Эта карусель уже запланирована или опубликована",
            "This carousel is already scheduled or published",
          ),
        );
        onClose();
        return;
      }
      setSelected({
        key: "gen:" + g.id,
        title: cleanGeneratedTitle(doc.slides[0]?.title || g.prompt || tr("Карусель", "Carousel")),
        kind: "carousel",
        preview: importedSlideUrls(g.params)[0] || "",
        video: "",
        plannedAt: generatedPlannedAt(g.params),
        createdAt: g.createdAt,
        gen: g,
      });
      setView("carousel");
    } else {
      setView("list");
      setFilter("carousel");
      toast.error(
        tr(
          "Карусель сохранена в «Мой контент». Обнови список, чтобы запланировать её.",
          "The carousel is saved in My content. Refresh the list to schedule it.",
        ),
      );
    }
  }

  const closeImport = useCallback(() => {
    if (imported.current) {
      imported.current = false;
      return;
    }
    setView("menu");
  }, []);

  const iso = mskIso(date, time);
  const today = mskDateKey(Date.now());
  const maxDate = mskDayOffset(Date.now(), 90);
  const availableChoices = choices.filter((c) => !c.locked);
  const needsAccounts = publishable && availableChoices.length > 0;
  const timeTaken = conflict(iso);
  const validTime = Boolean(
    iso && isFutureSlot(iso, Date.now()) && Date.parse(iso) <= Date.now() + 90 * 86400000,
  );
  const missingAccounts = needsAccounts && chosenAccounts.length === 0;

  async function save() {
    if (!selected || lock.current) return;
    if (!iso || !validTime) {
      setError(
        tr(
          "Выбери время в будущем, не позже чем через 90 дней.",
          "Choose a future time within the next 90 days.",
        ),
      );
      return;
    }
    if (timeTaken) {
      setError(
        tr(
          "Это время уже занято. Выбери другое время.",
          "This time is already taken. Choose another time.",
        ),
      );
      return;
    }
    if (missingAccounts) {
      setError(tr("Выбери хотя бы один аккаунт.", "Choose at least one account."));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    let saved = false;
    try {
      if (selected.reel) {
        const reel = selected.reel;
        const res = await rescheduleCalendarReel({
          data: { outputId: reel.id, scheduledFor: iso },
        });
        if (!res?.ok) {
          const code = res && !res.ok ? res.error : "";
          setError(
            code === "busy"
              ? tr(
                  "Это время уже занято. Выбери другое время.",
                  "This time is already taken. Choose another time.",
                )
              : code === "past"
                ? tr(
                    "Выбери время в будущем, не позже чем через 90 дней.",
                    "Choose a future time within the next 90 days.",
                  )
                : code === "locked"
                  ? tr(
                      "Этот ролик уже запланирован или опубликован.",
                      "This video is already scheduled or published.",
                    )
                  : tr("Не получилось сохранить. Попробуй ещё раз.", "Could not save. Try again."),
          );
          return;
        }
        saved = true;
        onReelPlanned(reel.id, res.scheduledFor);
        if (publishable && onPublish && reel.batchId && chosenAccounts.length) {
          const picked = chosenAccounts.filter((c) => c.id).map((c) => c.id!);
          const platforms = [...new Set(chosenAccounts.map((c) => c.platform))];
          const pub = await onPublish({
            id: reel.id,
            batchId: reel.batchId,
            platforms,
            ...(picked.length ? { accountIds: picked } : {}),
            mode: "schedule",
          });
          if (!pub.ok) {
            const message = publishErrorMessage(pub.error, errorLabels(t)).replace(/[—–]/g, "-");
            setError(
              tr(
                "Ролик стоит в медиаплане, но отправить его в очередь публикации не получилось. ",
                "The video is in your plan, but it could not be queued for publishing. ",
              ) + message,
            );
            return;
          }
        }
      } else if (selected.gen) {
        const res = await scheduleGeneratedContent({
          data: { id: selected.gen.id, scheduledFor: iso },
        });
        if (!res?.ok) {
          setError(tr("Не получилось сохранить. Попробуй ещё раз.", "Could not save. Try again."));
          return;
        }
        onGeneratedUpdated({
          ...selected.gen,
          params: { ...selected.gen.params, mediaplan_at: res.scheduledFor ?? iso },
        });
      }
      toast.success(
        tr("Добавлено в медиаплан - ", "Added to your plan - ") + formatPlanLabel(iso, t.locale),
      );
      onClose();
    } catch {
      setError(
        saved
          ? tr(
              "Ролик стоит в медиаплане. Проверь статус публикации перед повторной попыткой.",
              "The video is in your plan. Check its publishing status before trying again.",
            )
          : tr(
              "Не получилось сохранить. Проверь медиаплан перед повторной попыткой.",
              "Could not save. Check your plan before trying again.",
            ),
      );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  if (view === "import") {
    return (
      <CarouselImportDialog
        open
        locale={t.locale}
        onClose={closeImport}
        onImported={(id) => void afterImport(id)}
        forMediaplan
      />
    );
  }

  if (view === "carousel" && selected?.gen) {
    const g = selected.gen;
    const doc = parseDoc(g.params["carousel"]);
    if (doc) {
      return (
        <CarouselPublishDialog
          open
          contentId={g.id}
          doc={doc}
          params={g.params}
          locale={t.locale}
          initialMode="schedule"
          initialDay={day && day >= today ? day : undefined}
          onClose={onClose}
          onBack={() => {
            setView("list");
            if (!entries.some((e) => e.key === selected.key)) void load();
          }}
          onPlanWithoutAccounts={() => {
            initTime(selected, false);
            setView("schedule");
          }}
          onPublished={(nextParams) => {
            const updated = { ...g, params: nextParams as GeneratedItem["params"] };
            onGeneratedUpdated(updated);
          }}
          onDone={(mode) => {
            toast.success(
              mode === "schedule"
                ? tr("Карусель добавлена в медиаплан", "Carousel added to your plan")
                : tr("Карусель отправлена на публикацию", "Carousel sent for publication"),
            );
            onClose();
          }}
        />
      );
    }
  }

  const field =
    "mt-1 block h-11 w-full min-w-0 max-w-full appearance-none rounded-xl border border-border bg-background px-3 text-base text-foreground";
  const chip = (active: boolean) =>
    cn(
      "h-9 shrink-0 cursor-pointer rounded-full border border-border px-3 text-[13px] font-semibold disabled:cursor-default disabled:opacity-40",
      active
        ? "border-foreground bg-foreground text-background"
        : "bg-[var(--pill)] text-foreground hover:bg-muted",
    );
  const options = [
    {
      id: "content",
      icon: FolderOpen,
      title: tr("Выбрать из «Моего контента»", "Choose from My content"),
      hint: tr(
        "Готовый ролик или карусель - выбери дату, время и аккаунты",
        "A ready video or carousel - choose the date, time and accounts",
      ),
      action: openList,
      disabled: false,
    },
    {
      id: "video",
      icon: Upload,
      title: tr("Загрузить свой ролик", "Upload your video"),
      hint: canUploadVideo
        ? tr(
            "Видео MP4 - загрузи и сразу запланируй выход",
            "MP4 video - upload it and schedule it right away",
          )
        : tr("Загрузка видео сейчас недоступна", "Video upload is currently unavailable"),
      action: onUploadVideo,
      disabled: !canUploadVideo,
    },
    {
      id: "carousel",
      icon: Images,
      title: tr("Загрузить готовую карусель", "Upload a ready carousel"),
      hint: tr("От 2 до 20 слайдов JPG или PNG", "2 to 20 JPG or PNG slides"),
      action: () => {
        imported.current = false;
        setView("import");
      },
      disabled: false,
    },
  ];

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !lock.current) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-[480px] gap-3 overflow-x-hidden overflow-y-auto rounded-2xl border border-border bg-card p-4 text-foreground sm:p-5"
        data-testid="mediaplan-add-dialog"
      >
        {view !== "menu" && view !== "importLoading" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              setView(view === "schedule" ? "list" : "menu");
            }}
            className="inline-flex w-fit cursor-pointer items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {tr("Назад", "Back")}
          </button>
        ) : null}
        <DialogTitle className="pr-7 text-[19px] font-semibold leading-tight text-foreground">
          {view === "list"
            ? tr("Мой контент", "My content")
            : view === "schedule"
              ? tr("Запланировать выход", "Schedule publication")
              : tr("Добавить в медиаплан", "Add to media plan")}
        </DialogTitle>
        <DialogDescription className="text-[13px] text-muted-foreground">
          {view === "list"
            ? tr("Выбери ролик или карусель.", "Choose a video or a carousel.")
            : view === "schedule"
              ? tr("Дата и время - по Москве.", "Date and time are in Moscow time.")
              : day && day >= today
                ? tr("Выбери, что добавить на ", "Choose what to add for ") +
                  formatPlanLabel(mskIso(day, "12:00")!, t.locale).split(",")[0]
                : tr(
                    "Выбери, что добавить к своим публикациям.",
                    "Choose what to add to your publications.",
                  )}
        </DialogDescription>

        {view === "menu" ? (
          <div className="mt-1 flex min-w-0 flex-col gap-2">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                disabled={o.disabled}
                onClick={o.action}
                data-testid={"mediaplan-add-" + o.id}
                className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl border border-border bg-[var(--pill)] p-3 text-left text-foreground transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-50"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background">
                  <o.icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">{o.title}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">
                    {o.hint}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        ) : null}

        {view === "importLoading" ? (
          <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {tr("Открываю карусель...", "Opening the carousel...")}
          </p>
        ) : null}

        {view === "list" ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={tr("Вид контента", "Content type")}
            >
              {(
                [
                  ["all", tr("Все", "All")],
                  ["video", tr("Ролики", "Videos")],
                  ["carousel", tr("Карусели", "Carousels")],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  className={chip(filter === id)}
                  onClick={() => {
                    setFilter(id);
                    setLimit(PAGE);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {entries.length > 5 || query ? (
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(PAGE);
                }}
                aria-label={tr("Поиск по моему контенту", "Search my content")}
                placeholder={tr("Поиск", "Search")}
                className={cn(field, "mt-0")}
              />
            ) : null}
            {loadError ? (
              <div
                role="alert"
                className="rounded-xl border border-border p-3 text-[13px] text-foreground"
              >
                {tr(
                  "Не получилось загрузить часть контента.",
                  "Could not load some of your content.",
                )}{" "}
                <button
                  type="button"
                  className="cursor-pointer underline"
                  onClick={() => void load()}
                >
                  {tr("Повторить", "Retry")}
                </button>
              </div>
            ) : null}
            {loading ? (
              <p
                role="status"
                className="flex items-center gap-2 text-[13px] text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                {tr("Загружаю контент...", "Loading content...")}
              </p>
            ) : null}
            {filtered.length ? (
              <ul className="flex min-w-0 flex-col gap-2" data-testid="mediaplan-add-list">
                {filtered.slice(0, limit).map((e) => (
                  <li key={e.key} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => choose(e)}
                      data-testid={"mediaplan-add-item-" + e.key}
                      className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background p-2 text-left text-foreground hover:bg-muted"
                    >
                      <Thumb entry={e} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[14px] font-medium [overflow-wrap:anywhere]">
                          {e.title}
                        </span>
                        <span className="mt-1 block text-[12px] text-muted-foreground">
                          {e.kind === "carousel"
                            ? tr("Карусель", "Carousel")
                            : tr("Ролик", "Video")}
                          {e.plannedAt && Date.parse(e.plannedAt) > Date.now()
                            ? " · " +
                              tr("в плане ", "planned ") +
                              formatPlanLabel(e.plannedAt, t.locale)
                            : ""}
                        </span>
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : !loading ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-[13px] text-muted-foreground">
                {query
                  ? tr("Ничего не нашлось.", "Nothing found.")
                  : tr(
                      "Здесь пока нет готового контента. Вернись назад и загрузи свой ролик или карусель.",
                      "There is no ready content here yet. Go back and upload your video or carousel.",
                    )}
              </p>
            ) : null}
            {filtered.length > limit ? (
              <Button
                type="button"
                variant="outline"
                className="w-full rounded-full"
                onClick={() => setLimit((n) => n + PAGE)}
              >
                {tr("Показать ещё", "Show more")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {view === "schedule" && selected ? (
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <Thumb entry={selected} />
              <p className="line-clamp-3 min-w-0 text-[14px] font-medium [overflow-wrap:anywhere]">
                {selected.title}
              </p>
            </div>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <label className="min-w-0 text-[13px]">
                {tr("Дата", "Date")}
                <input
                  type="date"
                  min={today}
                  max={maxDate}
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setError("");
                  }}
                  className={field}
                />
              </label>
              <label className="min-w-0 text-[13px]">
                {tr("Время (МСК)", "Time (Moscow)")}
                <input
                  type="time"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value);
                    setError("");
                  }}
                  className={field}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {slots.map((s) => {
                const at = mskIso(date, s);
                const disabled = !at || !isFutureSlot(at, Date.now()) || conflict(at);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={time === s}
                    disabled={disabled}
                    className={chip(time === s)}
                    onClick={() => {
                      setTime(s);
                      setError("");
                    }}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            {timeTaken ? (
              <p role="alert" className="text-[13px] text-foreground">
                {tr(
                  "Это время уже занято. Выбери другое время.",
                  "This time is already taken. Choose another time.",
                )}
              </p>
            ) : null}

            {publishable ? (
              <div className="min-w-0">
                <p className="mb-2 text-[13px] font-semibold">
                  {tr("Куда публиковать", "Where to publish")}
                </p>
                {choices.length ? (
                  <div className="flex flex-col gap-1.5" data-testid="mediaplan-add-accounts">
                    {choices.map((c) => (
                      <label
                        key={c.key}
                        className={cn(
                          "flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-[13px]",
                          c.locked && "opacity-60",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-current"
                          disabled={c.locked}
                          checked={!c.locked && chosen.includes(c.key)}
                          onChange={(e) =>
                            setChosen((prev) =>
                              e.target.checked ? [...prev, c.key] : prev.filter((k) => k !== c.key),
                            )
                          }
                        />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {NETWORK[c.platform]} @{c.username.replace(/^@/, "")}
                          {c.locked
                            ? " - " + tr("активируй в «Модулях»", "activate in Modules")
                            : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : null}
                {!availableChoices.length ? (
                  <p className="mt-2 text-[12px] leading-snug text-muted-foreground">
                    {tr(
                      "Нет доступных аккаунтов. Ролик можно поставить в медиаплан, а опубликовать после подключения аккаунта в «Модулях».",
                      "No accounts are available. You can add the video to your plan and publish it after connecting an account in Modules.",
                    )}
                  </p>
                ) : null}
              </div>
            ) : selected.gen?.kind !== "carousel" ? (
              <p className="text-[12px] leading-snug text-muted-foreground">
                {tr(
                  "Видео появится в медиаплане на выбранное время как напоминание. Автоматически в соцсети оно не отправится.",
                  "The video will appear in your plan at the chosen time as a reminder. It will not be sent to social networks automatically.",
                )}
              </p>
            ) : null}

            {error ? (
              <p role="alert" className="text-[13px] text-foreground [overflow-wrap:anywhere]">
                {error}
              </p>
            ) : null}
            <Button
              type="button"
              className="h-11 w-full rounded-full bg-foreground text-background hover:bg-foreground/90"
              disabled={busy || !validTime || timeTaken || missingAccounts}
              onClick={() => void save()}
              data-testid="mediaplan-add-submit"
            >
              {busy ? tr("Сохраняю...", "Saving...") : tr("Запланировать", "Schedule")}
            </Button>
          </fieldset>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
