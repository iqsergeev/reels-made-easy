import { Eye, KeyRound, MessageCircle } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Затемнённое превью «Статистики» под плашкой «Раздел в разработке. Скоро откроем».
 * Пока у аккаунта нет своих цифр (нет вышедших роликов или статистика не загрузилась),
 * под плашкой показывается пример раздела с подписанными пример-цифрами, чтобы было что прокрутить и посмотреть.
 */

const METRICS = [
  { key: "views", icon: Eye, total: "12 480", instagram: "7 310", tiktok: "5 170" },
  { key: "codeWords", icon: KeyRound, total: "36", instagram: "21", tiktok: "15" },
  { key: "comments", icon: MessageCircle, total: "84", instagram: "49", tiktok: "35" },
] as const;

const FUNNEL = [
  { key: "total", views: "12 480", watched: "3 120", words: "36", comments: "84" },
  { key: "instagram", views: "7 310", watched: "1 840", words: "21", comments: "49" },
  { key: "tiktok", views: "5 170", watched: "1 280", words: "15", comments: "35" },
] as const;

const REELS = [
  {
    title: "Три ошибки, из-за которых рилс не досматривают",
    platform: "Instagram",
    views: "3 420",
    comments: "27",
  },
  { title: "Когда сказал «я на пять минут»", platform: "TikTok", views: "2 980", comments: "19" },
  {
    title: "Как объяснить сложное за 30 секунд",
    platform: "TikTok",
    views: "2 150",
    comments: "14",
  },
  {
    title: "Клиент сказал «дорого» - что ответить",
    platform: "Instagram",
    views: "1 640",
    comments: "11",
  },
  { title: "Утренний уход за 3 минуты", platform: "Instagram", views: "1 210", comments: "8" },
  { title: "Разминка перед рабочим днём", platform: "TikTok", views: "1 080", comments: "5" },
];

function Bar({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="min-w-0 text-muted-foreground">{label}</span>
        <b className="shrink-0">{value}</b>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-foreground/70"
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function StatsPreview() {
  const t = useT();
  const s = t.stats;
  return (
    <div className="w-full min-w-0 max-w-[960px]" data-testid="stats-preview-example">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight">{s.title}</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">{s.lead}</p>
        </div>
        <div className="flex w-full min-w-0 max-w-full flex-wrap gap-1 rounded-full border border-border bg-card p-1 sm:w-auto">
          {[7, 30, 90].map((p) => (
            <span
              key={p}
              className={
                "min-h-9 min-w-0 flex-1 rounded-full px-2.5 text-center text-[13px] font-semibold leading-9 sm:flex-none sm:px-3.5 " +
                (p === 7 ? "bg-primary text-primary-foreground" : "text-muted-foreground")
              }
            >
              {s.period(p)}
            </span>
          ))}
        </div>
      </div>
      <p
        className="mt-4 inline-flex max-w-full rounded-xl border border-dashed border-border px-3 py-1.5 text-[13px] text-muted-foreground"
        data-testid="stats-example-note"
      >
        {s.exampleNote}
      </p>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        {METRICS.map((m) => (
          <div key={m.key} className="min-w-0 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center gap-2 text-[14px] text-muted-foreground">
              <m.icon className="size-4 shrink-0" aria-hidden="true" />
              {s[m.key]}
            </div>
            <p className="mt-2 text-[28px] font-semibold leading-tight">{m.total}</p>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-muted-foreground">
              <span>
                {s.instagram} <b className="text-foreground">{m.instagram}</b>
              </span>
              <span>
                {s.tiktok} <b className="text-foreground">{m.tiktok}</b>
              </span>
            </div>
          </div>
        ))}
      </div>

      <section className="mt-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="text-[15px] font-semibold">{s.posts}</h2>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[14px]">
          <span>
            {s.total}: <b>9</b>
          </span>
          <span className="text-muted-foreground">
            {s.instagram}: <b className="text-foreground">5</b>
          </span>
          <span className="text-muted-foreground">
            {s.tiktok}: <b className="text-foreground">4</b>
          </span>
        </div>
      </section>

      <section className="mt-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="text-[15px] font-semibold">{s.funnelTitle}</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-3">
          {FUNNEL.map((f) => (
            <div key={f.key} className="min-w-0">
              <p className="text-[14px] font-semibold">{f.key === "total" ? s.total : s[f.key]}</p>
              <Bar label={s.views} value={f.views} share={1} />
              <Bar label={s.funnelWatched} value={f.watched} share={0.25} />
              <Bar label={s.codeWords} value={f.words} share={0.06} />
              <Bar label={s.comments} value={f.comments} share={0.1} />
            </div>
          ))}
        </div>
      </section>

      <section
        className="mt-3 rounded-2xl border border-border bg-card p-4"
        data-testid="stats-example-reels"
      >
        <h2 className="text-[15px] font-semibold">{s.exampleReelsTitle}</h2>
        <ul className="mt-2 divide-y divide-border">
          {REELS.map((r) => (
            <li
              key={r.title}
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-[14px]"
            >
              <span className="min-w-0 flex-1 basis-[220px] truncate font-medium">{r.title}</span>
              <span className="shrink-0 text-[13px] text-muted-foreground">{r.platform}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground">
                <Eye className="size-3.5" aria-hidden="true" />
                <b className="text-foreground">{r.views}</b>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground">
                <MessageCircle className="size-3.5" aria-hidden="true" />
                <b className="text-foreground">{r.comments}</b>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
