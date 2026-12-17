import { useEffect, useId, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, FileText, Settings2 } from "lucide-react";
import { useLang, type Lang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { dailyChange, type DailyFeed, type DailyTargets } from "@/lib/daily-script-feed";
import { libraryDayKey } from "@/lib/library-groups";
import {
  dailyScriptSources,
  getDailyScriptFeed,
  setDailyScriptSettings,
} from "@/lib/daily-script-feed.functions";
import { ScenarioReaderButton } from "./ScenarioReaderButton";
import { Teleprompter } from "./Teleprompter";

const copy = {
  ru: {
    lead: "Выбери текст, который хочешь снять. Он сразу откроется в телесуфлёре.",
    source: "Источник подборки",
    author: "Память автора",
    account: "Разбор Instagram",
    accountNamed: (name: string) => `Разбор @${name}`,
    today: "Сегодня",
    archive: "Предыдущие тексты",
    empty: "На сегодня готовых текстов пока нет.",
    settings: "Настроить подборку",
    count: "Текстов в день",
    zone: "Часовой пояс",
    topics: "Свои темы",
    topicHelp:
      "До трёх тем, по одной на строку. Если оставить пусто, темы будут из выбранного источника.",
    topicInvalid: "Используй до трёх разных тем по 1–80 знаков. Без ссылок и контактов.",
    enable: "Готовить тексты каждый день",
    save: "Сохранить настройки",
    saved: "Настройки сохранены",
    stop: "Отключить подборку",
    loading: "Загружаю тексты…",
    error: "Не получилось загрузить подборку.",
    retry: "Повторить",
    failed: "Настройки не сохранились. Попробуй ещё раз.",
    paused: "Подготовка новых текстов пока недоступна. Готовые тексты можно читать.",
    profile: "Для этой подборки нужна подтверждённая Память автора.",
    analysis: "Для этой подборки нужен свежий разбор выбранного аккаунта.",
    subscription: "Ежедневные тексты доступны по подписке.",
    news: "Новости пока не подключены",
    manual: "Вставить свой текст",
    open: "Открыть текст в телесуфлёре",
  },
  en: {
    lead: "Pick a script to film. It opens directly in the teleprompter.",
    source: "Script source",
    author: "Author Memory",
    account: "Instagram analysis",
    accountNamed: (name: string) => `Analysis of @${name}`,
    today: "Today",
    archive: "Previous scripts",
    empty: "No scripts are ready for today yet.",
    settings: "Daily script settings",
    count: "Scripts per day",
    zone: "Time zone",
    topics: "Your topics",
    topicHelp:
      "Add up to three topics, one per line. Leave empty to use topics from the selected source.",
    topicInvalid: "Use up to three different topics, each 1–80 characters. No links or contacts.",
    enable: "Prepare scripts every day",
    save: "Save settings",
    saved: "Settings saved",
    stop: "Turn off daily scripts",
    loading: "Loading scripts…",
    error: "Could not load scripts.",
    retry: "Retry",
    failed: "Could not save your settings. Try again.",
    paused: "New scripts are paused. You can still read existing scripts.",
    profile: "Confirm your Author Memory to use it for this selection.",
    analysis: "Update the analysis of this account to use it for this selection.",
    subscription: "Daily scripts require a subscription.",
    news: "News is not connected yet",
    manual: "Paste your own script",
    open: "Open script in the teleprompter",
  },
} as const;

const fieldClass =
  "mt-1 min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base font-normal text-foreground focus-visible:outline-ring";
const summaryClass =
  "flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-ring [&::-webkit-details-marker]:hidden";

function dateLabel(day: string, lang: Lang) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(lang, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

/** No model call on open. The only writes are explicit opt-in or opt-out of the selected scope. */
export function DailyScriptsPanel() {
  const { lang } = useLang();
  const t = copy[lang];
  const [attempt, retry] = useState(0);
  const [sources, setSources] = useState<DailyTargets | null>();
  const [selected, select] = useState("author");
  useEffect(() => {
    let active = true;
    dailyScriptSources()
      .catch(() => null)
      .then((rows) => {
        if (active) setSources(rows);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const chosen =
    selected === "author" ? null : sources?.find((row) => row.id === selected.slice(3));
  const sourceLabel =
    chosen === null ? t.author : chosen?.username ? t.accountNamed(chosen.username) : t.account;
  return (
    <section
      className="mx-auto grid min-w-0 w-full max-w-[740px] gap-4"
      data-testid="daily-text-library"
    >
      <p className="text-[13px] leading-relaxed text-muted-foreground">{t.lead}</p>
      {sources === undefined ? (
        <p role="status">{t.loading}</p>
      ) : sources === null ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          {t.error}{" "}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSources(undefined);
              retry(attempt + 1);
            }}
          >
            {t.retry}
          </Button>
        </p>
      ) : (
        <>
          <label className="block min-w-0 text-[13px] font-medium">
            {t.source}
            <select
              className={fieldClass}
              value={selected}
              onChange={(e) => select(e.target.value)}
            >
              <option value="author">{t.author}</option>
              {sources.map((account) => (
                <option key={account.id} value={`ig:${account.id}`}>
                  {account.username ? t.accountNamed(account.username) : t.account}
                </option>
              ))}
            </select>
          </label>
          {chosen !== undefined && (
            <ScopedFeed key={selected} accountId={chosen?.id ?? null} sourceLabel={sourceLabel} />
          )}
        </>
      )}
      <details
        className="group min-w-0 rounded-2xl border border-border bg-card"
        data-testid="daily-manual-text"
      >
        <summary className={summaryClass}>
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {t.manual}
          <ChevronDown
            className="ml-auto size-4 shrink-0 text-muted-foreground group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="min-w-0 p-2 pt-0">
          <Teleprompter />
        </div>
      </details>
    </section>
  );
}

function ScopedFeed({ accountId, sourceLabel }: { accountId: string | null; sourceLabel: string }) {
  const t = copy[useLang().lang];
  const [feed, setFeed] = useState<DailyFeed | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    getDailyScriptFeed({ data: { accountId } })
      .catch(() => null)
      .then((value) => {
        if (active) setFeed(value);
      });
    return () => {
      active = false;
    };
  }, [accountId, attempt]);
  if (feed === undefined) return <p role="status">{t.loading}</p>;
  if (feed === null)
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        {t.error}{" "}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFeed(undefined);
            retry(attempt + 1);
          }}
        >
          {t.retry}
        </Button>
      </p>
    );
  return <DailyView accountId={accountId} feed={feed} sourceLabel={sourceLabel} />;
}

function DayRows({
  group,
  lang,
  sourceLabel,
}: {
  group: DailyFeed["days"][number];
  lang: Lang;
  sourceLabel: string;
}) {
  return (
    <ul className="grid min-w-0 gap-2">
      {group.scripts.map((s, i) => (
        <li key={`${i}:${s.title}`} className="min-w-0">
          <ScenarioReaderButton
            className="flex min-h-14 w-full min-w-0 items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5 text-left hover:border-foreground/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            script={s.script}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-brand">
              <FileText className="size-4" aria-hidden />
            </span>
            <span className="grid min-w-0 flex-1 gap-1">
              <span className="break-words text-sm font-semibold leading-tight">{s.title}</span>
              <span className="line-clamp-2 break-words text-xs leading-snug text-muted-foreground">
                {s.hook}
              </span>
              <span className="flex min-w-0 flex-wrap gap-x-1.5 text-[11px] leading-tight text-muted-foreground">
                <span className="break-all">{sourceLabel}</span>
                <span aria-hidden>·</span>
                <time dateTime={group.day}>{dateLabel(group.day, lang)}</time>
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="sr-only">{copy[lang].open}</span>
          </ScenarioReaderButton>
        </li>
      ))}
    </ul>
  );
}

function DailyView({
  accountId,
  feed,
  sourceLabel,
}: {
  accountId: string | null;
  feed: DailyFeed;
  sourceLabel: string;
}) {
  const { lang } = useLang();
  const t = copy[lang];
  const dateId = useId();
  const date = libraryDayKey(Date.now(), feed.settings?.timeZone);
  const today = feed.days.find((day) => day.day === date);
  const archive = feed.days.filter((day) => day.day < date);
  return (
    <>
      <section aria-labelledby={dateId} className="grid min-w-0 gap-2" data-testid="daily-today">
        <h2 id={dateId} className="flex items-center gap-2 text-[16px] font-semibold">
          <CalendarDays className="size-4 text-brand" aria-hidden />
          <span>
            {t.today},{" "}
            <time className="font-normal text-muted-foreground" dateTime={date}>
              {dateLabel(date, lang)}
            </time>
          </span>
        </h2>
        {today ? (
          <DayRows group={today} lang={lang} sourceLabel={sourceLabel} />
        ) : (
          <p className="rounded-2xl border border-border bg-card px-3 py-4 text-sm text-muted-foreground">
            {t.empty}
          </p>
        )}
      </section>
      {archive.length > 0 && (
        <details
          className="group min-w-0 rounded-2xl border border-border bg-card"
          data-testid="daily-archive"
        >
          <summary className={summaryClass}>
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            {t.archive}
            <ChevronDown
              className="ml-auto size-4 shrink-0 text-muted-foreground group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="grid gap-3 border-t border-border p-3">
            {archive.map((group) => (
              <section key={group.day} className="grid min-w-0 gap-2">
                <h3 className="text-sm font-semibold">
                  <time dateTime={group.day}>{dateLabel(group.day, lang)}</time>
                </h3>
                <DayRows group={group} lang={lang} sourceLabel={sourceLabel} />
              </section>
            ))}
          </div>
        </details>
      )}
      <DailySettings accountId={accountId} feed={feed} />
    </>
  );
}

function DailySettings({ accountId, feed }: { accountId: string | null; feed: DailyFeed }) {
  const { lang } = useLang();
  const t = copy[lang];
  const [saved, setSaved] = useState(feed.settings);
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [count, setCount] = useState(saved && saved.count <= 3 ? String(saved.count) : "");
  const [zone, setZone] = useState(
    () => saved?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );
  const [topics, setTopics] = useState(() => saved?.topics?.join("\n") ?? "");
  const [zones] = useState(() =>
    Array.from(new Set(["UTC", zone, ...(Intl.supportedValuesOf?.("timeZone") ?? [])])).sort(),
  );
  const listId = useId();
  const topicsHintId = useId();
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const pending = state === "saving";
  const topicList = topics
    .split(/\r?\n/u)
    .map((topic) => topic.trim())
    .filter(Boolean);
  const ready = feed.availability === "ready";
  const parsed = dailyChange.safeParse(
    enabled
      ? {
          accountId,
          enabled: true,
          count: Number(count),
          timeZone: zone,
          lang,
          topics: topicList,
          sourceMode: "memory",
        }
      : { accountId, enabled: false },
  );
  const topicInvalid =
    !parsed.success && parsed.error.issues.some((issue) => issue.path[0] === "topics");
  const canSave = parsed.success && (enabled ? ready : saved?.enabled === true);
  async function save() {
    if (!canSave || !parsed.success || pending) return;
    setState("saving");
    const request = parsed.data;
    const result = await setDailyScriptSettings({ data: request }).catch(() => false);
    if (result) {
      if (request.enabled)
        setSaved({
          enabled: true,
          count: request.count,
          timeZone: request.timeZone,
          lang: request.lang,
          topics: request.topics,
          sourceMode: request.sourceMode,
        });
      else setSaved((prev) => prev && { ...prev, enabled: false });
    }
    setState(result ? "saved" : "failed");
  }
  return (
    <details
      className="group min-w-0 rounded-2xl border border-border bg-card"
      data-testid="daily-text-settings"
    >
      <summary className={summaryClass}>
        <Settings2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        {t.settings}
        <ChevronDown
          className="ml-auto size-4 shrink-0 text-muted-foreground group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="grid min-w-0 gap-3 border-t border-border p-3">
        {!ready && (
          <p className="text-sm text-muted-foreground" role="status">
            {feed.availability === "needs_profile"
              ? accountId
                ? t.analysis
                : t.profile
              : feed.availability === "subscription"
                ? t.subscription
                : t.paused}
          </p>
        )}
        {(ready || saved?.enabled) && (
          <fieldset
            className="grid min-w-0 gap-3"
            disabled={pending}
            onChange={() => setState("idle")}
          >
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-foreground"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              {t.enable}
            </label>
            {ready && enabled && (
              <>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <label className="min-w-0 text-sm font-medium">
                    {t.count}
                    <select
                      className={fieldClass}
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                    >
                      <option value="" disabled>
                        1 / 2 / 3
                      </option>
                      {[1, 2, 3].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="min-w-0 text-sm font-medium">
                    {t.zone}
                    <input
                      list={listId}
                      className={fieldClass}
                      autoComplete="off"
                      value={zone}
                      onChange={(e) => setZone(e.target.value)}
                    />
                    <datalist id={listId}>
                      {zones.map((z) => (
                        <option key={z} value={z} />
                      ))}
                    </datalist>
                  </label>
                </div>
                <label className="grid min-w-0 text-sm font-medium">
                  {t.topics}
                  <textarea
                    rows={3}
                    maxLength={242}
                    autoComplete="off"
                    aria-invalid={topicInvalid}
                    aria-describedby={topicsHintId}
                    className={`${fieldClass} py-2`}
                    value={topics}
                    onChange={(e) => setTopics(e.target.value)}
                  />
                </label>
                <p
                  id={topicsHintId}
                  className={
                    topicInvalid ? "text-xs text-destructive" : "text-xs text-muted-foreground"
                  }
                >
                  {topicInvalid ? t.topicInvalid : t.topicHelp}
                </p>
              </>
            )}
            <Button
              type="button"
              disabled={!canSave || pending}
              className="h-11 w-full rounded-full"
              onClick={() => void save()}
            >
              {pending ? t.loading : !enabled && saved?.enabled ? t.stop : t.save}
            </Button>
          </fieldset>
        )}
        <p className="text-xs text-muted-foreground">{t.news}</p>
        {state === "saved" && (
          <p role="status" className="text-sm">
            {t.saved}
          </p>
        )}
        {state === "failed" && (
          <p role="alert" className="text-sm text-destructive">
            {t.failed}
          </p>
        )}
      </div>
    </details>
  );
}
