/**
 * Карусели (1.441): план текста (модель - только платным и админам, иначе честные заготовки), сохранение и правка.
 * Пишет только сервер (service_role), строки - в generated_content (kind = carousel). Кредиты не списываются.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { productionMemorySourceSchema } from "./production-memory-source";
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
import { carouselStructureRules } from "./carousel-structure";

const answersSchema = z.object({
  topic: z.string().max(600),
  angle: z.enum(ANGLES),
  slidesCount: z.number().int().min(SLIDES_MIN).max(SLIDES_MAX),
  showUsername: z.boolean(),
  username: z.string().max(60),
  showNumbers: z.boolean(),
  ctaLast: z.boolean(),
  notes: z.string().max(1000),
  source: productionMemorySourceSchema.optional(),
  lang: z.enum(["ru", "en"]).default("ru"),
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
        required: ["title", "subtitle", "layout", "bigNum", "items", "stats", "compare"],
        properties: {
          title: { type: "string" },
          subtitle: { type: "string" },
          layout: { type: "string", enum: ["hook", "accent", "text", "number", "stats", "compare", "checklist", "cta"] },
          bigNum: { type: "string" },
          items: { type: "array", items: { type: "string" } },
          stats: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["label", "value"],
              properties: { label: { type: "string" }, value: { type: "string" } },
            },
          },
          compare: {
            type: "object",
            additionalProperties: false,
            required: ["leftLabel", "left", "rightLabel", "right"],
            properties: {
              leftLabel: { type: "string" },
              left: { type: "string" },
              rightLabel: { type: "string" },
              right: { type: "string" },
            },
          },
        },
      },
    },
  },
} as const;

/** Сколько планов от модели в сутки на человека (в памяти процесса). */
const PLAN_DAILY_CAP = 30;
const planCalls = new Map<string, { day: string; n: number }>();

async function aiPlan(
  a: CarouselAnswers & { lang: "ru" | "en" },
  userId: string,
  author: { instructions: string; input: string } | null,
): Promise<PlanText | null> {
  const { checkOkiAccess } = await import("./oki-gate.server");
  if ((await checkOkiAccess(userId)) !== null) return null;
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const used = planCalls.get(userId);
  const n = used && used.day === day ? used.n : 0;
  if (n >= PLAN_DAILY_CAP) return null;
  planCalls.set(userId, { day, n: n + 1 });
  const { callAiModelText } = await import("./ai-model-call.server");
  const instructions = [
    a.lang === "en" ? "Write the Instagram carousel in English." : "Ты пишешь текст для карусели в Instagram на русском языке. Обращение на «ты».",
    "Ровно " + a.slidesCount + " слайдов.",
    ...carouselStructureRules(a.lang),
    "Нишу, аудиторию и тон бери из памяти автора, если она передана; лишних вопросов не задавай.",
    "Поля слайда: layout - роль слайда (hook, accent, text, number, stats, compare, checklist, cta). bigNum - крупная цифра цифрового слайда, только если она есть в данных автора, иначе пустая строка. items - пункты чек-листа (2-5 коротких пунктов) или пустой список. stats - 2-4 строки {label, value} с реальными данными или пустой список. compare - две колонки {leftLabel, left, rightLabel, right} для сравнения или до/после, иначе все строки пустые.",
    "Только короткое тире «-», никогда длинное.",
    "label - короткая метка серии сверху слайда, 1-3 слова. cta - текст кнопки на последнем слайде, 1-3 слова, совпадает с призывом.",
    "caption - описание публикации: ровно 3-4 предложения с тем же призывом, что на последнем слайде.",
    "Ответ - только JSON по схеме.",
  ].join("\n");
  const input = [
    "Тема или услуга: " + (a.topic || "тема автора"),
    "Подход: " + ANGLE_LABELS[a.angle],
    a.notes ? "Пожелания: " + a.notes : "",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const text = await callAiModelText({
      call: { surface: "responses", model: "openai/gpt-5.4-mini" },
      instructions: author ? instructions + "\n" + author.instructions : instructions,
      input: author ? input + "\n\n" + author.input : input,
      json: { name: "carousel_plan", schema: PLAN_SCHEMA as unknown as Record<string, unknown> },
      maxOutputTokens: 1600,
      userId,
      kind: "carousel-plan",
    });
    return normalizePlan(JSON.parse(text), a.slidesCount);
  } catch {
    console.error("carousel plan ai failed");
    return null;
  }
}

export const planCarousel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => answersSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId))) return { ok: false as const, error: "later" as const };
    const author = data.source
      ? await (await import("./author-context.server")).loadAuthorContext(context.supabase, {
        userId: context.userId,
        accountId: data.source.kind === "author" ? null : data.source.accountId,
        format: "carousel",
        purpose: "draft",
        lang: data.lang,
      })
      : null;
    if (data.source && !author) return { ok: false as const, error: "no_memory" as const };
    const ai = await aiPlan(data, context.userId, author);
    if (author && !ai) return { ok: false as const, error: "memory_plan_unavailable" as const };
    return { ok: true as const, plan: ai ?? fallbackPlan(data), ai: Boolean(ai) };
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
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId))) return { ok: false as const, error: "later" as const };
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
        aspect: "3:4",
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
    // Импортированную готовую карусель не переписываем редактором: иначе потеряются исходные слайды.
    if (await isImportedRow(data.id, context.userId)) return { ok: false as const };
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

async function isImportedRow(id: string, userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("generated_content").select("params").eq("id", id).eq("user_id", userId).maybeSingle();
  const { isImportedCarousel } = await import("./carousel-import");
  return isImportedCarousel((data as { params?: unknown } | null)?.params);
}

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
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId))) return { ok: false as const, error: "later" as const };
    const doc = await loadCarousel(data.id, context.userId);
    if (!doc) return { ok: false as const, error: "save" as const };
    if (doc.bgIds.some(Boolean)) return { ok: true as const, doc };
    const bg = await import("./carousel-bg.server");
    const res = await bg.startBackgroundJobs({ userId: context.userId, carouselId: data.id, doc, charge: true }, await bg.realBgDeps());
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

const renderSlideSchema = z.object({
  doc: z.unknown(),
  index: z.number().int().min(0).max(SLIDES_MAX - 1),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
  backgroundUrl: z.string().max(8 * 1024 * 1024).nullable().optional(),
});

/** Серверный рендер одного слайда в PNG (1080x1350 или 1080x1080). */
export const renderCarouselSlidePngFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => renderSlideSchema.parse(d))
  .handler(async ({ data }) => {
    const doc = normalizeDoc(data.doc);
    if (!doc || !doc.slides[data.index]) return { ok: false as const, error: "invalid" as const };
    const { renderDocSlidePng } = await import("./carousel-satori.server");
    const { slidePngFileName } = await import("./carousel");
    const rendered = await renderDocSlidePng(doc, data.index, {
      aspect: data.aspect ?? "3:4",
      backgroundUrl: data.backgroundUrl ?? null,
    });
    return {
      ok: true as const,
      dataUrl: `data:image/png;base64,${rendered.png.toString("base64")}`,
      width: rendered.width,
      height: rendered.height,
      fileName: slidePngFileName(data.index),
    };
  });

const renderZipSchema = z.object({
  doc: z.unknown(),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
  backgrounds: z.array(z.string().max(8 * 1024 * 1024).nullable()).max(SLIDES_MAX).optional(),
});

/** Серверный рендер всех слайдов карусели в ZIP-архив с PNG-файлами. */
export const renderCarouselZipFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => renderZipSchema.parse(d))
  .handler(async ({ data }) => {
    const doc = normalizeDoc(data.doc);
    if (!doc) return { ok: false as const, error: "invalid" as const };
    const { renderDocAllSlidesPng } = await import("./carousel-satori.server");
    const { makeZip } = await import("./carousel-export");
    const { slidePngFileName } = await import("./carousel");
    const slides = await renderDocAllSlidesPng(doc, {
      aspect: data.aspect ?? "3:4",
      backgrounds: data.backgrounds,
    });
    const zip = makeZip(slides.map((s, i) => ({ name: slidePngFileName(i), data: new Uint8Array(s.png) })));
    return {
      ok: true as const,
      zipBase64: Buffer.from(zip).toString("base64"),
      fileName: "carousel-png.zip",
      count: slides.length,
    };
  });

const rewriteSlideSchema = z.object({
  topic: z.string().max(400),
  angle: z.enum(ANGLES),
  index: z.number().int().min(0).max(SLIDES_MAX - 1),
  total: z.number().int().min(1).max(SLIDES_MAX),
  title: z.string().max(140),
  subtitle: z.string().max(400),
  lang: z.enum(["ru", "en"]).default("ru"),
});

const REWRITE_SLIDE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "subtitle"],
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
  },
} as const;

/** Переписать один конкретный слайд карусели через ИИ (без пересборки остальных слайдов). */
export const rewriteCarouselSlide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rewriteSlideSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId))) return { ok: false as const, error: "later" as const };
    const { checkOkiAccess } = await import("./oki-gate.server");
    const fallbackTitle = data.title.trim() || "Ключевая мысль слайда " + (data.index + 1);
    const fallbackSub = data.subtitle.trim() || "Короткий практический вывод по теме «" + (data.topic || "карусели") + "».";
    if ((await checkOkiAccess(context.userId)) !== null) {
      return { ok: true as const, title: fallbackTitle, subtitle: fallbackSub, ai: false as const };
    }
    try {
      const { callAiModelText } = await import("./ai-model-call.server");
      const role = data.index === 0
        ? "хук: один заголовок до 8-10 слов, одна мысль"
        : data.index === data.total - 1
          ? "финальный слайд с конкретным призывом"
          : data.index === 1
            ? "акцентный второй слайд, самостоятельный, без «продолжаем» и «теперь подробнее»"
            : "слайд тела " + (data.index + 1) + " из " + data.total + ": одна мысль, заголовок до 8 слов, тело до 20-30 слов";
      const instructions = [
        data.lang === "en" ? "Rewrite a single Instagram carousel slide in English. Make it punchy and clear." : "Перепиши один слайд карусели для Instagram на русском языке. Обращение на «ты».",
        "Сделай формулировку свежее, конкретнее и читабельнее, сохраняя смысл темы.",
        "Заголовок до 8 слов, подзаголовок 1-3 коротких предложения. Только короткое тире «-», никогда длинное.",
        "Ответ - только JSON по схеме.",
      ].join("\n");
      const input = [
        "Тема карусели: " + (data.topic || "тема автора"),
        "Подход: " + ANGLE_LABELS[data.angle],
        "Роль слайда: " + role,
        "Текущий заголовок: " + data.title,
        "Текущий подзаголовок: " + data.subtitle,
      ].join("\n");
      const text = await callAiModelText({
        call: { surface: "responses", model: "openai/gpt-5.4-mini" },
        instructions,
        input,
        json: { name: "carousel_rewrite_slide", schema: REWRITE_SLIDE_SCHEMA as unknown as Record<string, unknown> },
        maxOutputTokens: 320,
        userId: context.userId,
        kind: "carousel-slide-rewrite",
      });
      const parsed = JSON.parse(text) as { title?: unknown; subtitle?: unknown };
      const clean = (s: unknown, max: number) =>
        typeof s === "string" ? s.replace(/[—–]/g, "-").trim().slice(0, max) : "";
      const title = clean(parsed.title, 140) || fallbackTitle;
      const subtitle = clean(parsed.subtitle, 400) || fallbackSub;
      return { ok: true as const, title, subtitle, ai: true as const };
    } catch {
      console.error("carousel slide rewrite failed");
      return { ok: false as const, error: "failed" as const };
    }
  });

const createFromChatSchema = z.object({
  doc: z.unknown(),
  aspect: z.enum(["3:4", "4:5", "1:1"]).default("3:4"),
  tool: z.enum(["designer", "ai"]).default("designer"),
  photoRef: z.string().max(500).optional(),
  referenceRef: z.string().max(500).optional(),
  referenceLabel: z.string().max(120).optional(),
  sourceTemplateId: z.string().uuid().optional(),
});

/**
 * Создание карусели прямо из чата OKI (без ухода со страницы).
 * С ИИ-фонами списывает цену фона за каждый слайд (со всех аккаунтов, включая is_admin), без ИИ-фонов не списывает.
 * Сохраняет карусель в generated_content (kind = carousel), чтобы она сразу была в «Моём контенте».
 */
export const createCarouselFromChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createFromChatSchema.parse(d))
  .handler(async ({ data, context }) => {
    const parsed = normalizeDoc(data.doc);
    if (!parsed) return { ok: false as const, error: "invalid" as const };
    const baseDoc: CarouselDoc = { ...parsed, format: "designer", bgIds: [] };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { carouselBackgroundUnitCost } = await import("./carousel");
    let creditsCharged = 0;
    let creditsBalance: number | undefined;
    const { debitCredits, refundCredits, ensureUserCredits } = await import("./credits.server");
    const bgUnit = data.tool === "ai" ? carouselBackgroundUnitCost() : 0;
    const bgTotal = bgUnit * baseDoc.slides.length;
    if (bgTotal > 0) {
      const debit = await debitCredits(supabaseAdmin as never, context.userId, bgTotal, `carousel_bg:${baseDoc.slides.length}`);
      if (!debit.ok) {
        const summary = debit.reason === "insufficient" ? await ensureUserCredits(supabaseAdmin as never, context.userId).catch(() => null) : null;
        if (debit.reason === "insufficient") return { ok: false as const, error: "no_credits" as const, balance: summary?.balance ?? 0, cost: bgTotal };
        return { ok: false as const, error: "save" as const };
      }
      creditsBalance = debit.balance;
    }
    const extraParams: Record<string, unknown> = {
      carousel: JSON.stringify(baseDoc),
      slides: baseDoc.slides.length,
      format: "designer",
      aspect: data.aspect,
      source: "oki_chat",
      ...(data.photoRef ? { photo_ref: data.photoRef } : {}),
      ...(data.referenceRef ? { reference_ref: data.referenceRef } : {}),
      ...(data.referenceLabel ? { reference_label: data.referenceLabel } : {}),
    };
    const { data: row, error } = await supabaseAdmin
      .from("generated_content")
      .insert({
        user_id: context.userId,
        kind: "carousel",
        model: CAROUSEL_MODEL_ID,
        prompt: baseDoc.slides[0]?.title || baseDoc.topic,
        params: extraParams,
        status: "ready",
        aspect: data.aspect,
        ...(data.sourceTemplateId ? { source_template_id: data.sourceTemplateId } : {}),
      } as never)
      .select("id, created_at")
      .single();
    if (error || !row) {
      console.error("carousel chat create failed", error?.message);
      if (bgTotal > 0) await refundCredits(supabaseAdmin as never, context.userId, bgTotal, "carousel_bg_refund").catch(() => undefined);
      return { ok: false as const, error: "save" as const };
    }
    const id = (row as { id: string }).id;
    let finalDoc = baseDoc;
    let bgFallback = false;
    if (data.tool === "ai") {
      const bg = await import("./carousel-bg.server");
      const bgRes = await bg
        .startBackgroundJobs({ userId: context.userId, carouselId: id, doc: baseDoc, prepaid: true }, await bg.realBgDeps())
        .catch(() => ({ ok: false as const, error: "unavailable" as const }));
      if (bgRes.ok) {
        creditsCharged = bgUnit * bgRes.bgIds.filter(Boolean).length;
        finalDoc = { ...baseDoc, format: "ai", bgIds: bgRes.bgIds };
        await supabaseAdmin
          .from("generated_content")
          .update({
            params: {
              ...extraParams,
              carousel: JSON.stringify(finalDoc),
              format: "ai",
            },
          })
          .eq("id", id)
          .eq("user_id", context.userId);
      } else {
        bgFallback = true;
        // «unavailable» уже вернул кредиты внутри запуска фонов; при отказе в доступе возвращаем сами.
        const why = "error" in bgRes ? bgRes.error : "unavailable";
        if (bgTotal > 0 && why !== "unavailable") await refundCredits(supabaseAdmin as never, context.userId, bgTotal, "carousel_bg_refund").catch(() => undefined);
      }
    }
    return {
      ok: true as const,
      id,
      doc: finalDoc,
      aspect: data.aspect,
      creditsCharged,
      ...(creditsBalance !== undefined ? { creditsBalance } : {}),
      bgFallback,
    };
  });
