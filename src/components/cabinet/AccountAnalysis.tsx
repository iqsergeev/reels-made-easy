import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Lock, Plug, RefreshCw, ScanSearch } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BRAND_PROFILE_MAX,
  chartSeries,
  linkifyProfile,
  type AnalysisReel,
  type ChartPoint,
} from "@/lib/account-analysis";
import type { AccountAnalysisView, StartResult } from "@/lib/account-analysis.server";

type SaveResult = { ok: true } | { ok: false; error: string };

export type AccountAnalysisProps = {
  load: () => Promise<AccountAnalysisView>;
  start: () => Promise<StartResult>;
  save: (accountId: string, text: string) => Promise<SaveResult>;
  onConnect: () => void;
  onSubscribe: () => void;
};

const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("ru-RU") : "-");
const fmtDate = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
};

const ERROR_TEXT: Record<string, string> = {
  reels_no_key: "Аккаунт не подключён к публикации. Подключи его заново и запусти разбор.",
  reels_not_connected: "Статистика аккаунта пока недоступна. Как только она появится, запусти разбор снова.",
  reels_pending: "Статистика аккаунта ещё загружается. Попробуй через пару часов.",
  reels_unavailable: "Не получилось забрать рилсы аккаунта. Попробуй позже.",
  no_reels: "В аккаунте пока нет рилсов со статистикой - разбирать нечего.",
  empty_answer: "Разбор получился пустым. Попробуй ещё раз.",
  stale: "Разбор прервался. Запусти его ещё раз.",
};
const errorText = (code: string | null) => (code && ERROR_TEXT[code]) || "Разбор не удался. Попробуй ещё раз чуть позже.";

const START_ERROR: Record<string, string> = {
  busy: "Разбор уже идёт.",
  cooldown: "Разбор можно запускать раз в сутки.",
  no_account: "Сначала подключи аккаунт Instagram.",
  subscription: "Разбор аккаунта доступен по подписке.",
  not_configured: "Настройка разбора не завершена.",
  not_ready: "Раздел ещё настраивается, загляни чуть позже.",
  load: "Не получилось запустить разбор. Попробуй ещё раз.",
};

/** Текст профиля со ссылками: ссылки кликабельные, открываются в новой вкладке. */
export function ProfileText({ text }: { text: string }) {
  const parts = useMemo(() => linkifyProfile(text), [text]);
  return (
    <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed" data-testid="analysis-profile-text">
      {parts.map((p, i) =>
        p.type === "link" ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2 hover:text-muted-foreground">
            {p.value}
          </a>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </div>
  );
}

function MetricChart({ title, data, field }: { title: string; data: ChartPoint[]; field: "views" | "reach" | "saved" }) {
  const has = data.some((d) => typeof d[field] === "number");
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3" data-testid={"analysis-chart-" + field}>
      <p className="text-[13px] font-semibold text-muted-foreground">{title}</p>
      {has ? (
        <div className="mt-2 h-40 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} minTickGap={16} />
              <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={44}
                tickFormatter={(v: number) => (v >= 1000 ? Math.round(v / 1000) + "K" : String(v))} />
              <Tooltip
                contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                labelStyle={{ color: "var(--muted-foreground)" }}
                formatter={(v: unknown) => [fmt(typeof v === "number" ? v : null), title]}
              />
              <Area type="monotone" dataKey={field} stroke="var(--foreground)" fill="var(--foreground)" fillOpacity={0.08} strokeWidth={2} connectNulls />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-2 text-[14px] text-muted-foreground">Нет данных</p>
      )}
    </div>
  );
}

function ReelList({ reels }: { reels: AnalysisReel[] }) {
  return (
    <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card" data-testid="analysis-reels">
      {reels.map((r) => (
        <li key={r.mediaId} className="min-w-0 p-3">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <p className="min-w-0 flex-1 break-words text-[14px] leading-snug">{r.caption ? r.caption.slice(0, 140) : "Без подписи"}</p>
            {r.permalink && (
              <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold underline underline-offset-2" aria-label="Открыть рилс">
                Открыть <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {r.publishedAt ? new Date(r.publishedAt).toLocaleDateString("ru-RU") + " · " : ""}
            {fmt(r.views)} просмотров · охват {fmt(r.reach)} · сохранений {fmt(r.saved)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Раздел «Разбор аккаунта» (1.457). */
export function AccountAnalysis({ load, start, save, onConnect, onSubscribe }: AccountAnalysisProps) {
  const [view, setView] = useState<AccountAnalysisView | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(() => {
    load().then(setView).catch(() => setView({ ok: false, error: "load" }));
  }, [load]);
  useEffect(refresh, [refresh]);

  const data = view && view.ok ? view : null;
  const status = data?.analysis?.status ?? null;
  const inProgress = status === "queued" || status === "running";
  useEffect(() => {
    if (!inProgress) return;
    const id = window.setInterval(refresh, 5000);
    return () => window.clearInterval(id);
  }, [inProgress, refresh]);

  const series = useMemo(() => chartSeries(data?.reels ?? []), [data?.reels]);

  const run = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await start();
      if (!r.ok) setNote(START_ERROR[r.error] ?? START_ERROR["load"]!);
      refresh();
    } catch {
      setNote(START_ERROR["load"]!);
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    if (!data?.account) return;
    setSaving(true);
    setNote(null);
    try {
      const r = await save(data.account.id, draft);
      if (r.ok) {
        setEditing(false);
        setNote("Сохранено.");
        refresh();
      } else setNote(r.error === "too_long" ? "Слишком длинный текст: максимум " + BRAND_PROFILE_MAX.toLocaleString("ru-RU") + " символов." : "Не получилось сохранить. Попробуй ещё раз.");
    } catch {
      setNote("Не получилось сохранить. Попробуй ещё раз.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full min-w-0 max-w-[960px]" data-testid="account-analysis">
      <h1 className="text-[32px] leading-tight">Разбор аккаунта</h1>
      <p className="mt-1 text-[15px] text-muted-foreground">
        xReels один раз разбирает твой Instagram - рилсы, просмотры, охваты и сохранения - и собирает бренд-профиль: что заходит, для кого и каким тоном. Текст можно править.
      </p>

      {!view && <p className="mt-6 text-[15px] text-muted-foreground">Загружаем…</p>}
      {view && !view.ok && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-4 text-[15px]">
          <p>Не получилось загрузить разбор.</p>
          <Button className="mt-3" variant="outline" onClick={refresh}>Попробовать снова</Button>
        </div>
      )}

      {data && data.access !== "ok" && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5" data-testid="analysis-locked">
          <div className="flex items-center gap-2 text-[17px] font-semibold"><Lock className="size-5" aria-hidden="true" /> Доступно по подписке</div>
          <p className="mt-2 text-[15px] text-muted-foreground">
            {data.access === "subscription"
              ? "Разбор аккаунта входит в подписку. Оформи её - и xReels разберёт твой аккаунт и соберёт бренд-профиль."
              : "Настройка разбора не завершена. Как только её закончат, раздел заработает."}
          </p>
          {data.access === "subscription" && <Button className="mt-4" onClick={onSubscribe}>Оформить подписку</Button>}
        </div>
      )}

      {data && data.access === "ok" && !data.account && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5" data-testid="analysis-empty">
          <div className="flex items-center gap-2 text-[17px] font-semibold"><Plug className="size-5" aria-hidden="true" /> Подключи аккаунт</div>
          <p className="mt-2 text-[15px] text-muted-foreground">Чтобы сделать разбор, подключи свой аккаунт Instagram. Мы только читаем статистику - ничего не публикуем без тебя.</p>
          <Button className="mt-4" onClick={onConnect}>Подключи аккаунт</Button>
        </div>
      )}

      {data && data.access === "ok" && data.account && (
        <>
          <div className="mt-6 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="min-w-0">
              <p className="break-words text-[15px] font-semibold">Instagram {data.account.username ? "@" + data.account.username : ""}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground" data-testid="analysis-status">
                {inProgress
                  ? "Разбираем аккаунт - это займёт пару минут."
                  : status === "completed"
                    ? "Разбор от " + fmtDate(data.analysis?.analyzedAt ?? null) + (data.analysis?.nextAt ? ". Обновить можно после " + fmtDate(data.analysis.nextAt) : "")
                    : status === "failed"
                      ? errorText(data.analysis?.error ?? null)
                      : "Разбора ещё не было."}
              </p>
            </div>
            <Button onClick={run} disabled={busy || inProgress || Boolean(data.analysis?.nextAt) || !data.persistable} className="shrink-0" data-testid="analysis-run">
              {inProgress ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : data.analysis ? <RefreshCw className="size-4" aria-hidden="true" /> : <ScanSearch className="size-4" aria-hidden="true" />}
              {data.analysis ? "Обновить разбор" : "Запустить разбор"}
            </Button>
          </div>
          {note && <p className="mt-2 text-[14px] text-muted-foreground" role="status">{note}</p>}

          <section className="mt-6">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h2 className="text-[20px] font-semibold">Бренд-профиль</h2>
              {data.analysis?.brandProfile && !editing && (
                <Button variant="outline" size="sm" onClick={() => { setDraft(data.analysis?.brandProfile ?? ""); setEditing(true); setNote(null); }}>Изменить</Button>
              )}
            </div>
            {!data.analysis?.brandProfile && !editing && (
              <p className="mt-2 text-[15px] text-muted-foreground">Профиль появится после разбора. Ссылки на рилсы будут прямо в тексте, рядом с выводами.</p>
            )}
            {data.analysis?.brandProfile && !editing && (
              <div className="mt-3 rounded-2xl border border-border bg-card p-4"><ProfileText text={data.analysis.brandProfile} /></div>
            )}
            {editing && (
              <div className="mt-3">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value.slice(0, BRAND_PROFILE_MAX))}
                  maxLength={BRAND_PROFILE_MAX}
                  rows={18}
                  className="w-full min-w-0 resize-y rounded-2xl border border-border bg-card p-4 text-[16px] leading-relaxed outline-none focus:border-foreground"
                  data-testid="analysis-profile-input"
                  aria-label="Бренд-профиль"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className={cn("text-[13px] tabular-nums", draft.length >= BRAND_PROFILE_MAX ? "text-foreground" : "text-muted-foreground")} data-testid="analysis-counter">
                    {draft.length.toLocaleString("ru-RU")}/{BRAND_PROFILE_MAX.toLocaleString("ru-RU")}
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>Отмена</Button>
                    <Button onClick={onSave} disabled={saving}>Сохранить</Button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="mt-8">
            <h2 className="text-[20px] font-semibold">Статистика рилсов</h2>
            {data.reels.length ? (
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-3">
                <MetricChart title="Просмотры" data={series} field="views" />
                <MetricChart title="Охват" data={series} field="reach" />
                <MetricChart title="Сохранения" data={series} field="saved" />
              </div>
            ) : (
              <p className="mt-2 text-[15px] text-muted-foreground">Графики появятся после разбора: здесь будут просмотры, охваты и сохранения по датам.</p>
            )}
          </section>

          {data.reels.length > 0 && (
            <section className="mt-8">
              <h2 className="text-[20px] font-semibold">Рилсы в разборе</h2>
              <ReelList reels={data.reels} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
