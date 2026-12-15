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
  type BgStatus,
  type CarouselDoc,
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

const flowAnswersSchema = z.object({
  mode: z.enum(["code", "text"]),
  topic: z.string().max(600),
  own: z.string().max(6000),
  notes: z.string().max(1000),
  slidesCount: z.number().int().min(3).max(SLIDES_MAX),
  style: z.enum(["paper", "terminal", "lagoon"]),
});

/**
 * Текст карусели «с продолжением» (1.487). Модель - только платным и админам (та же проверка и тот же суточный лимит,
 * что у обычного плана), иначе заготовка. Свой текст человека модель не трогает. Раскладка по слайдам - на клиенте, без модели.
 */
export const planFlowCarousel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => flowAnswersSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { buildFlowText, FLOW_TEXT_SCHEMA } = await import("./carousel-flow-plan");
    let call: import("./carousel-flow-plan").FlowModelCall | null = null;
    if (!data.own.trim()) {
      const { checkOkiAccess } = await import("./oki-gate.server");
      const allowed = (await checkOkiAccess(context.userId).catch(() => "error")) === null;
      const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
      const used = planCalls.get(context.userId);
      const n = used && used.day === day ? used.n : 0;
      if (allowed && n < PLAN_DAILY_CAP) {
        planCalls.set(context.userId, { day, n: n + 1 });
        const { callAiModelText } = await import("./ai-model-call.server");
        call = ({ instructions, input }) =>
          callAiModelText({
            call: { surface: "responses", model: "openai/gpt-5.4-mini" },
            instructions,
            input,
            json: { name: "carousel_flow", schema: FLOW_TEXT_SCHEMA as unknown as Record<string, unknown> },
            maxOutputTokens: 2400,
            userId: context.userId,
            kind: "carousel-flow",
          });
      }
    }
    const res = await buildFlowText(data, call);
    return { ok: true as const, text: res.text, ai: res.ai };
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
    const parsed = normalizeDoc(data.doc);
    if (!parsed) return { ok: false as const, error: "invalid" as const };
    const doc: CarouselDoc = { ...parsed, format: "designer", bgIds: [] };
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
    const incoming = normalizeDoc(data.doc);
    if (!incoming) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Фоны и формат пишет только сервер: берём их из сохранённой карусели.
    const stored = await loadCarousel(data.id, context.userId);
    if (!stored) return { ok: false as const };
    const doc: CarouselDoc = { ...incoming, format: stored.format, bgIds: stored.bgIds };
    const { data: rows, error } = await supabaseAdmin
      .from("generated_content")
      .update({ params: { carousel: JSON.stringify(doc), slides: doc.slides.length, format: doc.format }, prompt: doc.slides[0]?.title || doc.topic })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("kind", "carousel")
      .select("id");
    if (error || !rows?.length) return { ok: false as const };
    return { ok: true as const, doc };
  });

async function loadCarousel(id: string, userId: string): Promise<CarouselDoc | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("generated_content").select("params").eq("id", id).eq("user_id", userId).eq("kind", "carousel").maybeSingle();
  const params = (data as { params?: Record<string, unknown> } | null)?.params;
  if (!params || typeof params["carousel"] !== "string") return null;
  try {
    return normalizeDoc(JSON.parse(params["carousel"]));
  } catch {
    return null;
  }
}

/** Можно ли рисовать фоны от нейросети (подписка или админ, провайдер настроен). */
export const carouselAiAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const gen = await import("./content-generation.server");
    const block = await gen.checkGenerationAccess(context.userId).catch(() => "not_configured" as const);
    return { ok: true as const, allowed: block === null };
  });

/** Запустить фоны для сохранённой карусели: по генерации на слайд. Повторный вызов ничего не запускает. */
export const startCarouselBackgrounds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const doc = await loadCarousel(data.id, context.userId);
    if (!doc) return { ok: false as const, error: "save" as const };
    if (doc.bgIds.some(Boolean)) return { ok: true as const, doc };
    const bg = await import("./carousel-bg.server");
    const res = await bg.startBackgroundJobs({ userId: context.userId, carouselId: data.id, doc }, await bg.realBgDeps());
    if (!res.ok) return { ok: false as const, error: res.error, cap: res.cap };
    const next: CarouselDoc = { ...doc, format: "ai", bgIds: res.bgIds };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("generated_content")
      .update({ params: { carousel: JSON.stringify(next), slides: next.slides.length, format: "ai" } })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    return { ok: true as const, doc: next };
  });

type BgRow = { id: string; user_id: string; kind: string; status: string; task_id: string | null; created_at: string; file_path: string | null; params: Record<string, unknown> | null };

async function loadBgRows(carouselId: string, userId: string, ids: string[]): Promise<BgRow[]> {
  const real = ids.filter(Boolean);
  if (!real.length) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("generated_content")
    .select("id, user_id, kind, status, task_id, created_at, file_path, params")
    .in("id", real)
    .eq("user_id", userId);
  return ((data ?? []) as unknown as BgRow[]).filter((r) => r.params?.["carousel_id"] === carouselId);
}

/** Статус фона каждого слайда; незавершённые досматриваем у провайдера. */
export const carouselBackgroundStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const doc = await loadCarousel(data.id, context.userId);
    if (!doc) return { ok: false as const };
    let rows = await loadBgRows(data.id, context.userId, doc.bgIds);
    const pending = rows.filter((r) => r.task_id && (r.status === "processing" || r.status === "queued"));
    if (pending.length) {
      const gen = await import("./content-generation.server");
      await Promise.all(pending.map((r) => gen.refreshGeneration({ id: r.id, user_id: r.user_id, kind: r.kind, task_id: r.task_id, status: r.status, created_at: r.created_at }).catch(() => false)));
      rows = await loadBgRows(data.id, context.userId, doc.bgIds);
    }
    const byId = new Map(rows.map((r) => [r.id, r]));
    const statuses: BgStatus[] = doc.slides.map((_, i) => {
      const id = doc.bgIds[i];
      const r = id ? byId.get(id) : undefined;
      if (!id) return doc.format === "ai" ? "failed" : "none";
      if (!r) return "failed";
      if (r.status === "ready" && r.file_path) return "ready";
      if (r.status === "failed") return "failed";
      return "processing";
    });
    return { ok: true as const, statuses };
  });

/** Готовый фон слайда как data: URL - картинка рисуется на canvas без чужого домена. */
export const carouselBackgroundImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), index: z.number().int().min(0).max(SLIDES_MAX - 1) }).parse(d))
  .handler(async ({ data, context }) => {
    const doc = await loadCarousel(data.id, context.userId);
    const bgId = doc?.bgIds[data.index];
    if (!doc || !bgId) return { ok: false as const };
    const [row] = await loadBgRows(data.id, context.userId, [bgId]);
    if (!row || row.status !== "ready" || !row.file_path) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { GENERATED_BUCKET } = await import("./content-generation.server");
    const { data: blob, error } = await supabaseAdmin.storage.from(GENERATED_BUCKET).download(row.file_path);
    if (error || !blob) return { ok: false as const };
    const buf = Buffer.from(await blob.arrayBuffer());
    const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
    return { ok: true as const, dataUrl: "data:" + type + ";base64," + buf.toString("base64") };
  });
