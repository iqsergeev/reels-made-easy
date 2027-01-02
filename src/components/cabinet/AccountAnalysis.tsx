import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ExternalLink, KeyRound, Pencil, Plug, RefreshCw, ScanSearch } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ANALYSIS_REELS_FOR_MODEL,
  ANALYSIS_SECTIONS,
  BIO_MAX,
  BRAND_PROFILE_MAX,
  missingAnalysisSections,
  reelCountNote,
  accountInitials,
  audienceVisible,
  chartSeries,
  extractDashboardMetrics,
  fmtWatch,
  linkifyProfile,
  normalizeNick,
  parseBrandProfileSections,
  pickKeyInsight,
  topReelsByViews,
  type AnalysisReel,
  type AudienceEntry,
} from "@/lib/account-analysis";
import type { AccountAnalysisView, ConnectResult, StartResult } from "@/lib/account-analysis.server";
import { stripAnalysisLabels } from "@/lib/oki-analysis-display";
import { AnalysisPaywallCard } from "./AnalysisPaywall";
import { AccountPackaging } from "./AccountPackaging";
import {
  ANOMALY_EXPLANATION,
  PACKAGING_GOAL_MAX,
  buildAnalysisExport,
  describeAnomaly,
  packagingBaseline,
  packagingRunning,
  reelAnomalies,
} from "@/lib/account-packaging";
import { analysisSectionTitle, isAnalysisPassed, readAnalysisPassed, writeAnalysisPassed } from "@/lib/analysis-passed";

type SaveResult = { ok: true } | { ok: false; error: string };
type LoadOpts = { username?: string | null; connectedAccountId?: string | null };

export type AccountAnalysisProps = {
  load: (opts: LoadOpts) => Promise<AccountAnalysisView>;
  connect: (username: string) => Promise<ConnectResult>;
  start: (bio: string | null, accountId?: string | null, goal?: string | null) => Promise<StartResult>;
  /** Собрать или обновить упаковку по готовому разбору. */
  pack?: ((accountId: string, goal: string) => Promise<{ ok: true } | { ok: false; error: string }>) | undefined;
  /** «Отключить» профиль: тот же серверный механизм, что в «Соцсетях». */
  disconnect?: ((accountId: string) => Promise<{ ok: boolean }>) | undefined;
  save: (accountId: string, text: string) => Promise<SaveResult>;
  /** Экран подключения (ключ сервиса публикации в «Модулях»). */
  onOpenKeys: () => void;
  onSubscribe: () => void;
};

const NICK_KEY = "xr-analysis-nick";
const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("ru-RU") : "-");
const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" }) : "";

const BILLING_UNAVAILABLE = "Разбор временно недоступен из-за оплаты на нашей стороне.";
const ERROR_TEXT: Record<string, string> = {
  ai_402: BILLING_UNAVAILABLE,
  reels_not_connected: "Статистика аккаунта пока недоступна. Как только она появится, запусти разбор снова.",
  reels_pending: "Статистика аккаунта ещё загружается. Попробуй через пару часов.",
  reels_unavailable: "Не получилось забрать рилсы аккаунта. Попробуй позже.",
  no_reels: "В аккаунте пока нет рилсов со статистикой - разбирать нечего.",
  empty_answer: "Разбор получился пустым. Попробуй ещё раз.",
  stale: "Разбор прервался. Запусти его ещё раз.",
  timeout: "Разбор не успел завершиться - попробуй ещё раз.",
  parse_error: "Разбор получился пустым. Попробуй ещё раз.",
  error: "Разбор не удался. Попробуй ещё раз чуть позже.",
};
const errorText = (code: string | null) => (code && ERROR_TEXT[code]) || "Разбор не удался. Попробуй ещё раз чуть позже.";

const START_ERROR: Record<string, string> = {
  billing_unavailable: BILLING_UNAVAILABLE,
  busy: "Разбор уже идёт.",
  cooldown: "Разбор можно запускать раз в сутки.",
  no_account: "Сначала подключи аккаунт Instagram.",
  no_key: "Сначала добавь ключ в «Модулях».",
  subscription: "Разбор аккаунта доступен по подписке.",
  not_configured: "Настройка разбора не завершена.",
  not_ready: "Раздел ещё настраивается, загляни чуть позже.",
  load: "Не получилось запустить разбор. Попробуй ещё раз.",
  bad_nick: "Проверь ник: только латиница, цифры, точка и подчёркивание.",
  bad_origin: "Не получилось начать подключение. Обнови страницу.",
  limit: "Лимит аккаунтов на твоём ключе исчерпан. Освободи место или расширь его в «Модулях».",
  unavailable: "Не получилось начать подключение. Попробуй ещё раз.",
};

const CARD_CLS = "min-w-0 rounded-[20px] border border-border bg-card";
const LABEL_CLS = "text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground";

/** Текст профиля со ссылками: ссылки кликабельные, открываются в новой вкладке. */
export function ProfileText({ text, className, withTestId = true }: { text: string; className?: string; withTestId?: boolean }) {
  const parts = useMemo(() => linkifyProfile(stripAnalysisLabels(text)), [text]);
  return (
    <div
      className={cn("whitespace-pre-wrap break-words text-[14px] leading-relaxed text-foreground/90", className)}
      data-testid={withTestId ? "analysis-profile-text" : undefined}
    >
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

type Point = { label: string; v: number | null };
function MetricChart({ title, data, testId }: { title: string; data: Point[]; testId: string }) {
  const has = data.some((d) => typeof d.v === "number");
  return (
    <div className={cn(CARD_CLS, "p-4")} data-testid={testId}>
      <p className={LABEL_CLS}>{title}</p>
      {has ? (
        <div className="mt-3 h-40 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} minTickGap={16} />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
                width={44}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => (v >= 1000 ? Math.round(v / 1000) + "K" : String(v))}
              />
              <Tooltip
                contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                labelStyle={{ color: "var(--muted-foreground)" }}
                formatter={(v: unknown) => [fmt(typeof v === "number" ? v : null), title]}
              />
              <Area type="monotone" dataKey="v" stroke="var(--foreground)" fill="var(--foreground)" fillOpacity={0.08} strokeWidth={2} connectNulls />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-2 text-[14px] text-muted-foreground">Нет данных</p>
      )}
    </div>
  );
}

function Bars({ title, rows }: { title: string; rows: AudienceEntry[] }) {
  if (!rows.length) return null;
  return (
    <div className={cn(CARD_CLS, "p-5")}>
      <p className={LABEL_CLS}>{title}</p>
      <ul className="mt-3 space-y-2.5">
        {rows.map((r) => (
          <li key={r.label} className="min-w-0">
            <div className="flex justify-between gap-2 text-[13px]">
              <span className="min-w-0 truncate text-foreground">{r.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{r.share}%</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-foreground" style={{ width: Math.min(100, Math.max(0, r.share)) + "%" }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Прошло времени с запуска: «1:23» или «1:02:03». */
export function fmtElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? h + ":" + pad(m) + ":" + pad(sec) : m + ":" + pad(sec);
}

/** Сколько рилсов показываем сразу и добавляем по кнопке «Ещё 10». */
export const REELS_PAGE = 10;

function ReelList({ reels }: { reels: AnalysisReel[] }) {
  const [shown, setShown] = useState(REELS_PAGE);
  const visible = reels.slice(0, shown);
  const hasMore = visible.length < reels.length;
  return (
    <>
      <ul className={cn(CARD_CLS, "mt-3 divide-y divide-border")} data-testid="analysis-reels">
        {visible.map((r) => {
          const watch = fmtWatch(r.avgWatchMs);
          return (
            <li key={r.mediaId} className="min-w-0 p-4">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <p className={cn("min-w-0 flex-1 break-words text-[14px] leading-snug", !r.caption && "text-muted-foreground")}>
                  {r.caption ? r.caption.slice(0, 140) : "Без подписи"}
                </p>
                {r.permalink && (
                  <a
                    href={r.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1 text-[12px] font-medium text-foreground transition-opacity hover:opacity-85"
                    aria-label="Открыть рилс"
                  >
                    Открыть <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                {r.publishedAt ? new Date(r.publishedAt).toLocaleDateString("ru-RU") + " · " : ""}
                {fmt(r.views)} просмотров · охват {fmt(r.reach)} · сохранений {fmt(r.saved)}
                {watch ? " · смотрят в среднем " + watch : ""}
              </p>
            </li>
          );
        })}
      </ul>
      {reels.length > REELS_PAGE && (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-3" data-testid="analysis-reels-more-row">
          {hasMore && (
            <Button variant="outline" className="min-h-11 rounded-full" onClick={() => setShown((n) => n + REELS_PAGE)} data-testid="analysis-reels-more">
              Ещё 10
            </Button>
          )}
          <span className="text-[13px] tabular-nums text-muted-foreground" data-testid="analysis-reels-count" aria-live="polite">
            Показано {visible.length} из {reels.length}
          </span>
        </div>
      )}
    </>
  );
}

/** Параметры возврата с подключения: ?aa=1&connected=instagram&accountId=…&aa_nick=… */
function readReturn(): { accountId: string | null; nick: string | null } | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  if (q.get("aa") !== "1") return null;
  const acc = q.get("accountId");
  const res = { accountId: acc && /^[A-Za-z0-9_-]{1,64}$/.test(acc) ? acc : null, nick: normalizeNick(q.get("aa_nick")) };
  for (const k of ["aa", "aa_nick", "connected", "accountId", "username", "profileId", "error", "platform"]) q.delete(k);
  const rest = q.toString();
  window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : ""));
  return res;
}

/** Раздел «База знаний о тебе» / «Разбор аккаунта» - монохромный аналитический дашборд в стиле xReels. */
export function AccountAnalysis({ load, connect, start, save, pack, disconnect, onOpenKeys, onSubscribe }: AccountAnalysisProps) {
  /** Профиль, выбранный в переключателе. null - выбор сервера (как раньше). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [view, setView] = useState<AccountAnalysisView | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [nick, setNick] = useState("");
  const [bio, setBio] = useState("");
  const [goal, setGoal] = useState("");
  // Пока сервер не ответил, берём прошлый результат: иначе уже пройденный раздел сначала рисует «Разобрать аккаунт».
  const [knownPassed, setKnownPassed] = useState(readAnalysisPassed);
  const ret = useRef<ReturnType<typeof readReturn> | undefined>(undefined);

  const refresh = useCallback(() => {
    if (ret.current === undefined) ret.current = readReturn();
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(NICK_KEY) : null;
    const opts: LoadOpts = selectedRef.current
      ? { username: null, connectedAccountId: selectedRef.current }
      : { username: ret.current?.nick ?? stored ?? null, connectedAccountId: ret.current?.accountId ?? null };
    load(opts).then(setView).catch(() => setView({ ok: false, error: "load" }));
  }, [load]);
  useEffect(refresh, [refresh]);

  const data = view && view.ok ? view : null;
  const status = data?.analysis?.status ?? null;
  const inProgress = status === "queued" || status === "running";
  useEffect(() => {
    if (!inProgress) return;
    const id = window.setInterval(refresh, 2000);
    return () => window.clearInterval(id);
  }, [inProgress, refresh]);

  const packRunning = !inProgress && packagingRunning(data?.analysis?.stats.packaging);
  useEffect(() => {
    if (!packRunning) return;
    const id = window.setInterval(refresh, 5000);
    return () => window.clearInterval(id);
  }, [packRunning, refresh]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!inProgress) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [inProgress]);
  const startedMs = Date.parse(data?.analysis?.startedAt ?? "") || 0;

  const reelPoints = useMemo(() => chartSeries(data?.reels ?? []), [data?.reels]);
  const stats = data?.analysis?.stats ?? {};
  const growth = (stats.growth ?? []).map((g) => ({ label: g.date.slice(8, 10) + "." + g.date.slice(5, 7), v: g.followers }));
  const audience = audienceVisible(stats.followers ?? data?.account?.followers ?? null, stats.audience ?? null) ? stats.audience! : null;

  const brandProfile = data?.analysis?.brandProfile ?? "";
  const sections = useMemo(() => parseBrandProfileSections(brandProfile), [brandProfile]);
  const keyInsight = useMemo(() => pickKeyInsight(sections), [sections]);
  const kpis = useMemo(
    () => (data?.account ? extractDashboardMetrics(stats, data.reels, data.account.followers) : []),
    [data?.account, data?.reels, stats],
  );
  const topReels = useMemo(() => topReelsByViews(data?.reels ?? [], 4), [data?.reels]);
  const maxTopViews = topReels[0]?.views ?? 0;

  const doConnect = async () => {
    const n = normalizeNick(nick);
    if (!n) return setNote(START_ERROR["bad_nick"]!);
    setBusy(true);
    setNote(null);
    try {
      window.localStorage.setItem(NICK_KEY, n);
      const r = await connect(n);
      if (r.ok) {
        window.location.assign(r.url);
        return;
      }
      setNote(START_ERROR[r.error] ?? START_ERROR["unavailable"]!);
    } catch {
      setNote(START_ERROR["unavailable"]!);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    setNote(null);
    try {
      const accountId = data?.account?.id ?? selectedRef.current;
      const r = goal.trim()
        ? await start(bio.trim() ? bio.trim() : null, accountId, goal.trim())
        : await start(bio.trim() ? bio.trim() : null, accountId);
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

  const chooseAccount = (id: string) => {
    if (id === selectedRef.current || disconnecting) return;
    selectedRef.current = id;
    setSelectedId(id);
    setEditing(false);
    setNote(null);
    setBio("");
    setGoal("");
    setView(null);
    refresh();
  };

  const doDisconnect = async () => {
    const current = data?.account;
    if (!current || !disconnect) return;
    setConfirmOff(false);
    setDisconnecting(true);
    setNote(null);
    try {
      const r = await disconnect(current.id);
      if (!r.ok) {
        setNote("Не получилось отключить аккаунт. Попробуй ещё раз.");
        return;
      }
      // Переключаемся на оставшийся подключённый профиль (основной, если он остался).
      const rest = (data?.connectedAccounts ?? []).filter((a) => a.id !== current.id);
      const next = rest.find((a) => a.primary) ?? rest[0] ?? null;
      selectedRef.current = next?.id ?? null;
      setSelectedId(next?.id ?? null);
      if (!next) ret.current = null;
      setEditing(false);
      setView(null);
      refresh();
    } catch {
      setNote("Не получилось отключить аккаунт. Попробуй ещё раз.");
    } finally {
      setDisconnecting(false);
    }
  };

  const openEditor = () => {
    setDraft(brandProfile);
    setEditing(true);
    setNote(null);
  };

  const partialText = inProgress || status === "failed" ? (data?.analysis?.stats.run?.partial ?? "") : "";
  const hasAnalysis = Boolean(data?.analysis && data.analysis.status !== "connected");
  const passed = data ? isAnalysisPassed(data.analysis ?? null) : knownPassed;
  useEffect(() => {
    if (!data) return;
    const next = isAnalysisPassed(data.analysis ?? null);
    setKnownPassed(next);
    writeAnalysisPassed(next);
  }, [data]);
  const showBioField = data?.bio.source === "none" || data?.bio.source === "own";
  const followersCount = typeof stats.followers === "number" ? stats.followers : typeof data?.account?.followers === "number" ? data.account.followers : null;
  const reelsCount = data?.reels.length || (typeof stats.reels === "number" ? stats.reels : 0);
  const countNote = brandProfile && !inProgress
    ? reelCountNote(reelsCount, stats.analyzedReels ?? Math.min(stats.reels ?? reelsCount, ANALYSIS_REELS_FOR_MODEL))
    : null;
  const anomalies = useMemo(() => (data?.reels ?? []).flatMap(reelAnomalies), [data?.reels]);
  const missingSections = sections.length > 0 ? missingAnalysisSections(brandProfile) : [];
  const exportReport = () => {
    if (!data?.account) return;
    const text = buildAnalysisExport({
      username: data.account.username,
      analyzedAt: data.analysis?.analyzedAt ?? null,
      brandProfile: stripAnalysisLabels(brandProfile),
      countNote,
      anomalies,
      baseline: packagingBaseline(data.reels),
      packaging: stats.packaging?.report ?? null,
    });
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "xreels-razbor-" + (normalizeNick(data.account.username) ?? "account") + ".txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const buildPack = pack && data?.account
    ? async (next: string) => {
        const r = await pack(data.account!.id, next);
        refresh();
        return r;
      }
    : undefined;

  return (
    <div className="w-full min-w-0 max-w-[1040px] overflow-x-hidden" data-testid="account-analysis">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[32px]" data-testid="analysis-title">
            {analysisSectionTitle(passed)}
          </h1>
          <p className="mt-1 text-[14px] text-muted-foreground sm:text-[15px]">
            {passed
              ? (data?.analysis?.analyzedAt
                ? "Всё, что xReels знает о тебе и твоём аккаунте. Обновлено " + fmtDate(data.analysis.analyzedAt)
                : "Всё, что xReels знает о тебе и твоём аккаунте.")
              : "xReels разбирает твой Instagram - рилсы, просмотры, охваты, сохранения и аудиторию - и собирает бренд-профиль: что заходит, для кого и каким тоном. Текст можно править."}
          </p>
        </div>

        {data && data.access === "ok" && data.keyState === "ok" && data.account && (
          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
            {brandProfile && !editing && (
              <Button variant="outline" onClick={openEditor} className="min-h-10 flex-1 rounded-full sm:flex-none" data-testid="analysis-edit">
                <Pencil className="size-3.5" aria-hidden="true" />
                Дополнить базу знаний о тебе
              </Button>
            )}
            <Button
              onClick={run}
              disabled={busy || inProgress || Boolean(data.analysis?.nextAt) || !data.persistable}
              className="min-h-10 flex-1 rounded-full sm:flex-none"
              data-testid="analysis-run"
            >
              {inProgress ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : hasAnalysis ? <RefreshCw className="size-4" aria-hidden="true" /> : <ScanSearch className="size-4" aria-hidden="true" />}
              {hasAnalysis ? "Обновить разбор" : "Запустить разбор"}
            </Button>
          </div>
        )}
      </div>

      {!view && <p className="mt-6 text-[15px] text-muted-foreground">Загружаем…</p>}
      {view && !view.ok && (
        <div className={cn(CARD_CLS, "mt-6 p-5 text-[15px]")}>
          <p>Не получилось загрузить разбор.</p>
          <Button className="mt-3 rounded-full" variant="outline" onClick={refresh}>Попробовать снова</Button>
        </div>
      )}

      {data && data.access === "subscription" && <div className="mt-6"><AnalysisPaywallCard onSubscribe={onSubscribe} /></div>}
      {data && data.access === "not_configured" && (
        <div className={cn(CARD_CLS, "mt-6 p-5 text-[15px] text-muted-foreground")} data-testid="analysis-not-configured">
          Настройка разбора не завершена. Как только её закончат, раздел заработает.
        </div>
      )}

      {data && data.access === "ok" && data.keyState === "no_key" && (
        <div className={cn(CARD_CLS, "mt-6 p-5")} data-testid="analysis-no-key">
          <div className="flex items-center gap-2 text-[17px] font-semibold"><KeyRound className="size-5" aria-hidden="true" /> Добавь ключ в «Модули»</div>
          <p className="mt-2 text-[15px] text-muted-foreground">Разбор работает через твой собственный ключ сервиса публикации. Добавь его в «Модулях» - и возвращайся сюда подключить аккаунт.</p>
          <Button className="mt-4 rounded-full" onClick={onOpenKeys} data-testid="analysis-open-keys">Добавить ключ</Button>
        </div>
      )}
      {data && data.access === "ok" && data.keyState === "unavailable" && (
        <div className={cn(CARD_CLS, "mt-6 p-5 text-[15px]")}>
          <p>Сервис публикации сейчас не отвечает. Попробуй чуть позже.</p>
          <Button className="mt-3 rounded-full" variant="outline" onClick={refresh}>Попробовать снова</Button>
        </div>
      )}

      {data && data.access === "ok" && data.keyState === "ok" && !data.account && (
        <div className={cn(CARD_CLS, "mt-6 p-5")} data-testid="analysis-empty">
          <div className="flex items-center gap-2 text-[17px] font-semibold"><Plug className="size-5" aria-hidden="true" /> Подключи аккаунт</div>
          <p className="mt-2 text-[15px] text-muted-foreground">Введи ник своего Instagram и нажми «Подключить». Мы только читаем статистику - ничего не публикуем без тебя.</p>
          {data.mismatch && (
            <p className="mt-2 text-[14px]" role="status" data-testid="analysis-mismatch">
              Подключился @{data.mismatch.connected}, а ты вводил @{data.mismatch.wanted}. Проверь ник или войди в нужный аккаунт.
            </p>
          )}
          <div className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row">
            <input
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              placeholder="ник в Instagram, например alex.sergeev"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="min-h-11 w-full min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-[16px] outline-none focus:border-foreground"
              data-testid="analysis-nick"
              aria-label="Ник в Instagram"
            />
            <Button onClick={doConnect} disabled={busy || !nick.trim()} className="min-h-11 shrink-0 rounded-full px-6" data-testid="analysis-connect">Подключить</Button>
          </div>
          {note && <p className="mt-2 text-[14px] text-muted-foreground" role="status">{note}</p>}
        </div>
      )}

      {data && data.access === "ok" && data.keyState === "ok" && data.account && (
        <>
          {/* Переключатель подключённых профилей и «Отключить» */}
          {((data.connectedAccounts?.length ?? 0) > 1 || disconnect) && (
            <div className="mt-6 flex min-w-0 flex-wrap items-center justify-between gap-2" data-testid="analysis-accounts-bar">
              {(data.connectedAccounts?.length ?? 0) > 1 ? (
                <div className="flex min-w-0 max-w-full flex-wrap gap-1.5" role="tablist" aria-label="Подключённые профили Instagram" data-testid="analysis-account-switcher">
                  {(data.connectedAccounts ?? []).map((acc) => {
                    const active = acc.id === data.account!.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        disabled={disconnecting}
                        onClick={() => chooseAccount(acc.id)}
                        data-testid={`analysis-account-${acc.id}`}
                        className={cn(
                          "min-h-9 max-w-full truncate rounded-full border px-3.5 text-[13px] font-medium transition-colors",
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-[var(--pill)] text-foreground hover:bg-muted",
                        )}
                      >
                        @{acc.username || acc.id}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span />
              )}
              {disconnect && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-9 shrink-0 rounded-full px-3 text-[13px] text-muted-foreground"
                  disabled={disconnecting || busy}
                  onClick={() => setConfirmOff(true)}
                  data-testid="analysis-disconnect"
                >
                  {disconnecting && <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />}
                  Отключить
                </Button>
              )}
            </div>
          )}

          {/* Шапка профиля + Главный инсайт */}
          <div className={cn(CARD_CLS, (data.connectedAccounts?.length ?? 0) > 1 || disconnect ? "mt-3 p-5" : "mt-6 p-5")} data-testid="analysis-hero">
            <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex size-14 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-[18px] font-bold tracking-tight text-foreground">
                  {accountInitials(data.account.username)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[18px] font-bold tracking-tight text-foreground">
                    {data.account.username ? "@" + data.account.username : "Instagram"}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {[
                      followersCount !== null ? fmt(followersCount) + " подписчиков" : null,
                      reelsCount > 0 ? fmt(reelsCount) + (countNote ? " рилс со статистикой" : " рилс в разборе") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Подключённый аккаунт Instagram"}
                  </p>
                  <p className="mt-1 text-[13px] text-muted-foreground" data-testid="analysis-status">
                    {inProgress
                      ? (startedMs ? "Разбор идёт " + fmtElapsed(nowMs - startedMs) : "Разбор идёт") + ". Текст профиля появится ниже по мере готовности."
                      : status === "completed"
                        ? "Разбор от " + fmtDate(data.analysis?.analyzedAt ?? null) + (data.analysis?.nextAt ? ". Обновить можно после " + fmtDate(data.analysis.nextAt) : "")
                        : status === "failed"
                          ? errorText(data.analysis?.error ?? null)
                          : "Аккаунт подключён, разбора ещё не было."}
                  </p>
                </div>
              </div>

              {keyInsight && !partialText && !editing && (
                <div className="min-w-0 rounded-2xl border border-border bg-secondary/70 p-4 lg:max-w-[440px]" data-testid="analysis-key-insight">
                  <p className={LABEL_CLS}>Главный инсайт</p>
                  <ProfileText text={keyInsight} withTestId={false} className="mt-1.5 text-[13.5px] leading-snug text-foreground" />
                </div>
              )}
            </div>

            {!inProgress && !data.analysis?.nextAt && (
              <div className="mt-4 border-t border-border pt-3.5">
                {!showBioField && (
                  <p className="text-[13px] text-muted-foreground">Описание профиля возьмём из твоей базы знаний о тебе.</p>
                )}
                {showBioField && (
                  <>
                    <label htmlFor="analysis-bio" className="text-[13px] font-medium text-muted-foreground">
                      Вставь описание из шапки своего профиля (по желанию)
                    </label>
                    <textarea
                      id="analysis-bio"
                      value={bio}
                      placeholder={data.bio.source === "own" ? data.bio.text : "Например: пишу короткие ролики про отношения после 30"}
                      onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
                      rows={3}
                      maxLength={BIO_MAX}
                      className="mt-1.5 w-full min-w-0 resize-y rounded-2xl border border-border bg-background p-3 text-[15px] outline-none focus:border-foreground"
                      data-testid="analysis-bio"
                    />
                  </>
                )}
                {pack && (
                  <div className="mt-3">
                    <label htmlFor="analysis-goal" className="text-[13px] font-medium text-muted-foreground">
                      Цель этого аккаунта (по желанию)
                    </label>
                    <input
                      id="analysis-goal"
                      value={goal}
                      placeholder={stats.packaging?.goal || "Например: продвигать мой продукт и получать заявки в директ"}
                      onChange={(e) => setGoal(e.target.value.slice(0, PACKAGING_GOAL_MAX))}
                      maxLength={PACKAGING_GOAL_MAX}
                      className="mt-1.5 w-full min-w-0 rounded-2xl border border-border bg-background p-3 text-[15px] outline-none focus:border-foreground"
                      data-testid="analysis-goal"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {note && <p className="mt-3 text-[14px] text-muted-foreground" role="status">{note}</p>}

          {/* Плитки KPI - только реальные метрики */}
          {kpis.length > 0 && (
            <div className="mt-4 grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4" data-testid="analysis-kpis">
              {kpis.map((k) => (
                <div key={k.key} className={cn(CARD_CLS, "p-4")}>
                  <p className={LABEL_CLS}>{k.label}</p>
                  <p className="mt-2 text-[22px] font-bold tracking-tight tabular-nums text-foreground sm:text-[26px]">{fmt(k.value)}</p>
                </div>
              ))}
            </div>
          )}

          {countNote && (
            <p className="mt-3 text-[13px] text-muted-foreground" data-testid="analysis-count-note">{countNote}</p>
          )}

          {anomalies.length > 0 && brandProfile && !inProgress && (
            <details className={cn(CARD_CLS, "mt-4 p-4")} data-testid="analysis-anomalies">
              <summary className="cursor-pointer text-[14px] font-medium text-foreground">
                Проверка метрик: ненадёжных значений - {anomalies.length}
              </summary>
              <p className="mt-2 text-[13px] text-muted-foreground">{ANOMALY_EXPLANATION}</p>
              <ul className="mt-2 space-y-1 text-[13px] text-foreground/90">
                {anomalies.slice(0, 10).map((a) => (
                  <li key={a.mediaId + a.metric} className="break-words">
                    {describeAnomaly(a)}
                    {a.permalink && (
                      <>
                        {" "}
                        <a href={a.permalink} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">открыть ролик</a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {/* Бренд-профиль - структурированная сетка блоков */}
          <section className="mt-6">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h2 className="text-[19px] font-semibold tracking-tight">Бренд-профиль</h2>
              {brandProfile && !editing && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className="rounded-full" onClick={exportReport} data-testid="analysis-export">
                    <Download className="size-4" aria-hidden="true" />
                    Скачать отчёт
                  </Button>
                  <Button variant="outline" size="sm" className="rounded-full" onClick={openEditor}>
                    Изменить
                  </Button>
                </div>
              )}
            </div>

            {brandProfile && !partialText && !editing && sections.length > 0 && (
              <p className="mt-2 text-[13px] text-muted-foreground" data-testid="analysis-facts-legend">
                Гипотеза - предположение или совет, который стоит проверить. Остальные выводы основаны на статистике и подписях.
              </p>
            )}
            {brandProfile && !partialText && !editing && !inProgress && missingSections.length > 0 && missingSections.length <= 4 && (
              <p className="mt-2 text-[13px] text-muted-foreground" data-testid="analysis-missing-sections">
                В отчёте нет блоков: {missingSections.map((i) => i + ". " + ANALYSIS_SECTIONS[i - 1]).join("; ")}. Их можно дописать через «Изменить» или собрать при следующем разборе.
              </p>
            )}

            {partialText && !editing && (
              <div className={cn(CARD_CLS, "mt-3 p-5")} data-testid="analysis-partial">
                <p className="mb-2 text-[13px] text-muted-foreground">
                  {inProgress ? "Черновик - текст ещё пишется" : "Черновик - разбор прервался, это неполный текст"}
                </p>
                <ProfileText text={partialText} withTestId={false} />
              </div>
            )}

            {!brandProfile && !partialText && !editing && (
              <div className={cn(CARD_CLS, "mt-3 p-5")}>
                <p className="text-[14px] text-muted-foreground">
                  Профиль появится после разбора. Ссылки на рилсы будут прямо в тексте, рядом с выводами.
                </p>
              </div>
            )}

            {brandProfile && !partialText && !editing && (
              sections.length > 0 ? (
                <div className="mt-3 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2" data-testid="analysis-profile-text">
                  {sections.map((sec, idx) => {
                    const spanFull = sections.length % 2 === 1 && idx === sections.length - 1;
                    return (
                      <article
                        key={sec.index + "-" + idx}
                        className={cn(CARD_CLS, "p-5", spanFull && "md:col-span-2")}
                        data-testid="analysis-profile-card"
                      >
                        <p className={LABEL_CLS}>Блок {sec.index}</p>
                        <h3 className="mt-1 text-[17px] font-semibold tracking-tight text-foreground">{sec.title}</h3>
                        <ProfileText text={sec.body} withTestId={false} className="mt-2.5" />
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className={cn(CARD_CLS, "mt-3 p-5")}>
                  <ProfileText text={brandProfile} />
                </div>
              )
            )}

            {editing && (
              <div className="mt-3">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value.slice(0, BRAND_PROFILE_MAX))}
                  maxLength={BRAND_PROFILE_MAX}
                  rows={18}
                  className="w-full min-w-0 resize-y rounded-[20px] border border-border bg-card p-4 text-[15px] leading-relaxed outline-none focus:border-foreground"
                  data-testid="analysis-profile-input"
                  aria-label="Бренд-профиль"
                />
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] tabular-nums text-muted-foreground" data-testid="analysis-counter">
                    {draft.length.toLocaleString("ru-RU")}/{BRAND_PROFILE_MAX.toLocaleString("ru-RU")}
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" className="rounded-full" onClick={() => setEditing(false)} disabled={saving}>Отмена</Button>
                    <Button className="rounded-full" onClick={onSave} disabled={saving}>Сохранить</Button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {status === "completed" && brandProfile && (pack || stats.packaging) && data.account && (
            <AccountPackaging key={data.account.id} state={stats.packaging} onBuild={buildPack} />
          )}

          {/* Топ рилсов по просмотрам (мини-бары) */}
          {topReels.length >= 2 && maxTopViews > 0 && (
            <section className="mt-8" data-testid="analysis-top-reels">
              <div className={cn(CARD_CLS, "p-5")}>
                <p className={LABEL_CLS}>Контент и охваты</p>
                <h2 className="mt-1 text-[17px] font-semibold tracking-tight">Лучшие рилсы по просмотрам</h2>
                <ul className="mt-4 space-y-3">
                  {topReels.map((r) => {
                    const pct = Math.max(4, Math.round(((r.views ?? 0) / maxTopViews) * 100));
                    const title = r.caption ? r.caption.replace(/\s+/g, " ").trim().slice(0, 80) : "Рилс без подписи";
                    return (
                      <li key={r.mediaId} className="min-w-0">
                        <div className="flex items-center justify-between gap-3 text-[13.5px]">
                          <span className="min-w-0 truncate text-foreground">
                            {r.permalink ? (
                              <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                {title}
                              </a>
                            ) : (
                              title
                            )}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-foreground">{fmt(r.views)}</span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-foreground" style={{ width: pct + "%" }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          )}

          {audience && (
            <section className="mt-8" data-testid="analysis-audience">
              <h2 className="text-[19px] font-semibold tracking-tight">Аудитория</h2>
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
                <Bars title="Возраст" rows={audience.age} />
                <Bars title="Пол" rows={audience.gender} />
                <Bars title="Города" rows={audience.city} />
              </div>
            </section>
          )}

          <section className="mt-8">
            <h2 className="text-[19px] font-semibold tracking-tight">Статистика рилсов</h2>
            {data.reels.length ? (
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
                <MetricChart title="Просмотры" testId="analysis-chart-views" data={reelPoints.map((p) => ({ label: p.label, v: p.views }))} />
                <MetricChart title="Охват" testId="analysis-chart-reach" data={reelPoints.map((p) => ({ label: p.label, v: p.reach }))} />
                <MetricChart title="Сохранения" testId="analysis-chart-saved" data={reelPoints.map((p) => ({ label: p.label, v: p.saved }))} />
                {growth.length > 1 && <MetricChart title="Подписчики по дням" testId="analysis-chart-followers" data={growth} />}
              </div>
            ) : (
              <div className={cn(CARD_CLS, "mt-3 p-5")}>
                <p className="text-[14px] text-muted-foreground">Графики появятся после разбора: просмотры, охваты, сохранения и подписчики по датам.</p>
              </div>
            )}
          </section>

          {data.reels.length > 0 && (
            <section className="mt-8">
              <h2 className="text-[19px] font-semibold tracking-tight">Рилсы в разборе</h2>
              <ReelList reels={data.reels} />
            </section>
          )}
        </>
      )}
      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Отключить {data?.account?.username ? "@" + data.account.username : "аккаунт Instagram"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Аккаунт пропадёт из подключений и из выбора в медиаплане. Подключить его снова можно в «Профиле».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doDisconnect()} data-testid="analysis-disconnect-confirm">Отключить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
