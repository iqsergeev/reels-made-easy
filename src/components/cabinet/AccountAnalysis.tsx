import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, KeyRound, Plug, RefreshCw, ScanSearch } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BIO_MAX,
  BRAND_PROFILE_MAX,
  audienceVisible,
  chartSeries,
  fmtWatch,
  linkifyProfile,
  normalizeNick,
  type AnalysisReel,
  type AudienceEntry,
} from "@/lib/account-analysis";
import type { AccountAnalysisView, ConnectResult, StartResult } from "@/lib/account-analysis.server";
import { AnalysisPaywallCard } from "./AnalysisPaywall";

type SaveResult = { ok: true } | { ok: false; error: string };
type LoadOpts = { username?: string | null; connectedAccountId?: string | null };

export type AccountAnalysisProps = {
  load: (opts: LoadOpts) => Promise<AccountAnalysisView>;
  connect: (username: string) => Promise<ConnectResult>;
  start: (bio: string | null) => Promise<StartResult>;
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

type Point = { label: string; v: number | null };
function MetricChart({ title, data, testId }: { title: string; data: Point[]; testId: string }) {
  const has = data.some((d) => typeof d.v === "number");
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3" data-testid={testId}>
      <p className="text-[13px] font-semibold text-muted-foreground">{title}</p>
      {has ? (
        <div className="mt-2 h-40 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} minTickGap={16} />
              <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={44} domain={["auto", "auto"]}
                tickFormatter={(v: number) => (v >= 1000 ? Math.round(v / 1000) + "K" : String(v))} />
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
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3">
      <p className="text-[13px] font-semibold text-muted-foreground">{title}</p>
      <ul className="mt-2 space-y-1.5">
        {rows.map((r) => (
          <li key={r.label} className="min-w-0">
            <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 truncate">{r.label}</span><span className="tabular-nums text-muted-foreground">{r.share}%</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-foreground" style={{ width: Math.min(100, r.share) + "%" }} /></div>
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
      <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card" data-testid="analysis-reels">
        {visible.map((r) => {
          const watch = fmtWatch(r.avgWatchMs);
          return (
            <li key={r.mediaId} className="min-w-0 p-3">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <p className={cn("min-w-0 flex-1 break-words text-[14px] leading-snug", !r.caption && "text-muted-foreground")}>{r.caption ? r.caption.slice(0, 140) : "Без подписи"}</p>
                {r.permalink && (
                  <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold underline underline-offset-2" aria-label="Открыть рилс">
                    Открыть <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
              <p className="mt-1 text-[12px] text-muted-foreground">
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
            <Button variant="outline" className="min-h-11" onClick={() => setShown((n) => n + REELS_PAGE)} data-testid="analysis-reels-more">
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

/** Раздел «Разбор аккаунта» (1.457; с 1.458 - на месте прежнего раздела памяти). */
export function AccountAnalysis({ load, connect, start, save, onOpenKeys, onSubscribe }: AccountAnalysisProps) {
  const [view, setView] = useState<AccountAnalysisView | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [nick, setNick] = useState("");
  const [bio, setBio] = useState("");
  const ret = useRef<ReturnType<typeof readReturn> | undefined>(undefined);

  const refresh = useCallback(() => {
    if (ret.current === undefined) ret.current = readReturn();
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(NICK_KEY) : null;
    const opts: LoadOpts = { username: ret.current?.nick ?? stored ?? null, connectedAccountId: ret.current?.accountId ?? null };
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
      const r = await start(bio.trim() ? bio.trim() : null);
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

  const partialText = inProgress || status === "failed" ? (data?.analysis?.stats.run?.partial ?? "") : "";
  const hasAnalysis = Boolean(data?.analysis && data.analysis.status !== "connected");
  const showBioField = data?.bio.source === "none" || data?.bio.source === "own";

  return (
    <div className="w-full min-w-0 max-w-[960px]" data-testid="account-analysis">
      <h1 className="text-[32px] leading-tight">Разбор аккаунта</h1>
      <p className="mt-1 text-[15px] text-muted-foreground">
        xReels разбирает твой Instagram - рилсы, просмотры, охваты, сохранения и аудиторию - и собирает бренд-профиль: что заходит, для кого и каким тоном. Текст можно править.
      </p>

      {!view && <p className="mt-6 text-[15px] text-muted-foreground">Загружаем…</p>}
      {view && !view.ok && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-4 text-[15px]">
          <p>Не получилось загрузить разбор.</p>
          <Button className="mt-3" variant="outline" onClick={refresh}>Попробовать снова</Button>
        </div>
      )}

      {data && data.access === "subscription" && <div className="mt-6"><AnalysisPaywallCard onSubscribe={onSubscribe} /></div>}
      {data && data.access === "not_configured" && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5 text-[15px] text-muted-foreground" data-testid="analysis-not-configured">
          Настройка разбора не завершена. Как только её закончат, раздел заработает.
        </div>
      )}

      {data && data.access === "ok" && data.keyState === "no_key" && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5" data-testid="analysis-no-key">
          <div className="flex items-center gap-2 text-[17px] font-semibold"><KeyRound className="size-5" aria-hidden="true" /> Добавь ключ в «Модули»</div>
          <p className="mt-2 text-[15px] text-muted-foreground">Разбор работает через твой собственный ключ сервиса публикации. Добавь его в «Модулях» - и возвращайся сюда подключить аккаунт.</p>
          <Button className="mt-4" onClick={onOpenKeys} data-testid="analysis-open-keys">Добавить ключ</Button>
        </div>
      )}
      {data && data.access === "ok" && data.keyState === "unavailable" && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-4 text-[15px]">
          <p>Сервис публикации сейчас не отвечает. Попробуй чуть позже.</p>
          <Button className="mt-3" variant="outline" onClick={refresh}>Попробовать снова</Button>
        </div>
      )}

      {data && data.access === "ok" && data.keyState === "ok" && !data.account && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5" data-testid="analysis-empty">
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
              className="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-[16px] outline-none focus:border-foreground"
              data-testid="analysis-nick"
              aria-label="Ник в Instagram"
            />
            <Button onClick={doConnect} disabled={busy || !nick.trim()} className="min-h-11 shrink-0" data-testid="analysis-connect">Подключить</Button>
          </div>
          {note && <p className="mt-2 text-[14px] text-muted-foreground" role="status">{note}</p>}
        </div>
      )}

      {data && data.access === "ok" && data.keyState === "ok" && data.account && (
        <>
          <div className="mt-6 rounded-2xl border border-border bg-card p-4">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words text-[15px] font-semibold">Instagram {data.account.username ? "@" + data.account.username : ""}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground" data-testid="analysis-status">
                  {inProgress
                    ? (startedMs ? "Разбор идёт " + fmtElapsed(nowMs - startedMs) : "Разбор идёт") + ". Текст профиля появится ниже по мере готовности."
                    : status === "completed"
                      ? "Разбор от " + fmtDate(data.analysis?.analyzedAt ?? null) + (data.analysis?.nextAt ? ". Обновить можно после " + fmtDate(data.analysis.nextAt) : "")
                      : status === "failed"
                        ? errorText(data.analysis?.error ?? null)
                        : "Аккаунт подключён, разбора ещё не было."}
                </p>
                {data.analysis?.model && (
                  <p className="mt-0.5 text-[12px] text-muted-foreground" data-testid="analysis-model-note">
                    Только для владельца: модель {data.analysis.model}{data.analysis.stats.modelFallback ? " (запасная)" : ""}
                  </p>
                )}
              </div>
              <Button onClick={run} disabled={busy || inProgress || Boolean(data.analysis?.nextAt) || !data.persistable} className="shrink-0" data-testid="analysis-run">
                {inProgress ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : hasAnalysis ? <RefreshCw className="size-4" aria-hidden="true" /> : <ScanSearch className="size-4" aria-hidden="true" />}
                {hasAnalysis ? "Обновить разбор" : "Запустить разбор"}
              </Button>
            </div>
            {!inProgress && !data.analysis?.nextAt && (
              <div className="mt-4">
                {data.bio.source === "memory" || data.bio.source === "onboarding" ? (
                  <p className="text-[13px] text-muted-foreground" data-testid="analysis-bio-auto">Описание профиля возьмём из того, что ты уже рассказал о себе.</p>
                ) : null}
                {showBioField && (
                  <>
                    <label htmlFor="analysis-bio" className="text-[13px] font-semibold text-muted-foreground">Вставь описание из шапки своего профиля (по желанию)</label>
                    <textarea
                      id="analysis-bio"
                      value={bio}
                      placeholder={data.bio.source === "own" ? data.bio.text : "Например: пишу короткие ролики про отношения после 30"}
                      onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
                      rows={3}
                      maxLength={BIO_MAX}
                      className="mt-1 w-full min-w-0 resize-y rounded-xl border border-border bg-background p-3 text-[16px] outline-none focus:border-foreground"
                      data-testid="analysis-bio"
                    />
                  </>
                )}
              </div>
            )}
          </div>
          {note && <p className="mt-2 text-[14px] text-muted-foreground" role="status">{note}</p>}

          <section className="mt-6">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h2 className="text-[20px] font-semibold">Бренд-профиль</h2>
              {data.analysis?.brandProfile && !editing && (
                <Button variant="outline" size="sm" onClick={() => { setDraft(data.analysis?.brandProfile ?? ""); setEditing(true); setNote(null); }}>Изменить</Button>
              )}
            </div>
            {partialText && !editing && (
              <div className="mt-3 rounded-2xl border border-border bg-card p-4" data-testid="analysis-partial">
                <p className="mb-2 text-[13px] text-muted-foreground">
                  {inProgress ? "Черновик - текст ещё пишется" : "Черновик - разбор прервался, это неполный текст"}
                </p>
                <ProfileText text={partialText} />
              </div>
            )}
            {!data.analysis?.brandProfile && !partialText && !editing && (
              <p className="mt-2 text-[15px] text-muted-foreground">Профиль появится после разбора. Ссылки на рилсы будут прямо в тексте, рядом с выводами.</p>
            )}
            {data.analysis?.brandProfile && !partialText && !editing && (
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
                  <span className="text-[13px] tabular-nums text-muted-foreground" data-testid="analysis-counter">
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

          {audience && (
            <section className="mt-8" data-testid="analysis-audience">
              <h2 className="text-[20px] font-semibold">Аудитория</h2>
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-3">
                <Bars title="Возраст" rows={audience.age} />
                <Bars title="Пол" rows={audience.gender} />
                <Bars title="Города" rows={audience.city} />
              </div>
            </section>
          )}

          <section className="mt-8">
            <h2 className="text-[20px] font-semibold">Статистика рилсов</h2>
            {data.reels.length ? (
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-3">
                <MetricChart title="Просмотры" testId="analysis-chart-views" data={reelPoints.map((p) => ({ label: p.label, v: p.views }))} />
                <MetricChart title="Охват" testId="analysis-chart-reach" data={reelPoints.map((p) => ({ label: p.label, v: p.reach }))} />
                <MetricChart title="Сохранения" testId="analysis-chart-saved" data={reelPoints.map((p) => ({ label: p.label, v: p.saved }))} />
                {growth.length > 1 && <MetricChart title="Подписчики по дням" testId="analysis-chart-followers" data={growth} />}
              </div>
            ) : (
              <p className="mt-2 text-[15px] text-muted-foreground">Графики появятся после разбора: просмотры, охваты, сохранения и подписчики по датам.</p>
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
