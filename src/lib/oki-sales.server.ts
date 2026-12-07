/**
 * Мягкая продажа OKI на сервере: контекст человека (тариф, профиль, боль, хук) и честный ответ
 * на вопрос «а что в платной?». Логика и тексты - oki-sales.ts.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSISTANT_IDENTITY_RULE, mentionsProvider } from "./cabinet-help";
import { loadAuthorRow } from "./author-unpack.server";
import { parseAuthorProfile, parseScenarios } from "./author-unpack";
import { sanitizeDashes } from "./hook-text";
import {
  EMPTY_SALES_CONTEXT,
  hasSalesResult,
  planFallbackText,
  salesContextFrom,
  salesFactsRu,
  salesTextOk,
  type SalesContext,
} from "./oki-sales";
import { hasActiveSubscription } from "./subscription";

const MODEL = "openai/gpt-6-astra";

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/**
 * Тариф и профиль человека. Не смогли проверить тариф - known=false и paid=true:
 * лучше промолчать, чем продавать платному.
 */
export async function loadSalesContext(userId: string): Promise<SalesContext> {
  try {
    const db = await admin();
    const { data, error } = await db
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return { ...EMPTY_SALES_CONTEXT, userId };
    const paid = hasActiveSubscription(
      (data as { subscription_status: string; subscription_expires_at: string | null } | null) ?? null,
    );
    if (paid) return { ...EMPTY_SALES_CONTEXT, known: true, userId, paid: true };
    const [res, reelsRes] = await Promise.all([
      loadAuthorRow(userId, db),
      db
        .from("reel_batches")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "ready"),
    ]);
    const reels = reelsRes.error ? 0 : (reelsRes.count ?? 0);
    const row = res?.row;
    const profile = row?.confirmed_at ? parseAuthorProfile(row.profile) : null;
    const scenarios = profile ? parseScenarios(row?.scenarios) : [];
    return salesContextFrom({ userId, paid: false, reels }, profile, scenarios);
  } catch (e) {
    console.error("oki sales context failed", e instanceof Error ? e.message : "error");
    return { ...EMPTY_SALES_CONTEXT, userId };
  }
}

/** Строка про человека для промпта общего ответа OKI (без выдумок: только то, что он сам сказал). */
export function salesStateLine(c: SalesContext): string {
  if (!c.known) return "тариф не удалось проверить - про платное не говори";
  if (c.paid) return "тариф: подписка активна - ничего не продавай";
  const parts = ["тариф: бесплатный"];
  if (!hasSalesResult(c)) parts.push("OKI ещё ничего для него не сделал - про платное не заговаривай вообще");
  if (c.hasProfile) {
    parts.push("профиль из распаковки подтверждён");
    if (c.pain) parts.push(`боль клиента его словами: «${c.pain}»`);
    if (c.summary) parts.push(`как OKI понял человека: ${c.summary}`);
  } else parts.push("распаковка не пройдена");
  return parts.join("; ");
}

/**
 * Ответ OKI на «а что в платной?». Честно, лично (через профиль), без давления.
 * Любой сбой или лишнее в тексте - запасной текст из фактов.
 */
export async function answerPlanQuestion(
  question: string,
  c: SalesContext,
  lang: "ru" | "en",
): Promise<string> {
  const fallback = planFallbackText(c, lang);
  if (!c.known) return fallback;
  try {
    const { generateResponse } = await import("@lovable.dev/ai-gateway");
    const person = c.paid
      ? "Человек уже на подписке: не продавай, коротко скажи, что ему доступно."
      : c.hasProfile
        ? [
            "Профиль человека (из его ответов в распаковке, ссылайся на него, ничего не добавляй от себя):",
            c.summary ? `- как ты его понял: ${c.summary}` : "",
            c.pain ? `- боль его клиента его словами: «${c.pain}»` : "",
            c.hook ? `- его хук из сценария: «${c.hook}»` : "",
          ]
            .filter(Boolean)
            .join("\n")
        : "Человек ещё не прошёл распаковку: профиля нет, не выдумывай про него ничего. Можно мягко упомянуть, что распаковка бесплатна.";
    const instructions = [
      `Ты OKI - ассистент xReels. Человек спросил про платную версию. Ответь на ${lang === "en" ? "английском" : "русском"}, на «ты», только короткое тире, 3-6 коротких предложений (можно короткий список через «-»). Бренд пиши «xReels».`,
      salesFactsRu(),
      person,
      "Сначала честно ответь на его вопрос. Потом, если есть профиль, одним предложением покажи, что это даёт именно ему. Заверши ссылкой [Подписка](cabinet:subscription) только если он спросил про цену, тариф или как получить; без вопроса «хочешь купить?» и без призывов.",
      ASSISTANT_IDENTITY_RULE,
    ].join("\n");
    const res = await generateResponse({
      model: MODEL,
      instructions,
      input: question,
      text: {
        format: {
          type: "json_schema",
          name: "oki_plan_answer",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: { answer: { type: "string" } },
            required: ["answer"],
          },
        },
      },
    });
    const r = res as unknown as {
      output_text?: string;
      output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
    };
    const raw =
      r.output_text ??
      r.output?.flatMap((o) => o.content ?? []).find((x) => x.type === "output_text")?.text ??
      "";
    const answer = sanitizeDashes((JSON.parse(raw) as { answer?: string }).answer ?? "").trim();
    if (!answer || answer.length > 1400 || mentionsProvider(answer) || !salesTextOk(answer)) return fallback;
    return answer;
  } catch (e) {
    console.error("oki plan answer failed", e instanceof Error ? e.message : "error");
    return fallback;
  }
}
