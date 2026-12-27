import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { TrackedAccount, TrendFeedItem, TrendNiche, TrendTemplate } from "@/lib/trends.server";

export type TrendsTab = "feed" | "accounts" | "repeat";
export type TrendsPlatformFilter = "all" | "instagram" | "tiktok";
export type TrendsSort = "outlier" | "velocity" | "recent";
type FeedScope = "global" | "tracked";

const NICHE_OPTIONS: TrendNiche[] = [
  { id: "business", label: "Бизнес и маркетинг", label_en: "Business and marketing" },
  { id: "ai", label: "ИИ и нейросети", label_en: "AI and neural nets" },
  { id: "personal_brand", label: "Личный бренд", label_en: "Personal brand" },
  { id: "humor_lifestyle", label: "Юмор и лайфстайл", label_en: "Humor and lifestyle" },
  { id: "sport", label: "Спорт и развлечения", label_en: "Sports and entertainment" },
  { id: "travel", label: "Путешествия и отдых", label_en: "Travel and leisure" },
  { id: "food", label: "Еда и рецепты", label_en: "Food and recipes" },
  { id: "beauty_fashion", label: "Красота и мода", label_en: "Beauty and fashion" },
];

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

function buildFeedOkiPrompt(item: TrendFeedItem, en: boolean): string {
  const platformLabel = item.platform === "tiktok" ? "TikTok" : "Instagram Reels";
  const parts: string[] = [];
  if (item.outlier_ratio && item.outlier_ratio > 0) parts.push(`Outlier ${item.outlier_ratio.toFixed(1)}x`);
  if (item.views) parts.push(`${formatCompact(item.views, en)} ${en ? "views" : "просмотров"}`);
  if (item.velocity_per_hour && item.velocity_per_hour > 0) {
    parts.push(`${formatCompact(item.velocity_per_hour, en)}/${en ? "hr" : "ч"}`);
  }
  const metrics = parts.length ? ` (${parts.join(", ")})` : "";
  const snippet = (item.caption ?? "").trim().slice(0, 260);
  if (en) {
    return [
      `Break down and adapt this viral ${platformLabel} video from @${item.account_handle}${metrics} for my niche.`,
      item.url ? `Link: ${item.url}` : "",
      snippet ? `Caption: "${snippet}"` : "",
      "Give me: why it worked, 3 adapted hooks for my niche, a second-by-second script, on-screen text, and a caption.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    `Разбери и адаптируй под мою нишу этот залётный ролик из ${platformLabel} от @${item.account_handle}${metrics}.`,
    item.url ? `Ссылка: ${item.url}` : "",
    snippet ? `Описание ролика: «${snippet}»` : "",
    "Распиши: за счёт чего сработал хук, 3 варианта адаптации под мою нишу, готовый сценарий по секундам, текст на экран и подпись к посту.",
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
}: {
  item: TrendFeedItem;
  en: boolean;
  onOpenInOki: (prompt: string) => void;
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
      <div className="relative aspect-[9/16] w-full overflow-hidden bg-[var(--pill)]">
        <ReelCover src={item.thumbnail_url} handle={item.account_handle} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />
        <div className="absolute left-1.5 top-1.5 flex max-w-[calc(100%-0.75rem)] flex-wrap gap-1">
          <span className="rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
            {item.platform === "tiktok" ? "TikTok" : "Reels"}
          </span>
          {outlier && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-black">
              <Flame className="h-3 w-3" />
              Outlier {outlier}
            </span>
          )}
        </div>
        <div className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap items-center gap-1">
          <span className="rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
            {formatCompact(item.views, en)} {en ? "views" : "просм."}
          </span>
          {vel && <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] text-white">{vel}</span>}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5">
        <div className="flex min-w-0 items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
          <span className="truncate font-medium text-foreground">@{item.account_handle}</span>
          <span className="shrink-0">{formatRelativeDate(item.published_at, en)}</span>
        </div>
        {nicheLabel && (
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
  const [addNiche, setAddNiche] = useState<string>("");
  const [handleInput, setHandleInput] = useState("");
  const [addingAccount, setAddingAccount] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Отдельное состояние ленты для общих трендов и для личных отслеживаемых аккаунтов.
  const [feeds, setFeeds] = useState<Record<FeedScope, TrendFeedItem[]>>({ global: [], tracked: [] });
  const [feedLoading, setFeedLoading] = useState<Record<FeedScope, boolean>>({ global: true, tracked: false });
  const [nichesByScope, setNichesByScope] = useState<Record<FeedScope, TrendNiche[]>>({ global: [], tracked: [] });
  const [platformFilter, setPlatformFilter] = useState<Record<FeedScope, TrendsPlatformFilter>>({
    global: "all",
    tracked: "all",
  });
  const [sort, setSort] = useState<Record<FeedScope, TrendsSort>>({ global: "outlier", tracked: "outlier" });
  const [nicheFilter, setNicheFilter] = useState<Record<FeedScope, string>>({ global: "all", tracked: "all" });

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

  const loadFeed = useCallback(
    async (scope: FeedScope, pf: TrendsPlatformFilter, s: TrendsSort, niche: string) => {
      setFeedLoading((prev) => ({ ...prev, [scope]: true }));
      try {
        const headers = await authHeaders();
        const qs = new URLSearchParams({ scope, platform: pf, sort: s });
        if (niche && niche !== "all") qs.set("niche", niche);
        const resp = await fetch(`/api/trends/feed?${qs.toString()}`, { headers });
        if (!resp.ok) throw new Error("load_failed");
        const data = (await resp.json()) as { ok?: boolean; items?: TrendFeedItem[]; niches?: TrendNiche[] };
        setFeeds((prev) => ({ ...prev, [scope]: Array.isArray(data.items) ? data.items : [] }));
        if (Array.isArray(data.niches)) {
          const list = data.niches;
          setNichesByScope((prev) => ({ ...prev, [scope]: list }));
        }
      } catch {
        setFeeds((prev) => ({ ...prev, [scope]: [] }));
      } finally {
        setFeedLoading((prev) => ({ ...prev, [scope]: false }));
      }
    },
    [],
  );

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    if (tab !== "feed") return;
    void loadFeed("global", platformFilter.global, sort.global, nicheFilter.global);
  }, [tab, platformFilter.global, sort.global, nicheFilter.global, loadFeed]);

  useEffect(() => {
    if (tab !== "accounts") return;
    void loadAccounts();
  }, [tab, loadAccounts]);

  useEffect(() => {
    if (tab !== "accounts") return;
    void loadFeed("tracked", platformFilter.tracked, sort.tracked, nicheFilter.tracked);
  }, [tab, platformFilter.tracked, sort.tracked, nicheFilter.tracked, loadFeed]);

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
    Promise.all([loadAccounts(), loadFeed("tracked", platformFilter.tracked, sort.tracked, nicheFilter.tracked)]);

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
        body: JSON.stringify({ platform: addPlatform, handle: raw, ...(addNiche ? { niche: addNiche } : {}) }),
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

  const nichePills = (scope: FeedScope) => {
    const list = nichesByScope[scope];
    if (list.length === 0 && nicheFilter[scope] === "all") return null;
    const all = { id: "all", label: "Все ниши", label_en: "All niches" };
    return (
      <div
        data-testid={`trends-niche-filter-${scope}`}
        className="-mx-1 flex min-w-0 max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {[all, ...list].map((n) => {
          const active = nicheFilter[scope] === n.id;
          const count = "count" in n && typeof n.count === "number" ? n.count : null;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => setNicheFilter((prev) => ({ ...prev, [scope]: n.id }))}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                active ? "bg-foreground text-background" : "bg-[var(--pill)] text-foreground hover:bg-muted",
              )}
            >
              {en ? n.label_en : n.label}
              {count !== null ? ` ${count}` : ""}
            </button>
          );
        })}
      </div>
    );
  };

  const platformAndSort = (scope: FeedScope) => (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {(["all", "instagram", "tiktok"] as const).map((pf) => (
          <button
            key={pf}
            type="button"
            onClick={() => setPlatformFilter((prev) => ({ ...prev, [scope]: pf }))}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              platformFilter[scope] === pf
                ? "bg-foreground text-background"
                : "bg-[var(--pill)] text-foreground hover:bg-muted",
            )}
          >
            {pf === "all" ? (en ? "All" : "Все") : pf === "instagram" ? "Instagram" : "TikTok"}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {(
          [
            { id: "outlier", ru: "Outlier x", en: "Outlier x" },
            { id: "velocity", ru: "Скорость", en: "Velocity" },
            { id: "recent", ru: "Новизна", en: "Recent" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setSort((prev) => ({ ...prev, [scope]: opt.id }))}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              sort[scope] === opt.id
                ? "bg-foreground text-background"
                : "bg-[var(--pill)] text-foreground hover:bg-muted",
            )}
          >
            {en ? opt.en : opt.ru}
          </button>
        ))}
      </div>
    </div>
  );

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
    if (items.length === 0) {
      const filtered = nicheFilter[scope] !== "all" || platformFilter[scope] !== "all";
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
              ? en
                ? "Try another niche or platform - new breakout videos appear here as they are collected."
                : "Попробуй другую нишу или платформу - новые залётные ролики появятся здесь по мере сбора."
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
        </div>
      );
    }
    return (
      <div className={REEL_GRID}>
        {items.map((item) => (
          <ReelCard key={item.id} item={item} en={en} onOpenInOki={onOpenInOki} />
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
          {nichePills("global")}
          {platformAndSort("global")}
          {feedGrid("global")}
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
              <select
                value={addNiche}
                onChange={(e) => setAddNiche(e.target.value)}
                aria-label={en ? "Account niche" : "Ниша аккаунта"}
                className="min-w-0 shrink-0 rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-foreground/50 focus:outline-none sm:max-w-[200px]"
              >
                <option value="">{en ? "Niche (optional)" : "Ниша (необязательно)"}</option>
                {NICHE_OPTIONS.map((n) => (
                  <option key={n.id} value={n.id}>
                    {en ? n.label_en : n.label}
                  </option>
                ))}
              </select>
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
                        {outlier ? ` - max ${outlier}` : ""}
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
            {nichePills("tracked")}
            {platformAndSort("tracked")}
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
    </section>
  );
}
