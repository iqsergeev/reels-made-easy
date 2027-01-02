/**
 * «Разбор аккаунта» на сервере (1.457, 1.458): доступ, подключение и данные - ТОЛЬКО своим ключом сервиса публикации
 * (у всех, включая владельца: общий ключ сайта для разборов не используется), разбор раз в сутки, вызов модели, запись итога.
 * Модель зовём тем же серверным путём, что и OKI (ai-client.server.ts). Ключи нигде не логируем и клиенту не отдаём.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatAccountAnalysis, ChatAnalysisInput, ChatAnalysisLang } from "./chat-account-analysis";
import { stripAnalysisLabels, type OkiAnalysisStage } from "./oki-analysis-display";
import {
  ANALYSIS_MODEL,
  ANALYSIS_FALLBACK_MODEL,
  ANALYSIS_COOLDOWN_MS,
  ANALYSIS_STALE_MS,
  clampProfile,
  BRAND_PROFILE_MAX,
  ANALYSIS_REELS_STORED,
  ANALYSIS_REELS_FOR_MODEL,
  ANALYSIS_SECTIONS,
  memoryBelongsElsewhere,
  mergeAnalysisSections,
  missingAnalysisSections,
  withLiveHandle,
  BIO_MAX,
  accountKeyOf,
  analysisGate,
  analysisInstructions,
  buildAnalysisInput,
  effectiveStatus,
  finalizeBrandProfile,
  followersFromAnalytics,
  normalizeNick,
  parseAnalyticsPosts,
  parseDemographics,
  parseFollowerSeries,
  sortReelsDesc,
  summarizeReels,
  validateBrandProfile,
  type AnalysisReel,
  type AnalysisStatus,
  type Audience,
  type FollowerPoint,
} from "./account-analysis";
import {
  PACKAGING_COOLDOWN_MS,
  PACKAGING_GOAL_MAX,
  packagingBaseline,
  packagingRunning,
  withoutListNumbers,
  type PackagingState,
} from "./account-packaging";
import type { PackagingCall } from "./account-packaging.server";

export type AnalysisAccess = "ok" | "subscription" | "not_configured";
export type AnalysisAccount = { id: string; username: string | null; followers?: number | null };
/** Подключённый Instagram для переключателя в «Разборе аккаунта». */
export type ConnectedAnalysisAccount = { id: string; username: string; primary: boolean };
export type BioSource = "own" | "memory" | "onboarding" | "none";

export type AnalysisStats = {
  reels?: number | null; views?: number | null; reach?: number | null; saved?: number | null;
  medianViews?: number | null; followers?: number | null; citedUrls?: number | null; removedUrls?: number | null;
  audience?: Audience | null; growth?: FollowerPoint[] | null; modelFallback?: boolean | null;
  /** Диагностика последнего запуска: длительность шагов, причина ошибки (без секретов), черновик текста. */
  run?: AnalysisRunInfo | null;
  /** Сколько последних роликов вошло в текстовый разбор. */
  analyzedReels?: number | null;
  missingSections?: number[] | null;
  packaging?: PackagingState | null;
};

export type AnalysisStep = "fetch_reels" | "audience" | "followers" | "save_reels" | "llm" | "save";
export type AnalysisFailKind = "timeout" | "provider" | "model" | "billing_unavailable" | "parse" | "save" | "internal";
export type AnalysisRunInfo = {
  startedAt?: string | null;
  finishedAt?: string | null;
  totalMs?: number | null;
  steps?: Partial<Record<AnalysisStep, number>> | null;
  ok?: boolean | null;
  fail?: { kind: AnalysisFailKind; step: AnalysisStep | "start"; message: string; at: string } | null | undefined;
  /** Черновик бренд-профиля, пока модель пишет (и после обрыва). */
  partial?: string | null;
  stage?: OkiAnalysisStage | null;
};

export type AccountAnalysisView =
  | { ok: false; error: "load" }
  | {
      ok: true;
      access: AnalysisAccess;
      /** no_key - своего ключа сервиса публикации нет; unavailable - сервис не ответил. */
      keyState: "ok" | "no_key" | "unavailable";
      account: AnalysisAccount | null;
      /** Подключился другой аккаунт, чем ник, который ввёл человек. */
      mismatch: { connected: string; wanted: string } | null;
      /** Все Instagram, подключённые в кабинете (social_accounts + основной из profiles), для переключателя профилей. */
      connectedAccounts?: ConnectedAnalysisAccount[];
      persistable: boolean;
      bio: { source: BioSource; text: string };
      analysis: {
        status: AnalysisStatus | "connected";
        brandProfile: string;
        error: string | null;
        analyzedAt: string | null;
        nextAt: string | null;
        stats: AnalysisStats;
        /** Только владельцу: какая модель ответила и была ли это запасная. */
        model: string | null;
        /** Когда запущен текущий (или последний) разбор - для таймера на экране. */
        startedAt: string | null;
      } | null;
      reels: AnalysisReel[];
    };

export type ModelCall = (p: {
  userId: string;
  instructions: string;
  input: string;
  /** Поток: накопленный текст по мере генерации (для показа черновика). */
  onPartial?: ((text: string) => void | Promise<void>) | undefined;
}) => Promise<{ text: string; model: string }>;
export type FetchTimings = { reelsMs: number; audienceMs: number; followersMs: number };
export type FetchedData =
  | { state: "ok"; reels: AnalysisReel[]; followers: number | null; audience: Audience | null; growth: FollowerPoint[]; timings?: FetchTimings }
  | { state: "not_connected" | "pending" | "unavailable"; timings?: FetchTimings };
export type Workspace = { profileId: string; accounts: AnalysisAccount[] };

export type AnalysisDeps = {
  admin: SupabaseClient;
  access: (userId: string) => Promise<AnalysisAccess>;
  isAdmin: (userId: string) => Promise<boolean>;
  /** Свой ключ пользователя (Vault). Общий ключ сайта сюда не попадает. */
  ownKey: (userId: string) => Promise<string | null>;
  workspace: (key: string, userId: string) => Promise<Workspace>;
  /** Для чата проверяем один уже связанный Instagram, без создания профиля у провайдера. */
  selectedInstagram?: (key: string, userId: string, accountId: string) => Promise<AnalysisAccount | null>;
  connectUrl: (key: string, profileId: string, redirectUrl: string) => Promise<string>;
  fetchData: (key: string, account: AnalysisAccount) => Promise<FetchedData>;
  bioSources: (userId: string) => Promise<{ memory: string | null; onboarding: string | null }>;
  callModel: ModelCall;
  /** Упаковка аккаунта и дозаполнение пропущенных разделов. Без неё разбор идёт одним вызовом. */
  packaging?: PackagingCall;
  /** Пауза перед повтором запроса к сервису статистики. */
  retryDelayMs?: number;
  /** Дожидаемся фоновой задачи даже при уходе из чата, если окружение поддерживает waitUntil. */
  keepRunning?: (job: Promise<AnalysisStatus>) => void;
  now: () => Date;
};

function missingTable(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  return ["PGRST205", "42P01", "42703", "PGRST204"].includes(error.code ?? "") || /does not exist|could not find/i.test(error.message ?? "");
}

/** Доступ - та же проверка, что у OKI (подписка или владелец, ключ ИИ на сервере). */
export async function realAccess(userId: string): Promise<AnalysisAccess> {
  const { checkOkiAccess } = await import("./oki-gate.server");
  const block = await checkOkiAccess(userId);
  return block ?? "ok";
}

/** Предел ожидания модели: 10 минут, меньше порога «зависшего» разбора (15 минут). */
export const ANALYSIS_MODEL_TIMEOUT_MS = 600_000;
/** Как часто черновик текста пишется в строку разбора. */
export const ANALYSIS_PARTIAL_SAVE_MS = 2_000;
/** Предел ответа модели: ~4 800 символов русского текста - это около 2 500 токенов, запас на ссылки. */
export const ANALYSIS_MODEL_MAX_TOKENS = 4_000;

/**
 * Модель разбора, потоком: onPartial получает накопленный текст. Если сервер ИИ не знает модель (400/404) -
 * модель по умолчанию (это видно в stats.modelFallback). Общий предел времени - ANALYSIS_MODEL_TIMEOUT_MS.
 */
export const realCallModel: ModelCall = async ({ userId, instructions, input, onPartial }) => {
  const oa = await import("./openai-client.server");
  const ask = async (model: string) => {
    const text = await oa.openaiResponsesText({
      model, instructions, input, userId, kind: "account-analysis",
      maxOutputTokens: ANALYSIS_MODEL_MAX_TOKENS, timeoutMs: ANALYSIS_MODEL_TIMEOUT_MS,
      signal: AbortSignal.timeout(ANALYSIS_MODEL_TIMEOUT_MS),
    });
    onPartial?.(text);
    return text;
  };
  try {
    return { text: await ask(ANALYSIS_MODEL), model: ANALYSIS_MODEL };
  } catch (e) {
    if (e instanceof oa.OpenAiHttpError && (e.status === 400 || e.status === 404)) {
      console.warn("[account-analysis] model fallback", JSON.stringify({ from: ANALYSIS_MODEL, to: ANALYSIS_FALLBACK_MODEL, status: e.status }));
      return { text: await ask(ANALYSIS_FALLBACK_MODEL), model: ANALYSIS_FALLBACK_MODEL };
    }
    const ai = await import("./ai-client.server");
    const isNotPaid = e instanceof ai.OkiNotPaidError;
    const isAbort = e instanceof Error && e.name === "AbortError";
    if (!isNotPaid && !isAbort && ai.useXai()) {
      console.warn("[account-analysis] openai fallback to xai", e instanceof Error ? e.message : "error");
      const text = await ai.xaiChatText({
        userId,
        kind: "account-analysis",
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: input },
        ],
        maxTokens: ANALYSIS_MODEL_MAX_TOKENS,
        signal: AbortSignal.timeout(ANALYSIS_MODEL_TIMEOUT_MS),
      });
      onPartial?.(text);
      return { text, model: ai.okiXaiModel() };
    }
    throw e;
  }
};

/** Рилсы (до 3 страниц по 50 за год), демография и подписчики по дням - своим ключом. */
export async function realFetchData(key: string, account: AnalysisAccount): Promise<FetchedData> {
  const z = await import("./zernio.server");
  const fromDate = new Date(Date.now() - 365 * 24 * 3600_000).toISOString().slice(0, 10);
  const reels: AnalysisReel[] = [];
  let followers: number | null = account.followers ?? null;
  const t0 = Date.now();
  const timings: FetchTimings = { reelsMs: 0, audienceMs: 0, followersMs: 0 };
  for (let page = 1; page <= 3; page++) {
    let res: Awaited<ReturnType<typeof z.listAccountAnalytics>>;
    try {
      res = await z.listAccountAnalytics(key, account.id, { page, limit: 50, fromDate });
    } catch (e) {
      timings.reelsMs = Date.now() - t0;
      if (page === 1) throw Object.assign(e instanceof Error ? e : new Error("reels fetch failed"), { analysisStep: "fetch_reels", timings });
      break;
    }
    const state = z.zernioMetricsState(res.status, res.body);
    if (state !== "ok") {
      timings.reelsMs = Date.now() - t0;
      if (page === 1) return { state: state === "pending" ? "pending" : state === "not_connected" ? "not_connected" : "unavailable", timings };
      break;
    }
    followers = followers ?? followersFromAnalytics(res.body, account.id);
    reels.push(...parseAnalyticsPosts(res.body));
    const pages = Number((res.body["pagination"] as { pages?: unknown } | undefined)?.pages ?? 1);
    if (!Number.isFinite(pages) || page >= pages || reels.length >= ANALYSIS_REELS_STORED) break;
  }
  timings.reelsMs = Date.now() - t0;
  const since = new Date(Date.now() - 90 * 24 * 3600_000).toISOString().slice(0, 10);
  const [demo, growth] = await Promise.all([
    (async () => { const t = Date.now(); try { return await z.instagramDemographics(key, account.id); } catch { return null; } finally { timings.audienceMs = Date.now() - t; } })(),
    (async () => { const t = Date.now(); try { return await z.followerStats(key, account.id, since); } catch { return null; } finally { timings.followersMs = Date.now() - t; } })(),
  ]);
  return {
    state: "ok",
    reels: sortReelsDesc(reels).slice(0, ANALYSIS_REELS_STORED),
    followers,
    audience: parseDemographics(demo),
    growth: parseFollowerSeries(growth, account.id),
    timings,
  };
}

export async function realDeps(): Promise<AnalysisDeps> {
  const [{ supabaseAdmin }, { keepAlive }] = await Promise.all([
    import("@/integrations/supabase/client.server"), import("./keep-alive.server"),
  ]);
  const admin = supabaseAdmin as unknown as SupabaseClient;
  return {
    admin,
    access: realAccess,
    isAdmin: async (userId) => {
      try {
        const { loadUserFeatures } = await import("./user-features");
        return (await loadUserFeatures(admin, userId)).admin;
      } catch {
        return false;
      }
    },
    ownKey: async (userId) => {
      const { loadUserZernioKey } = await import("./zernio-key.server");
      return loadUserZernioKey(userId, admin);
    },
    workspace: async (key, userId) => {
      const z = await import("./zernio.server");
      const profileId = await z.ensureUserProfile(key, userId);
      const accounts = await z.profileInstagramAccounts(key, profileId);
      return { profileId, accounts: accounts.map((a) => ({ id: a.id, username: a.username || null, followers: a.followers })) };
    },
    selectedInstagram: async (key, userId, accountId) => {
      const { data, error } = await admin.from("profiles").select("zernio_profile_id").eq("user_id", userId).maybeSingle();
      if (error) throw new Error("account link unavailable");
      const profileId = data?.["zernio_profile_id"];
      if (typeof profileId !== "string" || !profileId) return null;
      const z = await import("./zernio.server");
      return z.profileInstagramAccount(key, profileId, accountId);
    },
    connectUrl: async (key, profileId, redirectUrl) => (await import("./zernio.server")).analysisConnectUrl(key, profileId, redirectUrl),
    fetchData: realFetchData,
    bioSources: async (userId) => {
      const [mem, prof] = await Promise.all([
        admin.from("author_profiles" as never).select("memory_portrait").eq("user_id", userId).maybeSingle(),
        admin.from("profiles").select("about").eq("user_id", userId).maybeSingle(),
      ]);
      const m = (mem.data as { memory_portrait?: string | null } | null)?.memory_portrait?.trim() || null;
      const o = (prof.data as { about?: string | null } | null)?.about?.trim() || null;
      return { memory: m, onboarding: o };
    },
    callModel: realCallModel,
    packaging: (await import("./account-packaging.server")).realPackagingCall,
    retryDelayMs: 800,
    keepRunning: (job) => { void keepAlive(job); },
    now: () => new Date(),
  };
}

type Row = {
  account_key: string; username: string | null; bio: string | null;
  status: AnalysisStatus | "connected"; brand_profile: string | null; error: string | null; model: string | null;
  started_at: string | null; analyzed_at: string | null; updated_at: string | null; stats: AnalysisStats | null;
};
const ROW_COLS = "account_key, username, bio, status, brand_profile, error, model, started_at, analyzed_at, updated_at, stats";

type ReelRow = {
  media_id: string; permalink: string | null; caption: string | null; published_at: string | null;
  views: number | null; reach: number | null; saved: number | null; likes: number | null; comments: number | null; shares: number | null; avg_watch_ms: number | null;
};
const n = (v: number | null) => (v === null || v === undefined ? null : Number(v));
const toReel = (r: ReelRow): AnalysisReel => ({
  mediaId: r.media_id, permalink: r.permalink, caption: r.caption ?? "", publishedAt: r.published_at,
  views: n(r.views), reach: n(r.reach), saved: n(r.saved), likes: n(r.likes), comments: n(r.comments), shares: n(r.shares), avgWatchMs: n(r.avg_watch_ms),
});

const accountIdOf = (key: string) => key.replace(/^instagram:/, "");

async function latestRow(admin: SupabaseClient, userId: string): Promise<{ row: Row | null; missing: boolean }> {
  const { data, error } = await admin.from("account_analyses").select(ROW_COLS).eq("user_id", userId).order("updated_at", { ascending: false }).limit(1);
  if (missingTable(error)) return { row: null, missing: true };
  return { row: ((data ?? []) as Row[])[0] ?? null, missing: false };
}

async function markConnected(admin: SupabaseClient, userId: string, acc: AnalysisAccount): Promise<void> {
  const { error } = await admin.from("account_analyses").upsert(
    { user_id: userId, account_key: accountKeyOf("instagram", acc.id), username: acc.username, status: "connected" },
    { onConflict: "user_id,account_key", ignoreDuplicates: true },
  );
  if (error) console.error("[account-analysis] connect mark failed", error.code ?? "error");
  else await admin.from("account_analyses").update({ updated_at: new Date().toISOString() }).eq("user_id", userId).eq("account_key", accountKeyOf("instagram", acc.id));
}

/** Instagram, уже подключённые в кабинете (список «Аккаунты»): основной из profiles первым. Ошибка чтения - пустой список. */
async function cabinetInstagram(admin: SupabaseClient, userId: string): Promise<{ ids: string[]; names: string[] }> {
  const ids: string[] = [];
  const names: string[] = [];
  const add = (id: unknown, name: unknown) => {
    if (typeof id === "string" && id && !ids.includes(id)) ids.push(id);
    const n = normalizeNick(name);
    if (n && !names.includes(n)) names.push(n);
  };
  try {
    const [prof, list] = await Promise.all([
      admin.from("profiles").select("zernio_account_id, instagram_username").eq("user_id", userId).maybeSingle(),
      admin.from("social_accounts").select("platform, zernio_account_id, username, connected_at").eq("user_id", userId).eq("platform", "instagram").order("connected_at", { ascending: true }),
    ]);
    const p = prof.data as { zernio_account_id?: string | null; instagram_username?: string | null } | null;
    if (p?.zernio_account_id) add(p.zernio_account_id, p.instagram_username);
    if (!list.error) for (const r of (list.data ?? []) as { zernio_account_id?: string | null; username?: string | null }[]) add(r.zernio_account_id, r.username);
  } catch {
    /* нет таблицы или базы - дальше смотрим только профиль сервиса публикации */
  }
  return { ids, names };
}

/**
 * Instagram, подключённые в кабинете: social_accounts и основной из profiles (через loadSocialAccounts,
 * включая старое подключение из profiles). Отключённые аккаунты сюда не попадают.
 */
export async function connectedInstagramAccounts(admin: SupabaseClient, userId: string): Promise<ConnectedAnalysisAccount[]> {
  try {
    const { loadSocialAccounts } = await import("./social-accounts.server");
    const { items } = await loadSocialAccounts(admin, userId);
    return items
      .filter((item) => item.platform === "instagram")
      .map((item) => ({ id: item.id, username: item.username, primary: item.primary }));
  } catch {
    return [];
  }
}

/**
 * Какой аккаунт разбираем: только из рабочего пространства самого пользователя (его ключ).
 * Если явного выбора нет (возврат с подключения, прошлый разбор, введённый ник), берём Instagram,
 * уже подключённый в кабинете, - человеку не нужно подключать его второй раз. Среди нескольких - основной.
 * Если в кабинете Instagram не записан, но в профиле сервиса он один - берём его.
 */
async function resolveAccount(
  deps: AnalysisDeps,
  userId: string,
  ws: Workspace,
  row: Row | null,
  opts: { username?: string | null | undefined; connectedAccountId?: string | null | undefined },
): Promise<{ account: AnalysisAccount | null; mismatch: { connected: string; wanted: string } | null }> {
  const wanted = normalizeNick(opts.username);
  const cabAccounts = await connectedInstagramAccounts(deps.admin, userId);
  if (opts.connectedAccountId) {
    const acc = ws.accounts.find((a) => a.id === opts.connectedAccountId);
    // Явное подключение с ником разрешено; выбор из переключателя - только среди подключённых.
    const allowed = Boolean(wanted) || !cabAccounts.length || cabAccounts.some((c) => c.id === opts.connectedAccountId);
    if (acc && allowed) {
      const got = normalizeNick(acc.username);
      if (wanted && got && wanted !== got) return { account: null, mismatch: { connected: got, wanted } };
      await markConnected(deps.admin, userId, acc);
      return { account: acc, mismatch: null };
    }
  }
  if (row) {
    const acc = ws.accounts.find((a) => a.id === accountIdOf(row.account_key));
    // Прошлый разбор берём, только если этот аккаунт ещё подключён в кабинете (отключённый не возвращаем).
    const stillConnected = !cabAccounts.length || cabAccounts.some((c) => c.id === accountIdOf(row.account_key));
    if (acc && stillConnected) return { account: acc, mismatch: null };
  }
  if (wanted) {
    const acc = ws.accounts.find((a) => normalizeNick(a.username) === wanted);
    const allowed = !cabAccounts.length || (acc && cabAccounts.some((c) => c.id === acc.id));
    if (acc && allowed) {
      await markConnected(deps.admin, userId, acc);
      return { account: acc, mismatch: null };
    }
  }
  const cab = await cabinetInstagram(deps.admin, userId);
  let acc: AnalysisAccount | undefined;
  for (const id of cab.ids) {
    acc = ws.accounts.find((a) => a.id === id);
    if (acc) break;
  }
  if (!acc) {
    for (const name of cab.names) {
      acc = ws.accounts.find((a) => normalizeNick(a.username) === name);
      if (acc) break;
    }
  }
  // В профиле сервиса публикации ровно один Instagram - он и есть подключённый, даже если id в кабинете устарел.
  if (!acc && ws.accounts.length === 1) acc = ws.accounts[0];
  if (acc) {
    await markConnected(deps.admin, userId, acc);
    return { account: acc, mismatch: null };
  }
  return { account: null, mismatch: null };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Разовый сбой сервиса статистики: повторяем запрос. */
async function workspaceWithRetry(deps: AnalysisDeps, key: string, userId: string): Promise<Workspace> {
  const delay = deps.retryDelayMs ?? 0;
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return await deps.workspace(key, userId);
    } catch (e) {
      last = e;
      const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
      if (code === "limit") break;
      if (i < 2) await sleep(delay * (i + 1));
    }
  }
  throw last;
}

function bioOf(row: Row | null, src: { memory: string | null; onboarding: string | null }, username?: string | null): { source: BioSource; text: string } {
  if (row?.bio?.trim()) return { source: "own", text: row.bio.trim() };
  if (src.memory && !(username !== undefined && memoryBelongsElsewhere(src.memory, username))) return { source: "memory", text: src.memory.slice(0, BIO_MAX) };
  if (src.onboarding) return { source: "onboarding", text: src.onboarding.slice(0, BIO_MAX) };
  return { source: "none", text: "" };
}

/** Одна и та же интерпретация статуса, таймаута и окна повторного запуска в кабинете и в чате. */
function analysisViewOf(row: Row | null, now: Date, isAdmin = false): Extract<AccountAnalysisView, { ok: true }>["analysis"] {
  if (!row) return null;
  const comparable = row.status === "connected" ? null : row as Parameters<typeof analysisGate>[0];
  const gate = analysisGate(comparable, now);
  const eff = effectiveStatus(comparable, now);
  return {
    status: eff ?? row.status,
    brandProfile: row.brand_profile ?? "",
    error: eff === "failed" ? (row.error ?? "stale") : null,
    analyzedAt: row.analyzed_at,
    nextAt: gate.ok ? null : gate.nextAt,
    stats: viewStats((row.stats ?? {}) as AnalysisStats, row.status),
    startedAt: row.started_at,
    model: isAdmin ? row.model : null,
  };
}

function liveView(view: ReturnType<typeof analysisViewOf>, username: string | null): ReturnType<typeof analysisViewOf> {
  if (!view || !view.brandProfile) return view;
  return { ...view, brandProfile: withLiveHandle(view.brandProfile, username) };
}

/** Экран: доступ, ключ, аккаунт, разбор и рилсы. Без подписки - только замок (ни ключа, ни сервиса не трогаем). */
export async function loadAnalysisView(
  db: SupabaseClient,
  userId: string,
  deps: AnalysisDeps,
  opts: { username?: string | null | undefined; connectedAccountId?: string | null | undefined } = {},
): Promise<AccountAnalysisView> {
  const base = { mismatch: null, persistable: true, bio: { source: "none" as BioSource, text: "" }, analysis: null, reels: [] as AnalysisReel[] };
  try {
    const access = await deps.access(userId);
    if (access !== "ok") return { ok: true, access, keyState: "ok", account: null, ...base, connectedAccounts: [] };
    const key = await deps.ownKey(userId);
    if (!key) return { ok: true, access, keyState: "no_key", account: null, ...base, connectedAccounts: [] };
    const { row, missing } = await latestRow(deps.admin, userId);
    if (missing) return { ok: true, access, keyState: "ok", account: null, ...base, connectedAccounts: [], persistable: false };
    let ws: Workspace;
    try {
      ws = await workspaceWithRetry(deps, key, userId);
    } catch {
      // Сервис молчит: показываем сохранённый разбор аккаунтов, подключённых в кабинете.
      const cab = await connectedInstagramAccounts(deps.admin, userId);
      if (!cab.length) return { ok: true, access, keyState: "unavailable", account: null, ...base, connectedAccounts: [] };
      ws = { profileId: "", accounts: cab.map((c) => ({ id: c.id, username: c.username || null, followers: null })) };
    }
    const { account, mismatch } = await resolveAccount(deps, userId, ws, row, opts);
    const connectedAccounts = (await connectedInstagramAccounts(deps.admin, userId)).filter(
      (c) => ws.accounts.some((a) => a.id === c.id) || c.id === account?.id,
    ).map((c) => {
      const live = ws.accounts.find((a) => a.id === c.id)?.username?.replace(/^@/, "");
      return live ? { ...c, username: live } : c;
    });
    if (account && !connectedAccounts.some((c) => c.id === account.id)) {
      connectedAccounts.push({ id: account.id, username: (account.username ?? "").replace(/^@/, ""), primary: connectedAccounts.length === 0 });
    }
    const [src, isAdmin] = await Promise.all([deps.bioSources(userId).catch(() => ({ memory: null, onboarding: null })), deps.isAdmin(userId)]);
    if (!account) return { ok: true, access, keyState: "ok", account: null, ...base, connectedAccounts, mismatch, bio: bioOf(null, src) };
    const akey = accountKeyOf("instagram", account.id);
    const [a, r] = await Promise.all([
      db.from("account_analyses").select(ROW_COLS).eq("user_id", userId).eq("account_key", akey).maybeSingle(),
      db.from("account_reels").select("media_id, permalink, caption, published_at, views, reach, saved, likes, comments, shares, avg_watch_ms")
        .eq("user_id", userId).eq("account_key", akey).order("published_at", { ascending: false }).limit(ANALYSIS_REELS_STORED),
    ]);
    if (a.error || r.error) return { ok: false, error: "load" };
    const cur = a.data as Row | null;
    return {
      ok: true,
      access,
      keyState: "ok",
      account,
      mismatch,
      connectedAccounts,
      persistable: true,
      bio: bioOf(cur, src, account.username),
      analysis: liveView(analysisViewOf(cur, deps.now(), isAdmin), account.username),
      reels: ((r.data ?? []) as ReelRow[]).map(toReel),
    };
  } catch (e) {
    console.error("[account-analysis] view failed", e instanceof Error ? e.name : "error");
    return { ok: false, error: "load" };
  }
}

export type ConnectResult = { ok: true; url: string } | { ok: false; error: "subscription" | "not_configured" | "no_key" | "bad_nick" | "bad_origin" | "limit" | "unavailable" };

/** «Подключить»: ссылка на вход в Instagram через сервис публикации - своим ключом, профиль создаётся сам. */
export async function startConnect(userId: string, deps: AnalysisDeps, p: { username: string; origin: string }): Promise<ConnectResult> {
  const access = await deps.access(userId);
  if (access !== "ok") return { ok: false, error: access };
  const nick = normalizeNick(p.username);
  if (!nick) return { ok: false, error: "bad_nick" };
  const { isAllowedOrigin } = await import("./instagram-connect");
  if (!isAllowedOrigin(p.origin)) return { ok: false, error: "bad_origin" };
  const key = await deps.ownKey(userId);
  if (!key) return { ok: false, error: "no_key" };
  try {
    const ws = await deps.workspace(key, userId);
    const back = p.origin.replace(/\/+$/, "") + "/cabinet?section=analysis&aa=1&aa_nick=" + encodeURIComponent(nick);
    return { ok: true, url: await deps.connectUrl(key, ws.profileId, back) };
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
    return { ok: false, error: code === "limit" ? "limit" : "unavailable" };
  }
}

async function setRow(admin: SupabaseClient, userId: string, key: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from("account_analyses").update({ ...patch, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("account_key", key);
  if (error) console.error("[account-analysis] row update failed", error.code ?? "error");
}

/** Текст ошибки без секретов: без ключей, токенов и ссылок с параметрами, до 200 символов. */
export function safeErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.name + ": " + e.message : typeof e === "string" ? e : "unknown error";
  return raw
    .replace(/Bearer\s+\S+/gi, "Bearer ***")
    .replace(/\b(sk|xr|xai)[-_][A-Za-z0-9_-]{6,}/gi, "***")
    .replace(/(key|token|secret|password|authorization)\s*[=:]\s*\S+/gi, "$1=***")
    .replace(/https?:\/\/\S+/gi, (u) => u.split("?")[0] ?? u)
    .slice(0, 200);
}

/** Причина сбоя: timeout - не дождались, provider - сервис статистики, model - сервер ИИ, parse - пустой или битый ответ, save - база. */
export function classifyAnalysisError(e: unknown, step: AnalysisStep | "start"): { kind: AnalysisFailKind; message: string } {
  const name = e instanceof Error ? e.name : "";
  const msg = e instanceof Error ? e.message : String(e ?? "");
  const status = e && typeof e === "object" && "status" in e ? Number((e as { status: unknown }).status) : NaN;
  // Ошибка оплаты именно у модели, а не у подписки пользователя или у провайдера статистики.
  if (step === "llm" && status === 402) return { kind: "billing_unavailable", message: "analysis provider billing unavailable" };
  const message = safeErrorMessage(e);
  if (name === "TimeoutError" || name === "AbortError" || /timeout|timed out|aborted/i.test(msg)) return { kind: "timeout", message };
  if (step === "llm") return { kind: "model", message: Number.isFinite(status) ? "ai http " + status : message };
  if (step === "fetch_reels" || step === "audience" || step === "followers") return { kind: "provider", message };
  if (step === "save_reels" || step === "save") return { kind: "save", message };
  return { kind: "internal", message };
}

/** Что отдаём на экран: черновик только пока идёт разбор или после сбоя; служебные детали причины наружу не уходят. */
function viewStats(raw: AnalysisStats, status: string): AnalysisStats {
  const report = raw.packaging?.report;
  const stats = report && raw.packaging ? { ...raw, packaging: { ...raw.packaging, report: withoutListNumbers(report) } } : raw;
  const run = stats.run;
  if (!run) return stats;
  const keepPartial = status !== "completed";
  return { ...stats, run: { ...run, partial: keepPartial ? (run.partial ?? null) : null, fail: run.fail ? { ...run.fail, message: "" } : null } };
}

/** Сам разбор: данные → база → модель (потоком, черновик пишется раз в ~2 с) → бренд-профиль. Ошибка - status failed с причиной. */
export async function runAnalysisJob(userId: string, account: AnalysisAccount, zkey: string, deps: AnalysisDeps, bio: string | null = null, goal = ""): Promise<AnalysisStatus> {
  const key = accountKeyOf("instagram", account.id);
  const admin = deps.admin;
  const t0 = Date.now();
  const steps: Partial<Record<AnalysisStep, number>> = {};
  let step: AnalysisStep | "start" = "start";
  let partial = "";
  let lastPartialAt = 0;
  let partialChain: Promise<void> = Promise.resolve();
  const runInfo = (ok: boolean, fail: AnalysisRunInfo["fail"] | undefined): AnalysisRunInfo => ({
    startedAt: new Date(t0).toISOString(), finishedAt: deps.now().toISOString(), totalMs: Date.now() - t0, steps, ok, fail,
    partial: ok ? null : partial ? partial.slice(0, BRAND_PROFILE_MAX) : null,
  });
  const logRun = (info: AnalysisRunInfo, model: string | null) =>
    console.info("[account-analysis] run", JSON.stringify({ ok: info.ok, model, totalMs: info.totalMs, steps: info.steps, fail: info.fail }));
  const failRun = async (kind: AnalysisFailKind, code: string, message: string, model: string | null = null) => {
    await partialChain.catch(() => undefined);
    const info = runInfo(false, { kind, step, message, at: deps.now().toISOString() });
    logRun(info, model);
    await setRow(admin, userId, key, { status: "failed", error: code, ...(model ? { model } : {}), stats: { run: info, ...(goal ? { packaging: { status: "failed", startedAt: new Date(t0).toISOString(), goal, report: null } } : {}) } });
    return "failed" as const;
  };
  try {
    await setRow(admin, userId, key, { status: "running", stats: { run: { startedAt: new Date(t0).toISOString(), steps: {}, partial: null, fail: null } } });
    step = "fetch_reels";
    let got: FetchedData;
    const delay = (deps.retryDelayMs ?? 0) * 2;
    for (let attempt = 0; ; attempt++) {
      try {
        got = await deps.fetchData(zkey, account);
        if (got.state === "unavailable" && attempt < 2) {
          await sleep(delay * (attempt + 1));
          continue;
        }
        break;
      } catch (e) {
        if (attempt < 2) {
          await sleep(delay * (attempt + 1));
          continue;
        }
        const tm = (e as { timings?: FetchTimings } | null)?.timings;
        if (tm) Object.assign(steps, tm);
        throw e;
      }
    }
    if (got.timings) Object.assign(steps, { reelsMs: got.timings.reelsMs, audienceMs: got.timings.audienceMs, followersMs: got.timings.followersMs });
    if (got.state !== "ok") return await failRun("provider", "reels_" + got.state, "provider state " + got.state);
    const fetchedAt = deps.now().toISOString();
    if (got.reels.length) {
      step = "save_reels";
      const t = Date.now();
      const { error } = await admin.from("account_reels").upsert(
        got.reels.map((r) => ({
          user_id: userId, account_key: key, media_id: r.mediaId, permalink: r.permalink, caption: r.caption || null,
          published_at: r.publishedAt, views: r.views, reach: r.reach, saved: r.saved, likes: r.likes,
          comments: r.comments, shares: r.shares, avg_watch_ms: r.avgWatchMs ?? null, fetched_at: fetchedAt,
        })),
        { onConflict: "user_id,account_key,media_id" },
      );
      steps.save_reels = Date.now() - t;
      if (error) console.error("[account-analysis] reels upsert failed", error.code ?? "error");
    }
    if (!got.reels.length) return await failRun("provider", "no_reels", "no reels with stats");

    step = "llm";
    await setRow(admin, userId, key, { stats: { run: { startedAt: new Date(t0).toISOString(), steps: { ...steps }, partial: null, fail: null, stage: "writing" } } });
    const { input, allowed } = buildAnalysisInput({
      username: account.username, followers: got.followers, reels: got.reels, bio, audience: got.audience, growth: got.growth,
    });
    const tLlm = Date.now();
    const onPartial = (text: string) => {
      partial = text;
      const now = Date.now();
      if (now - lastPartialAt < ANALYSIS_PARTIAL_SAVE_MS) return;
      lastPartialAt = now;
      const draft = sanitizePartial(text, allowed);
      partialChain = partialChain.then(() =>
        setRow(admin, userId, key, { stats: { run: { startedAt: new Date(t0).toISOString(), steps: { ...steps }, partial: draft, fail: null, stage: "writing" } } }),
      ).catch(() => undefined);
    };
    const packStart = deps.now().toISOString();
    const packJob = deps.packaging
      ? import("./account-packaging.server")
          .then((m) => m.generatePackaging(deps.packaging!, { userId, input, goal, baseline: packagingBaseline(got.reels) }))
          .then(
            (report): PackagingState => ({ status: "ready", startedAt: packStart, finishedAt: deps.now().toISOString(), goal, report }),
            (): PackagingState => ({ status: "failed", startedAt: packStart, finishedAt: deps.now().toISOString(), goal, report: null }),
          )
      : null;
    let res: { text: string; model: string };
    try {
      res = await deps.callModel({ userId, instructions: analysisInstructions(), input: goal ? "Цель аккаунта: " + goal + "\n" + input : input, onPartial });
    } finally {
      steps.llm = Date.now() - tLlm;
    }
    await partialChain.catch(() => undefined);
    let fin: ReturnType<typeof finalizeBrandProfile>;
    try {
      fin = finalizeBrandProfile(res.text, allowed);
    } catch (e) {
      partial = res.text;
      return await failRun("parse", "parse_error", safeErrorMessage(e), res.model);
    }
    if (fin.text.trim().length < 200) {
      partial = res.text;
      return await failRun("parse", "empty_answer", "answer too short: " + fin.text.trim().length + " chars", res.model);
    }
    if (deps.packaging) {
      const missing = missingAnalysisSections(fin.text);
      if (missing.length && missing.length < ANALYSIS_SECTIONS.length) {
        try {
          const heads = missing.map((i) => "## " + i + ". " + ANALYSIS_SECTIONS[i - 1]).join("\n");
          const more = await deps.callModel({
            userId,
            instructions: analysisInstructions() + "\n\nСейчас напиши ТОЛЬКО эти разделы, каждый до 600 символов:\n" + heads,
            input,
          });
          const extra = finalizeBrandProfile(more.text, allowed).text;
          fin = { ...fin, text: clampProfile(mergeAnalysisSections(fin.text, extra), BRAND_PROFILE_MAX) };
        } catch (e) {
          console.error("[account-analysis] fill sections failed", e instanceof Error ? e.name : "error");
        }
      }
    }
    // Бренд-профиль показываем сразу, упаковка дописывается следом.
    const packaging: PackagingState | null = packJob ? { status: "running", startedAt: packStart, goal, report: null } : null;
    const stats: AnalysisStats = {
      ...summarizeReels(got.reels, got.followers),
      analyzedReels: Math.min(got.reels.length, ANALYSIS_REELS_FOR_MODEL),
      ...(deps.packaging ? { missingSections: missingAnalysisSections(fin.text) } : {}),
      ...(packaging ? { packaging } : {}),
      citedUrls: fin.cited, removedUrls: fin.removed,
      audience: got.audience, growth: got.growth.length ? got.growth : null,
      modelFallback: res.model !== ANALYSIS_MODEL,
    };
    step = "save";
    const tSave = Date.now();
    const info = runInfo(true, null);
    steps.save = Date.now() - tSave;
    info.steps = { ...steps };
    await setRow(admin, userId, key, {
      status: "completed", error: null, model: res.model, brand_profile: fin.text,
      ...(account.username ? { username: account.username } : {}), analyzed_at: deps.now().toISOString(), stats: { ...stats, run: info },
    });
    await import("./author-unpack.server")
      .then((m) => m.seedMemoryPortraitIfEmpty(userId, fin.text))
      .catch(() => false);
    steps.save = Date.now() - tSave;
    logRun(info, res.model);
    if (packJob) await storePackaging(admin, userId, key, packStart, await packJob);
    return "completed";
  } catch (e) {
    const c = classifyAnalysisError(e, step);
    const code = c.kind === "timeout" ? "timeout" : step === "llm" && e && typeof e === "object" && "status" in e ? "ai_" + String((e as { status: unknown }).status) : "error";
    console.error("[account-analysis] job failed", code, c.kind);
    return await failRun(c.kind, code, c.message);
  }
}

/** Черновик для показа: те же правила ссылок и тире, что у итогового текста. */
function sanitizePartial(text: string, allowed: string[]): string {
  try {
    return finalizeBrandProfile(text, allowed).text;
  } catch {
    return text.slice(0, BRAND_PROFILE_MAX);
  }
}

export type StartResult =
  | { ok: true; status: "queued" }
  | { ok: false; error: "subscription" | "not_configured" | "no_key" | "no_account" | "busy" | "cooldown" | "not_ready" | "load" | "billing_unavailable"; nextAt?: string | null };

function billingUnavailable(code: string | null | undefined, kind: AnalysisFailKind | undefined): boolean {
  // ai_402 уже есть в сохранённых результатах предыдущих выпусков.
  return code === "ai_402" || kind === "billing_unavailable";
}

/** Не запускаем снова заведомо непринятый запрос при повторных кликах. После паузы нужен новый явный запуск. */
function recentBillingFailure(row: Row | null, now: Date): boolean {
  const fail = row?.stats?.run?.fail;
  if (row?.status !== "failed" || !billingUnavailable(row.error, fail?.kind)) return false;
  const age = now.getTime() - Date.parse(fail?.at ?? row.updated_at ?? row.started_at ?? "");
  return Number.isFinite(age) && age < ANALYSIS_STALE_MS;
}

/** Запуск: доступ, свой ключ, аккаунт из своего пространства, атомарный claim (раз в сутки), разбор в фоне. */
export async function startAnalysis(
  userId: string,
  deps: AnalysisDeps,
  opts: { bio?: string | null | undefined; wait?: boolean | undefined; accountId?: string | null | undefined; goal?: string | null | undefined } = {},
): Promise<StartResult> {
  const access = await deps.access(userId);
  if (access !== "ok") return { ok: false, error: access };
  const zkey = await deps.ownKey(userId);
  if (!zkey) return { ok: false, error: "no_key" };
  const latest = await latestRow(deps.admin, userId);
  if (latest.missing) return { ok: false, error: "not_ready" };
  let row = latest.row;
  let ws: Workspace;
  try {
    ws = await workspaceWithRetry(deps, zkey, userId);
  } catch {
    return { ok: false, error: "load" };
  }
  // Тот же выбор, что на экране: выбранный в переключателе профиль, иначе прошлый разбор, иначе Instagram, уже подключённый в кабинете.
  if (opts.accountId) {
    const cab = await connectedInstagramAccounts(deps.admin, userId);
    if (cab.length && !cab.some((c) => c.id === opts.accountId)) return { ok: false, error: "no_account" };
  }
  const picked = await resolveAccount(deps, userId, ws, opts.accountId ? null : row, opts.accountId ? { connectedAccountId: opts.accountId } : {});
  const account = picked.account;
  if (!account) return { ok: false, error: "no_account" };
  // Выбранный профиль не подменяем другим, если его уже нет в подключённых.
  if (opts.accountId && account.id !== opts.accountId) return { ok: false, error: "no_account" };
  const akey = accountKeyOf("instagram", account.id);
  if (!row || row.account_key !== akey) {
    const { data: own } = await deps.admin.from("account_analyses").select(ROW_COLS).eq("user_id", userId).eq("account_key", akey).maybeSingle();
    row = (own as Row | null) ?? { account_key: akey, username: account.username, bio: null, status: "connected", brand_profile: null, error: null, model: null, started_at: null, analyzed_at: null, updated_at: null, stats: null };
  }
  return queueAnalysis(deps, userId, account, zkey, row, opts);
}

async function queueAnalysis(
  deps: AnalysisDeps,
  userId: string,
  account: AnalysisAccount,
  zkey: string,
  row: Row | null,
  opts: { bio?: string | null | undefined; wait?: boolean | undefined; goal?: string | null | undefined } = {},
): Promise<StartResult> {
  const akey = accountKeyOf("instagram", account.id);
  if (recentBillingFailure(row, deps.now())) return { ok: false, error: "billing_unavailable" };
  if (row && row.status !== "connected") {
    const gate = analysisGate(row as Parameters<typeof analysisGate>[0], deps.now());
    if (!gate.ok) return { ok: false, error: gate.reason, nextAt: gate.nextAt };
  }
  const ownBio = typeof opts.bio === "string" ? opts.bio.trim().slice(0, BIO_MAX) : "";
  if (ownBio) await setRow(deps.admin, userId, akey, { bio: ownBio });
  const { data: claimed, error } = await deps.admin.rpc("account_analysis_claim", {
    p_user: userId, p_key: akey, p_username: account.username,
  });
  if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "load" };
  if (!claimed) return { ok: false, error: "busy" };
  // Загружать память и ждать модель в запросе не нужно: статус уже queued.
  const job = deps.bioSources(userId)
    .catch(() => ({ memory: null, onboarding: null }))
    .then((src) => runAnalysisJob(
      userId, account, zkey, deps,
      bioOf(row ? { ...row, bio: ownBio || row.bio } : null, src, account.username).text || ownBio || null,
      (opts.goal ?? row?.stats?.packaging?.goal ?? "").trim().slice(0, PACKAGING_GOAL_MAX),
    ))
    .catch((): AnalysisStatus => {
      console.error("[account-analysis] background job failed");
      return "failed";
    });
  if (opts.wait) await job;
  else deps.keepRunning?.(job);
  return { ok: true, status: "queued" };
}

/** Дописывает упаковку, только если строка всё ещё ждёт именно эту сборку. */
async function storePackaging(admin: SupabaseClient, userId: string, key: string, startedAt: string, next: PackagingState): Promise<void> {
  const { data } = await admin.from("account_analyses").select("status, stats").eq("user_id", userId).eq("account_key", key).maybeSingle();
  const row = data as { status: string; stats: AnalysisStats | null } | null;
  if (!row || row.status !== "completed" || row.stats?.packaging?.startedAt !== startedAt) return;
  await setRow(admin, userId, key, { stats: { ...row.stats, packaging: next } });
}

export type PackagingStartResult = { ok: true } | { ok: false; error: "subscription" | "not_configured" | "no_account" | "busy" | "cooldown" | "load" };

/** Сборка или обновление упаковки по уже сохранённому разбору этого аккаунта. */
export async function startPackaging(
  userId: string,
  deps: AnalysisDeps,
  opts: { accountId: string; goal?: string | null | undefined; wait?: boolean | undefined },
): Promise<PackagingStartResult> {
  const access = await deps.access(userId);
  if (access !== "ok") return { ok: false, error: access };
  if (!deps.packaging) return { ok: false, error: "not_configured" };
  const admin = deps.admin;
  const key = accountKeyOf("instagram", opts.accountId);
  const cab = await connectedInstagramAccounts(admin, userId);
  const live = cab.find((c) => c.id === opts.accountId);
  if (cab.length && !live) return { ok: false, error: "no_account" };
  const [a, r] = await Promise.all([
    admin.from("account_analyses").select(ROW_COLS).eq("user_id", userId).eq("account_key", key).maybeSingle(),
    admin.from("account_reels").select("media_id, permalink, caption, published_at, views, reach, saved, likes, comments, shares, avg_watch_ms")
      .eq("user_id", userId).eq("account_key", key).order("published_at", { ascending: false }).limit(ANALYSIS_REELS_STORED),
  ]);
  if (a.error || r.error) return { ok: false, error: "load" };
  const row = a.data as Row | null;
  const reels = ((r.data ?? []) as ReelRow[]).map(toReel);
  if (!row || !reels.length || !row.brand_profile) return { ok: false, error: "no_account" };
  if (row.status !== "completed") return { ok: false, error: "busy" };
  const now = deps.now();
  const stats = (row.stats ?? {}) as AnalysisStats;
  const prev = stats.packaging ?? null;
  if (packagingRunning(prev, now.getTime())) return { ok: false, error: "busy" };
  if (prev?.status === "ready" && now.getTime() - (Date.parse(prev.finishedAt ?? prev.startedAt) || 0) < PACKAGING_COOLDOWN_MS) {
    return { ok: false, error: "cooldown" };
  }
  const username = live?.username || row.username;
  const goal = (opts.goal ?? prev?.goal ?? "").trim().slice(0, PACKAGING_GOAL_MAX);
  const startedAt = now.toISOString();
  const running: PackagingState = { status: "running", startedAt, goal, report: prev?.report ?? null };
  const { error } = await admin.from("account_analyses").update({ stats: { ...stats, packaging: running } })
    .eq("user_id", userId).eq("account_key", key).eq("status", "completed");
  if (error) return { ok: false, error: "load" };
  const call = deps.packaging;
  const job = (async (): Promise<AnalysisStatus> => {
    let next: PackagingState;
    try {
      const src = await deps.bioSources(userId).catch(() => ({ memory: null, onboarding: null }));
      const { input } = buildAnalysisInput({
        username, followers: stats.followers ?? null, reels, bio: bioOf(row, src, username).text || null,
        audience: stats.audience ?? null, growth: stats.growth ?? [],
      });
      const { generatePackaging } = await import("./account-packaging.server");
      const report = await generatePackaging(call, {
        userId, goal, baseline: packagingBaseline(reels),
        input: input + "\n\nБРЕНД-ПРОФИЛЬ АККАУНТА:\n" + withLiveHandle(row.brand_profile ?? "", username),
      });
      next = { status: "ready", startedAt, finishedAt: deps.now().toISOString(), goal, report };
    } catch (e) {
      console.error("[account-packaging] job failed", e instanceof Error ? e.name : "error");
      next = { status: "failed", startedAt, finishedAt: deps.now().toISOString(), goal, report: prev?.report ?? null };
    }
    await storePackaging(admin, userId, key, startedAt, next).catch(() => undefined);
    return "completed";
  })();
  if (opts.wait) await job;
  else deps.keepRunning?.(job);
  return { ok: true };
}

type SavedAnalysis = NonNullable<ReturnType<typeof analysisViewOf>>;

function plainAnalysisLine(text: string): string {
  return stripAnalysisLabels(text).replace(/!?\[([^\]]*)\]\s*\(([^)]*)\)/gu, (_match, label: string, href: string) => (
    /^(?:https?:\/\/)/iu.test(href.trim()) ? label : ""
  ))
    .replace(/(?:https?:\/\/|cabinet:)[^\s)]+/giu, "")
    .replace(/[–—]/gu, "-")
    .replace(/[\x00-\x1f#*_`<>\[\]]/gu, "")
    .replace(/\(\s*\)/gu, "")
    .replace(/^\s*[-+•]+\s*/gu, "")
    .replace(/\s+([,.;:!?])/gu, "$1")
    .replace(/\s+/gu, " ").trim();
}

/** Короткий фрагмент для чата: заканчиваем на целом предложении или ставим многоточие. */
function clientAnalysisExcerpt(text: string, max = 240): string {
  if (text.length <= max) return text;
  const part = text.slice(0, max);
  let end = -1;
  for (const m of part.matchAll(/[.!?](?:\s|$)/gu)) {
    if ((m.index ?? 0) >= 40) end = (m.index ?? 0) + 1;
  }
  if (end > 0) return part.slice(0, end).trim();
  return clampProfile(text, max - 3).replace(/[,:;\s-]+$/u, "") + "...";
}

/** Короткая сводка из сохранённого разбора. Не отправляет новый запрос к модели. */
function analysisChatSummary(analysis: SavedAnalysis, username: string | null, lang: ChatAnalysisLang): string {
  const ru = lang === "ru";
  const safeNick = normalizeNick(username);
  const title = ru ? `Разбор ${safeNick ? "@" + safeNick : "выбранного аккаунта"}`
    : `Analysis of ${safeNick ? "@" + safeNick : "the selected account"}`;
  const format = new Intl.NumberFormat(ru ? "ru-RU" : "en-US");
  const values = [
    [analysis.stats.reels, ru ? "Роликов в разборе" : "Reels analyzed"],
    [analysis.stats.views, ru ? "Просмотров" : "Views"],
    [analysis.stats.saved, ru ? "Сохранений" : "Saves"],
  ] as const;
  const metrics = values.flatMap(([n, label]) => typeof n === "number" && Number.isFinite(n) && n >= 0
    ? [`${label}: ${format.format(n)}`] : []);
  const lines = analysis.brandProfile.split(/\r?\n/u);
  // Сохранённый бренд-профиль использует нумерованную структуру analysisInstructions.
  const section = (n: number) => {
    const heading = lines.findIndex((line) => new RegExp(`^\\s*[#* ]*${n}[.)]\\s`, "u").test(line));
    if (heading < 0) return "";
    for (const line of lines.slice(heading + 1)) {
      if (/^\s*[#* ]*\d+[.)]\s/u.test(line)) break;
      const clean = stripAnalysisLabels(plainAnalysisLine(line));
      if (clean) return clientAnalysisExcerpt(clean);
    }
    return "";
  };
  const working = section(3);
  const next = section(8);
  const excerpt = !working && !next ? lines.map(plainAnalysisLine).find((line) => line.length > 30 && !/^\d+[.)]\s/u.test(line)) : undefined;
  return [
    title,
    metrics.join(" · "),
    working && `${ru ? "Что заходит" : "What works"}: ${working}`,
    next && `${ru ? "Что попробовать" : "What to try"}: ${next}`,
    excerpt ? clientAnalysisExcerpt(stripAnalysisLabels(excerpt)) : "",
  ].filter(Boolean).join("\n");
}

function chatStatus(accountId: string, username: string | null, view: SavedAnalysis | null, lang: ChatAnalysisLang): ChatAccountAnalysis {
  if (!view || view.status === "connected") return { accountId, state: "idle" };
  if (view.status === "queued" || view.status === "running") {
    const run = view.stats.run;
    const stage: OkiAnalysisStage = view.status === "queued" ? "checking"
      : run?.stage === "writing" || run?.partial ? "writing" : "fetching";
    return { accountId, state: "pending", startedAt: view.startedAt, stage };
  }
  if (view.status === "completed" && view.brandProfile.trim()) {
    return { accountId, state: "ready", analyzedAt: view.analyzedAt, username: normalizeNick(username), summary: analysisChatSummary(view, username, lang) };
  }
  const kind = view.stats.run?.fail?.kind;
  if (billingUnavailable(view.error, kind)) {
    // При сбое новый текст хранится в stats.run.partial, не в brand_profile. Не используем
    // ни частичный результат, ни другую строку: view уже прочитан по user_id + точному account_key.
    const previous = view.analyzedAt && Number.isFinite(Date.parse(view.analyzedAt)) && view.brandProfile.trim()
      ? { analyzedAt: view.analyzedAt, summary: analysisChatSummary(view, username, lang) }
      : null;
    return { accountId, state: "failed", reason: "billing_unavailable", ...(previous ? { previous } : {}) };
  }
  return {
    accountId, state: "failed",
    reason: kind === "timeout" || view.error === "stale" || view.error === "timeout" ? "timeout"
      : kind === "provider" || view.error?.startsWith("reels_") ? "provider" : "analysis",
  };
}

async function selectedLink(db: SupabaseClient, userId: string, accountId: string): Promise<{ username: string | null } | null> {
  const local = await db.from("social_accounts").select("username")
    .eq("user_id", userId).eq("platform", "instagram").eq("zernio_account_id", accountId).maybeSingle();
  if (local.error && !missingTable(local.error)) throw new Error("account link unavailable");
  if (local.data) return { username: typeof local.data["username"] === "string" ? local.data["username"] : null };
  // Основной Instagram до миграции 0046. Это тот же запрошенный ID, а не первый аккаунт.
  const legacy = await db.from("profiles").select("instagram_username")
    .eq("user_id", userId).eq("zernio_account_id", accountId).maybeSingle();
  if (legacy.error) throw new Error("legacy account link unavailable");
  return legacy.data
    ? { username: typeof legacy.data["instagram_username"] === "string" ? legacy.data["instagram_username"] : null }
    : null;
}

const CHAT_ACCOUNT_VERIFY_TIMEOUT_MS = 10_000;

async function verifiedChatAccount(deps: AnalysisDeps, key: string, userId: string, accountId: string): Promise<AnalysisAccount | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const verification = deps.selectedInstagram
      ? deps.selectedInstagram(key, userId, accountId)
      : deps.workspace(key, userId).then((ws) => ws.accounts.find((acc) => acc.id === accountId) ?? null);
    const account = await Promise.race([
      verification,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DOMException("Account verification timed out", "TimeoutError")), CHAT_ACCOUNT_VERIFY_TIMEOUT_MS);
      }),
    ]);
    return account?.id === accountId ? account : null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Чат принимает только явный ID привязанного Instagram. Ни последняя строка, ни ник не служат запасным выбором. */
export async function chatAccountAnalysis(
  db: SupabaseClient,
  userId: string,
  deps: AnalysisDeps,
  input: ChatAnalysisInput,
): Promise<ChatAccountAnalysis> {
  const { accountId, action, lang } = input;
  try {
    const access = await deps.access(userId);
    if (access !== "ok") return { accountId, state: "unavailable", reason: access };
    const selected = await selectedLink(db, userId, accountId);
    if (!selected) return { accountId, state: "unavailable", reason: "no_account" };
    const read = () => db.from("account_analyses").select(ROW_COLS)
      .eq("user_id", userId).eq("account_key", accountKeyOf("instagram", accountId)).maybeSingle();
    const stored = await read();
    if (stored.error) return { accountId, state: "unavailable", reason: missingTable(stored.error) ? "not_ready" : "load" };
    const row = stored.data as Row | null;
    const now = deps.now();
    const current = chatStatus(accountId, selected.username, liveView(analysisViewOf(row, now), selected.username), lang);
    if (action === "status" || current.state === "pending" || recentBillingFailure(row, now)) return current;
    if (current.state === "ready" && current.analyzedAt) {
      const age = now.getTime() - Date.parse(current.analyzedAt);
      if (Number.isFinite(age) && age < ANALYSIS_COOLDOWN_MS) return current;
    }
    const key = await deps.ownKey(userId);
    if (!key) return { accountId, state: "unavailable", reason: "no_key" };
    const account = await verifiedChatAccount(deps, key, userId, accountId);
    if (!account) return { accountId, state: "unavailable", reason: "no_account" };
    const queued = await queueAnalysis(deps, userId, account, key, row);
    if (queued.ok) return { accountId, state: "pending", startedAt: deps.now().toISOString() };
    if (queued.error === "billing_unavailable") return { accountId, state: "failed", reason: "billing_unavailable" };
    if (queued.error === "busy" || queued.error === "cooldown") {
      // Другой таб/ручной экран уже мог завершить задачу между чтением и атомарным claim.
      const newer = await read();
      if (newer.error) return { accountId, state: "unavailable", reason: "load" };
      const latest = chatStatus(accountId, selected.username, liveView(analysisViewOf(newer.data as Row | null, deps.now()), selected.username), lang);
      if (latest.state !== "idle") return latest;
      if (queued.error === "busy") return { accountId, state: "pending", startedAt: null };
      return { accountId, state: "unavailable", reason: "cooldown", nextAt: queued.nextAt ?? null };
    }
    return { accountId, state: "unavailable", reason: queued.error };
  } catch (e) {
    console.error("[account-analysis] chat request failed", e instanceof Error ? e.name : "error");
    return { accountId, state: "unavailable", reason: "load" };
  }
}

/** Человек правит текст сам: только своя строка (RLS), до 10 000 символов. */
export async function saveBrandProfileText(db: SupabaseClient, userId: string, accountKey: string, text: unknown): Promise<{ ok: true } | { ok: false; error: "too_long" | "bad" | "load" }> {
  const v = validateBrandProfile(text);
  if (!v.ok) return v;
  const { data, error } = await db
    .from("account_analyses")
    .update({ brand_profile: v.text, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("account_key", accountKey)
    .select("account_key");
  if (error || !data?.length) return { ok: false, error: "load" };
  return { ok: true };
}
