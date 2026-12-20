import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSelectedInstagramContext } from "./author-context.server";
import type { AuthorContextInput } from "./author-context";
import { hooksForPrompt, loadRecentHooks, loadUnpackProfile } from "./unpack.server";
import { manualScenarioBriefError } from "./production-text-brief";

// A completed analysis can still be viewed later, but do not use old observations in
// a fresh Production prompt. The 15-minute analysis stale threshold is for running jobs.
const PRODUCTION_ANALYSIS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function loadRecentProductionInstagramContext(
  db: SupabaseClient, req: AuthorContextInput & { accountId: string },
) {
  return loadSelectedInstagramContext(db, req, { now: Date.now, maxAge: PRODUCTION_ANALYSIS_MAX_AGE_MS });
}

type Input = {
  manualScenario?: boolean | undefined;
  accountId?: string | null | undefined;
  niche?: string | null;
  nicheSubtype?: string;
  product?: string;
  audience?: string;
  about?: string;
  notes?: readonly string[];
  lang: "ru" | "en";
};

export function hasProductionTextBrief(input: Input): boolean {
  return [input.nicheSubtype, input.product, input.about, ...(input.notes ?? [])]
    .some((value) => typeof value === "string" && value.trim().length > 0);
}

/** Browser requests say null deliberately for the user's own profile. Old clients
 * which omit the field keep their primary handle and own history as before. */
export async function loadProductionTextContext(
  db: SupabaseClient | undefined,
  userId: string,
  input: Input,
  format: "hook" | "script",
  opts: { history?: boolean; handle?: boolean } = {},
) {
  if (typeof input.accountId === "string") {
    const chosen = db
      ? await loadRecentProductionInstagramContext(db, {
          userId, accountId: input.accountId, format, purpose: "generation", lang: input.lang,
        })
      : null;
    const unpack = chosen && input.manualScenario !== true ? (await loadUnpackProfile(userId)) ?? null : null;
    return {
      unpack,
      history: [] as string[],
      recent: [] as string[],
      handle: opts.handle ? chosen?.handle ?? "" : "",
      promptContext: chosen?.author?.input ?? "",
      fallbackTopic: chosen?.author?.facts.topic ?? "",
      fallbackAudience: chosen?.author?.facts.audience ?? "",
      accountUnavailable: !chosen,
      needsBrief: Boolean(chosen && !chosen.author && !unpack && !hasProductionTextBrief(input)),
    };
  }
  const manualBrief = input.accountId === null && input.manualScenario === true;
  const [unpack, recent] = await Promise.all([
    manualBrief ? null : loadUnpackProfile(userId),
    opts.history && input.accountId === undefined ? loadRecentHooks(userId) : Promise.resolve([] as string[]),
  ]);
  let handle = "";
  if (opts.handle && input.accountId === undefined && db) {
    try {
      const row = await db.from("profiles").select("instagram_username").eq("user_id", userId).maybeSingle();
      if (!row.error) handle = String(row.data?.["instagram_username"] ?? "").replace(/^@+/, "").trim();
    } catch { /* Older clients continue without a handle. */ }
  }
  let promptContext = "";
  if (!manualBrief) {
    try {
      const memory = await (await import("./author-unpack.server")).loadMemoryPortrait(userId);
      const { memoryPortraitPromptLine } = await import("./memory-portrait");
      promptContext = memoryPortraitPromptLine(memory.text);
    } catch {
      promptContext = "";
    }
  }
  return {
    unpack, recent, history: hooksForPrompt(recent), handle, promptContext,
    fallbackTopic: "", fallbackAudience: "", accountUnavailable: false, needsBrief: false,
    manualBriefError: manualBrief ? manualScenarioBriefError(input.product ?? "", input.audience ?? "", input.lang) : null,
  };
}

export function productionTextContextError(
  context: { accountUnavailable: boolean; needsBrief: boolean; manualBriefError?: string | null | undefined }, lang: Input["lang"],
): string | null {
  if (context.manualBriefError) return context.manualBriefError;
  if (context.accountUnavailable) return lang === "en"
    ? "This Instagram account is unavailable. Choose a connected account or continue without one."
    : "Этот Instagram-аккаунт недоступен. Выбери подключённый аккаунт или продолжи без аккаунта.";
  if (!context.needsBrief) return null;
  return lang === "en"
    ? "No recent analysis is available for this account. Add a topic or product and who it's for to prepare your text."
    : "Свежего разбора для этого аккаунта нет. Укажи тему или продукт и для кого он, чтобы подготовить текст.";
}
