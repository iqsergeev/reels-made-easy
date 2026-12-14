import { useState, type ReactNode } from "react";
import { Eye, Flame, Heart, TrendingUp } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

/**
 * «В тренде»: превью будущего раздела - фильтры и карточки рилсов с меткой «вирал».
 * Все ролики и цифры здесь - примеры (мок), это подписано на странице.
 * Раздел закрыт плашкой «Раздел в разработке. Скоро откроем» (StatsStub), поэтому превью неинтерактивное.
 */

type Niche = "all" | "business" | "humor" | "beauty" | "food" | "sport" | "education";
type Platform = "all" | "instagram" | "tiktok";
type Period = 7 | 30 | 90;
type ViewsMin = 0 | 100_000 | 500_000 | 1_000_000;

type TrendReel = {
  id: string;
  title: string;
  niche: Exclude<Niche, "all">;
  platform: Exclude<Platform, "all">;
  daysAgo: number;
  views: number;
  likes: number;
  viral: boolean;
  /** Оттенки серого для обложки-примера. */
  shade: [string, string];
};

/** Пример-данные: не настоящие ролики и не настоящие цифры. */
export const TREND_EXAMPLE_REELS: TrendReel[] = [
  {
    id: "t1",
    title: "Три ошибки, из-за которых рилс не досматривают",
    niche: "business",
    platform: "instagram",
    daysAgo: 2,
    views: 1_840_000,
    likes: 92_000,
    viral: true,
    shade: ["#3a3a3a", "#161616"],
  },
  {
    id: "t2",
    title: "Когда сказал «я на пять минут»",
    niche: "humor",
    platform: "tiktok",
    daysAgo: 1,
    views: 2_310_000,
    likes: 140_000,
    viral: true,
    shade: ["#4a4a4a", "#1d1d1d"],
  },
  {
    id: "t3",
    title: "Утренний уход за 3 минуты",
    niche: "beauty",
    platform: "instagram",
    daysAgo: 4,
    views: 760_000,
    likes: 38_000,
    viral: true,
    shade: ["#555555", "#222222"],
  },
  {
    id: "t4",
    title: "Завтрак, который готовится сам",
    niche: "food",
    platform: "tiktok",
    daysAgo: 3,
    views: 640_000,
    likes: 27_000,
    viral: false,
    shade: ["#444444", "#1a1a1a"],
  },
  {
    id: "t5",
    title: "Разминка перед рабочим днём",
    niche: "sport",
    platform: "instagram",
    daysAgo: 6,
    views: 410_000,
    likes: 19_000,
    viral: false,
    shade: ["#505050", "#202020"],
  },
  {
    id: "t6",
    title: "Как объяснить сложное за 30 секунд",
    niche: "education",
    platform: "tiktok",
    daysAgo: 5,
    views: 980_000,
    likes: 51_000,
    viral: true,
    shade: ["#3f3f3f", "#181818"],
  },
  {
    id: "t7",
    title: "Клиент сказал «дорого» - что ответить",
    niche: "business",
    platform: "tiktok",
    daysAgo: 12,
    views: 1_220_000,
    likes: 64_000,
    viral: true,
    shade: ["#484848", "#1c1c1c"],
  },
  {
    id: "t8",
    title: "Понедельник глазами офиса",
    niche: "humor",
    platform: "instagram",
    daysAgo: 9,
    views: 530_000,
    likes: 31_000,
    viral: false,
    shade: ["#525252", "#212121"],
  },
  {
    id: "t9",
    title: "Одна привычка, которая меняет кожу",
    niche: "beauty",
    platform: "tiktok",
    daysAgo: 18,
    views: 870_000,
    likes: 44_000,
    viral: true,
    shade: ["#3c3c3c", "#171717"],
  },
  {
    id: "t10",
    title: "Ужин за 15 минут без плиты",
    niche: "food",
    platform: "instagram",
    daysAgo: 22,
    views: 350_000,
    likes: 15_000,
    viral: false,
    shade: ["#4d4d4d", "#1f1f1f"],
  },
  {
    id: "t11",
    title: "Три упражнения дома без инвентаря",
    niche: "sport",
    platform: "tiktok",
    daysAgo: 27,
    views: 1_050_000,
    likes: 58_000,
    viral: true,
    shade: ["#424242", "#191919"],
  },
  {
    id: "t12",
    title: "Слова, которые выдают неуверенность",
    niche: "education",
    platform: "instagram",
    daysAgo: 40,
    views: 290_000,
    likes: 12_000,
    viral: false,
    shade: ["#565656", "#232323"],
  },
];

const NICHES: Niche[] = ["all", "business", "humor", "beauty", "food", "sport", "education"];
const PLATFORMS: Platform[] = ["all", "instagram", "tiktok"];
const PERIODS: Period[] = [7, 30, 90];
const VIEWS: ViewsMin[] = [0, 100_000, 500_000, 1_000_000];

export function filterTrendReels(
  reels: readonly TrendReel[],
  f: { niche: Niche; platform: Platform; period: Period; viewsMin: ViewsMin },
): TrendReel[] {
  return reels
    .filter(
      (r) =>
        (f.niche === "all" || r.niche === f.niche) &&
        (f.platform === "all" || r.platform === f.platform) &&
        r.daysAgo <= f.period &&
        r.views >= f.viewsMin,
    )
    .sort((a, b) => b.views - a.views);
}

function compact(n: number, lang: string): string {
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "ru-RU", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

function Chip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-border px-3 text-[13px] font-semibold transition-colors",
        active
          ? "bg-peach text-peach-foreground"
          : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="shrink-0 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground sm:w-[92px]">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

export function TrendsPreview() {
  const t = useT();
  const c = t.trendsPage;
  const lang = typeof document !== "undefined" ? document.documentElement.lang || "ru" : "ru";
  const [niche, setNiche] = useState<Niche>("all");
  const [platform, setPlatform] = useState<Platform>("all");
  const [period, setPeriod] = useState<Period>(30);
  const [viewsMin, setViewsMin] = useState<ViewsMin>(0);
  const reels = filterTrendReels(TREND_EXAMPLE_REELS, { niche, platform, period, viewsMin });

  return (
    <section
      aria-labelledby="trends-title"
      className="w-full min-w-0 max-w-[960px]"
      data-testid="trends-section"
    >
      <div className="flex flex-wrap items-center gap-2">
        <TrendingUp className="size-6 shrink-0" aria-hidden="true" />
        <h1 id="trends-title" className="min-w-0 text-[32px] leading-tight max-lg:text-[22px]">
          {c.title}
        </h1>
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{c.lead}</p>
      <p
        className="mt-3 inline-flex max-w-full rounded-xl border border-dashed border-border px-3 py-1.5 text-[13px] text-muted-foreground"
        data-testid="trends-example-note"
      >
        {c.exampleNote}
      </p>

      <div
        className="mt-5 flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:p-4"
        data-testid="trends-filters"
      >
        <FilterRow label={c.niche}>
          {NICHES.map((n) => (
            <Chip key={n} active={n === niche} onClick={() => setNiche(n)}>
              {c.niches[n]}
            </Chip>
          ))}
        </FilterRow>
        <FilterRow label={c.platform}>
          {PLATFORMS.map((p) => (
            <Chip key={p} active={p === platform} onClick={() => setPlatform(p)}>
              {c.platforms[p]}
            </Chip>
          ))}
        </FilterRow>
        <FilterRow label={c.period}>
          {PERIODS.map((p) => (
            <Chip key={p} active={p === period} onClick={() => setPeriod(p)}>
              {c.periodDays(p)}
            </Chip>
          ))}
        </FilterRow>
        <FilterRow label={c.views}>
          {VIEWS.map((v) => (
            <Chip key={v} active={v === viewsMin} onClick={() => setViewsMin(v)}>
              {v === 0 ? c.viewsAny : c.viewsFrom(compact(v, lang))}
            </Chip>
          ))}
        </FilterRow>
      </div>

      {reels.length === 0 ? (
        <p
          className="mt-5 rounded-2xl border border-border bg-card p-4 text-[15px] text-muted-foreground"
          data-testid="trends-empty"
        >
          {c.empty}
        </p>
      ) : (
        <ul
          className="mt-5 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
          data-testid="trends-grid"
        >
          {reels.map((r) => (
            <li
              key={r.id}
              className="relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card"
              data-testid="trends-card"
              data-viral={r.viral ? "true" : undefined}
            >
              <div
                className="relative aspect-[9/16] w-full"
                style={{ background: `linear-gradient(160deg, ${r.shade[0]}, ${r.shade[1]})` }}
              >
                {r.viral && (
                  <span
                    className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-black"
                    data-testid="trends-viral-badge"
                  >
                    <Flame className="size-3" aria-hidden="true" />
                    {c.viral}
                  </span>
                )}
                <span className="absolute inset-x-2 bottom-2 line-clamp-3 text-[13px] font-semibold leading-snug text-white">
                  {r.title}
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-1 p-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="size-3.5" aria-hidden="true" />
                    {compact(r.views, lang)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="size-3.5" aria-hidden="true" />
                    {compact(r.likes, lang)}
                  </span>
                </div>
                <p className="truncate text-[12px] text-muted-foreground">
                  {c.niches[r.niche]} · {c.platforms[r.platform]} · {c.daysAgo(r.daysAgo)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
