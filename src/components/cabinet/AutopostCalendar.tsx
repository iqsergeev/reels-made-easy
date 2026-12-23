import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ContentFilter } from "@/lib/content-models";
import { CalendarDays, ChevronLeft, Zap } from "lucide-react";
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
import { AutopilotStatusIndicator } from "./AutopilotStatusIndicator";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { AutopilotDot } from "./AutopilotDot";
import { AutopilotSupplyBanner } from "./AutopilotSupplyBanner";
import { ProfileGate } from "./ProfileGate";
import type { ProfileTarget } from "@/lib/profile-sections";
import { subscriptionDaysLeft, subscriptionRenewSoon } from "@/lib/subscription";
import { AccountHandleList, type HandleAccount } from "./AccountHandle";
import { MediaPlan } from "./MediaPlan";
import { AutopilotHoldNote, type AutopilotHold } from "./AutopilotHoldNote";
import { MyContent } from "./MyContent";
import { MediaplanGenerated } from "./MediaplanGenerated";
import { ReelVideoOptionsRow, type SaveReelVideoOptions } from "./ReelVideoOptionsRow";
import { UnplannedReels, type PlanReels } from "./UnplannedReels";
import type { VideoOptions } from "@/lib/video-mode";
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
  onOpenProduction,
  connected,
  onPublish,
  music,
  autopilot,
  onOpenAutopilot,
  loadViews,
  onVideoOptionsSaved,
  saveVideoOptions,
  onPlan,
  onMoveReel,
}: {
  admin?: boolean;
  /** «В план» для подтверждённых роликов без слота (planReels). Без него блока «Ещё не в плане» нет. */
  onPlan?: PlanReels;
  /** Перенос ролика на другой день недели в «Медиаплане» (drag-and-drop или кнопки переноса). */
  onMoveReel?: (id: string, targetDayKey: string) => Promise<{ ok: true } | { ok: false; error?: string }>;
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
    onOpen: () => void;
  }) | undefined;
  /** Кнопка «Автопилот» в шапке «Медиаплана» открывает панель автопилота. Нет панели (не читается состояние) - показываем причину. */
  onOpenAutopilot?: (() => void) | undefined;
}) {
  const t = useT();
  const [autopilotNote, setAutopilotNote] = useState(false);
  const [supplyDismissed, setSupplyDismissed] = useState(false);
  const [openOverlaysLocal, setOpenOverlaysLocal] = useState(false);
  const autopilotSupply = autopilot ? evaluateAutopilotSupply(autopilot) : null;
  const autopilotWarning = Boolean(autopilot && autopilot.enabled && !autopilot.locked && autopilotSupply?.warning);
  const saveCaption = useServerFn(saveCalendarReelCaption);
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

  /** Медиаплан - только ролики со слотом. В «Моём контенте» видны и подтверждённые без слота («Ещё не в плане»). */
  const planItems = useMemo(() => itemsWithCovers.filter((it) => Boolean(it.scheduledFor)), [itemsWithCovers]);
  const unplannedItems = useMemo(
    () => items.filter((it) => !it.scheduledFor && it.publishStatus !== "published" && Boolean(it.url)),
    [items],
  );

  const byDate = useMemo(() => {
    const map = new Map<string, CabinetCalendarItem[]>();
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

  const reelCard = (item: CabinetCalendarItem, mode: "day" | "plan" | "library" = "day") => {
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
                    <ReelVideoOptionsRow
                      outputId={item.id}
                      options={item.videoOptions ?? null}
                      editable={!published && !scheduled && !(item.publications ?? []).some((p) => p.status === "scheduled" || p.status === "publishing" || p.status === "published")}
                      save={saveVideoOptions}
                      onSaved={onVideoOptionsSaved}
                    />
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
            <Button variant="hero" size="lg" className={`mt-4 sm:w-auto ${cabinetCtaClass}`} onClick={onAddReels}>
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight">
            {tab === "calendar" ? t.mediaplan.title : t.library.title}
          </h1>
          {tab === "calendar" ? (
            <p className="mt-0.5 text-[14px] text-muted-foreground">{t.mediaplan.lead}</p>
          ) : items.length > 0 ? (
            <p className="mt-0.5 text-[14px] text-muted-foreground">{t.library.lead(items.length)}</p>
          ) : null}
          {/* Аккаунты и автопилот публикации - только в «Медиаплане»: «Мой контент» - витрина роликов. */}
          {tab === "calendar" &&
            (accounts.length ? <AccountHandleList accounts={accounts} /> : username ? <AccountHandleList accounts={[{ platform: "instagram", username }]} /> : null)}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {tab === "calendar" && (
            <>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-full px-4 sm:w-auto"
                title={t.mediaplan.autopilotHint}
                aria-describedby="mediaplan-autopilot-hint"
                data-testid="mediaplan-autopilot"
                onClick={() => (onOpenAutopilot ? onOpenAutopilot() : setAutopilotNote((v) => !v))}
              >
                <Zap className="size-4" aria-hidden="true" /> {t.mediaplan.autopilotButton}
                {autopilot ? (
                  <AutopilotDot
                    on={autopilot.enabled && !autopilot.locked}
                    warning={autopilotWarning}
                    className="ml-0.5"
                  />
                ) : null}
              </Button>
              {autopilot ? (
                <span
                  role="status"
                  data-testid="mediaplan-autopilot-status"
                  data-on={autopilot.enabled && !autopilot.locked ? "true" : "false"}
                  data-warning={autopilotWarning ? "true" : "false"}
                  data-publish={autopilot.publish ? "true" : "false"}
                  className={
                    "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold " +
                    (autopilotWarning
                      ? "border-amber-400/60 bg-amber-400/15 text-amber-700 dark:text-amber-300"
                      : autopilot.enabled && !autopilot.locked
                        ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-border text-muted-foreground")
                  }
                >
                  <AutopilotDot on={autopilot.enabled && !autopilot.locked} warning={autopilotWarning} />
                  {autopilotWarning
                    ? autopilotSupply?.missingBackings || autopilotSupply?.lowBackings
                      ? t.mediaplan.autopilotStatusWarningBackings
                      : t.mediaplan.autopilotStatusWarningContent
                    : autopilot.enabled && !autopilot.locked
                      ? autopilot.publish
                        ? t.mediaplan.autopilotStatusPublishing
                        : t.mediaplan.autopilotStatusOn
                      : t.mediaplan.autopilotStatusOff}
                </span>
              ) : null}
              <span id="mediaplan-autopilot-hint" className="sr-only">
                {t.mediaplan.autopilotHint}
              </span>
            </>
          )}
          {tab !== "calendar" && (
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-full px-4"
              onClick={() => pickTab("calendar")}
              data-testid="library-open-mediaplan"
            >
              <CalendarDays className="size-4" aria-hidden="true" /> {t.library.openMediaplan}
            </Button>
          )}
          {tab === "calendar" && !autopilot && autopostActive && username && (
            <span className="inline-flex min-h-9 items-center rounded-full bg-peach px-4 text-[13px] font-bold text-peach-foreground">
              {t.calendar.autopilot}
            </span>
          )}
        </div>
      </div>
      )}

      {tab === "calendar" && autopilotNote && !onOpenAutopilot && (
        <p className="mt-3 text-[13px] leading-snug text-muted-foreground" role="status" data-testid="mediaplan-autopilot-note">
          {t.backings.autopilotLockedHint}
        </p>
      )}

      {/* Простое «включён/выключен» уже видно на лампочке у кнопки «Автопилот» (1.468) - строку ниже
          показываем только с подробностями: закрыт, ждёт подписку или запас роликов на завтра. */}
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
          onOpenChat={onOpenChat}
          onDismiss={() => setSupplyDismissed(true)}
        />
      )}

      {tab === "calendar" &&
        autopilot &&
        (autopilot.locked || (autopilot.enabled && (autopilot.waitingForPlan || autopilot.tomorrowNeeded > 0))) && (
        <AutopilotStatusIndicator className="mt-4" state={autopilot} onOpen={autopilot.onOpen} />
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
              (byDate.get(openDay) ?? []).some((it) => planStatus(it, nowMs) === "planned") && (
                <AutopilotHoldNote hold={autopilotHold} />
              )}
          </div>
          {dayList(openDay)}
          <MediaplanGenerated locale={t.locale} nowMs={nowMs} day={openDay} />
        </div>
      ) : (
        <>
        <MediaplanGenerated locale={t.locale} nowMs={nowMs} onOpenDay={openDayScreen} />
        {onPlan && <UnplannedReels items={unplannedItems} slots={slots} onPlan={onPlan} />}
        <MediaPlan
          items={planItems}
          nowMs={nowMs}
          today={today}
          connected={connectedPlatforms}
          handles={handles}
          views={views}
          slotsText={t.mediaplan.slots(slotList)}
          reelCard={(item) => reelCard(item, "plan")}
          onOpenDay={openDayScreen}
          {...(onOpenStats ? { onOpenStats } : {})}
          onCreate={onCreate}
          autopilotHold={autopilotHold}
          {...(onMoveReel ? { onMoveReel } : {})}
        />
        </>
      )}

    </>
  );
}
