import { importedSlidePaths } from "./carousel-import-view";
/**
 * «Мой контент» (1.367, реальная генерация с 1.400): список генераций, новая генерация и «Скрыть».
 * Таблица public.generated_content (миграции 0080, 0085): пользователь читает свои строки по RLS,
 * пишет только сервер. Нет таблицы (миграция ещё не применена) - отдаём пустой список.
 * Генерация: подписка (или админ), ограничение только кредитами - проверка на сервере.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONTENT_MODELS, MAX_PROMPT_CHARS, contentModel, contentUnitCost, kindOfModel, type ContentModel } from "./content-models";
import { isHeygenTask } from "./avatar-video";
import { YAPPING_RECORDING_MODEL } from "./yapping-recording";
import { CONTENT_GENERATION_LIVE, buildKieTask, startGeneration, type KieRefs } from "./kie-client.server";

export type ContentParams = Record<string, string | number | boolean | string[]>;

export type GeneratedItem = {
  id: string;
  kind: "image" | "carousel" | "video" | "avatar";
  model: string;
  prompt: string;
  params: ContentParams;
  status: "queued" | "processing" | "ready" | "failed";
  url: string | null;
  /** Same-origin ссылка для скачивания (/api/content/download?...) с Content-Disposition: attachment. */
  downloadUrl?: string | null;
  /** JPEG первого кадра записи Яппинга: карточка показывает картинку, видео грузится при просмотре. */
  posterUrl?: string | null;
  /** Задача у провайдера уже создана (реальная генерация, а не старая заглушка). */
  live: boolean;
  aspect: string | null;
  hidden: boolean;
  createdAt: string;
  error?: string | null;
};

// «*»: колонки миграции 0085 (task_id, error, finished_at) читаем, если они есть.
const COLS = "*";
const MODEL_IDS = CONTENT_MODELS.map((m) => m.id) as [string, ...string[]];

type Row = {
  id: string;
  kind: string;
  model: string;
  prompt: string;
  params: unknown;
  status: string;
  file_path: string | null;
  aspect: string | null;
  hidden: boolean;
  created_at: string;
  user_id?: string;
  task_id?: string | null;
  error?: string | null;
};

function toItem(
  r: Row,
  url: string | null = null,
  posterUrl: string | null = null,
  downloadUrl: string | null = null,
): GeneratedItem {
  return {
    id: r.id,
    kind: (["image", "carousel", "video", "avatar"].includes(r.kind) ? r.kind : "image") as GeneratedItem["kind"],
    model: r.model,
    prompt: r.prompt,
    params:
      r.params && typeof r.params === "object" && !Array.isArray(r.params)
        ? Object.fromEntries(
            Object.entries(r.params as ContentParams).filter(([k]) => !k.startsWith("_credits_") && !k.startsWith("_provider")),
          )
        : {},
    status: (["queued", "processing", "ready", "failed"].includes(r.status) ? r.status : "queued") as GeneratedItem["status"],
    url,
    downloadUrl,
    posterUrl,
    live: Boolean(r.task_id),
    aspect: r.aspect,
    hidden: r.hidden,
    createdAt: r.created_at,
    error: r.status === "failed" ? (r.error ?? null) : null,
  };
}

export const listGeneratedContent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("generated_content")
      .select(COLS)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      console.error("generated content list failed", error.message);
      return { ok: true as const, items: [] as GeneratedItem[], live: CONTENT_GENERATION_LIVE };
    }
    const rows = (data ?? []) as unknown as Row[];
    let urls = new Map<string, string>();
    let heygenRowUrls = new Map<string, string>();
    if (CONTENT_GENERATION_LIVE) {
      const gen = await import("./content-generation.server");
      // Досматриваем незавершённые (например, после перезапуска сервера): один шаг опроса на каждую.
      const pending = rows.filter((r) => r.task_id && !isHeygenTask(r.task_id) && (r.status === "processing" || r.status === "queued"));
      if (pending.length) {
        await Promise.all(
          pending.slice(0, 5).map((r) =>
            gen.refreshGeneration({ id: r.id, user_id: context.userId, kind: r.kind, model: r.model, params: r.params, task_id: r.task_id ?? null, status: r.status, created_at: r.created_at }),
          ),
        );
        const again = await context.supabase.from("generated_content").select(COLS).order("created_at", { ascending: false }).limit(200);
        if (!again.error && again.data) rows.splice(0, rows.length, ...(again.data as unknown as Row[]));
      }
      // Видео с аватаром (модуль HeyGen): статус и свежая ссылка - у сервиса по ключу пользователя.
      const heygenUrls = await import("./avatar-video.server")
        .then((m) => m.resolveHeygenRows(context.userId, rows))
        .catch(() => new Map<string, string>());
      heygenRowUrls = heygenUrls;
      urls = await gen.signGenerated(rows.filter((r) => r.status === "ready" && r.file_path && r.model !== YAPPING_RECORDING_MODEL).map((r) => r.file_path!)).catch(() => new Map());
    }
    // These files are private user uploads, not provider outputs. Their links do not depend on the AI flag.
    const recordings = rows.filter((r) => r.model === YAPPING_RECORDING_MODEL && r.kind === "video" && r.status === "ready");
    let posters = new Map<string, string>();
    if (recordings.length) {
      const signed = await import("./yapping-recording.server")
        .then(({ signYappingRecordings }) => signYappingRecordings(context.userId, recordings))
        .catch(() => new Map<string, string>());
      for (const [path, url] of signed) urls.set(path, url);
      posters = await import("./yapping-recording.server")
        .then(({ signYappingPosters }) => signYappingPosters(context.userId, recordings))
        .catch(() => new Map<string, string>());
    }
    // Импортированные готовые карусели (XR-CAR-014): подписанные ссылки на исходные слайды для превью.
    const importedSigned = await import("./carousel-import.server")
      .then((m) => m.signImportedCarouselSlides(rows))
      .catch(() => new Map<string, string>());
    const [{ signContentDownloadUrl }, { signContentPosterUrl }] = await Promise.all([
      import("./content-download.server"),
      import("./content-poster.server"),
    ]);
    return {
      ok: true as const,
      items: rows.map((r) => {
        const hasPosterRow = r.kind === "video" || r.kind === "avatar" || r.kind === "image";
        const poster =
          posters.get(r.id) ??
          (r.status === "ready" && r.file_path && hasPosterRow
            ? signContentPosterUrl({ kind: "gen", id: r.id, userId: context.userId })
            : null);
        const item = toItem(
          r,
          r.file_path ? (urls.get(r.file_path) ?? null) : (heygenRowUrls.get(r.id) ?? null),
          poster,
          r.status === "ready" && r.file_path
            ? signContentDownloadUrl({ kind: "gen", id: r.id, userId: context.userId })
            : null,
        );
        const importedPaths = r.kind === "carousel" ? importedSlidePaths(r.params) : [];
        if (importedPaths.length) {
          item.params = { ...item.params, imported_slide_urls: importedPaths.map((path) => importedSigned.get(path) ?? "") };
        }
        return item;
      }),
      live: CONTENT_GENERATION_LIVE,
    };
  });

export type LiveGenerationDeps = {
  debit: (userId: string, amount: number, reason: string) => Promise<{ ok: true; balance: number } | { ok: false; reason: "insufficient" | "invalid" | "error" }>;
  refund: (userId: string, amount: number, reason: string) => Promise<{ ok: true; balance: number } | { ok: false; reason: "insufficient" | "invalid" | "error" }>;
  createTask: () => Promise<
    | { ok: true; taskId: string; provider?: string; providerTaskId?: string }
    | { ok: false; error: string; message?: string }
  >;
  insertRow: (row: {
    user_id: string;
    kind: string;
    model: string;
    prompt: string;
    params: Record<string, unknown>;
    status: "processing";
    aspect: string;
    task_id: string;
    source_template_id?: string | null;
  }) => Promise<{ data: Row | null; error: { message?: string } | null }>;
  onRemixRecorded?: (generationId: string, sourceTemplateId: string) => Promise<void>;
  /** Проверка активного дубля (queued/processing с тем же промптом и параметрами) до списания кредитов. */
  findActiveDuplicate?: () => Promise<{ id: string } | null>;
  poll: (row: { id: string; user_id: string; kind: string; model?: string | null; params?: unknown; task_id: string; status: string; created_at: string }) => void;
};

/** Стабильный ключ генерации для защиты от повторного запуска того же промпта, пока предыдущий в работе. */
export function generationFingerprint(input: {
  model: string;
  prompt: string;
  aspect: string;
  params: Record<string, unknown>;
}): string {
  const cleanParams: Record<string, unknown> = {};
  for (const k of Object.keys(input.params).sort()) {
    if (k.startsWith("_")) continue;
    cleanParams[k] = input.params[k];
  }
  return JSON.stringify({
    model: input.model,
    prompt: input.prompt.trim(),
    aspect: input.aspect,
    params: cleanParams,
  });
}

/**
 * Атомарно списывает кредиты перед запуском генерации, создаёт задачи у провайдера
 * и сохраняет записи с метаданными списания. При немедленном сбое - возвращает неиспользованные кредиты.
 */
export async function runLiveContentGeneration(
  input: {
    userId: string;
    model: ContentModel;
    prompt: string;
    aspect: string;
    params: ContentParams;
    want: number;
    sourceTemplateId?: string | null;
  },
  deps: LiveGenerationDeps,
) {
  if (deps.findActiveDuplicate) {
    const dup = await deps.findActiveDuplicate().catch(() => null);
    if (dup) {
      return { ok: false as const, error: "already_in_progress" as const, activeId: dup.id };
    }
  }

  const unitCost = contentUnitCost(input.model, { ...input.params, aspect: input.aspect });
  const totalCost = unitCost * input.want;
  const debit = await deps.debit(input.userId, totalCost, `content:${input.model.id}:${input.want}`);
  if (!debit.ok) {
    if (debit.reason === "insufficient") {
      return { ok: false as const, error: "insufficient_credits" as const, cost: totalCost };
    }
    return { ok: false as const, error: "save" as const };
  }

  let currentBalance = debit.balance;
  let uncreatedCost = totalCost;
  const items: GeneratedItem[] = [];

  for (let i = 0; i < input.want; i++) {
    const task = await deps.createTask();
    if (!task.ok) {
      console.error("generation start failed", input.model.id, task.error, task.message);
      if (uncreatedCost > 0) {
        const ref = await deps.refund(input.userId, uncreatedCost, `content_start_refund:${input.model.id}`).catch(() => ({ ok: false as const, reason: "error" as const }));
        if (ref.ok) currentBalance = ref.balance;
        uncreatedCost = 0;
      }
      if (items.length) break;
      return {
        ok: false as const,
        error: task.error === "busy" ? ("busy" as const) : ("unavailable" as const),
        creditsBalance: currentBalance,
      };
    }

    const rowParams: Record<string, unknown> = {
      ...input.params,
      _credits_charged: unitCost,
      _credits_refunded: false,
      ...(task.provider ? { _provider: task.provider } : {}),
      ...(task.providerTaskId ? { _provider_task_id: task.providerTaskId } : {}),
    };
    const { data: row, error } = await deps.insertRow({
      user_id: input.userId,
      kind: kindOfModel(input.model),
      model: input.model.id,
      prompt: input.prompt,
      params: rowParams,
      status: "processing",
      aspect: input.aspect,
      task_id: task.taskId,
      ...(input.sourceTemplateId ? { source_template_id: input.sourceTemplateId } : {}),
    });
    if (error || !row) {
      console.error("generated content insert failed", error?.message);
      if (uncreatedCost > 0) {
        const ref = await deps.refund(input.userId, uncreatedCost, `content_save_refund:${input.model.id}`).catch(() => ({ ok: false as const, reason: "error" as const }));
        if (ref.ok) currentBalance = ref.balance;
        uncreatedCost = 0;
      }
      if (items.length) break;
      return { ok: false as const, error: "save" as const, creditsBalance: currentBalance };
    }

    uncreatedCost -= unitCost;
    if (input.sourceTemplateId && deps.onRemixRecorded) {
      await deps.onRemixRecorded(row.id, input.sourceTemplateId).catch(() => undefined);
    }
    deps.poll({ id: row.id, user_id: input.userId, kind: row.kind, model: row.model, params: rowParams, task_id: task.taskId, status: "processing", created_at: row.created_at });
    items.push(toItem(row));
  }

  return { ok: true as const, item: items[0]!, items, stub: false, creditsBalance: currentBalance };
}

const createGenerationSchema = z
      .object({
        model: z.enum(MODEL_IDS),
        prompt: z.string().trim().min(1).max(MAX_PROMPT_CHARS),
        aspect: z.string().max(10),
        params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string()).max(10)])),
        sourceTemplateId: z.string().uuid().optional(),
      });

type CreateGenerationInput = z.infer<typeof createGenerationSchema>;
type GenerationContext = { userId: string; supabase: { from: (t: string) => any } };

export const createGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createGenerationSchema.parse(d))
  .handler(async ({ data, context }) => runCreateGeneration(data, context as unknown as GenerationContext));

/**
 * «Сгенерировать заново»: та же генерация в один клик - промпт, референсы (в том же порядке), модель,
 * длительность, формат и прочие параметры берём из сохранённой записи. Кредиты списываются как за новую
 * генерацию (и для админов), при сбое срабатывает обычный автовозврат.
 */
export const regenerateGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as GenerationContext;
    const { data: row, error } = await ctx.supabase
      .from("generated_content")
      .select("id, user_id, kind, model, prompt, params, aspect")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !row || row.user_id !== ctx.userId) return { ok: false as const, error: "not_found" as const };
    const input = regenerationInput(row as { model: string; prompt: string; aspect: string | null; params: unknown });
    if (!input) return { ok: false as const, error: "unavailable" as const };
    return runCreateGeneration(input, ctx);
  });

/** Восстанавливает вход createGeneration из сохранённой записи; служебные поля (_credits_* и т.п.) не переносим. */
export function regenerationInput(row: {
  model: string;
  prompt: string;
  aspect: string | null;
  params: unknown;
}): CreateGenerationInput | null {
  const raw = row.params && typeof row.params === "object" && !Array.isArray(row.params) ? (row.params as Record<string, unknown>) : {};
  const params: Record<string, string | number | boolean | string[]> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith("_")) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") params[k] = v;
    else if (Array.isArray(v) && v.every((x) => typeof x === "string")) params[k] = v as string[];
  }
  const parsed = createGenerationSchema.safeParse({ model: row.model, prompt: row.prompt, aspect: row.aspect ?? "9:16", params });
  return parsed.success ? parsed.data : null;
}

/** Та же генерация, что в «Моём контенте» (подписка, кредиты для всех, включая админов) - для MCP generate_media. */
export async function runCreateGeneration(data: CreateGenerationInput, context: GenerationContext) {
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId))) return { ok: false as const, error: "later" as const };
    const model = contentModel(data.model);
    if (model.later) return { ok: false as const, error: "later" as const };
    if (data.prompt.length > model.promptMaxChars) {
      return { ok: false as const, error: "prompt_too_long" as const, maxChars: model.promptMaxChars };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!CONTENT_GENERATION_LIVE) {
      const start = await startGeneration({ model: model.id, prompt: data.prompt, params: data.params });
      if (!start.ok) return { ok: false as const, error: "disabled" as const };
      const { data: row, error } = await supabaseAdmin
        .from("generated_content")
        .insert({
          user_id: context.userId,
          kind: kindOfModel(model),
          model: model.id,
          prompt: data.prompt,
          params: data.params,
          status: "queued",
          aspect: data.aspect,
          ...(data.sourceTemplateId ? { source_template_id: data.sourceTemplateId } : {}),
        } as never)
        .select(COLS)
        .single();
      if (error || !row) return { ok: false as const, error: "save" as const };
      const item = toItem(row as unknown as Row);
      if (data.sourceTemplateId) {
        const { recordTemplateRemix } = await import("./community-templates.server");
        await recordTemplateRemix({ templateId: data.sourceTemplateId, remixUserId: context.userId, generationId: item.id });
      }
      return { ok: true as const, item, items: [item], stub: true };
    }

    const gen = await import("./content-generation.server");
    const block = await gen.checkGenerationAccess(context.userId);
    if (block) return { ok: false as const, error: block };
    const want = model.group === "image" ? Math.min(4, Math.max(1, Number(data.params["count"]) || 1)) : 1;

    // Референсы: params.ref_<слот> = storage://... или подписанная ссылка на свою готовую картинку/видео (строка или массив).
    const refs: KieRefs = {};
    const normalizedParams: Record<string, string | number | boolean | string[]> = { ...data.params };
    for (const [k, v] of Object.entries(data.params)) {
      if (!k.startsWith("ref_")) continue;
      const slot = k.slice(4) as keyof KieRefs;
      if (!(model.slots as readonly string[]).includes(slot)) continue;
      const list = typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
      const isAudioSlot = slot === "audioRefs" || slot === "speech";
      const preparedList: string[] = [];
      for (const raw of list) {
        const prepared = isAudioSlot
          ? await import("./audio-refs.server").then((m) => m.ensureCompatibleAudioStorageRef(context.userId, raw))
          : raw;
        preparedList.push(prepared);
        const url = await gen.resolveRefUrl(prepared, context.userId);
        if (url) refs[slot] = [...(refs[slot] ?? []), url];
        // Референсы из MCP нельзя терять молча: останавливаемся до списания.
        else if (typeof data.params["_mcp_refs"] === "string") return { ok: false as const, error: "ref_lost" as const };
      }
      if (isAudioSlot && preparedList.length) {
        normalizedParams[k] = typeof v === "string" ? preparedList[0]! : preparedList;
      }
    }
    if (refs.audioRefs?.length && model.group === "video") {
      normalizedParams["sound"] = true;
    }
    const built = buildKieTask({ model: model.id, prompt: data.prompt, aspect: data.aspect, params: normalizedParams, refs });
    if (!built.ok) return { ok: false as const, error: built.error };

    // Аватар считается за секунду речи: длину берём из самого аудио, а не из параметров клиента.
    delete normalizedParams["speechSeconds"];
    if (model.group === "avatar") {
      const speechRef = normalizedParams["ref_speech"];
      const ref = typeof speechRef === "string" ? speechRef : Array.isArray(speechRef) ? speechRef[0] : undefined;
      if (typeof ref === "string") {
        const { refDurationSeconds } = await import("./media-duration.server");
        const seconds = await refDurationSeconds(ref, context.userId);
        if (seconds) normalizedParams["speechSeconds"] = seconds;
      }
    }

    // Видео-референсы: длительность входных видео считаем по самим файлам, а не по параметрам клиента.
    delete normalizedParams["inputVideoSeconds"];
    if (model.group === "video") {
      const { billedVideoRefs } = await import("./content-models");
      const listOf = (k: string): string[] => {
        const v = normalizedParams[k];
        return typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
      };
      const billed = billedVideoRefs(model, {
        firstFrame: listOf("ref_firstFrame"),
        lastFrame: listOf("ref_lastFrame"),
        videoRefs: listOf("ref_videoRefs"),
      });
      if (billed.length) {
        const { refDurationSeconds } = await import("./media-duration.server");
        const durations = await Promise.all(billed.map((ref) => refDurationSeconds(ref, context.userId)));
        let total = 0;
        for (const d of durations) {
          // Длину не удалось определить - считаем по максимуму модели, чтобы не занизить цену.
          total += d ?? (model.duration?.max ?? 15);
        }
        if (total > 0) normalizedParams["inputVideoSeconds"] = Math.round(total * 100) / 100;
      }
    }

    const { debitCredits, refundCredits } = await import("./credits.server");
    return runLiveContentGeneration(
      {
        userId: context.userId,
        model,
        prompt: data.prompt,
        aspect: data.aspect,
        params: normalizedParams,
        want,
        sourceTemplateId: data.sourceTemplateId ?? null,
      },
      {
        findActiveDuplicate: async () => {
          const wantFp = generationFingerprint({
            model: model.id,
            prompt: data.prompt,
            aspect: data.aspect,
            params: normalizedParams,
          });
          const since = new Date(
            Date.now() - gen.generationMaxWaitMs({ model: model.id, params: normalizedParams }),
          ).toISOString();
          const { data: activeRows } = await supabaseAdmin
            .from("generated_content")
            .select("id, model, prompt, aspect, params")
            .eq("user_id", context.userId)
            .eq("model", model.id)
            .in("status", ["queued", "processing"])
            .gte("created_at", since)
            .limit(20);
          for (const r of (activeRows ?? []) as { id: string; model: string; prompt: string; aspect: string | null; params: unknown }[]) {
            const rp = r.params && typeof r.params === "object" && !Array.isArray(r.params) ? (r.params as Record<string, unknown>) : {};
            const fp = generationFingerprint({
              model: r.model,
              prompt: r.prompt,
              aspect: r.aspect ?? "9:16",
              params: rp,
            });
            if (fp === wantFp) return { id: r.id };
          }
          return null;
        },
        onRemixRecorded: async (generationId, templateId) => {
          const { recordTemplateRemix } = await import("./community-templates.server");
          await recordTemplateRemix({ templateId, remixUserId: context.userId, generationId });
        },
        debit: (uid, amount, reason) => debitCredits(supabaseAdmin as never, uid, amount, reason),
        refund: (uid, amount, reason) => refundCredits(supabaseAdmin as never, uid, amount, reason),
        createTask: () =>
          gen.routeAndCreateTask({
            model: model.id,
            prompt: data.prompt,
            aspect: data.aspect,
            params: normalizedParams,
            refs,
          }),
        insertRow: async (payload) => {
          const { data: row, error } = await supabaseAdmin
            .from("generated_content")
            .insert(payload as never)
            .select(COLS)
            .single();
          return { data: (row as unknown as Row) ?? null, error };
        },
        poll: (r) => gen.pollInBackground(r),
      },
    );
}

export const setGeneratedHidden = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), hidden: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("generated_content")
      .update({ hidden: data.hidden })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("id");
    if (error || !rows?.length) return { ok: false as const };
    return { ok: true as const };
  });

/** «В медиаплан» из «Моего контента»: слот готовой картинки, карусели или видео (params.mediaplan_at, без миграции). null - убрать из плана. */
export const scheduleGeneratedContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), scheduledFor: z.string().datetime({ offset: true }).nullable() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("generated_content")
      .select("id, params, status, kind")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !row) return { ok: false as const, error: "notFound" as const };
    const r = row as { params: unknown; status: string; kind: string };
    if (r.status === "failed" || (r.kind !== "carousel" && r.status !== "ready")) return { ok: false as const, error: "notReady" as const };
    const base = r.params && typeof r.params === "object" && !Array.isArray(r.params) ? { ...(r.params as Record<string, unknown>) } : {};
    const scheduledFor = data.scheduledFor ? new Date(data.scheduledFor).toISOString() : null;
    if (scheduledFor) {
      base["mediaplan_at"] = scheduledFor;
      if (r.kind === "carousel" && (!base["publish_status"] || base["publish_status"] === "none")) {
        base["carousel_autopublish"] = true;
      }
    } else {
      delete base["mediaplan_at"];
      if (r.kind === "carousel" && base["publish_status"] === "scheduled") {
        const oldPostId = typeof base["zernio_post_id"] === "string" ? base["zernio_post_id"] : null;
        if (oldPostId) {
          const { loadUserZernioKey } = await import("./zernio-key.server");
          const key = await loadUserZernioKey(context.userId, supabaseAdmin as never);
          if (key) {
            const { deleteVideoPost } = await import("./zernio.server");
            await deleteVideoPost(key, oldPostId).catch(() => undefined);
          }
          delete base["zernio_post_id"];
        }
        base["publish_status"] = "none";
        delete base["carousel_autopublish"];
      }
    }
    const { data: rows, error: upErr } = await supabaseAdmin
      .from("generated_content")
      .update({ params: base as never })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("id");
    if (upErr || !rows?.length) return { ok: false as const, error: "save" as const };
    return { ok: true as const, scheduledFor };
  });

/** Полное удаление материала из «Моего контента»: удаляет запись в БД и файл(ы) из хранилища. */
export const deleteGeneratedContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error: readErr } = await supabaseAdmin
      .from("generated_content")
      .select("id, file_path, model, params")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readErr) console.error("generated content delete read failed", readErr.message);
    if (!row) return { ok: false as const, error: "notFound" as const };
    const r = row as { id: string; file_path: string | null; model: string; params: unknown };

    const { data: removed, error: delErr } = await supabaseAdmin
      .from("generated_content")
      .delete()
      .eq("id", r.id)
      .eq("user_id", context.userId)
      .select("id");
    if (delErr || !removed?.length) {
      if (delErr) console.error("generated content delete failed", delErr.message);
      return { ok: false as const, error: "delete" as const };
    }

    if (r.file_path) {
      if (r.model === YAPPING_RECORDING_MODEL) {
        const { YAPPING_RECORDING_BUCKET, yappingPosterPathFromParams } = await import("./yapping-recording");
        const { POSTER_BUCKET } = await import("./reel-poster");
        const { error: stErr } = await supabaseAdmin.storage.from(YAPPING_RECORDING_BUCKET).remove([r.file_path]);
        if (stErr) console.error("yapping recording storage delete failed", stErr.message);
        const posterPath = yappingPosterPathFromParams(r.params, context.userId, r.id);
        if (posterPath) {
          const { error: pErr } = await supabaseAdmin.storage.from(POSTER_BUCKET).remove([posterPath]);
          if (pErr) console.error("yapping poster storage delete failed", pErr.message);
        }
      } else {
        const { GENERATED_BUCKET } = await import("./content-generation.server");
        const { error: stErr } = await supabaseAdmin.storage.from(GENERATED_BUCKET).remove([r.file_path]);
        if (stErr) console.error("generated content storage delete failed", stErr.message);
      }
    }

    return { ok: true as const };
  });

export { listAudioReferences, type AudioRefItem } from "./audio-refs.functions";

export { carouselBackgroundImage, carouselBackgroundStatus, updateCarousel } from "./carousel.functions";
