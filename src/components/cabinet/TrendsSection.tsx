import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CREDIT_COSTS } from "@/lib/credits";
import {
  TREND_FACTS_RULE_EN,
  TREND_FACTS_RULE_RU,
  trendBreakdownContext,
  trendVideoUrl,
  type TrendBreakdown,
  type TrendBreakdownError,
  type TrendBreakdownResponse,
} from "@/lib/trends-feed";
import {
  ArrowUpRight,
  Clock,
  Flame,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  SlidersHorizontal,
  ChevronDown,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { TrackedAccount, TrendFeedItem, TrendNiche, TrendTemplate } from "@/lib/trends.server";
import {
  TRENDS_MIN_NICHE_ITEMS,
  clientNicheToTrendNiche,
  widerTrendPeriod,
} from "@/lib/trends-client-niche";

export type TrendsTab = "feed" | "accounts" | "repeat";
export type TrendsPlatformFilter = "all" | "instagram" | "tiktok";
export type TrendsSort = "outlier" | "velocity" | "views" | "engagement" | "recent";
export type TrendsLanguage = "all" | "ru" | "en";
export type TrendsPeriod = "7d" | "30d" | "90d" | "all";
export type TrendsAudience = "all" | "micro" | "mid" | "macro" | "mega";
export type TrendsDuration = "all" | "short" | "medium" | "long";
export type TrendsMinOutlier = "all" | "3" | "5" | "10";

type FeedFilters = {
  platform: TrendsPlatformFilter;
  sort: TrendsSort;
  niche: string;
  language: TrendsLanguage;
  period: TrendsPeriod;
  audience: TrendsAudience;
  duration: TrendsDuration;
  minOutlier: TrendsMinOutlier;
};

const DEFAULT_FILTERS: FeedFilters = {
  platform: "all",
  sort: "outlier",
  niche: "all",
  language: "all",
  period: "7d",
  audience: "all",
  duration: "all",
  minOutlier: "all",
};
type FeedScope = "global" | "tracked";

const NICHE_OPTIONS: TrendNiche[] = [
  { id: "real_estate", label: "Недвижимость", label_en: "Real Estate" },
  { id: "beauty_health", label: "Красота и здоровье", label_en: "Beauty & Health" },
  { id: "business_marketing", label: "Бизнес и маркетинг", label_en: "Business & Marketing" },
  { id: "experts_education", label: "Эксперты и обучение", label_en: "Experts & Education" },
  { id: "ai_tech", label: "ИИ и нейросети", label_en: "AI & Tech" },
  { id: "finance_investing", label: "Финансы и инвестиции", label_en: "Finance & Investing" },
  { id: "mlm_network", label: "Сетевой бизнес", label_en: "MLM & Affiliate" },
  { id: "psychology_relationships", label: "Психология и отношения", label_en: "Psychology & Relationships" },
  { id: "fitness_nutrition", label: "Фитнес и питание", label_en: "Fitness & Nutrition" },
  { id: "ecommerce_products", label: "E-commerce и товары", label_en: "E-commerce & Products" },
  { id: "personal_lifestyle", label: "Личный бренд и лайфстайл", label_en: "Personal Brand & Lifestyle" },
  { id: "auto", label: "Авто", label_en: "Cars" },
  { id: "food_cooking", label: "Еда и рецепты", label_en: "Food & Cooking" },
  { id: "humor_entertainment", label: "Юмор и развлечения", label_en: "Humor & Entertainment" },
];

/** Направление из профиля -> ниша ленты трендов. */
export function profileNicheToTrendNiche(niche: string | null | undefined, subtype: string | null | undefined): string | null {
  return clientNicheToTrendNiche({ niche, nicheSubtype: subtype });
}

const LANGUAGE_LABELS: Record<string, { ru: string; en: string }> = {
  ru: { ru: "Русский", en: "Russian" },
  en: { ru: "Английский", en: "English" },
  other: { ru: "Другой", en: "Other" },
};

const DURATION_LABELS: Record<string, { ru: string; en: string }> = {
  short: { ru: "до 15 с", en: "under 15s" },
  medium: { ru: "15-60 с", en: "15-60s" },
  long: { ru: "60 с+", en: "60s+" },
};

const AUDIENCE_LABELS: Record<string, { ru: string; en: string }> = {
  micro: { ru: "До 10 тыс.", en: "Under 10K" },
  mid: { ru: "10-100 тыс.", en: "10K-100K" },
  macro: { ru: "100 тыс. - 1 млн", en: "100K - 1M" },
  mega: { ru: "1 млн+", en: "1M+" },
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatCompact(n: number | null, en: boolean): string {
  if (n === null || !Number.isFinite(n)) return "-";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}${en ? "M" : " млн"}`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}${en ? "K" : " тыс"}`;
  return String(Math.round(n));
}

function formatOutlier(ratio: number | null): string | null {
  if (ratio === null || !Number.isFinite(ratio) || ratio <= 0) return null;
  return `${ratio.toFixed(1)}x`;
}

function formatRelativeDate(iso: string | null, en: boolean): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffH = Math.max(0, Math.floor((Date.now() - ts) / 3_600_000));
  if (diffH < 1) return en ? "just now" : "только что";
  if (diffH < 24) return en ? `${diffH}h ago` : `${diffH} ч назад`;
  const days = Math.floor(diffH / 24);
  return en ? `${days}d ago` : `${days} дн назад`;
}

function buildFeedOkiPrompt(item: TrendFeedItem, en: boolean, breakdown?: TrendBreakdown | null): string {
  const platformLabel = item.platform === "tiktok" ? "TikTok" : "Instagram Reels";
  const parts: string[] = [];
  if (item.outlier_ratio && item.outlier_ratio > 0) parts.push(`${en ? "Outlier" : "Взлёт"} ${item.outlier_ratio.toFixed(1)}x`);
  if (item.views) parts.push(`${formatCompact(item.views, en)} ${en ? "views" : "просмотров"}`);
  if (item.velocity_per_hour && item.velocity_per_hour > 0) {
    parts.push(`${formatCompact(item.velocity_per_hour, en)}/${en ? "hr" : "ч"}`);
  }
  const metrics = parts.length ? ` (${parts.join(", ")})` : "";
  const snippet = (item.caption ?? "").trim().slice(0, 260);
  const nicheName = en ? item.niche_label_en : item.niche_label;
  const nicheOk = nicheName && item.niche !== "unclassified";
  if (en) {
    return [
      `Break down and adapt this viral ${platformLabel} video from @${item.account_handle}${metrics} for my niche.`,
      nicheOk ? `Trend niche: ${nicheName}.` : "",
      item.url ? `Link: ${item.url}` : "",
      snippet ? `Caption: "${snippet}"` : "",
      breakdown ? trendBreakdownContext(breakdown, true) : "",
      "Give me: why it worked, 3 adapted hooks for my niche, a second-by-second script, on-screen text, and a caption.",
      TREND_FACTS_RULE_EN,
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    `Разбери и адаптируй под мою нишу этот залётный ролик из ${platformLabel} от @${item.account_handle}${metrics}.`,
    nicheOk ? `Ниша ролика: ${nicheName}.` : "",
    item.url ? `Ссылка: ${item.url}` : "",
    snippet ? `Описание ролика: «${snippet}»` : "",
    breakdown ? trendBreakdownContext(breakdown, false) : "",
    "Распиши: за счёт чего сработал хук, 3 варианта адаптации под мою нишу, готовый сценарий по секундам, текст на экран и подпись к посту.",
    TREND_FACTS_RULE_RU,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Вертикальная обложка рилса: без referrer, с аккуратной заглушкой, если обложка не загрузилась. */
function ReelCover({ src, handle }: { src: string | null; handle: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (!src || failed) {
    return (
      <div
        data-testid="trend-cover-fallback"
        className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--pill)] px-2 text-center text-muted-foreground"
      >
        <Play className="h-6 w-6" />
        <span className="max-w-full truncate text-[11px]">@{handle}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={`@${handle}`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

function ReelCard({
  item,
  en,
  onOpenInOki,
  onOpenDetails,
}: {
  item: TrendFeedItem;
  en: boolean;
  onOpenInOki: (prompt: string) => void;
  onOpenDetails: (item: TrendFeedItem) => void;
}) {
  const outlier = formatOutlier(item.outlier_ratio);
  const nicheLabel = en ? item.niche_label_en : item.niche_label;
  const vel =
    item.velocity_per_hour !== null && item.velocity_per_hour > 0
      ? `${formatCompact(item.velocity_per_hour, en)}/${en ? "hr" : "ч"}`
      : null;

  return (
    <article
      data-testid="trend-feed-card"
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
    >
      <button
        type="button"
        data-testid="trend-feed-card-open"
        onClick={() => onOpenDetails(item)}
        aria-label={en ? "Open video breakdown" : "Открыть разбор ролика"}
        className="relative block aspect-[9/16] w-full overflow-hidden bg-muted text-left"
      >
        <ReelCover src={item.thumbnail_url} handle={item.account_handle} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />
        <div className="absolute left-1.5 top-1.5 flex max-w-[calc(100%-0.75rem)] flex-wrap gap-1">
          <span className="rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
            {item.platform === "tiktok" ? "TikTok" : "Reels"}
          </span>
          {outlier && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-black">
              <Flame className="h-3 w-3" />
              {en ? "Outlier" : "Взлёт"} {outlier}
            </span>
          )}
        </div>
        <div className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap items-center gap-1">
          <span className="rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
            {formatCompact(item.views, en)} {en ? "views" : "просм."}
          </span>
          {vel && <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] text-white">{vel}</span>}
        </div>
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5">
        <div className="flex min-w-0 items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
          <span className="truncate font-medium text-foreground">@{item.account_handle}</span>
          <span className="shrink-0">{formatRelativeDate(item.published_at, en)}</span>
        </div>
        {nicheLabel && item.niche !== "unclassified" && (
          <span className="w-fit max-w-full truncate rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10px] text-muted-foreground">
            {nicheLabel}
          </span>
        )}
        <p className="line-clamp-2 min-h-[2rem] break-words text-[11px] leading-snug text-muted-foreground">
          {item.caption?.trim() || (en ? "No caption" : "Без описания")}
        </p>
        <div className="mt-auto flex items-center gap-1.5 pt-1">
          <button
            type="button"
            data-testid="trend-feed-oki-btn"
            onClick={() => onOpenInOki(buildFeedOkiPrompt(item, en))}
            className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-xl bg-foreground px-2 py-2 text-[11px] font-medium text-background transition-opacity hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{en ? "Break down in OKI" : "Разобрать в OKI"}</span>
          </button>
          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              title={en ? "Open original" : "Открыть оригинал"}
              aria-label={en ? "Open original" : "Открыть оригинал"}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--pill)] text-foreground transition-colors hover:bg-muted"
            >
              <ArrowUpRight className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}


const breakdownMemory = new Map<string, TrendBreakdown>();

const BREAKDOWN_ERRORS: Record<TrendBreakdownError, { ru: string; en: string }> = {
  invalid_url: { ru: "Для этого ролика нет подходящей ссылки на видео.", en: "This video has no supported link." },
  download_failed: { ru: "Файл ролика сейчас не скачался. Кредиты не списаны, попробуй ещё раз.", en: "Could not download the video. No credits were charged, try again." },
  unavailable: { ru: "Ролик недоступен или удалён автором. Кредиты не списаны.", en: "The video is unavailable or was removed. No credits were charged." },
  no_credits: { ru: "Не хватает кредитов на разбор.", en: "Not enough credits for the breakdown." },
  subscription: { ru: "Разбор кадров доступен с подпиской.", en: "Frame breakdown is available with a subscription." },
  failed: { ru: "Не получилось разобрать ролик. Кредиты не списаны, попробуй ещё раз.", en: "Could not break down the video. No credits were charged, try again." },
};

function TrendBreakdownPanel({
  item,
  en,
  value,
  onChange,
}: {
  item: TrendFeedItem;
  en: boolean;
  value: TrendBreakdown | null;
  onChange: (b: TrendBreakdown) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<TrendBreakdownError | null>(null);
  const supported = trendVideoUrl(item.url) !== null;
  const none = en ? "No data" : "Нет данных";
  const sec = en ? " s" : " с";

  const start = async () => {
    if (loading || !item.url) return;
    setLoading(true);
    setError(null);
    try {
      const headers = { ...(await authHeaders()), "Content-Type": "application/json" };
      let data: TrendBreakdownResponse | null = null;
      for (let attempt = 0; attempt < 8; attempt++) {
        const resp = await fetch("/api/trends/feed", {
          method: "POST",
          headers,
          body: JSON.stringify({ url: item.url, caption: (item.caption ?? "").slice(0, 800), lang: en ? "en" : "ru", poll: attempt > 0 }),
        });
        data = (await resp.json().catch(() => null)) as TrendBreakdownResponse | null;
        if (!(data && "pending" in data)) break;
      }
      if (data && data.ok && data.breakdown) {
        breakdownMemory.set((en ? "en:" : "ru:") + item.url, data.breakdown);
        onChange(data.breakdown);
      } else {
        setError(data && "error" in data && BREAKDOWN_ERRORS[data.error] ? data.error : "failed");
      }
    } catch {
      setError("failed");
    } finally {
      setLoading(false);
    }
  };

  const block = (title: string, rows: Array<[string, string]>) => (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      <dl className="mt-1 space-y-1 text-xs leading-relaxed">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0 break-words">
            <dt className="inline text-muted-foreground">{k}: </dt>
            <dd className="inline text-foreground">{v || none}</dd>
          </div>
        ))}
      </dl>
    </div>
  );

  return (
    <div data-testid="trend-breakdown" className="min-w-0 space-y-3 rounded-xl border border-border bg-background/60 p-3">
      <p className="text-xs font-medium text-foreground">{en ? "Frames, hook and pacing" : "Кадры, хук и темп"}</p>
      {value ? (
        <>
          {block(en ? "Hook in the first 3 seconds" : "Хук первых 3 секунд", [
            [en ? "On screen" : "В кадре", value.hookVisual],
            [en ? "Speech" : "Речь", value.hookSpeech],
            [en ? "Why it holds" : "Почему держит", value.hookWhy],
          ])}
          {block(en ? "Pacing" : "Темп", [
            [en ? "Editing" : "Монтаж", value.pacing],
            [en ? "Cuts" : "Склеек", String(value.cuts)],
            [en ? "Average shot" : "Средний план", value.avgShotSec ? value.avgShotSec + sec : ""],
            [en ? "Speech pace" : "Темп речи", value.wordsPerMinute ? value.wordsPerMinute + (en ? " words/min" : " слов в минуту") : ""],
            [en ? "Structure" : "Структура", value.structure],
          ])}
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{en ? "Frames" : "Кадры"}</p>
            {value.scenes.length === 0 ? (
              <p className="mt-1 text-xs text-foreground">{none}</p>
            ) : (
              <ul className="mt-1 space-y-1.5">
                {value.scenes.map((s, i) => (
                  <li key={i} className="flex min-w-0 items-start gap-2 text-xs leading-snug">
                    <span className="shrink-0 rounded bg-[var(--pill)] px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                      {s.startSec}-{s.endSec}
                      {sec}
                    </span>
                    <span className="min-w-0 break-words text-foreground">
                      {s.frame}
                      {s.onScreenText ? (
                        <span className="block text-muted-foreground">
                          {en ? "On-screen text: " : "Текст на экране: "}
                          {s.onScreenText}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {en
              ? "Based on " + value.framesAnalyzed + " key frames and the speech of this video."
              : "Разбор по " + value.framesAnalyzed + " ключевым кадрам и речи этого ролика."}
          </p>
        </>
      ) : !supported ? (
        <p className="text-xs text-muted-foreground">{en ? BREAKDOWN_ERRORS.invalid_url.en : BREAKDOWN_ERRORS.invalid_url.ru}</p>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {loading
              ? en
                ? "Downloading the video and looking at its frames. This can take up to a minute."
                : "Скачиваю ролик и смотрю кадры. Это может занять до минуты."
              : en
                ? "See what happens in the frames, how the hook works and how fast the video is cut."
                : "Посмотри, что происходит в кадрах, как устроен хук и в каком темпе смонтирован ролик."}
          </p>
          {error && (
            <p data-testid="trend-breakdown-error" className="text-xs text-foreground">
              {en ? BREAKDOWN_ERRORS[error].en : BREAKDOWN_ERRORS[error].ru}
            </p>
          )}
          <button
            type="button"
            data-testid="trend-breakdown-start"
            disabled={loading}
            onClick={() => void start()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60"
          >
            {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {loading
              ? en
                ? "Analyzing"
                : "Разбираю"
              : (error ? (en ? "Try again" : "Попробовать ещё раз") : en ? "Analyze frames" : "Разобрать кадры") +
                " - " +
                CREDIT_COSTS.okiAnswer +
                (en ? " credit" : " кредит")}
          </button>
        </>
      )}
    </div>
  );
}

function TrendDetails({
  item,
  en,
  onClose,
  onOpenInOki,
}: {
  item: TrendFeedItem;
  en: boolean;
  onClose: () => void;
  onOpenInOki: (prompt: string) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [breakdown, setBreakdown] = useState<TrendBreakdown | null>(
    () => (item.url ? breakdownMemory.get((en ? "en:" : "ru:") + item.url) : undefined) ?? null,
  );
  const outlier = formatOutlier(item.outlier_ratio);
  const lang = item.language ? LANGUAGE_LABELS[item.language] : undefined;
  const dur = item.duration_bucket ? DURATION_LABELS[item.duration_bucket] : undefined;
  const tier = item.audience_tier ? AUDIENCE_LABELS[item.audience_tier] : undefined;
  const nicheName = item.niche && item.niche !== "unclassified" ? (en ? item.niche_label_en : item.niche_label) : null;
  const num = (v: number | null | undefined) => (v === null || v === undefined ? (en ? "No data" : "Нет данных") : formatCompact(v, en));
  const rows: Array<[string, string]> = [
    [
      en ? "Outlier" : "Взлёт",
      outlier
        ? outlier + (item.qualification_type === "niche" ? (en ? " vs niche median" : " к медиане ниши") : item.qualification_type === "author" ? (en ? " vs author median" : " к медиане автора") : "")
        : "-",
    ],
    [en ? "Views" : "Просмотры", num(item.views)],
    [en ? "Engagement" : "Вовлечённость", item.engagement_rate === null || item.engagement_rate === undefined ? (en ? "No data" : "Нет данных") : item.engagement_rate.toFixed(1) + "%"],
    [en ? "Views per hour" : "Скорость в час", item.velocity_per_hour && item.velocity_per_hour > 0 ? num(item.velocity_per_hour) : en ? "No data" : "Нет данных"],
    [en ? "Likes" : "Лайки", num(item.likes)],
    [en ? "Comments" : "Комментарии", num(item.comments)],
    [en ? "Shares" : "Репосты", num(item.shares)],
    [en ? "Saves" : "Сохранения", num(item.saves)],
    [en ? "Language" : "Язык", lang ? (en ? lang.en : lang.ru) : "-"],
    [en ? "Niche" : "Ниша", nicheName ?? (en ? "Not classified" : "Не определена")],
    [en ? "Duration" : "Длительность", item.duration_sec ? Math.round(item.duration_sec) + (en ? " s" : " с") + (dur ? " (" + (en ? dur.en : dur.ru) + ")" : "") : "-"],
    [en ? "Author size" : "Размер автора", tier ? (en ? tier.en : tier.ru) : en ? "No data" : "Нет данных"],
    [en ? "Published" : "Опубликован", formatRelativeDate(item.published_at, en) || "-"],
  ];

  return (
    <div
      data-testid="trend-details"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl min-w-0 flex-col overflow-hidden rounded-t-2xl border border-border bg-card sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="truncate text-sm font-medium text-foreground">
            {en ? "Video breakdown" : "Разбор ролика"} - @{item.account_handle}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? "Close" : "Закрыть"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 sm:grid-cols-[220px_minmax(0,1fr)]">
          <div className="relative mx-auto aspect-[9/16] w-full max-w-[220px] overflow-hidden rounded-xl bg-muted">
            <ReelCover src={item.thumbnail_url} handle={item.account_handle} />
            {outlier && (
              <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-black">
                <Flame className="h-3 w-3" />
                {en ? "Outlier" : "Взлёт"} {outlier}
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{en ? "Caption" : "Описание"}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">
                {item.caption?.trim() || (en ? "No caption" : "Без описания")}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              {rows.map(([k, v]) => (
                <div key={k} className="flex min-w-0 items-baseline justify-between gap-2 border-b border-border/60 pb-1">
                  <dt className="shrink-0 text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 truncate text-right font-medium text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
            <TrendBreakdownPanel item={item} en={en} value={breakdown} onChange={setBreakdown} />
            <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row">
              <button
                type="button"
                data-testid="trend-details-oki-btn"
                onClick={() => onOpenInOki(buildFeedOkiPrompt(item, en, breakdown))}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-foreground px-3.5 py-2.5 text-xs font-medium text-background transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {en ? "Break down and repeat in OKI" : "Разобрать и повторить в OKI"}
              </button>
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border px-3.5 py-2.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  {en ? "Open original" : "Открыть оригинал"}
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const REEL_GRID = "grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4";

export function TrendsSection({
  onOpenInOki,
  initialTab = "feed",
}: {
  onOpenInOki: (prompt: string) => void;
  initialTab?: TrendsTab;
}) {
  const { lang } = useLang();
  const en = lang === "en";

  const [tab, setTab] = useState<TrendsTab>(initialTab);
  const [templates, setTemplates] = useState<TrendTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templatesError, setTemplatesError] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const [accounts, setAccounts] = useState<TrackedAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [addPlatform, setAddPlatform] = useState<"instagram" | "tiktok">("instagram");
  const [handleInput, setHandleInput] = useState("");
  const [addingAccount, setAddingAccount] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Отдельное состояние ленты для общих трендов и для личных отслеживаемых аккаунтов.
  const [feeds, setFeeds] = useState<Record<FeedScope, TrendFeedItem[]>>({ global: [], tracked: [] });
  const [feedLoading, setFeedLoading] = useState<Record<FeedScope, boolean>>({ global: true, tracked: false });
  const [nichesByScope, setNichesByScope] = useState<Record<FeedScope, TrendNiche[]>>({ global: [], tracked: [] });
  const [filters, setFilters] = useState<Record<FeedScope, FeedFilters>>({
    global: { ...DEFAULT_FILTERS },
    tracked: { ...DEFAULT_FILTERS, period: "all" },
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const trendsResultsRef = useRef<HTMLDivElement>(null);
  const [trendsScrollRequest, setTrendsScrollRequest] = useState(0);
  useEffect(() => {
    if (!trendsScrollRequest || moreOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const el = trendsResultsRef.current;
      if (!el) return;
      const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [trendsScrollRequest, moreOpen]);
  const [details, setDetails] = useState<TrendFeedItem | null>(null);
  const [profileNiche, setProfileNiche] = useState<string | null>(null);
  // Пока не узнали нишу клиента, ленту не грузим, чтобы не мигать «всеми нишами».
  const [profileNicheLoaded, setProfileNicheLoaded] = useState(false);
  const nicheTouched = useRef(false);
  const periodTouched = useRef(false);
  // Период, который расширили автоматически, потому что в нише клиента мало роликов за 7 дней.
  const [autoPeriod, setAutoPeriod] = useState<{ niche: string; period: TrendsPeriod } | null>(null);

  const setFilter = <K extends keyof FeedFilters>(
    scope: FeedScope,
    key: K,
    value: FeedFilters[K],
  ) => {
    if (scope === "global" && key === "niche") nicheTouched.current = true;
    if (scope === "global" && key === "period") {
      periodTouched.current = true;
      setAutoPeriod(null);
    }
    setFilters((prev) => ({ ...prev, [scope]: { ...prev[scope], [key]: value } }));
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { data: u } = await supabase.auth.getUser();
        const uid = u.user?.id;
        if (!uid) return;
        const { data } = await supabase
          .from("profiles")
          .select("niche, niche_subtype, brief_product, about, brief_audience, brief_notes")
          .eq("user_id", uid)
          .maybeSingle();
        if (cancelled) return;
        const row = (data ?? {}) as {
          niche?: string | null;
          niche_subtype?: string | null;
          brief_product?: string | null;
          about?: string | null;
          brief_audience?: string | null;
          brief_notes?: unknown;
        };
        const mapped = clientNicheToTrendNiche({
          niche: row.niche,
          nicheSubtype: row.niche_subtype,
          product: row.brief_product,
          about: row.about,
          audience: row.brief_audience,
          notes: Array.isArray(row.brief_notes)
            ? row.brief_notes.filter((x): x is string => typeof x === "string")
            : [],
        });
        setProfileNiche(mapped);
        if (mapped && !nicheTouched.current) {
          setFilters((prev) =>
            prev.global.niche === "all"
              ? { ...prev, global: { ...prev.global, niche: mapped } }
              : prev,
          );
        }
      } catch {
        /* ниша профиля не обязательна для ленты */
      } finally {
        if (!cancelled) setProfileNicheLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    setTemplatesError(false);
    try {
      const headers = await authHeaders();
      const resp = await fetch("/api/trends/templates", { headers });
      if (!resp.ok) throw new Error("load_failed");
      const data = (await resp.json()) as { ok?: boolean; templates?: TrendTemplate[] };
      setTemplates(Array.isArray(data.templates) ? data.templates : []);
    } catch {
      setTemplatesError(true);
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const headers = await authHeaders();
      const resp = await fetch("/api/trends/accounts", { headers });
      if (!resp.ok) throw new Error("load_failed");
      const data = (await resp.json()) as { ok?: boolean; accounts?: TrackedAccount[] };
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
    } catch {
      setAccounts([]);
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  const feedSeq = useRef<Record<FeedScope, number>>({ global: 0, tracked: 0 });
  const [feedError, setFeedError] = useState<Record<FeedScope, boolean>>({ global: false, tracked: false });
  const loadFeed = useCallback(
    async (scope: FeedScope, f: FeedFilters) => {
      const seq = ++feedSeq.current[scope];
      const stale = () => feedSeq.current[scope] !== seq;
      setFeedLoading((prev) => ({ ...prev, [scope]: true }));
      setFeedError((prev) => ({ ...prev, [scope]: false }));
      try {
        const headers = await authHeaders();
        const qs = new URLSearchParams({
          scope,
          platform: f.platform,
          sort: f.sort,
          language: f.language,
          period: f.period,
          audience_tier: f.audience,
          duration: f.duration,
        });
        if (f.niche && f.niche !== "all") qs.set("niche", f.niche);
        if (f.minOutlier !== "all") qs.set("min_outlier", f.minOutlier);
        const resp = await fetch(`/api/trends/feed?${qs.toString()}`, { headers });
        if (!resp.ok) throw new Error("load_failed");
        const data = (await resp.json()) as { ok?: boolean; items?: TrendFeedItem[]; niches?: TrendNiche[] };
        if (stale()) return;
        setFeeds((prev) => ({ ...prev, [scope]: Array.isArray(data.items) ? data.items : [] }));
        if (Array.isArray(data.niches)) {
          const list = data.niches;
          setNichesByScope((prev) => ({ ...prev, [scope]: list }));
        }
      } catch {
        if (stale()) return;
        setFeeds((prev) => ({ ...prev, [scope]: [] }));
        setFeedError((prev) => ({ ...prev, [scope]: true }));
      } finally {
        if (!stale()) setFeedLoading((prev) => ({ ...prev, [scope]: false }));
      }
    },
    [],
  );

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    if (tab !== "feed" || !profileNicheLoaded) return;
    void loadFeed("global", filters.global);
  }, [tab, filters.global, loadFeed, profileNicheLoaded]);

  // Ниша клиента открыта по умолчанию: если за выбранный период в ней меньше 6 роликов,
  // расширяем период до 30, затем до 90 дней и показываем небольшую пометку.
  useEffect(() => {
    if (tab !== "feed" || !profileNicheLoaded || periodTouched.current) return;
    const f = filters.global;
    if (!profileNiche || f.niche !== profileNiche) return;
    if (feedLoading.global || feedError.global) return;
    if (
      f.platform !== "all" ||
      f.language !== "all" ||
      f.audience !== "all" ||
      f.duration !== "all" ||
      f.minOutlier !== "all"
    )
      return;
    if (feeds.global.length >= TRENDS_MIN_NICHE_ITEMS) return;
    const wider = widerTrendPeriod(f.period);
    if (!wider) return;
    setAutoPeriod({ niche: profileNiche, period: wider });
    setFilters((prev) => ({ ...prev, global: { ...prev.global, period: wider } }));
  }, [
    tab,
    profileNicheLoaded,
    profileNiche,
    filters.global,
    feeds.global,
    feedLoading.global,
    feedError.global,
  ]);

  useEffect(() => {
    if (tab !== "accounts") return;
    void loadAccounts();
  }, [tab, loadAccounts]);

  useEffect(() => {
    if (tab !== "accounts") return;
    void loadFeed("tracked", filters.tracked);
  }, [tab, filters.tracked, loadFeed]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const tpl of templates) {
      set.add(en ? tpl.category_en : tpl.category);
    }
    return Array.from(set);
  }, [templates, en]);

  const visibleTemplates = useMemo(() => {
    if (categoryFilter === "all") return templates;
    return templates.filter((tpl) => (en ? tpl.category_en : tpl.category) === categoryFilter);
  }, [templates, categoryFilter, en]);

  const reloadTracked = () =>
    Promise.all([loadAccounts(), loadFeed("tracked", filters.tracked)]);

  const handleAddAccount = async (e: FormEvent) => {
    e.preventDefault();
    const raw = handleInput.trim();
    if (!raw || addingAccount) return;
    setAddingAccount(true);
    try {
      const headers = { ...(await authHeaders()), "Content-Type": "application/json" };
      const resp = await fetch("/api/trends/accounts", {
        method: "POST",
        headers,
        body: JSON.stringify({ platform: addPlatform, handle: raw }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        account?: TrackedAccount;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.account) {
        toast.error(
          data.error === "invalid_handle"
            ? en
              ? "Enter a valid @username or profile link"
              : "Введи корректный @username или ссылку на профиль"
            : en
              ? "Could not add account. Try again."
              : "Не получилось добавить аккаунт. Попробуй ещё раз.",
        );
        return;
      }
      setHandleInput("");
      toast.success(en ? `Added @${data.account.handle}` : `Добавили @${data.account.handle} в отслеживание`);
      await loadAccounts();
      setSyncingId(data.account.id);
      try {
        await fetch(`/api/trends/accounts/${data.account.id}/sync`, {
          method: "POST",
          headers: await authHeaders(),
        });
        await reloadTracked();
      } finally {
        setSyncingId(null);
      }
    } finally {
      setAddingAccount(false);
    }
  };

  const handleSyncAccount = async (account: TrackedAccount) => {
    if (syncingId !== null) return;
    setSyncingId(account.id);
    try {
      const resp = await fetch(`/api/trends/accounts/${account.id}/sync`, {
        method: "POST",
        headers: await authHeaders(),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: string;
        synced_count?: number;
      };
      if (!resp.ok || !data.ok) {
        toast.error(en ? "Could not refresh right now" : "Сейчас не удалось обновить ролики");
        return;
      }
      if (data.status === "pending_source") {
        toast.message(
          en
            ? "Account queued for snapshot collection. Videos will appear shortly."
            : "Аккаунт в очереди на сбор снимков. Ролики появятся, как только соберётся первый срез.",
        );
      } else {
        toast.success(
          en
            ? `Updated @${account.handle} (${data.synced_count ?? 0} videos)`
            : `Обновили @${account.handle} (роликов: ${data.synced_count ?? 0})`,
        );
      }
      await reloadTracked();
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteAccount = async (account: TrackedAccount) => {
    if (deletingId !== null) return;
    setDeletingId(account.id);
    try {
      const resp = await fetch(`/api/trends/accounts/${account.id}`, {
        method: "DELETE",
        headers: await authHeaders(),
      });
      if (!resp.ok) {
        toast.error(en ? "Could not remove account" : "Не удалось удалить аккаунт");
        return;
      }
      setAccounts((prev) => prev.filter((a) => a.id !== account.id));
      setFeeds((prev) => ({ ...prev, tracked: prev.tracked.filter((item) => item.account_id !== account.id) }));
      toast.success(en ? `Removed @${account.handle}` : `Убрали @${account.handle}`);
    } finally {
      setDeletingId(null);
    }
  };


  const chip = (active: boolean) =>
    cn(
      "shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
      active ? "border-foreground bg-foreground text-background" : "border-border bg-transparent text-foreground hover:bg-muted",
    );

  const nicheName = (id: string) => {
    if (id === "all") return en ? "All niches" : "Все ниши";
    const n = NICHE_OPTIONS.find((x) => x.id === id);
    if (!n) return id;
    if (n.id === "mlm_network") return en ? "MLM & Network Business" : "Сетевой бизнес (МЛМ)";
    return en ? n.label_en : n.label;
  };

  const PLATFORM_OPTS = [
    { id: "all", ru: "Все", en: "All" },
    { id: "instagram", ru: "Instagram", en: "Instagram" },
    { id: "tiktok", ru: "TikTok", en: "TikTok" },
  ] as const;
  const LANGUAGE_OPTS = [
    { id: "all", ru: "Все", en: "All" },
    { id: "ru", ru: "Русский", en: "Russian" },
    { id: "en", ru: "Английский", en: "English" },
  ] as const;
  const PERIOD_OPTS = [
    { id: "7d", ru: "7 дней", en: "7 days" },
    { id: "30d", ru: "30 дней", en: "30 days" },
    { id: "90d", ru: "90 дней", en: "90 days" },
    { id: "all", ru: "Всё время", en: "All time" },
  ] as const;
  const SORT_OPTS = [
    { id: "outlier", ru: "По взлёту", en: "By breakout" },
    { id: "views", ru: "По просмотрам", en: "By views" },
    { id: "engagement", ru: "По вовлечённости", en: "By engagement" },
    { id: "recent", ru: "Новые", en: "Newest" },
  ] as const;

  const fieldLabel = "text-[11px] font-medium uppercase tracking-wide text-muted-foreground";
  const selectCls =
    "h-9 w-full min-w-0 cursor-pointer appearance-none rounded-xl border border-border bg-background pl-3 pr-8 text-sm text-foreground focus:border-foreground/60 focus:outline-none";

  const segmented = <T extends string>(
    legend: string,
    testId: string,
    options: ReadonlyArray<{ id: T; ru: string; en: string }>,
    value: T,
    onPick: (v: T) => void,
  ) => (
    <div className="flex min-w-0 flex-col gap-1.5" data-testid={testId}>
      <span className={fieldLabel} id={testId + "-label"}>
        {legend}
      </span>
      <div
        role="group"
        aria-labelledby={testId + "-label"}
        className="flex w-full min-w-0 flex-wrap gap-1 rounded-xl border border-border bg-background p-1"
      >
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onPick(opt.id)}
              className={cn(
                "min-w-0 flex-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {en ? opt.en : opt.ru}
            </button>
          );
        })}
      </div>
    </div>
  );

  const selectField = <T extends string>(
    legend: string,
    testId: string,
    options: ReadonlyArray<{ id: T; label: string }>,
    value: T,
    onPick: (v: T) => void,
  ) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={fieldLabel} htmlFor={testId}>
        {legend}
      </label>
      <div className="relative min-w-0">
        <select
          id={testId}
          data-testid={testId}
          value={value}
          onChange={(e) => onPick(e.target.value as T)}
          className={selectCls}
        >
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </div>
    </div>
  );

  const resetGlobal = () => {
    nicheTouched.current = true;
    periodTouched.current = true;
    setAutoPeriod(null);
    setFilters((prev) => ({ ...prev, global: { ...DEFAULT_FILTERS } }));
  };

  const activeChips = () => {
    const f = filters.global;
    const chips: Array<{ key: string; text: string; clear: () => void }> = [];
    const add = (key: keyof FeedFilters, prefix: string, value: string) =>
      chips.push({
        key,
        text: prefix + ": " + value,
        clear: () => setFilter("global", key, DEFAULT_FILTERS[key]),
      });
    if (f.niche !== "all") add("niche", en ? "Niche" : "Ниша", nicheName(f.niche));
    if (f.platform !== "all") add("platform", en ? "Platform" : "Площадка", f.platform === "instagram" ? "Instagram" : "TikTok");
    if (f.language !== "all")
      add("language", en ? "Language" : "Язык", f.language === "ru" ? (en ? "Russian" : "Русский") : en ? "English" : "Английский");
    if (f.period !== DEFAULT_FILTERS.period) {
      const p = PERIOD_OPTS.find((x) => x.id === f.period);
      add("period", en ? "Period" : "Период", p ? (en ? p.en : p.ru) : f.period);
    }
    if (f.sort !== DEFAULT_FILTERS.sort) {
      const s = SORT_OPTS.find((x) => x.id === f.sort);
      add("sort", en ? "Sort" : "Сортировка", s ? (en ? s.en : s.ru) : f.sort);
    }
    if (f.audience !== "all")
      add("audience", en ? "Author size" : "Размер автора", en ? AUDIENCE_LABELS[f.audience]!.en : AUDIENCE_LABELS[f.audience]!.ru);
    if (f.duration !== "all")
      add("duration", en ? "Duration" : "Длительность", en ? DURATION_LABELS[f.duration]!.en : DURATION_LABELS[f.duration]!.ru);
    if (f.minOutlier !== "all") add("minOutlier", en ? "Min. breakout" : "Мин. взлёт", f.minOutlier + "x");
    return chips;
  };

  const feedFiltersPanel = () => {
    const f = filters.global;
    const moreCount = (f.audience !== "all" ? 1 : 0) + (f.duration !== "all" ? 1 : 0) + (f.minOutlier !== "all" ? 1 : 0);
    const counts = new Map(nichesByScope.global.map((n) => [n.id, n.count]));
    const priority = ["real_estate", "mlm_network"];
    const orderedNiches = [
      ...priority.map((id) => NICHE_OPTIONS.find((n) => n.id === id)).filter((n): n is TrendNiche => Boolean(n)),
      ...NICHE_OPTIONS.filter((n) => !priority.includes(n.id)),
    ];
    const nicheSelectOptions = [
      { id: "all", label: en ? "All niches" : "Все ниши" },
      ...orderedNiches.map((n) => {
        const c = counts.get(n.id);
        const mine = profileNiche === n.id ? (en ? " - your niche" : " - твоя ниша") : "";
        return { id: n.id, label: nicheName(n.id) + mine + (typeof c === "number" && c > 0 ? " (" + c + ")" : "") };
      }),
    ];
    const chips = activeChips();
    const found = feeds.global.length;
    const loading = feedLoading.global;

    return (
      <div className="min-w-0 space-y-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{en ? "Trend feed" : "Лента трендов"}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid="trends-feed-hint">
            {en
              ? "Pick a niche, platform and language - we will show videos that are breaking out right now"
              : "Выбери нишу, площадку и язык - покажем ролики, которые сейчас взлетают"}
          </p>
        </div>

        {profileNicheLoaded && profileNiche && (
          <div
            className="flex min-w-0 flex-wrap items-center gap-2"
            data-testid="trends-my-niche-switch"
          >
            <button
              type="button"
              data-testid="trends-my-niche-btn"
              aria-pressed={f.niche === profileNiche}
              onClick={() => setFilter("global", "niche", profileNiche)}
              className={cn(
                "inline-flex h-8 max-w-full min-w-0 items-center rounded-full border px-3 text-xs font-medium transition-colors",
                f.niche === profileNiche
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              <span className="truncate">
                {(en ? "My niche: " : "Моя ниша: ") + nicheName(profileNiche)}
              </span>
            </button>
            <button
              type="button"
              data-testid="trends-all-niches-btn"
              aria-pressed={f.niche === "all"}
              onClick={() => setFilter("global", "niche", "all")}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors",
                f.niche === "all"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {en ? "All niches" : "Все ниши"}
            </button>
          </div>
        )}
        {profileNicheLoaded && !profileNiche && (
          <p
            className="text-xs leading-relaxed text-muted-foreground"
            data-testid="trends-set-niche-prompt"
          >
            {en ? "Set your niche in " : "Укажи свою нишу в "}
            <a
              href="/cabinet?section=niche"
              data-testid="trends-set-niche-link"
              className="font-medium text-foreground underline underline-offset-2"
            >
              {en ? "settings" : "настройках"}
            </a>
            {en
              ? " - the feed will open on it right away. For now, videos from all niches are shown."
              : " - лента будет сразу открываться на ней. Пока показываем ролики из всех ниш."}
          </p>
        )}
        {autoPeriod && f.niche === autoPeriod.niche && f.period === autoPeriod.period && (
          <p
            className="text-xs leading-relaxed text-muted-foreground"
            data-testid="trends-auto-period-note"
          >
            {en
              ? "Your niche has few videos in the last 7 days, so the period is widened to " +
                (autoPeriod.period === "30d" ? "30" : "90") +
                " days."
              : "В твоей нише мало роликов за 7 дней, поэтому показываем за " +
                (autoPeriod.period === "30d" ? "30" : "90") +
                " дней."}
          </p>
        )}

        <div
          data-testid="trends-filters-global"
          className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3 sm:p-4"
        >
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {segmented(en ? "Platform" : "Площадка", "trends-platform-filter", PLATFORM_OPTS, f.platform, (v) =>
              setFilter("global", "platform", v),
            )}
            <div className="flex min-w-0 flex-col gap-1.5" data-testid="trends-niche-filter-global">
              {selectField(en ? "Niche" : "Ниша", "trends-niche-select", nicheSelectOptions, f.niche, (v) =>
                setFilter("global", "niche", v),
              )}
            </div>
            {segmented(en ? "Language" : "Язык", "trends-language-filter", LANGUAGE_OPTS, f.language, (v) =>
              setFilter("global", "language", v),
            )}
            {segmented(en ? "Period" : "Период", "trends-period-filter", PERIOD_OPTS, f.period, (v) =>
              setFilter("global", "period", v),
            )}
            {selectField(
              en ? "Sort" : "Сортировка",
              "trends-sort-select",
              SORT_OPTS.map((s) => ({ id: s.id, label: en ? s.en : s.ru })),
              f.sort,
              (v) => setFilter("global", "sort", v),
            )}
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={fieldLabel}>{en ? "Advanced" : "Дополнительно"}</span>
              <button
                type="button"
                data-testid="trends-more-filters-global"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
                className={cn(
                  "inline-flex h-9 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors",
                  moreOpen || moreCount > 0
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{en ? "More filters" : "Ещё фильтры"}</span>
                {moreCount > 0 && (
                  <span
                    data-testid="trends-more-count"
                    className={cn(
                      "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold",
                      "bg-background text-foreground",
                    )}
                  >
                    {moreCount}
                  </span>
                )}
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", moreOpen && "rotate-180")} />
              </button>
            </div>
          </div>

          {moreOpen && (
            <div
              data-testid="trends-more-panel-global"
              className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-border bg-background p-3 sm:grid-cols-3"
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={fieldLabel}>{en ? "Author size" : "Размер автора"}</span>
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  {(["all", "micro", "mid", "macro", "mega"] as const).map((t) => (
                    <button key={t} type="button" aria-pressed={f.audience === t} onClick={() => setFilter("global", "audience", t)} className={chip(f.audience === t)}>
                      {t === "all" ? (en ? "Any" : "Любой") : en ? AUDIENCE_LABELS[t]!.en : AUDIENCE_LABELS[t]!.ru}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={fieldLabel}>{en ? "Duration" : "Длительность"}</span>
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  {(["all", "short", "medium", "long"] as const).map((d) => (
                    <button key={d} type="button" aria-pressed={f.duration === d} onClick={() => setFilter("global", "duration", d)} className={chip(f.duration === d)}>
                      {d === "all" ? (en ? "Any" : "Любая") : en ? DURATION_LABELS[d]!.en : DURATION_LABELS[d]!.ru}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={fieldLabel}>{en ? "Min. breakout" : "Мин. взлёт"}</span>
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  {(["all", "3", "5", "10"] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={f.minOutlier === m} onClick={() => setFilter("global", "minOutlier", m)} className={chip(f.minOutlier === m)}>
                      {m === "all" ? (en ? "Any" : "Любой") : m + "x"}
                    </button>
                  ))}
                </div>
              </div>
              {moreCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, global: { ...prev.global, audience: "all", duration: "all", minOutlier: "all" } }))}
                  className="w-fit text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground sm:col-span-3"
                >
                  {en ? "Reset extra filters" : "Сбросить дополнительные фильтры"}
                </button>
              )}
            </div>
          )}
        </div>

        <div
          data-testid="trends-active-filters"
          className="flex min-w-0 flex-wrap items-center gap-1.5"
        >
          <span className="mr-1 text-xs text-muted-foreground" data-testid="trends-found-count">
            {loading && found === 0
              ? en
                ? "Loading videos..."
                : "Загружаем ролики..."
              : en
                ? "Videos found: " + found
                : "Найдено роликов: " + found}
          </span>
          {chips.length > 0 && (
            <span className="text-xs text-muted-foreground">{en ? "Active filters:" : "Активные фильтры:"}</span>
          )}
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              data-testid={"trends-active-chip-" + c.key}
              onClick={c.clear}
              aria-label={(en ? "Remove filter " : "Снять фильтр ") + c.text}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-foreground/60"
            >
              <span className="min-w-0 truncate">{c.text}</span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          ))}
          {chips.length > 0 && (
            <button
              type="button"
              data-testid="trends-reset-all"
              onClick={resetGlobal}
              className="ml-auto text-xs font-medium text-foreground underline underline-offset-2 hover:opacity-80"
            >
              {en ? "Reset all" : "Сбросить все"}
            </button>
          )}
        </div>
        <button
          type="button"
          data-testid="trends-show-results"
          onClick={() => {
            setMoreOpen(false);
            setTrendsScrollRequest((n) => n + 1);
          }}
          className="flex min-h-11 w-full cursor-pointer flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-xl bg-foreground px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{en ? "Show results" : "Показать результаты"}</span>
          <span className="font-normal">
            {"· "}
            {loading && found === 0
              ? en ? "Loading videos..." : "Загружаем ролики..."
              : en ? "Videos found: " + found : "Найдено роликов: " + found}
          </span>
        </button>
      </div>
    );
  };

  const feedGrid = (scope: FeedScope) => {
    const items = feeds[scope];
    if (feedLoading[scope] && items.length === 0) {
      return (
        <div className={REEL_GRID}>
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="aspect-[9/16] animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      );
    }
    if (items.length === 0 && feedError[scope]) {
      return (
        <div data-testid="trends-feed-error" className="rounded-2xl border border-border bg-card px-6 py-10 text-center">
          <p className="text-sm font-medium text-foreground">{en ? "Could not load the feed" : "Не удалось загрузить ленту"}</p>
          <button
            type="button"
            onClick={() => void loadFeed(scope, filters[scope])}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-foreground px-4 py-2 text-xs font-medium text-background"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {en ? "Try again" : "Попробовать снова"}
          </button>
        </div>
      );
    }
    if (items.length === 0) {
      const ff = filters[scope];
      const periodDays = ff.period === "all" ? 0 : Number.parseInt(ff.period, 10);
      const wider: TrendsPeriod | null = ff.period === "7d" ? "30d" : ff.period === "30d" ? "90d" : ff.period === "90d" ? "all" : null;
      const filtered =
        ff.niche !== "all" ||
        ff.platform !== "all" ||
        ff.language !== "all" ||
        ff.audience !== "all" ||
        ff.duration !== "all" ||
        ff.minOutlier !== "all" ||
        ff.period !== (scope === "tracked" ? "all" : DEFAULT_FILTERS.period);
      return (
        <div data-testid="trends-feed-empty" className="rounded-2xl border border-border bg-card px-6 py-10 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--pill)] text-foreground">
            {scope === "global" ? <TrendingUp className="h-5 w-5" /> : <Users className="h-5 w-5" />}
          </div>
          <p className="text-sm font-medium text-foreground">
            {filtered
              ? en
                ? "No videos match these filters yet"
                : "Под эти фильтры пока нет роликов"
              : scope === "global"
                ? en
                  ? "Trend feed is being collected"
                  : "Лента трендов собирается"
                : accounts.length === 0
                  ? en
                    ? "No tracked accounts yet"
                    : "Пока нет отслеживаемых аккаунтов"
                  : en
                    ? "Waiting for the first video snapshots"
                    : "Ждём первые снимки роликов"}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
            {filtered
              ? periodDays
                ? en
                  ? "No breakout videos published in the last " + periodDays + " days match these filters. Older videos are not shown. Widen the period or remove some filters."
                  : "За последние " + periodDays + " дней нет залётных роликов под эти фильтры. Более старые ролики сюда не подмешиваем. Расширь период или сними часть фильтров."
                : en
                  ? "Try another niche or platform - new breakout videos appear here as they are collected."
                  : "По выбранным фильтрам роликов пока нет. Сними часть фильтров или сбрось их все - так ты увидишь больше залётных роликов."
              : scope === "global"
                ? en
                  ? "Breakout videos from different niches will show up here soon."
                  : "Скоро здесь появятся залётные ролики из разных ниш."
                : accounts.length === 0
                  ? en
                    ? "Add competitor or creator profiles above - their breakout reels will appear here."
                    : "Добавь выше профили конкурентов или авторов - их залётные ролики появятся здесь."
                  : en
                    ? "Accounts are saved. As soon as the first snapshots are collected, their videos will appear here."
                    : "Аккаунты сохранены. Как только соберутся первые снимки, их ролики появятся здесь."}
          </p>
          {scope === "global" && !filtered && wider && (
            <button
              type="button"
              data-testid="trends-empty-wider"
              onClick={() => setFilter("global", "period", wider)}
              className="mt-4 inline-flex items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              {en ? "Show 30 days" : "Показать за 30 дней"}
            </button>
          )}
          {scope === "global" && filtered && (
            <div className="mt-4 flex min-w-0 flex-wrap items-center justify-center gap-2">
              {wider && (
                <button
                  type="button"
                  data-testid="trends-empty-wider"
                  onClick={() => setFilter("global", "period", wider)}
                  className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {wider === "all"
                    ? en ? "Show all time" : "Показать за всё время"
                    : en ? "Show " + Number.parseInt(wider, 10) + " days" : "Показать за " + Number.parseInt(wider, 10) + " дней"}
                </button>
              )}
              <button
                type="button"
                data-testid="trends-empty-reset"
                onClick={resetGlobal}
                className="inline-flex items-center justify-center rounded-xl bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90"
              >
                {en ? "Reset filters" : "Сбросить фильтры"}
              </button>
              {ff.niche !== "all" && (
                <button
                  type="button"
                  data-testid="trends-empty-all-niches"
                  onClick={() => setFilter("global", "niche", "all")}
                  className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {en ? "Show all niches" : "Показать все ниши"}
                </button>
              )}
              {ff.language !== "all" && (
                <button
                  type="button"
                  data-testid="trends-empty-all-languages"
                  onClick={() => setFilter("global", "language", "all")}
                  className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {en ? "Show all languages" : "Показать все языки"}
                </button>
              )}
            </div>
          )}
        </div>
      );
    }
    return (
      <div className={REEL_GRID}>
        {items.map((item) => (
          <ReelCard key={item.id} item={item} en={en} onOpenInOki={onOpenInOki} onOpenDetails={setDetails} />
        ))}
      </div>
    );
  };

  const tabs: Array<{ id: TrendsTab; ru: string; en: string }> = [
    { id: "feed", ru: "Лента трендов", en: "Trend feed" },
    { id: "accounts", ru: "Отслеживаемые аккаунты", en: "Tracked accounts" },
    { id: "repeat", ru: "Повтори тренд", en: "Repeat a trend" },
  ];

  return (
    <section
      data-testid="trends-section"
      className="mx-auto w-full max-w-[1120px] min-w-0 overflow-x-hidden pb-12"
    >
      <header className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--pill)] px-2.5 py-1 text-[11px] font-medium text-foreground">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>{en ? "Trend radar" : "Радар трендов"}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{en ? "Trending" : "В тренде"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {en
              ? "Watch breakout videos by niche, track creators, and adapt any format in OKI."
              : "Смотри залётные ролики по нишам, отслеживай авторов и адаптируй любой формат в OKI."}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={en ? "Trends views" : "Вкладки раздела В тренде"}
          className="flex w-full min-w-0 shrink-0 rounded-xl border border-border bg-card p-1 lg:w-auto"
        >
          {tabs.map((tb) => (
            <button
              key={tb.id}
              type="button"
              role="tab"
              data-testid={`trends-tab-${tb.id}`}
              aria-selected={tab === tb.id}
              onClick={() => setTab(tb.id)}
              className={cn(
                "min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-[11px] font-medium transition-colors sm:px-3.5 sm:text-xs lg:flex-initial",
                tab === tb.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {en ? tb.en : tb.ru}
            </button>
          ))}
        </div>
      </header>

      {tab === "feed" && (
        <div className="min-w-0 space-y-3" data-testid="trends-feed-tab">
          {feedFiltersPanel()}
          <div ref={trendsResultsRef} tabIndex={-1} data-testid="trends-results" className="min-w-0 scroll-mt-20 outline-none">
            {feedGrid("global")}
          </div>
        </div>
      )}

      {tab === "accounts" && (
        <div className="min-w-0 space-y-4" data-testid="trends-accounts-tab">
          <form onSubmit={handleAddAccount} className="rounded-2xl border border-border bg-card p-3.5">
            <p className="text-xs font-medium text-foreground">
              {en ? "Add an Instagram or TikTok account to track" : "Добавить аккаунт Instagram или TikTok для отслеживания"}
            </p>
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <div className="inline-flex shrink-0 rounded-xl border border-border bg-background p-1">
                {(["instagram", "tiktok"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setAddPlatform(p)}
                    className={cn(
                      "flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:flex-initial",
                      addPlatform === p ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {p === "instagram" ? "Instagram" : "TikTok"}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder={en ? "@username or profile link" : "@username или ссылка на профиль"}
                aria-label={en ? "Account handle or URL" : "Ник или ссылка на профиль"}
                className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingAccount || !handleInput.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {addingAccount ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{en ? "Add" : "Добавить"}</span>
              </button>
            </div>
          </form>

          {accountsLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              <span>{en ? "Loading tracked accounts..." : "Загружаем отслеживаемые аккаунты..."}</span>
            </div>
          ) : accounts.length > 0 ? (
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {accounts.map((acc) => {
                const outlier = formatOutlier(acc.top_outlier);
                const isSyncing = syncingId === acc.id;
                const isDeleting = deletingId === acc.id;
                return (
                  <div
                    key={acc.id}
                    data-testid="tracked-account-card"
                    className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">@{acc.handle}</span>
                        <span className="shrink-0 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10px] uppercase text-muted-foreground">
                          {acc.platform === "tiktok" ? "TikTok" : "IG"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {en ? `Videos: ${acc.items_count}` : `Роликов: ${acc.items_count}`}
                        {outlier ? ` - ${en ? "max" : "макс."} ${en ? "Outlier" : "взлёт"} ${outlier}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleSyncAccount(acc)}
                        disabled={isSyncing}
                        title={en ? "Refresh" : "Обновить"}
                        aria-label={en ? `Refresh @${acc.handle}` : `Обновить @${acc.handle}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--pill)] text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAccount(acc)}
                        disabled={isDeleting}
                        title={en ? "Remove" : "Удалить"}
                        aria-label={en ? `Remove @${acc.handle}` : `Удалить @${acc.handle}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--pill)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="min-w-0 space-y-3">
            {feedGrid("tracked")}
          </div>
        </div>
      )}

      {tab === "repeat" && (
        <div className="min-w-0 space-y-5">
          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  categoryFilter === "all"
                    ? "bg-foreground text-background"
                    : "bg-[var(--pill)] text-foreground hover:bg-muted",
                )}
              >
                {en ? "All formats" : "Все форматы"}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                    categoryFilter === cat
                      ? "bg-foreground text-background"
                      : "bg-[var(--pill)] text-foreground hover:bg-muted",
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {templatesLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 animate-pulse rounded-2xl border border-border bg-card p-4"
                />
              ))}
            </div>
          ) : templatesError ? (
            <div className="rounded-2xl border border-border bg-card p-6 text-center">
              <p className="text-sm text-muted-foreground">
                {en
                  ? "Could not load trend templates right now."
                  : "Сейчас не удалось загрузить шаблоны трендов."}
              </p>
              <button
                type="button"
                onClick={() => void loadTemplates()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-foreground px-4 py-2 text-xs font-medium text-background"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {en ? "Try again" : "Попробовать снова"}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleTemplates.map((tpl) => {
                const title = en ? tpl.title_en : tpl.title;
                const category = en ? tpl.category_en : tpl.category;
                const hook = en ? tpl.hook_pattern_en : tpl.hook_pattern;
                const beats = (en ? tpl.structure?.en : tpl.structure?.ru) ?? [];
                const prompt = en ? tpl.prompt_template_en : tpl.prompt_template;

                return (
                  <article
                    key={tpl.id}
                    data-testid="trend-template-card"
                    className="flex min-w-0 flex-col justify-between rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
                  >
                    <div className="min-w-0 space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                          {category}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {tpl.duration_label}
                        </span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                          {tpl.platform === "tiktok" ? "TikTok" : "Reels"}
                        </span>
                      </div>

                      <h2 className="text-base font-semibold leading-snug text-foreground">
                        {title}
                      </h2>

                      <div className="rounded-xl border border-border/70 bg-background/60 p-2.5">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          {en ? "Hook formula" : "Формула хука"}
                        </p>
                        <p className="mt-1 break-words text-xs leading-relaxed text-foreground">
                          {hook}
                        </p>
                      </div>

                      {beats.length > 0 && (
                        <ul className="space-y-1.5 pt-0.5">
                          {beats.slice(0, 4).map((beat, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 text-xs leading-snug text-muted-foreground"
                            >
                              <span className="shrink-0 rounded bg-[var(--pill)] px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                                {beat.time}
                              </span>
                              <span className="min-w-0 break-words">
                                <strong className="font-medium text-foreground">{beat.label}</strong>
                                {beat.detail ? ` - ${beat.detail}` : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <p data-testid="trend-template-facts" className="mt-3 text-[11px] leading-snug text-muted-foreground">
                      {en
                        ? "This is a format structure. Numbers come only from your confirmed data; missing data is marked."
                        : "Это структура формата. Цифры берём только из твоих подтверждённых данных, а где их нет - отмечаем."}
                    </p>
                    <button
                      type="button"
                      data-testid="trend-repeat-btn"
                      onClick={() => onOpenInOki(prompt)}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-foreground px-3.5 py-2.5 text-xs font-medium text-background transition-opacity hover:opacity-90"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{en ? "Repeat in OKI" : "Повторить в OKI"}</span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
      {details && (
        <TrendDetails
          key={details.id}
          item={details}
          en={en}
          onClose={() => setDetails(null)}
          onOpenInOki={(prompt) => {
            setDetails(null);
            onOpenInOki(prompt);
          }}
        />
      )}
    </section>
  );
}
