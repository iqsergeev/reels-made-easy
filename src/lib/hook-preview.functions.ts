import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { productionTextAccountId } from "./production-text-source";
import { z } from "zod";
import { NICHE_IDS } from "./cabinet-content";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, finalizeHooks, normalizeCodeWord, optionalReward, templateHooks } from "./hook-text";
import { isMissingRpc } from "./reel-batches.functions";
import { applyCodeWords } from "./code-words";
import { ABOUT_MAX } from "./brief-infer";
import { freshHooks } from "./unpack";
import { explicitBriefHookFallback } from "./hook-brief-fallback";
import { HOOK_ANGLES, backingHookTopicFromReport, type HookAngle } from "./offline-backing-hooks";

const nicheEnum = z.enum(NICHE_IDS);

const input = z.object({
  accountId: productionTextAccountId,
  manualScenario: z.literal(true).optional(),
  workshopPatterns: z.literal(true).optional(),
  niche: nicheEnum.nullable(),
  nicheSubtype: z.string().max(200).default(""),
  codeWord: z.string().max(CODE_WORD_MAX * 2),
  product: z.string().max(200).default(""),
  audience: z.string().max(200).default(""),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: z.array(z.string().max(300)).max(5).default([]),
  about: z.string().max(ABOUT_MAX).default(""),
  /** Режим «своё слово на каждый ролик»: слово для каждой подложки по порядку. */
  codeWords: z.array(z.string().max(CODE_WORD_MAX * 2)).max(10).optional(),
  lang: z.enum(["ru", "en"]).default("ru"),
  count: z.number().int().min(1).max(10),
})
  .refine((data) => !data.manualScenario || data.accountId === null, "Invalid manual brief source")
  .refine((data) => !data.workshopPatterns || (typeof data.accountId === "string" && !data.manualScenario),
    "Workshop patterns require a selected account");

/** Хуки для предпросмотра перед сборкой: через AI gateway, при сбое - заготовки направления.
 *  Призыв с кодовым словом в хук не входит: он только в подписи к ролику. */
export const generateHookPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => hookPreviewFor(context.userId, data, context.supabase as unknown as SupabaseClient));

export type HookPreviewInput = z.output<typeof input>;
export const hookPreviewInput = input;

/** Хуки для предпросмотра: их же зовёт MCP-сервер (те же проверки распаковки и тарифа). */
export async function hookPreviewFor(userId: string, data: HookPreviewInput, db?: SupabaseClient) {
    const context = { userId };
    const explicitOnly = typeof data.accountId === "string" || data.manualScenario === true;
    const codeWord = explicitOnly ? "" : normalizeCodeWord(data.codeWord);
    const opts = {
      niche: explicitOnly ? null : data.niche,
      codeWord,
      count: data.count,
      lang: data.lang,
      tone: data.tone,
    };
    const words = explicitOnly ? undefined : data.codeWords?.map((w) => (w.trim() ? normalizeCodeWord(w) : codeWord));
    const perReel = (hooks: string[]) => applyCodeWords(hooks, codeWord, words, data.lang, data.tone);
    // Полная распаковка обязательна для генерации хуков (0050). Нет миграции или сбой - не блокируем.
    const { requireUnpack, requireCabinet } =
      await import("./unpack.server");
    // Генерация хуков в Студии - только когда экспресс-распаковка пройдена целиком.
    const blocked =
      (await requireUnpack(context.userId, data.lang)) ??
      (await requireCabinet(context.userId, data.lang));
    if (blocked) {
      return {
        hooks: [] as string[],
        codeWord,
        source: "templates" as const,
        unpackRequired: true as const,
        error: blocked.error,
      };
    }
    const { loadProductionTextContext, productionTextContextError } =
      await import("./production-text-context.server");
    const scoped = await loadProductionTextContext(db, context.userId, explicitOnly
      ? { ...data, niche: null, nicheSubtype: "", about: "", notes: [] } : data, "hook", { history: true });
    if (data.workshopPatterns) {
      const issue = scoped.accountUnavailable ? productionTextContextError(scoped, data.lang) : null;
      if (issue || !scoped.promptContext) return {
        hooks: [] as string[], codeWord: "", source: "templates" as const,
        ...(issue ? { error: issue } : {}),
      };
      const topic = backingHookTopicFromReport(scoped.fallbackTopic);
      let winners: HookAngle[] = [];
      if (db && data.accountId && topic !== "general") {
        try {
          const { accountKeyOf } = await import("./account-analysis");
          const { winningAngles } = await import("./backing-performance");
          const result = await db.from("account_reels").select("caption,views,published_at,fetched_at")
            .eq("user_id", userId).eq("account_key", accountKeyOf("instagram", data.accountId))
            .order("published_at", { ascending: false }).limit(100);
          if (!result.error) winners = winningAngles(result.data ?? [], Date.now());
        } catch { /* Missing analytics never create a performance label. */ }
      }
      let angles: HookAngle[] = [];
      try {
        const { generateBriefHooks } = await import("./niche-hooks.server");
        const raw = await generateBriefHooks({
          niche: null, product: "", audience: "", codeWord: "", unpack: null, notes: [], about: "",
          tone: data.tone, lang: data.lang, promptContext: scoped.promptContext,
        }, Math.min(data.count, HOOK_ANGLES.length), { workshopPatternsOnly: true, maxRetries: 0 });
        angles = [...new Set(raw.filter((value): value is HookAngle =>
          typeof value === "string" && HOOK_ANGLES.includes(value as HookAngle)))];
      } catch { /* Failure stays on the editorial bank, without another call. */ }
      return {
        hooks: [] as string[], codeWord: "", source: "templates" as const,
        ...(topic === "general" && !angles.length ? {} : { workshopHookBank: { topic, angles, ...(winners.length ? { winners } : {}) } }),
      };
    }
    const error = productionTextContextError(scoped, data.lang);
    if (error) return { hooks: [] as string[], codeWord, source: "templates" as const, error };
    const { unpack, recent, history, promptContext } = scoped;
    const { accountId: _accountId, manualScenario: _manual, workshopPatterns: _workshop, ...requestBrief } = data;
    const explicitBrief = explicitOnly
      ? { ...requestBrief, niche: null, nicheSubtype: "", about: "", notes: [] }
      : requestBrief;
    // Запас без повторов: с распаковкой - заготовки под человека, общие заготовки - в самом конце.
    const templates = templateHooks(data.niche, codeWord, data.count, data.lang, data.tone);
    const selectingInstagram = typeof data.accountId === "string";
    const explicit = explicitBriefHookFallback({
      ...data,
      product: data.product.trim() || scoped.fallbackTopic,
      audience: data.audience.trim() || scoped.fallbackAudience,
    });
    const reserve = explicit.length ? explicit : explicitOnly ? [...(unpack?.hookAngles ?? [])] : [...(unpack?.hookAngles ?? []), ...templates];
    const missingScopedHooks = () => ({
      hooks: [] as string[], codeWord, source: "templates" as const,
      error: data.lang === "en"
        ? selectingInstagram ? "Could not write headlines for this account. Add a specific topic and try again."
          : "Could not write headlines for this topic. Try a more specific topic."
        : selectingInstagram ? "Не удалось написать заголовки для этого аккаунта. Укажи конкретную тему и попробуй снова."
          : "Не удалось написать заголовки по этой теме. Попробуй уточнить её.",
    });
    try {
      const { generateBriefHooks } = await import("./niche-hooks.server");
      const raw = await generateBriefHooks(
        { ...explicitBrief, codeWord, unpack, promptContext, avoid: history },
        data.count,
      );
      const strings = raw.filter((h): h is string => typeof h === "string" && h.trim().length > 0);
      const picked = freshHooks({ candidates: strings, used: recent, count: data.count, reserve });
      if (explicitOnly && picked.length < data.count) return missingScopedHooks();
      return { hooks: perReel(finalizeHooks(picked, opts)), codeWord, source: strings.length ? "ai" as const : "templates" as const, hasMemory: Boolean(unpack), hasAccountAnalysis: Boolean(promptContext) };
    } catch (e) {
      console.error(
        "hook preview generation failed, using templates",
        e instanceof Error ? e.message : e,
      );
      if (explicitOnly && explicit.length < data.count) return missingScopedHooks();
      const fallback = explicit.length
        ? finalizeHooks(freshHooks({ candidates: explicit, used: recent, count: data.count }), opts)
        : unpack
          ? finalizeHooks(freshHooks({ candidates: unpack.hookAngles, used: recent, count: data.count, reserve: templates }), opts)
          : templates;
      return {
        hooks: perReel(fallback),
        codeWord,
        source: "templates" as const,
        hasMemory: Boolean(unpack),
        hasAccountAnalysis: Boolean(promptContext),
      };
    }
}

/** Сохраняет кодовое слово «на все» и режим (одно на все / своё на каждый / без слова).
 *  Режим none нуждается в миграции 0014. Слово не обязательно. */
export const saveCodeWord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        codeWord: z.string().max(CODE_WORD_MAX * 2).optional(),
        mode: z.enum(["single", "per_reel", "none"]).optional(),
        /** Что получит подписчик; пустая строка — убрать оффер. Колонка — 0018. */
        reward: z.string().max(CODE_WORD_REWARD_MAX * 2).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    let ok = true;
    if (data.codeWord !== undefined && data.codeWord.trim()) {
      const { error } = await context.supabase.rpc("set_profile_code_word", {
        p_code_word: normalizeCodeWord(data.codeWord),
      });
      if (error) console.error("save code word failed", error.message);
      ok &&= !error;
    }
    if (data.mode) {
      const { error } = await context.supabase.rpc("set_profile_code_word_mode", { p_mode: data.mode });
      if (error) console.error("save code word mode failed", error.message);
      ok &&= !error;
    }
    if (data.reward !== undefined) {
      const { error } = await context.supabase.rpc("set_profile_code_word_reward", {
        // Пустая строка в SQL = убрать оффер (как NULL).
        p_reward: optionalReward(data.reward) || "",
      });
      if (error) {
        if (isMissingRpc(error) || /code_word_reward/i.test(error.message ?? "")) {
          console.error("save code word reward skipped, migration 0018 missing", error.message);
        } else {
          console.error("save code word reward failed", error.message);
          ok = false;
        }
      }
    }
    return { ok };
  });
