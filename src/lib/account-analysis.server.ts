/**
 * «Разбор аккаунта» на сервере: доступ, запуск (раз в сутки), сбор рилсов из сервиса публикации, вызов модели и запись итога.
 * Модель зовём тем же серверным путём, что и OKI (ai-client.server.ts: ключ и релей уже настроены на сервере сайта).
 * Ключи нигде не логируем; в базу и наружу уходят только коды ошибок.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ANALYSIS_MODEL,
  ANALYSIS_REELS_STORED,
  accountKeyOf,
  analysisGate,
  analysisInstructions,
  buildAnalysisInput,
  effectiveStatus,
  finalizeBrandProfile,
  followersFromAnalytics,
  parseAnalyticsPosts,
  sortReelsDesc,
  summarizeReels,
  validateBrandProfile,
  type AnalysisReel,
  type AnalysisRow,
  type AnalysisStatus,
} from "./account-analysis";

export type AnalysisAccess = "ok" | "subscription" | "not_configured";
export type AnalysisAccount = { id: string; username: string | null };

export type AccountAnalysisView =
  | { ok: false; error: "load" }
  | {
      ok: true;
      access: AnalysisAccess;
      account: AnalysisAccount | null;
      persistable: boolean;
      analysis: {
        status: AnalysisStatus;
        brandProfile: string;
        error: string | null;
        analyzedAt: string | null;
        nextAt: string | null;
        stats: Record<string, number | null>;
      } | null;
      reels: AnalysisReel[];
    };

export type ModelCall = (p: { userId: string; instructions: string; input: string }) => Promise<{ text: string; model: string }>;
export type ReelsFetch = (userId: string, accountId: string) => Promise<
  { state: "ok"; reels: AnalysisReel[]; followers: number | null } | { state: "no_key" | "not_connected" | "pending" | "unavailable" }
>;

export type AnalysisDeps = {
  admin: SupabaseClient;
  access: (userId: string) => Promise<AnalysisAccess>;
  fetchReels: ReelsFetch;
  callModel: ModelCall;
  now: () => Date;
};

function missingTable(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  return ["PGRST205", "42P01"].includes(error.code ?? "") || /does not exist|could not find the table/i.test(error.message ?? "");
}

/** Доступ - та же проверка, что у OKI (подписка или владелец, ключ ИИ на сервере). */
export async function realAccess(userId: string): Promise<AnalysisAccess> {
  const { checkOkiAccess } = await import("./oki-gate.server");
  const block = await checkOkiAccess(userId);
  return block ?? "ok";
}

/** Модель разбора; если сервер ИИ её не знает (400/404) - модель по умолчанию. */
export const realCallModel: ModelCall = async ({ userId, instructions, input }) => {
  const ai = await import("./ai-client.server");
  const messages = [
    { role: "system" as const, content: instructions },
    { role: "user" as const, content: input },
  ];
  const ask = (model: string) =>
    ai.xaiChatText({ userId, kind: "account-analysis", messages, model, maxTokens: 12_000, timeoutMs: 300_000 });
  try {
    return { text: await ask(ANALYSIS_MODEL), model: ANALYSIS_MODEL };
  } catch (e) {
    if (e instanceof ai.XaiHttpError && (e.status === 400 || e.status === 404)) {
      const fallback = ai.okiXaiModel();
      console.warn("[account-analysis] model fallback", JSON.stringify({ from: ANALYSIS_MODEL, to: fallback, status: e.status }));
      return { text: await ask(fallback), model: fallback };
    }
    throw e;
  }
};

/** Рилсы аккаунта: до 3 страниц по 50 за последний год. */
export const realFetchReels: ReelsFetch = async (userId, accountId) => {
  const { zernioKeyOf } = await import("./zernio-key.server");
  const { listAccountAnalytics, zernioMetricsState } = await import("./zernio.server");
  const key = await zernioKeyOf(userId);
  if (!key) return { state: "no_key" };
  const fromDate = new Date(Date.now() - 365 * 24 * 3600_000).toISOString().slice(0, 10);
  const reels: AnalysisReel[] = [];
  let followers: number | null = null;
  for (let page = 1; page <= 3; page++) {
    const res = await listAccountAnalytics(key, accountId, { page, limit: 50, fromDate });
    const state = zernioMetricsState(res.status, res.body);
    if (state !== "ok") {
      if (page === 1) return { state: state === "pending" ? "pending" : state === "not_connected" ? "not_connected" : "unavailable" };
      break;
    }
    followers = followers ?? followersFromAnalytics(res.body, accountId);
    reels.push(...parseAnalyticsPosts(res.body));
    const pages = Number((res.body["pagination"] as { pages?: unknown } | undefined)?.pages ?? 1);
    if (!Number.isFinite(pages) || page >= pages || reels.length >= ANALYSIS_REELS_STORED) break;
  }
  return { state: "ok", reels: sortReelsDesc(reels).slice(0, ANALYSIS_REELS_STORED), followers };
};

export async function realDeps(): Promise<AnalysisDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { admin: supabaseAdmin as unknown as SupabaseClient, access: realAccess, fetchReels: realFetchReels, callModel: realCallModel, now: () => new Date() };
}

/** Основной Instagram человека (или выбранный из его списка). */
export async function pickAccount(admin: SupabaseClient, userId: string, accountId?: string | null | undefined): Promise<AnalysisAccount | null> {
  const { loadSocialAccounts } = await import("./social-accounts.server");
  const { items } = await loadSocialAccounts(admin, userId);
  const ig = items.filter((i) => i.platform === "instagram");
  const hit = (accountId ? ig.find((i) => i.id === accountId) : null) ?? ig.find((i) => i.primary) ?? ig[0];
  return hit ? { id: hit.id, username: hit.username || null } : null;
}

const ROW_COLS = "status, brand_profile, error, model, started_at, analyzed_at, updated_at, stats";

type ReelRow = {
  media_id: string; permalink: string | null; caption: string | null; published_at: string | null;
  views: number | null; reach: number | null; saved: number | null; likes: number | null; comments: number | null; shares: number | null;
};

const toReel = (r: ReelRow): AnalysisReel => ({
  mediaId: r.media_id, permalink: r.permalink, caption: r.caption ?? "", publishedAt: r.published_at,
  views: r.views === null ? null : Number(r.views), reach: r.reach === null ? null : Number(r.reach),
  saved: r.saved === null ? null : Number(r.saved), likes: r.likes === null ? null : Number(r.likes),
  comments: r.comments === null ? null : Number(r.comments), shares: r.shares === null ? null : Number(r.shares),
});

/** Экран: доступ, аккаунт, разбор и рилсы. Платный экран - только при access ok. */
export async function loadAnalysisView(db: SupabaseClient, userId: string, deps: AnalysisDeps, accountId?: string | null | undefined): Promise<AccountAnalysisView> {
  try {
    const access = await deps.access(userId);
    const account = await pickAccount(deps.admin, userId, accountId);
    if (access !== "ok" || !account) return { ok: true, access, account, persistable: true, analysis: null, reels: [] };
    const key = accountKeyOf("instagram", account.id);
    const [a, r] = await Promise.all([
      db.from("account_analyses").select(ROW_COLS).eq("user_id", userId).eq("account_key", key).maybeSingle(),
      db.from("account_reels").select("media_id, permalink, caption, published_at, views, reach, saved, likes, comments, shares")
        .eq("user_id", userId).eq("account_key", key).order("published_at", { ascending: false }).limit(ANALYSIS_REELS_STORED),
    ]);
    if (missingTable(a.error) || missingTable(r.error)) return { ok: true, access, account, persistable: false, analysis: null, reels: [] };
    if (a.error || r.error) return { ok: false, error: "load" };
    const row = a.data as AnalysisRow | null;
    const now = deps.now();
    const gate = analysisGate(row, now);
    return {
      ok: true,
      access,
      account,
      persistable: true,
      analysis: row
        ? {
            status: effectiveStatus(row, now) ?? row.status,
            brandProfile: row.brand_profile ?? "",
            error: effectiveStatus(row, now) === "failed" ? (row.error ?? "stale") : null,
            analyzedAt: row.analyzed_at,
            nextAt: gate.ok ? null : gate.nextAt,
            stats: (row.stats ?? {}) as Record<string, number | null>,
          }
        : null,
      reels: ((r.data ?? []) as ReelRow[]).map(toReel),
    };
  } catch (e) {
    console.error("[account-analysis] view failed", e instanceof Error ? e.name : "error");
    return { ok: false, error: "load" };
  }
}

export type StartResult =
  | { ok: true; status: "queued" }
  | { ok: false; error: "subscription" | "not_configured" | "no_account" | "busy" | "cooldown" | "not_ready" | "load"; nextAt?: string | null };

async function setRow(admin: SupabaseClient, userId: string, key: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from("account_analyses").update({ ...patch, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("account_key", key);
  if (error) console.error("[account-analysis] row update failed", error.code ?? "error");
}

/** Сам разбор: рилсы → база → модель → бренд-профиль. Ошибка - status failed с кодом. */
export async function runAnalysisJob(userId: string, account: AnalysisAccount, deps: AnalysisDeps): Promise<AnalysisStatus> {
  const key = accountKeyOf("instagram", account.id);
  const admin = deps.admin;
  try {
    await setRow(admin, userId, key, { status: "running" });
    const got = await deps.fetchReels(userId, account.id);
    if (got.state !== "ok") {
      await setRow(admin, userId, key, { status: "failed", error: "reels_" + got.state });
      return "failed";
    }
    const fetchedAt = deps.now().toISOString();
    if (got.reels.length) {
      const { error } = await admin.from("account_reels").upsert(
        got.reels.map((r) => ({
          user_id: userId, account_key: key, media_id: r.mediaId, permalink: r.permalink, caption: r.caption || null,
          published_at: r.publishedAt, views: r.views, reach: r.reach, saved: r.saved, likes: r.likes,
          comments: r.comments, shares: r.shares, fetched_at: fetchedAt,
        })),
        { onConflict: "user_id,account_key,media_id" },
      );
      if (error) console.error("[account-analysis] reels upsert failed", error.code ?? "error");
    }
    if (!got.reels.length) {
      await setRow(admin, userId, key, { status: "failed", error: "no_reels" });
      return "failed";
    }
    const { input, allowed } = buildAnalysisInput({ username: account.username, followers: got.followers, reels: got.reels });
    const res = await deps.callModel({ userId, instructions: analysisInstructions(), input });
    const fin = finalizeBrandProfile(res.text, allowed);
    if (fin.text.trim().length < 200) {
      await setRow(admin, userId, key, { status: "failed", error: "empty_answer", model: res.model });
      return "failed";
    }
    await setRow(admin, userId, key, {
      status: "completed",
      error: null,
      model: res.model,
      brand_profile: fin.text,
      analyzed_at: deps.now().toISOString(),
      stats: { ...summarizeReels(got.reels, got.followers), citedUrls: fin.cited, removedUrls: fin.removed },
    });
    return "completed";
  } catch (e) {
    const code = e && typeof e === "object" && "status" in e ? "ai_" + String((e as { status: unknown }).status) : "error";
    console.error("[account-analysis] job failed", code);
    await setRow(admin, userId, key, { status: "failed", error: code });
    return "failed";
  }
}

/** Запуск: доступ, аккаунт, атомарный claim (раз в сутки), разбор в фоне. */
export async function startAnalysis(
  userId: string,
  deps: AnalysisDeps,
  opts: { accountId?: string | null | undefined; wait?: boolean | undefined } = {},
): Promise<StartResult> {
  const access = await deps.access(userId);
  if (access !== "ok") return { ok: false, error: access };
  const account = await pickAccount(deps.admin, userId, opts.accountId);
  if (!account) return { ok: false, error: "no_account" };
  const key = accountKeyOf("instagram", account.id);
  const { data: prev, error: prevErr } = await deps.admin.from("account_analyses").select(ROW_COLS).eq("user_id", userId).eq("account_key", key).maybeSingle();
  if (missingTable(prevErr)) return { ok: false, error: "not_ready" };
  const gate = analysisGate((prev as AnalysisRow | null) ?? null, deps.now());
  if (!gate.ok) return { ok: false, error: gate.reason, nextAt: gate.nextAt };
  const { data: claimed, error } = await deps.admin.rpc("account_analysis_claim", { p_user: userId, p_key: key, p_username: account.username });
  if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "load" };
  if (!claimed) return { ok: false, error: "busy" };
  const job = runAnalysisJob(userId, account, deps);
  if (opts.wait) await job;
  else void job;
  return { ok: true, status: "queued" };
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
