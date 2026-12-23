import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { callAiModelText } from "./ai-model-call.server";
import { CREDIT_COSTS } from "./credits";
import { debitCredits, refundCredits } from "./credits.server";
import { nicheForPrompt } from "./niche-profile";
import { loadUserFeatures } from "./user-features";
import {
  estimateYappingDurationSec,
  normalizeYappingAspectRatio,
  normalizeYappingDraftStatus,
  parseGeneratedYappingScenarios,
  sanitizeYappingCopy,
  type YappingAspectRatio,
  type YappingDraft,
  type YappingDraftInput,
  type YappingGeneratedScenario,
  type YappingScenarioCount,
  type YappingTopicMode,
} from "./yapping-drafts";

type DraftRow = {
  id: string;
  user_id: string;
  title: string;
  script_text: string;
  duration_sec: number;
  aspect_ratio: string;
  status: string;
  created_at: string;
  updated_at: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function draftsTable(): any {
  return (supabaseAdmin as unknown as { from: (table: string) => unknown }).from("yapping_drafts");
}

function rowToDraft(row: DraftRow): YappingDraft {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    scriptText: row.script_text,
    durationSec: Number.isFinite(row.duration_sec) ? row.duration_sec : estimateYappingDurationSec(row.script_text),
    aspectRatio: normalizeYappingAspectRatio(row.aspect_ratio),
    status: normalizeYappingDraftStatus(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listYappingDraftsForUser(userId: string): Promise<YappingDraft[]> {
  const { data, error } = await draftsTable()
    .select("id, user_id, title, script_text, duration_sec, aspect_ratio, status, created_at, updated_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`yapping_drafts list failed: ${error.message}`);
  return ((data ?? []) as DraftRow[]).map(rowToDraft);
}

export async function saveYappingDraftsForUser(
  userId: string,
  items: YappingDraftInput[],
): Promise<YappingDraft[]> {
  if (!items.length) return [];
  const now = new Date().toISOString();
  const rows = items.slice(0, 10).map((item) => {
    const scriptText = sanitizeYappingCopy(item.scriptText).slice(0, 4000);
    const title = sanitizeYappingCopy(item.title).slice(0, 160) || scriptText.slice(0, 90);
    return {
      user_id: userId,
      title,
      script_text: scriptText,
      duration_sec: estimateYappingDurationSec(scriptText, item.durationSec),
      aspect_ratio: normalizeYappingAspectRatio(item.aspectRatio),
      status: "draft" as const,
      updated_at: now,
    };
  });

  const { data, error } = await draftsTable()
    .insert(rows)
    .select("id, user_id, title, script_text, duration_sec, aspect_ratio, status, created_at, updated_at");
  if (error) throw new Error(`yapping_drafts insert failed: ${error.message}`);
  return ((data ?? []) as DraftRow[]).map(rowToDraft);
}

export async function markYappingDraftRecordedForUser(
  userId: string,
  draftId: string,
): Promise<YappingDraft | null> {
  const { data, error } = await draftsTable()
    .update({ status: "recorded", updated_at: new Date().toISOString() })
    .eq("id", draftId)
    .eq("user_id", userId)
    .select("id, user_id, title, script_text, duration_sec, aspect_ratio, status, created_at, updated_at")
    .maybeSingle();
  if (error) throw new Error(`yapping_drafts update failed: ${error.message}`);
  return data ? rowToDraft(data as DraftRow) : null;
}

export async function deleteYappingDraftForUser(userId: string, draftId: string): Promise<boolean> {
  const { error } = await draftsTable()
    .delete()
    .eq("id", draftId)
    .eq("user_id", userId);
  if (error) throw new Error(`yapping_drafts delete failed: ${error.message}`);
  return true;
}

export type GenerateOkiYappingInput = {
  count: YappingScenarioCount;
  aspectRatio: YappingAspectRatio;
  topicMode: YappingTopicMode;
  customTopic?: string | undefined;
  lang?: "ru" | "en" | undefined;
};

export type GenerateOkiYappingResult =
  | { ok: true; scenarios: YappingGeneratedScenario[]; aspectRatio: YappingAspectRatio }
  | { ok: false; code: "no_credits" | "failed"; message: string };

const SCENARIOS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scenarios"],
  properties: {
    scenarios: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slotLabel", "hook", "scriptText", "durationSec"],
        properties: {
          slotLabel: { type: "string" },
          hook: { type: "string" },
          scriptText: { type: "string" },
          durationSec: { type: "integer" },
        },
      },
    },
  },
} as const;

export async function generateOkiYappingScenariosForUser(
  userId: string,
  input: GenerateOkiYappingInput,
): Promise<GenerateOkiYappingResult> {
  const lang = input.lang === "en" ? "en" : "ru";
  const count: YappingScenarioCount = input.count === 3 ? 3 : 1;
  const aspectRatio = normalizeYappingAspectRatio(input.aspectRatio);
  const cost = count * CREDIT_COSTS.okiAnswer;

  let isAdmin = false;
  try {
    isAdmin = (await loadUserFeatures(supabaseAdmin, userId)).admin;
  } catch {
    isAdmin = false;
  }

  let debited = false;
  if (!isAdmin) {
    const debit = await debitCredits(supabaseAdmin, userId, cost, `yapping_scenarios_${count}`);
    if (!debit.ok) {
      return {
        ok: false,
        code: debit.reason === "insufficient" ? "no_credits" : "failed",
        message:
          debit.reason === "insufficient"
            ? lang === "en"
              ? "Not enough balance to generate right now."
              : "Недостаточно баланса для генерации. Пополни пакет в разделе «Подписка»."
            : lang === "en"
              ? "Could not start generation. Try again."
              : "Не удалось запустить генерацию. Попробуй ещё раз.",
      };
    }
    debited = true;
  }

  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("niche, niche_subtype, brief_product, brief_audience, brief_tone, about")
      .eq("user_id", userId)
      .maybeSingle();

    const p = (profile ?? {}) as Record<string, string | null | undefined>;
    const nicheLine = nicheForPrompt(p["niche"] ?? null, p["niche_subtype"] ?? null, null);
    const contextLines = [
      nicheLine ? `Ниша автора: ${nicheLine}` : "",
      p["brief_product"] ? `Продукт / тема: ${p["brief_product"]}` : "",
      p["brief_audience"] ? `Аудитория: ${p["brief_audience"]}` : "",
      p["brief_tone"] ? `Подача: ${p["brief_tone"]}` : "",
      p["about"] ? `Об авторе: ${p["about"]}` : "",
    ].filter(Boolean);

    const customTopic = sanitizeYappingCopy(input.customTopic ?? "").slice(0, 400);
    const formatHint =
      aspectRatio === "16:9"
        ? lang === "en"
          ? "Horizontal 16:9 format (YouTube / long-form talking head, 45-70 sec, calm confident pacing)"
          : "Горизонтальный формат 16:9 (YouTube / разговорное видео, 45-70 сек, живой уверенный ритм)"
        : lang === "en"
          ? "Vertical 9:16 format (Reels / Shorts, 30-45 sec, tight hook in the first 2 seconds)"
          : "Вертикальный формат 9:16 (Reels / Shorts / клипы, 30-45 сек, цепкий хук в первые 2 секунды)";

    const instructions =
      lang === "en"
        ? [
            `You write ${count} natural conversational talking-head teleprompter script(s) for xReels Yapping.`,
            `Format: ${formatHint}.`,
            count === 3
              ? "Return exactly 3 distinct scenarios for one day: Morning (personal observation), Afternoon (useful breakdown or myth-bust), Evening (reflection or honest takeaway). Use slotLabel: Morning, Afternoon, Evening."
              : "Return exactly 1 strong scenario with empty slotLabel.",
            "Rules: speak directly to 'you', short spoken sentences, line breaks for natural pauses, no stage directions, no hashtags, no markdown, no em-dashes (use '-' only). Respond strictly as JSON matching the schema.",
          ].join("\n")
        : [
            `Ты пишешь ${count === 3 ? "ровно 3 разных живых разговорных сценария на день" : "ровно 1 живой разговорный сценарий"} для телесуфлёра в xReels (Яппинг).`,
            `Формат видео: ${formatHint}.`,
            count === 3
              ? "Сделай 3 разных захода на день: 1) Утро (личное наблюдение или неожиданный поворот), 2) День (разбор частой ошибки или мифа), 3) Вечер (честный вывод или история из практики). В slotLabel укажи «Утро», «День», «Вечер»."
              : "Сделай 1 цельный сценарий, в slotLabel передай пустую строку.",
            "Правила: обращение строго на «ты», живая разговорная речь как в машине или на прогулке, короткие фразы, перенос строки там, где нужна пауза при чтении с суфлёра. Без ремарок в скобках, без хэштегов, без маркдауна, без длинного тире (используй только короткий дефис '-'). Не упоминай сторонние сервисы. В hook напиши цепкий короткий заголовок-хук (до 85 символов). В scriptText - готовый текст для чтения с камеры. Ответ - строго JSON по схеме.",
          ].join("\n");

    const userPrompt = [
      input.topicMode === "custom" && customTopic
        ? `Тема / мысль пользователя: ${customTopic}`
        : "Тема: подбери автоматически под нишу и аудиторию автора.",
      contextLines.length ? `Контекст автора:\n${contextLines.join("\n")}` : "Контекст автора: предприниматель / эксперт, ведущий личный блог.",
    ].join("\n\n");

    const raw = await callAiModelText({
      call: { surface: "responses", model: "openai/gpt-5.4-mini" },
      instructions,
      input: userPrompt,
      json: { name: "yapping_scenarios", schema: SCENARIOS_JSON_SCHEMA as unknown as Record<string, unknown> },
      maxOutputTokens: count === 3 ? 2200 : 900,
      userId,
      kind: "yapping-scenarios",
      preferOpenAi: true,
      requirePaid: false,
    });

    const scenarios = parseGeneratedYappingScenarios(raw, count, aspectRatio, lang);
    if (!scenarios.length) {
      if (debited) await refundCredits(supabaseAdmin, userId, cost, "yapping_scenarios_empty_refund");
      return {
        ok: false,
        code: "failed",
        message: lang === "en" ? "Could not generate scripts. Try again." : "Не удалось собрать сценарий. Попробуй ещё раз.",
      };
    }

    return { ok: true, scenarios, aspectRatio };
  } catch (err) {
    console.error("[yapping-scenarios] generation failed:", err instanceof Error ? err.message : err);
    if (debited) {
      await refundCredits(supabaseAdmin, userId, cost, "yapping_scenarios_error_refund").catch(() => undefined);
    }
    return {
      ok: false,
      code: "failed",
      message: lang === "en" ? "Could not generate scripts. Try again." : "Не удалось собрать сценарий. Попробуй ещё раз.",
    };
  }
}
