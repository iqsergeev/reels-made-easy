/**
 * Карусели (1.441): план текста (модель - только платным и админам, иначе честные заготовки), сохранение и правка.
 * Пишет только сервер (service_role), строки - в generated_content (kind = carousel). Кредиты не списываются.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ANGLES,
  ANGLE_LABELS,
  CAROUSEL_DAILY_CAP,
  CAROUSEL_MODEL_ID,
  SLIDES_MAX,
  SLIDES_MIN,
  fallbackPlan,
  normalizeDoc,
  normalizePlan,
  type CarouselAnswers,
  type PlanText,
} from "./carousel";

const answersSchema = z.object({
  topic: z.string().max(600),
  angle: z.enum(ANGLES),
  slidesCount: z.number().int().min(SLIDES_MIN).max(SLIDES_MAX),
  showUsername: z.boolean(),
  username: z.string().max(60),
  showNumbers: z.boolean(),
  ctaLast: z.boolean(),
  notes: z.string().max(1000),
});

const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["label", "slides", "cta", "caption"],
  properties: {
    label: { type: "string" },
    cta: { type: "string" },
    caption: { type: "string" },
    slides: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "subtitle"],
        properties: { title: { type: "string" }, subtitle: { type: "string" } },
      },
    },
  },
} as const;

/** Сколько планов от модели в сутки на человека (в памяти процесса). */
const PLAN_DAILY_CAP = 30;
const planCalls = new Map<string, { day: string; n: number }>();

async function aiPlan(a: CarouselAnswers, userId: string, niche: string): Promise<PlanText | null> {
  const { checkOkiAccess } = await import("./oki-gate.server");
  if ((await checkOkiAccess(userId)) !== null) return null;
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const used = planCalls.get(userId);
  const n = used && used.day === day ? used.n : 0;
  if (n >= PLAN_DAILY_CAP) return null;
  planCalls.set(userId, { day, n: n + 1 });
  const { callAiModelText } = await import("./ai-model-call.server");
  const instructions = [
    "Ты пишешь текст для карусели в Instagram на русском языке. Обращение на «ты».",
    "Ровно " + a.slidesCount + " слайдов: первый - обложка с цепляющим заголовком, последний - вывод и призыв.",
    "Заголовок слайда до 8 слов, подзаголовок 1-3 коротких предложения. Только короткое тире «-», никогда длинное.",
    "Не выдумывай цифры и исследования: если факта нет, пиши качественный тезис.",
    "label - короткая метка серии сверху слайда, 1-3 слова. cta - текст кнопки на последнем слайде, 1-2 слова.",
    "caption - подпись к посту: 2-4 абзаца и призыв сохранить или написать в комментариях.",
    "Ответ - только JSON по схеме.",
  ].join("\n");
  const input = [
    "Тема или услуга: " + (a.topic || "тема автора"),
    "Подход: " + ANGLE_LABELS[a.angle],
    niche ? "Об авторе: " + niche : "",
    a.notes ? "Пожелания: " + a.notes : "",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const text = await callAiModelText({
      call: { surface: "responses", model: "openai/gpt-5.4-mini" },
      instructions,
      input,
      json: { name: "carousel_plan", schema: PLAN_SCHEMA as unknown as Record<string, unknown> },
      maxOutputTokens: 1600,
      userId,
      kind: "carousel-plan",
    });
    return normalizePlan(JSON.parse(text), a.slidesCount);
  } catch (e) {
    console.error("carousel plan ai failed", e instanceof Error ? e.message : "error");
    return null;
  }
}

export const planCarousel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => answersSchema.parse(d))
  .handler(async ({ data, context }) => {
    let niche = "";
    try {
      const { data: p } = await context.supabase.from("profiles").select("brief_product, brief_audience").eq("user_id", context.userId).maybeSingle();
      const row = (p ?? {}) as { brief_product?: string | null; brief_audience?: string | null };
      niche = [row.brief_product, row.brief_audience].filter(Boolean).join(", ").slice(0, 300);
    } catch {
      niche = "";
    }
    const ai = await aiPlan(data, context.userId, niche);
    const plan = ai ?? fallbackPlan(data);
    return { ok: true as const, plan, ai: Boolean(ai) };
  });

const docSchema = z.object({ doc: z.unknown() });

function moscowDayStartIso(now = Date.now()): string {
  const msk = now + 3 * 3600_000;
  return new Date(msk - (msk % 86_400_000) - 3 * 3600_000).toISOString();
}

export const saveCarousel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => docSchema.parse(d))
  .handler(async ({ data, context }) => {
    const doc = normalizeDoc(data.doc);
    if (!doc) return { ok: false as const, error: "invalid" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error: cErr } = await supabaseAdmin
      .from("generated_content")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .eq("kind", "carousel")
      .gte("created_at", moscowDayStartIso());
    if (cErr) return { ok: false as const, error: "save" as const };
    if ((count ?? 0) >= CAROUSEL_DAILY_CAP) return { ok: false as const, error: "limit" as const, cap: CAROUSEL_DAILY_CAP };
    const { data: row, error } = await supabaseAdmin
      .from("generated_content")
      .insert({
        user_id: context.userId,
        kind: "carousel",
        model: CAROUSEL_MODEL_ID,
        prompt: doc.slides[0]?.title || doc.topic,
        params: { carousel: JSON.stringify(doc), slides: doc.slides.length, format: "designer" },
        status: "ready",
        aspect: "4:5",
      })
      .select("id, created_at")
      .single();
    if (error || !row) {
      console.error("carousel save failed", error?.message);
      return { ok: false as const, error: "save" as const };
    }
    return { ok: true as const, id: (row as { id: string }).id, doc };
  });

export const updateCarousel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), doc: z.unknown() }).parse(d))
  .handler(async ({ data, context }) => {
    const doc = normalizeDoc(data.doc);
    if (!doc) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("generated_content")
      .update({ params: { carousel: JSON.stringify(doc), slides: doc.slides.length, format: "designer" }, prompt: doc.slides[0]?.title || doc.topic })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("kind", "carousel")
      .select("id");
    if (error || !rows?.length) return { ok: false as const };
    return { ok: true as const, doc };
  });
