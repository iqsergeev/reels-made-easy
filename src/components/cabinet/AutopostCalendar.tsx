import { ReadyUpload } from "./ReadyUpload";
import { MediaplanAddDialog } from "./MediaplanAddDialog";

import { ReelRescheduleControl } from "./ReelRescheduleControl";
import { ReelUnscheduleControl } from "./ReelUnscheduleControl";
import { accountsFromPublications } from "@/lib/account-time-conflict";
import { rescheduleCalendarReel, unscheduleCalendarReel } from "@/lib/calendar-reel.functions";
import type React from "react";
import { PageHeader } from "@/components/cabinet/PageHeader";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ContentFilter } from "@/lib/content-models";
import { ChevronLeft, Plus } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import {
  DEFAULT_SLOT_TIMES,
  formatSlotList,
  formatSlotDay,
  formatSlotTime,
  groupSlotsByDay,
  moscowDateKey,
  type SlotTimes,
} from "@/lib/calendar-slots";
import { calendarDaySearch, parseCalendarDay } from "@/lib/calendar-day";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { useServerFn } from "@tanstack/react-start";
import { saveCalendarReelCaption } from "@/lib/calendar-caption.functions";
import { CalendarReelCard, type CalendarDeleteResult } from "./CalendarReelCard";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { PostingSlotsEditor } from "./PostingSlotsEditor";
import { type AutopilotPanelState } from "./AutopilotPanel";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { AutopilotSupplyBanner } from "./AutopilotSupplyBanner";
import { ProfileGate } from "./ProfileGate";
import type { ProfileTarget } from "@/lib/profile-sections";
import { subscriptionDaysLeft, subscriptionRenewSoon } from "@/lib/subscription";
import { AccountHandleList, type HandleAccount } from "./AccountHandle";
import { MediaPlan } from "./MediaPlan";
import { AutopilotHoldNote, type AutopilotHold } from "./AutopilotHoldNote";
import { MyContent } from "./MyContent";
import { listGeneratedContent, scheduleGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { generatedPlannedAt, mskIso, mskParts } from "@/lib/mediaplan-send";
import { GENERATED_ITEM_ID_PREFIX, generatedToCalendarItem, type MediaplanCalendarItem } from "@/lib/mediaplan-generated-item";
import { GeneratedPlanCard } from "./GeneratedPlanCard";
import { ReelVideoOptionsRow, type SaveReelVideoOptions } from "./ReelVideoOptionsRow";
import type { PlanReels } from "./UnplannedReels";
import { keepsOriginalSound, type VideoOptions } from "@/lib/video-mode";
import type { ReelViewsResult } from "@/lib/reel-views.functions";
import { planStatus, publishedPostKeys, viewsKey, type PlanPlatform } from "@/lib/mediaplan";

/** Экран "calendar": «Мой контент» (ready; archive - старый адрес фильтра «Вышли») и «Медиаплан» (calendar). */
export type LibraryTab = "ready" | "calendar" | "archive";
export const LIBRARY_TABS: readonly LibraryTab[] = ["ready", "calendar", "archive"];


/** Кабинет крутится во внутреннем main, не в window: иначе шапка дня на телефоне уезжает под верхнюю панель. */
export function scrollCabinetMainToTop() {
  if (typeof window === "undefined") return;
  window.scrollTo({ top: 0 });
  const start =
    document.querySelector("[data-testid=mediaplan-day]") ?? document.querySelector("main");
  let el: HTMLElement | null = start instanceof HTMLElement ? start : document.body;
  while (el) {
    const cs = getComputedStyle(el);
    if (/(auto|scroll)/.test(cs.overflowY)) el.scrollTo({ top: 0 });
    el = el.parentElement;
  }
}

function historyDay(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const day = (state as { calendarDay?: unknown }).calendarDay;
  return typeof day === "string" ? day : null;
}

export function AutopostCalendar({
  admin = false,
  items,
  autopostActive,
  username = "",
  accounts = [],
  onOpenProfile,
  onOpenStats,
  onCreate,
  onOpenChat,
  headerRight,
  onAddReels,
  now,
  slots = DEFAULT_SLOT_TIMES,
  slotsEditable = false,
  onSlotsSaved,
  captionEditable = false,
  rewardEditable = false,
  captionTone = "ty",
  onCaptionSaved,
  subscriptionExpiresAt = null,
  onDeleteReel,
  tab: tabProp,
  onTab,
  contentFilter,
  initialOverlays = false,
  onOpenOverlays,
  onBackingsUploaded,
  onOpenProduction,
  connected,
  onPublish,
  music,
  autopilot,
  loadViews,
  onVideoOptionsSaved,
  saveVideoOptions,
  onPlan: _onPlan,
  onMoveReel,
  generatedItems,
  onReelPlanned,
}: {
  admin?: boolean;
  /** «В план» для подтверждённых роликов без слота (planReels). Блок «Ещё не в плане» в «Медиаплане» убран; проп оставлен для совместимости. */
  onPlan?: PlanReels;
  /** Перенос ролика на другой день недели в «Медиаплане» (drag-and-drop или кнопки переноса). */
  onMoveReel?: (id: string, targetDayKey: string) => Promise<{ ok: true } | { ok: false; error?: string }>;
  /** Опциональный список генераций (для тестов); без него грузится из кэша и сервера. */
  generatedItems?: GeneratedItem[];
  /** setReelVideoOptions: «Как выложить» у ролика в медиаплане. */
  saveVideoOptions?: SaveReelVideoOptions;
  /** Режим и музыка ролика сохранены в «Медиаплане» - родитель обновляет ролик в списке. */
  onVideoOptionsSaved?: (id: string, options: VideoOptions | null) => void;
  /** Просмотры вышедших роликов из кэша «Статистики». Без него цифр просмотров нет. */
  loadViews?: (p: { data: { postIds: string[] } }) => Promise<ReelViewsResult>;
  items: CabinetCalendarItem[];
  autopostActive: boolean;
  /** Конец оплаченного тарифа (только у платных): за пять дней до конца напоминаем продлить. */
  subscriptionExpiresAt?: string | null;
  username?: string;
  /** Подключённые аккаунты: в заголовке показываем площадку рядом с ником. */
  accounts?: HandleAccount[];
  /**
   * Instagram, тариф и продление живут в «Настройках профиля». Здесь — только строка
   * с кнопкой, которая открывает нужный раздел вкладки.
   */
  onOpenProfile: (section: ProfileTarget) => void;
  /** Карточка «Вышло» открывает раздел «Статистика» (?section=stats). */
  onOpenStats?: () => void;
  onCreate: () => void;
  /** «Мой контент»: баннер «Промпт может написать OKI» ведёт в «Чат». */
  onOpenChat?: () => void;
  /** Слот справа на линии заголовка «Медиаплана» (пилюля автопилота). */
  headerRight?: React.ReactNode;
  /** «Добавить ролики» в пустом дне (сегодня или позже): открыть «Студию». */
  onAddReels?: () => void;
  /** Для скриншотов и тестов; по умолчанию текущий момент. */
  now?: Date;
  /** Три времени публикации пользователя по Москве. */
  slots?: SlotTimes;
  /** false — колонки posting_slots ещё нет (до миграции 0015), время не сохранить. */
  slotsEditable?: boolean;
  /** Новое время сохранено (ролики уже перенесены на сервере). Без него редактор не показываем. */
  onSlotsSaved?: (slots: string[]) => void;
  /** false — колонки caption ещё нет (до миграции 0017), свою подпись не сохранить. */
  captionEditable?: boolean;
  /** false — колонки code_word_reward ещё нет (до миграции 0018). */
  rewardEditable?: boolean;
  captionTone?: "ty" | "vy";
  onCaptionSaved?: (p: { id: string; caption: string; codeWord: string; reward: string }) => void;
  /** Ролик поставлен в медиаплан из окна «+ Добавить». */
  onReelPlanned?: (id: string, scheduledFor: string) => void;
  /** «Удалить» в карточке ролика: сервер удаляет ролик, родитель убирает его из списка. */
  onDeleteReel?: (id: string) => Promise<CalendarDeleteResult>;
  /** Открытая вкладка «Моего контента». Без неё - своя: «Готовые ролики», а по ссылке на день - «Календарь». */
  tab?: LibraryTab;
  onTab?: (tab: LibraryTab) => void;
  /** С какой вкладки «Моего контента» открыть готовый контент. */
  contentFilter?: ContentFilter | undefined;
  /** Открыть «Мой контент» сразу на вкладке «Подложки». */
  initialOverlays?: boolean | undefined;
  /** Перейти к загрузке подложек. */
  onOpenOverlays?: (() => void) | undefined;
  onBackingsUploaded?: ((count: number) => void) | undefined;
  /** Вкладка «Производство» в «Моём контенте» (бывший «Цех»). */
  onOpenProduction?: (() => void) | undefined;
  connected?: ConnectedNetworks;
  onPublish?: (p: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    /** Конкретные аккаунты (несколько аккаунтов одной сети). */
    accountIds?: string[];
    mode: "now" | "schedule";
    music?: MusicChoice;
    reels?: InstagramReelsSetting;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Музыка из каталога Instagram в окне «Опубликовать». */
  music?: InstagramMusicApi;
  autopilot?: (AutopilotPanelState & {
    /** Тот же переключатель, что в AutopilotSheet (кнопка «Выключить автопилот» на плашке). */
    onToggle?: ((enabled: boolean) => void) | undefined;
    onOpen: () => void;
  }) | undefined;
  /** Кнопка «Автопилот» в шапке «Медиаплана» открывает панель автопилота. Нет панели (не читается состояние) - показываем причину. */
  onOpenAutopilot?: (() => void) | undefined;
}) {
  const t = useT();
  const [addOpen, setAddOpen] = useState(false);
  const [uploadRequest, setUploadRequest] = useState(0);
  const [supplyDismissed, setSupplyDismissed] = useState(false);
  const [openOverlaysLocal, setOpenOverlaysLocal] = useState(false);
  const autopilotSupply = autopilot ? evaluateAutopilotSupply(autopilot) : null;
  const autopilotWarning = Boolean(autopilot && autopilot.enabled && !autopilot.locked && autopilotSupply?.warning);
  const saveCaption = useServerFn(saveCalendarReelCaption);
  const rescheduleReel = useServerFn(rescheduleCalendarReel);
  const unscheduleReel = useServerFn(unscheduleCalendarReel);
  const nowMs = now?.getTime() ?? Date.now();
  const today = moscowDateKey(now);
  // Автопилот выключен или закрыт: ролики с датой, которых нет в очереди сетей, сами не выйдут.
  const autopilotHold: AutopilotHold | null = !autopilot?.available
    ? null
    : autopilot.locked
      ? "locked"
      : autopilot.enabled
        ? null
        : "off";

  /** Локальные правки обложек постов в текущей сессии, чтобы сетка недели и день обновлялись сразу. */
  const [coverOverrides, setCoverOverrides] = useState<Record<string, string>>({});
  const itemsWithCovers = useMemo(
    () =>
      Object.keys(coverOverrides).length
        ? items.map((it) => (Object.prototype.hasOwnProperty.call(coverOverrides, it.id) ? { ...it, coverUrl: coverOverrides[it.id] ?? "" } : it))
        : items,
    [items, coverOverrides],
  );

  const [genItems, setGenItems] = useState<GeneratedItem[]>(() => generatedItems ?? readGeneratedCache() ?? []);
  useEffect(() => {
    if (generatedItems) {
      setGenItems(generatedItems);
      return;
    }
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res?.ok) {
          setGenItems(res.items);
          writeGeneratedCache(res.items);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [generatedItems]);

  const generatedPlanItems = useMemo<MediaplanCalendarItem[]>(() => {
    const out: MediaplanCalendarItem[] = [];
    for (const g of genItems) {
      const mapped = generatedToCalendarItem(g);
      if (mapped) out.push(mapped);
    }
    return out;
  }, [genItems]);

  const updateGenItems = (updater: (prev: GeneratedItem[]) => GeneratedItem[]) => {
    setGenItems((prev) => {
      const next = updater(prev);
      writeGeneratedCache(next);
      return next;
    });
  };

  const handleRemoveGeneratedFromPlan = async (g: GeneratedItem) => {
    const res = await scheduleGeneratedContent({ data: { id: g.id, scheduledFor: null } });
    if (!res?.ok) return;
    updateGenItems((prev) =>
      prev.map((item) => {
        if (item.id !== g.id) return item;
        const nextParams = { ...item.params };
        delete nextParams["mediaplan_at"];
        return { ...item, params: nextParams };
      }),
    );
  };

  const handleUpdateGenerated = (updated: GeneratedItem) => {
    updateGenItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleMovePlanItem = onMoveReel
    ? async (id: string, targetDayKey: string): Promise<{ ok: true } | { ok: false; error?: string }> => {
        if (!id.startsWith(GENERATED_ITEM_ID_PREFIX)) {
          return onMoveReel(id, targetDayKey);
        }
        const rawId = id.slice(GENERATED_ITEM_ID_PREFIX.length);
        const gen = genItems.find((g) => g.id === rawId);
        const oldAt = gen ? generatedPlannedAt(gen.params) : null;
        if (!gen || !oldAt) return { ok: false, error: "notFound" };
        const nextIso = mskIso(targetDayKey, mskParts(oldAt).time);
        if (!nextIso) return { ok: false, error: "invalidDate" };
        const res = await scheduleGeneratedContent({ data: { id: gen.id, scheduledFor: nextIso } });
        if (!res?.ok) return { ok: false, error: res?.error };
        const savedIso = res.scheduledFor ?? nextIso;
        updateGenItems((prev) =>
          prev.map((item) =>
            item.id === gen.id ? { ...item, params: { ...item.params, mediaplan_at: savedIso } } : item,
          ),
        );
        return { ok: true };
      }
    : undefined;

  /** Медиаплан - ролики со слотом + запланированные картинки, карусели и видео из «Моего контента». */
  const reelPlanItems = useMemo(() => itemsWithCovers.filter((it) => Boolean(it.scheduledFor)), [itemsWithCovers]);
  const planItems = useMemo<MediaplanCalendarItem[]>(
    () => [...reelPlanItems, ...generatedPlanItems],
    [reelPlanItems, generatedPlanItems],
  );

  const byDate = useMemo(() => {
    const map = new Map<string, MediaplanCalendarItem[]>();
    for (const day of groupSlotsByDay(planItems)) map.set(day.date, day.items);
    return map;
  }, [planItems]);

  const [openDay, setOpenDay] = useState<string | null>(() =>
    typeof window === "undefined" ? null : parseCalendarDay(window.location.search),
  );
  const [ownTab, setOwnTab] = useState<LibraryTab>(() => (openDay ? "calendar" : "ready"));
  const tab = tabProp ?? ownTab;
  const pickTab = (next: LibraryTab) => {
    setOwnTab(next);
    onTab?.(next);
  };
  /** Просмотры вышедших роликов из кэша «Статистики» (без новых запросов в Zernio). */
  const [views, setViews] = useState<Map<string, number>>(() => new Map());
  const postIdsKey = useMemo(
    () => [...new Set(publishedPostKeys(items).map((p) => p.zernioPostId))].sort().join(","),
    [items],
  );
  useEffect(() => {
    if (!postIdsKey || !loadViews) return;
    let alive = true;
    loadViews({ data: { postIds: postIdsKey.split(",").slice(0, 500) } })
      .then((res) => {
        if (!alive || !res.ok) return;
        setViews(new Map(res.views.map((v) => [viewsKey(v.zernioPostId, v.platform), v.views])));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postIdsKey]);
  const connectedPlatforms = useMemo<PlanPlatform[]>(
    () => (["instagram", "tiktok"] as const).filter((pl) => Boolean(connected?.[pl])),
    [connected],
  );
  const handles: Partial<Record<PlanPlatform, string>> = {};
  for (const acc of accounts) {
    if ((acc.platform === "instagram" || acc.platform === "tiktok") && !handles[acc.platform]) handles[acc.platform] = acc.username;
  }
  if (!handles.instagram && username) handles.instagram = username;
  const [slotsEditor, setSlotsEditor] = useState<"day" | null>(null);
  /** Этот день мы сами положили в историю — «Назад» в браузере его закроет. */
  const dayHistoryRef = useRef(false);

  const slotList = formatSlotList(slots, t.calendar.slotsAnd);
  const editor = (place: "day", className: string) =>
    onSlotsSaved && slotsEditor === place ? (
      <PostingSlotsEditor
        slots={slots}
        editable={slotsEditable}
        onSaved={onSlotsSaved}
        onClose={() => setSlotsEditor(null)}
        className={className}
      />
    ) : null;
  const toggleEditor = (place: "day") => setSlotsEditor((cur) => (cur === place ? null : place));

  const selectedItems = openDay ? (byDate.get(openDay) ?? []) : [];

  useEffect(() => {
    const syncFromUrl = () => {
      const day = parseCalendarDay(window.location.search);
      setOpenDay(day);
      setSlotsEditor(null);
      dayHistoryRef.current = historyDay(window.history.state) === day;
      if (day) pickTab("calendar");
    };

    // Прямая ссылка ?day=: «Назад» должен закрыть день, а не уйти из кабинета.
    const day = parseCalendarDay(window.location.search);
    if (day && historyDay(window.history.state) !== day) {
      const path = window.location.pathname;
      const search = window.location.search;
      window.history.replaceState(
        { calendarDay: null },
        "",
        path + calendarDaySearch(search, null),
      );
      window.history.pushState({ calendarDay: day }, "", path + calendarDaySearch(search, day));
      dayHistoryRef.current = true;
    }

    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (openDay) scrollCabinetMainToTop();
  }, [openDay]);

  const openDayScreen = (date: string) => {
    setSlotsEditor(null);
    setOpenDay(date);
    scrollCabinetMainToTop();
    if (typeof window === "undefined") return;
    if (parseCalendarDay(window.location.search) === date) return;
    window.history.pushState(
      { calendarDay: date },
      "",
      window.location.pathname + calendarDaySearch(window.location.search, date),
    );
    dayHistoryRef.current = true;
  };

  const closeDayScreen = () => {
    setSlotsEditor(null);
    setOpenDay(null);
    if (typeof window === "undefined") return;
    const next = window.location.pathname + calendarDaySearch(window.location.search, null);
    const canPop = dayHistoryRef.current && historyDay(window.history.state) === openDay;
    dayHistoryRef.current = false;
    if (canPop) window.history.back();
    // Если «Назад» в истории не снял ?day= (тест или необычный стек) — уберём параметр сами.
    if (parseCalendarDay(window.location.search)) {
      window.history.replaceState({ calendarDay: null }, "", next);
    }
  };

  const reelCard = (item: MediaplanCalendarItem, mode: "day" | "plan" | "library" = "day") => {
        if (item.generated) {
          return (
            <GeneratedPlanCard
              key={item.id}
              item={item}
              locale={t.locale}
              nowMs={nowMs}
              onRemoveFromPlan={handleRemoveGeneratedFromPlan}
              onUpdated={handleUpdateGenerated}
            />
          );
        }
        const withDay = mode === "library";
        const unplanned = !item.scheduledFor;
        const past = !unplanned && Date.parse(item.scheduledFor) <= nowMs;
        const published = item.publishStatus === "published";
        const scheduled = item.publishStatus === "scheduled";
        const time = formatSlotTime(item.scheduledFor, t.locale);
        const timeLabel = unplanned
          ? t.library.unplanned
          : withDay
            ? `${formatSlotDay(item.scheduledFor, t.locale)} · ${time}`
            : time;
        const timeControl =
          mode === "plan" ? (
            <button
              type="button"
              onClick={() => {
                const day = item.scheduledFor ? moscowDateKey(new Date(item.scheduledFor)) : today;
                openDayScreen(day);
                if (onSlotsSaved && !published && !scheduled && !past) setSlotsEditor("day");
              }}
              aria-label={`${time} ${t.mediaplan.msk} · ${t.mediaplan.openDay}`}
              className="cursor-pointer underline decoration-dotted underline-offset-4 hover:text-foreground"
            >
              {time} {t.mediaplan.msk}
            </button>
          ) : !withDay && onSlotsSaved && !published && !scheduled && !past ? (
            <button
              type="button"
              onClick={() => setSlotsEditor("day")}
              aria-label={`${timeLabel} · ${t.calendar.changeSlots}`}
              className="cursor-pointer underline decoration-dotted underline-offset-4 hover:text-foreground"
            >
              {timeLabel}
            </button>
          ) : (
            timeLabel
          );
        return (
          <CalendarReelCard
            key={item.id}
            item={item}
            nowMs={nowMs}
            timeControl={timeControl}
            captionPersistable={captionEditable}
            rewardPersistable={rewardEditable}
            tone={captionTone}
            {...(onCaptionSaved ? { onSaved: onCaptionSaved } : {})}
            {...(onDeleteReel ? { onDelete: onDeleteReel } : {})}
            {...(connected ? { connected } : {})}
            {...(onPublish ? { onPublish } : {})}
            {...(music ? { music } : {})}
            {...(mode !== "library"
              ? {
                  footer: (
                    <div className="flex min-w-0 flex-col gap-1">
                      <ReelVideoOptionsRow
                        outputId={item.id}
                        options={item.videoOptions ?? null}
                        editable={!published && !scheduled && !(item.publications ?? []).some((p) => p.status === "scheduled" || p.status === "publishing" || p.status === "published")}
                        save={saveVideoOptions}
                        onSaved={onVideoOptionsSaved}
                        originalSound={keepsOriginalSound(Boolean(item.readyUpload), item.videoOptions)}
                      />
                      {!published &&
                        Boolean(item.scheduledFor) &&
                        Date.parse(item.scheduledFor) > nowMs &&
                        !(item.publications ?? []).some((p) => p.status === "publishing" || p.status === "published") && (
                          <ReelRescheduleControl
                            outputId={item.id}
                            scheduledFor={item.scheduledFor}
                            today={today}
                            en={t.locale.startsWith("en")}
                            reschedule={rescheduleReel}
                          />
                        )}
                      {Boolean(item.readyUpload) &&
                        !published &&
                        (scheduled ||
                          (Boolean(item.scheduledFor) && Date.parse(item.scheduledFor) > nowMs) ||
                          (item.publications ?? []).some((p) => p.status === "scheduled")) &&
                        !(item.publications ?? []).some((p) => p.status === "publishing" || p.status === "published") && (
                          <ReelUnscheduleControl outputId={item.id} en={t.locale.startsWith("en")} unschedule={unscheduleReel} />
                        )}
                    </div>
                  ),
                }
              : {})}
            onOpenProfile={onOpenProfile}
            hideThumb={mode === "library"}
            onCoverChanged={(id, nextCoverUrl) => setCoverOverrides((prev) => ({ ...prev, [id]: nextCoverUrl }))}
            onSave={async ({ id, caption, codeWord, reward }) => {
              const res = await saveCaption({ data: { outputId: id, caption, codeWord, reward } });
              if (!res.ok) return { ok: false as const, error: res.error };
              return res;
            }}
          />
        );
  };

  const dayList = (date: string) => (
    <div className="mt-4 flex flex-col gap-3">
      {onSlotsSaved && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <span>{t.calendar.slotsDay(slotList)}</span>
          <button
            type="button"
            aria-expanded={slotsEditor === "day"}
            onClick={() => toggleEditor("day")}
            className="inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-card px-3 text-[12px] font-semibold text-foreground hover:bg-muted"
          >
            {t.calendar.changeSlots}
          </button>
        </div>
      )}
      {editor("day", "")}
      {selectedItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-8">
          <p className="text-[14px] text-muted-foreground">{t.calendar.dayEmpty}</p>
          {onAddReels && date >= today && (
            <Button variant="hero" size="lg" className={`mt-4 sm:w-auto ${cabinetCtaClass}`} onClick={() => setAddOpen(true)}>
              {t.calendar.dayAdd}
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">{selectedItems.map((item) => reelCard(item))}</div>
      )}
    </div>
  );

  return (
    <>
      {/* «Медиаплан» и «Мой контент» (бывшая «Библиотека», 1.367) - отдельные пункты меню. У «Моего контента»
          свой заголовок и вкладки; вышедшие ролики - во вкладке «Видео», старый адрес архива открывает её с фильтром «Вышли». */}
      {tab === "calendar" && (
      <PageHeader
        title={t.mediaplan.title}
        lead={t.mediaplan.lead}
        right={
          <>
            {/* «+ Добавить» открывает выбор или загрузку контента прямо в «Медиаплане». */}
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              data-testid="mediaplan-mobile-add"
              aria-haspopup="dialog"
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {t.mediaplan.addButton}
            </button>
            {headerRight ? <div className="hidden min-w-0 md:block">{headerRight}</div> : null}
          </>
        }
      >
        <div className="min-w-0">
          {/* Аккаунты - только в «Медиаплане»: управление автопилотом открывается по верхней плашке. */}
          {accounts.length ? (
            <AccountHandleList accounts={accounts} />
          ) : username ? (
            <AccountHandleList accounts={[{ platform: "instagram", username }]} />
          ) : null}
          {/* Телефон: плашка автопилота остаётся доступной под аккаунтами (в шапке справа - «+ Добавить»). */}
          {headerRight ? <div className="mt-2 flex md:hidden">{headerRight}</div> : null}
        </div>
      </PageHeader>
      )}

      {tab === "calendar" && connected && onPublish && (
        <ReadyUpload day={openDay ?? today} today={today} slots={slots} busySlots={planItems.map((it) => ({ at: it.scheduledFor || "", accounts: accountsFromPublications(it.publications) }))} connected={connected} publish={onPublish} en={t.locale.startsWith("en")} openRequest={uploadRequest} hideTrigger />
      )}
      {tab === "calendar" && autopilot && autopilotWarning && autopilotSupply && !supplyDismissed && (
        <AutopilotSupplyBanner
          className="mt-4"
          supply={autopilotSupply}
          funnelOnly={autopilot.funnelOnly}
          tomorrowReady={autopilot.tomorrowReady}
          tomorrowNeeded={autopilot.tomorrowNeeded}
          onAddBackings={() => {
            if (onOpenOverlays) {
              onOpenOverlays();
              return;
            }
            setOpenOverlaysLocal(true);
            pickTab("ready");
          }}
          onBackingsUploaded={(items) => onBackingsUploaded?.(items.length)}
          onDisableAutopilot={autopilot.onToggle ? () => autopilot.onToggle?.(false) : undefined}
          onOpenChat={onOpenChat}
          onDismiss={() => setSupplyDismissed(true)}
        />
      )}

      {/* Строки «09:00, 13:00 и 18:00 по Москве · Изменить время» под заголовком нет: время меняется в дне календаря. */}

      {/* Тариф и Instagram — во вкладке «Настройки профиля»; здесь строка и кнопка к разделу.
          Карточку «Автопубликация входит в подписку… / Выбрать тариф» без подписки здесь не показываем. */}
      {tab === "calendar" && autopostActive && subscriptionExpiresAt && subscriptionRenewSoon(subscriptionExpiresAt, nowMs) && (
        <ProfileGate
          className="mt-4"
          tone="accent"
          text={t.profile.renewGate(subscriptionDaysLeft(subscriptionExpiresAt, nowMs))}
          action={t.autopost.renew}
          onAction={() => onOpenProfile("plan")}
        />
      )}

      {tab === "calendar" && autopostActive && !username && (
        <ProfileGate
          className="mt-4"
          text={t.autopost.connectNeeded}
          action={t.profile.toInstagram}
          onAction={() => onOpenProfile("instagram")}
        />
      )}

      {tab !== "calendar" ? (
        <MyContent
          items={items}
          nowMs={nowMs}
          views={views}
          initialReelFilter={tab === "archive" ? "published" : "all"}
          reelCard={(item) => reelCard(item, "library")}
          onOpenDay={(day) => {
            pickTab("calendar");
            openDayScreen(day);
          }}
          onOpenChat={onOpenChat}
          onOpenMediaplan={() => pickTab("calendar")}
          initialFilter={contentFilter}
          initialOverlays={Boolean(initialOverlays || openOverlaysLocal)}
          onOpenProduction={onOpenProduction}
          onDeleteReel={onDeleteReel}
          admin={admin}
        />
      ) : openDay ? (
        <div className="mt-6 w-full min-w-0" data-testid="mediaplan-day">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-9 gap-1 rounded-full px-3"
              onClick={closeDayScreen}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              {t.calendar.dayBack}
            </Button>
            <h2 className="min-w-0 text-[22px] font-semibold first-letter:uppercase sm:text-[24px]">
              {formatSlotDay(`${openDay}T12:00:00+03:00`, t.locale)}
            </h2>
            {autopilotHold &&
              (byDate.get(openDay) ?? []).some((it) => !it.generated && planStatus(it, nowMs) === "planned") && (
                <AutopilotHoldNote hold={autopilotHold} />
              )}
          </div>
          {dayList(openDay)}
        </div>
      ) : (
        <>
        <MediaPlan
          items={planItems}
          nowMs={nowMs}
          today={today}
          connected={connectedPlatforms}
          handles={handles}
          views={views}
          slotsText={t.mediaplan.slots(slotList)}
          slots={slots}
          reelCard={(item) => reelCard(item, "plan")}
          onOpenDay={openDayScreen}
          {...(onOpenStats ? { onOpenStats } : {})}
          onCreate={() => setAddOpen(true)}
          autopilotHold={autopilotHold}
          {...(handleMovePlanItem ? { onMoveReel: handleMovePlanItem } : {})}
        />
        </>
      )}

      {tab === "calendar" && addOpen ? (
        <MediaplanAddDialog
          items={itemsWithCovers}
          initialGenerated={genItems}
          day={openDay}
          slots={slots}
          connected={connected}
          onPublish={onPublish}
          canUploadVideo={Boolean(connected && onPublish)}
          onUploadVideo={() => {
            setAddOpen(false);
            setUploadRequest((n) => n + 1);
          }}
          onClose={() => setAddOpen(false)}
          onReelPlanned={(id, scheduledFor) => onReelPlanned?.(id, scheduledFor)}
          onGeneratedLoaded={(list) => {
            setGenItems(list);
            writeGeneratedCache(list);
          }}
          onGeneratedUpdated={(updated) =>
            updateGenItems((prev) =>
              prev.some((item) => item.id === updated.id)
                ? prev.map((item) => (item.id === updated.id ? updated : item))
                : [updated, ...prev],
            )
          }
        />
      ) : null}
    </>
  );
}
