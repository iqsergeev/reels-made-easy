/**
 * «Сценарные ролики» по образцам (1.168): галочка в «Цехе», сценарные заготовки и админка
 * (образцы из таблицы, подборка треков). Образцы и треки читает только сервер.
 */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { productionTextAccountId } from "./production-text-source";
import { prepareWorkshopRequest, readWorkshopRequest, workshopRequestIds } from "./workshop-draft-request.server";
import { manualScenarioBriefError } from "./production-text-brief";
import { scenarioWriteFailure, scenarioWriteMessage } from "./workshop-scenario-failure";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NICHE_IDS } from "./cabinet-content";
import { ABOUT_MAX } from "./brief-infer";
import { IMAGE_TYPES } from "./upload-queue";
import { loadUserFeatures } from "./user-features";
import {
  WORKSHOP_ADD_MAX,
  WORKSHOP_DRAFTS_MAX,
  draftFromRow,
  type WorkshopDraft,
  type WorkshopDraftRow,
} from "./workshop-drafts";
import { joinScenarioText, SCENARIO_SAMPLES_MIN } from "./scenario-samples";
import { kitCaption, kitComplete } from "./author-unpack";
import { textStyleColumn, textStyleSchema } from "./text-style";
import { rotateWorkshopStoryIdea, WORKSHOP_STORY_IDEAS, workshopStoryIdea } from "./workshop-story-ideas";
import type { SampleScenarioItem } from "./scenario-samples.server";
import { NATIVE_REVIEW_COLUMN, withNativeWorkshopReview } from "./workshop-review-marker";

const briefSchema = z.object({
  accountId: productionTextAccountId,
  manualScenario: z.literal(true).optional(),
  preparedStoryIdea: z.enum(WORKSHOP_STORY_IDEAS).optional(),
  niche: z.enum(NICHE_IDS).nullable(),
  nicheSubtype: z.string().max(200).default(""),
  product: z.string().max(200).default(""),
  audience: z.string().max(200).default(""),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: z.array(z.string().max(300)).max(5).default([]),
  about: z.string().max(ABOUT_MAX).default(""),
  lang: z.enum(["ru", "en"]).default("ru"),
})
  .refine((data) => !data.manualScenario || data.accountId === null, "Invalid manual scenario source")
  .refine((data) => !data.preparedStoryIdea || (data.accountId !== undefined && !data.manualScenario),
    "Choose a connected Instagram account or no account for a prepared story");
type BriefInput = z.infer<typeof briefSchema>;

const DRAFT_COLUMNS =
  "id, object_path, file_name, file_size, content_type, hook_text, caption, code_word, code_word_reward, status, batch_id, last_error, built_at, created_at, updated_at, autofill_done, reel_style, text_style";

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

export type WorkshopScenarioState = {
  available: boolean;
  enabled: boolean;
  unpacked: boolean;
  samplesOk: boolean;
  /** Профиль собран экспресс-распаковкой: сценарии идут с припиской про нишу. */
  draft?: boolean;
  /** У профиля-черновика есть набор экспресса: тексты на подложку берутся из него. */
  kit?: boolean;
};

/** Сценарные открываются после подтверждённого профиля в «Распаковке»; образцы нужны, чтобы тексты можно было написать. */
export const getWorkshopScenario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkshopScenarioState> => {
    try {
      const db = await admin();
      const { loadUsableSamples } = await import("./scenario-samples.server");
      const [samples, profile, author] = await Promise.all([
        loadUsableSamples(db),
        db.from("profiles").select("workshop_scenario").eq("user_id", context.userId).maybeSingle(),
        import("./author-unpack.server")
          .then((m) => m.loadConfirmedAuthorProfile(context.userId, db))
          .catch(() => null),
      ]);
      const unpacked = Boolean(author);
      const samplesOk = samples.length >= SCENARIO_SAMPLES_MIN;
      const available = unpacked && samplesOk;
      const enabled = Boolean(
        (profile.data as { workshop_scenario?: boolean } | null)?.workshop_scenario,
      );
      return { available, enabled: available && enabled, unpacked, samplesOk, draft: Boolean(author?.draft), kit: Boolean(author?.draft && kitComplete(author.kit)) };
    } catch {
      return { available: false, enabled: false, unpacked: false, samplesOk: false };
    }
  });

/** Сохраняет галочку: её читают «Цех» и автопилот (сценарные сборки, пока галочка стоит). */
export const setWorkshopScenario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const db = await admin();
    const { error } = await db
      .from("profiles")
      .update({ workshop_scenario: data.enabled } as never)
      .eq("user_id", context.userId);
    return { ok: !error };
  });

async function scenarioBrief(
  userId: string,
  data: BriefInput,
  db: SupabaseClient,
  avoid: string[] = [],
) {
  // This is a guided opt-in, not Personal Memory. Owned backing metadata
  // describes the file, not what happens in it, so use a ready editable example.
  if (data.preparedStoryIdea && data.accountId === null) return { ok: true as const, usePrepared: true as const };
  // Explicit “no Instagram” + hand-entered scenario is not the user's saved
  // Personal Memory. Accept only the two declared fields; ignore other input.
  if (data.manualScenario) {
    const error = manualScenarioBriefError(data.product, data.audience, data.lang);
    if (error) return { ok: false as const, error };
    return { ok: true as const, brief: {
      niche: null, nicheSubtype: "", product: data.product.trim(), audience: data.audience.trim(),
      about: "", notes: [], tone: data.tone, lang: data.lang, handle: "", unpack: null,
      avoid: [], promptContext: "", productionExample: true,
    } };
  }
  const { loadProductionTextContext, productionTextContextError } =
    await import("./production-text-context.server");
  const scoped = await loadProductionTextContext(db, userId, data, "script", { handle: true });
  if (data.preparedStoryIdea && !scoped.accountUnavailable && !scoped.promptContext)
    return { ok: true as const, usePrepared: true as const };
  const error = productionTextContextError(scoped, data.lang);
  if (error) return { ok: false as const, error };
  const { unpack, handle, promptContext } = scoped;
  return { ok: true as const, brief: {
    niche: data.preparedStoryIdea ? null : data.niche,
    nicheSubtype: data.preparedStoryIdea ? "" : data.nicheSubtype,
    product: data.preparedStoryIdea ? "" : data.product,
    audience: data.preparedStoryIdea ? "" : data.audience,
    tone: data.tone,
    notes: data.preparedStoryIdea ? [] : data.notes,
    about: data.preparedStoryIdea ? "" : data.about,
    lang: data.lang,
    handle,
    unpack,
    avoid: data.accountId === undefined ? avoid : [],
    promptContext,
    productionExample: true,
  } };
}

type StorySource = Extract<Awaited<ReturnType<typeof scenarioBrief>>, { ok: true }>;

async function writeWorkshopStories(
  source: StorySource, data: BriefInput, count: number, previous?: string,
): Promise<{ items: SampleScenarioItem[]; usedPreparedStory: boolean }> {
  const prepared = () => {
    const idea = data.preparedStoryIdea;
    if (!idea) throw new Error("Missing prepared story selection");
    const first = previous && joinScenarioText(workshopStoryIdea(idea, data.lang).paragraphs) === previous ? 1 : 0;
    return {
      items: Array.from({ length: count }, (_, i) => {
        const example = workshopStoryIdea(rotateWorkshopStoryIdea(idea, i + first), data.lang);
        return { paragraphs: [...example.paragraphs], caption: example.caption };
      }),
      usedPreparedStory: true,
    };
  };
  if (!source.brief) return prepared();
  try {
    const { generateSampleScenarios } = await import("./scenario-samples.server");
    return { items: await generateSampleScenarios(source.brief, count), usedPreparedStory: false };
  } catch (error) {
    // A verified account analysis is always tried first. Local examples do not
    // retry a blocked provider or create another metered request.
    if (!data.preparedStoryIdea || scenarioWriteFailure(error) === "unexpected") throw error;
    console.warn("[workshop-scenario] used prepared example", scenarioWriteFailure(error));
    return prepared();
  }
}

const itemSchema = z.object({
  path: z.string().min(1).max(700),
  name: z.string().min(1).max(255),
  size: z
    .number()
    .int()
    .positive()
    .max(500 * 1024 * 1024),
  contentType: z
    .string()
    .max(100)
    .refine(
      (t) => t.startsWith("video/") || (IMAGE_TYPES as readonly string[]).includes(t),
      "Unsupported type",
    ),
});

export type ScenarioDraftsResult =
  | { ok: true; drafts: WorkshopDraft[]; createdIds?: string[]; usedPreparedStory?: boolean }
  | { ok: false; error: string; unpackRequired?: true };

function workshopScenarioFailure(e: unknown, lang: BriefInput["lang"]): ScenarioDraftsResult & { ok: false } {
  const reason = scenarioWriteFailure(e);
  // Validation diagnostics can contain excerpts of sample content. Log only the label.
  console.error("[workshop-scenario] generation failed", reason);
  return { ok: false, error: scenarioWriteMessage(reason, lang) };
}

function unpackScenarioError(lang: "ru" | "en"): string {
  return lang === "en"
    ? "Go through Memory first - then the story texts will match your direction."
    : "Сначала пройди «Память» - тогда сценарные тексты подстроятся под твоё направление.";
}

/** «Сделать сценарные ролики»: на каждую подложку - 3 абзаца по образцам и описание. */
export const makeScenarioDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        items: z.array(itemSchema).min(1).max(WORKSHOP_ADD_MAX),
        requestId: z.string().uuid().optional(),
        nativeReview: z.literal(true).optional(),
        brief: briefSchema,
        allowUnbound: z.boolean().optional(),
        textStyle: textStyleSchema.optional(),
      })
      .refine((data) => !data.nativeReview || Boolean(data.requestId && data.brief.preparedStoryIdea), "Invalid native scenario review")
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ScenarioDraftsResult> => {
    const userId = context.userId;
    if (data.items.some((it) => !it.path.startsWith(`${userId}/`) || it.path.includes(".."))) {
      return { ok: false, error: "Не удалось подтвердить владельца подложки." };
    }
    if (data.brief.manualScenario) {
      const incomplete = manualScenarioBriefError(data.brief.product, data.brief.audience, data.brief.lang);
      if (incomplete) return { ok: false, error: incomplete };
    }
    const paths = data.items.map((it) => it.path);
    if (data.requestId && new Set(paths).size !== paths.length)
      return { ok: false, error: "Выбери каждую подложку один раз." };
    const requestIds = data.requestId ? workshopRequestIds(userId, "scenario", data.requestId, paths, data.nativeReview) : null;
    return prepareWorkshopRequest(requestIds, async () => {
    const db = await admin();
    if (requestIds) {
      const previous = await readWorkshopRequest(db, userId, requestIds, DRAFT_COLUMNS, "scenario");
      if ("ready" in previous) return { ok: true, createdIds: requestIds, drafts: previous.ready.map(draftFromRow) };
      if ("error" in previous) return { ok: false, error: "Не удалось проверить черновики. Попробуй ещё раз." };
    }
    const unbound = data.allowUnbound === true || data.brief.manualScenario === true || Boolean(data.brief.preparedStoryIdea);
    /** Результат экспресса: тексты на подложку, хуки и призыв - подставляем в заготовки «Цеха». */
    let kit: import("./author-unpack").ExpressKit | null = null;
    if (!unbound) {
      const { requireUnpack } = await import("./unpack.server");
      const blocked = await requireUnpack(userId, data.brief.lang);
      if (blocked) return { ok: false, error: blocked.error, unpackRequired: true };
      const author = typeof data.brief.accountId === "string" ? null : await import("./author-unpack.server")
        .then((m) => m.loadConfirmedAuthorProfile(userId))
        .catch(() => null);
      if (!author && typeof data.brief.accountId !== "string") {
        return { ok: false, error: unpackScenarioError(data.brief.lang), unpackRequired: true };
      }
      if (author?.draft && kitComplete(author.kit)) kit = author.kit;
    }
    const { count } = await db
      .from("workshop_drafts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .neq("status", "built");
    if ((count ?? 0) + data.items.length > WORKSHOP_DRAFTS_MAX) {
      return {
        ok: false,
        error: `В производстве можно держать до ${WORKSHOP_DRAFTS_MAX} заготовок. Собери или удали лишние.`,
      };
    }
    let items: SampleScenarioItem[];
    let usedPreparedStory = false;
    try {
      const fromKit = Math.min(kit?.stories.length ?? 0, data.items.length);
      const prepared = data.items.length > fromKit ? await scenarioBrief(userId, data.brief, db) : null;
      if (prepared && !prepared.ok) return prepared;
      const rest = prepared
        ? await writeWorkshopStories(prepared, data.brief, data.items.length - fromKit)
        : { items: [], usedPreparedStory: false };
      usedPreparedStory = rest.usedPreparedStory;
      items = [
        ...Array.from({ length: fromKit }, (_, i) => ({
          paragraphs: kit!.stories[i]!.paragraphs,
          caption: kitCaption(kit!, i),
        })),
        ...rest.items,
      ];
    } catch (e) {
      return workshopScenarioFailure(e, data.brief.lang);
    }
    // Приписка про нишу - служебная: она живёт в серой плашке «Цеха», в описание ролика не попадает.
    const rows = data.items.map((it, i) => {
      return {
      id: requestIds?.[i] ?? crypto.randomUUID(),
      user_id: userId,
      object_path: it.path,
      file_name: it.name,
      file_size: it.size,
      content_type: it.contentType,
      hook_text: joinScenarioText(items[i]!.paragraphs),
      caption: items[i]!.caption,
      code_word: "",
      code_word_reward: "",
      reel_style: "scenario",
      autofill_done: true,
      ...(data.nativeReview
        ? { text_style: withNativeWorkshopReview(textStyleColumn(data.textStyle, "scenario").text_style) }
        : textStyleColumn(data.textStyle, "scenario")),
      };
    });
    // A text draft is not a render order, including when an older tab sends
    // buildRequested. Only the separate confirmation can claim this draft.
    const { error } = await db.from("workshop_drafts").insert(rows);
    if (error) {
      if (error.code === "23505" && requestIds) {
        const previous = await readWorkshopRequest(db, userId, requestIds, DRAFT_COLUMNS, "scenario");
        if ("ready" in previous) return { ok: true, createdIds: requestIds, drafts: previous.ready.map(draftFromRow) };
      }
      console.error("scenario drafts insert failed", error.message);
      return { ok: false, error: "Не удалось добавить заготовки. Попробуй ещё раз." };
    }
    const { data: list, error: listError } = await db
      .from("workshop_drafts")
      .select(DRAFT_COLUMNS)
      .eq("user_id", userId)
      .neq("status", "built")
      .order("created_at", { ascending: false })
      .limit(WORKSHOP_DRAFTS_MAX + 40);
    if (listError && requestIds) {
      const saved = await readWorkshopRequest(db, userId, requestIds, DRAFT_COLUMNS, "scenario");
      if ("ready" in saved) return { ok: true, createdIds: requestIds, drafts: saved.ready.map(draftFromRow) };
    }
    if (listError) return { ok: false, error: "Не удалось обновить производство. Попробуй ещё раз." };
    return {
      ok: true,
      createdIds: rows.map((row) => row.id),
      drafts: ((list ?? []) as WorkshopDraftRow[]).map(draftFromRow),
      ...(usedPreparedStory ? { usedPreparedStory: true } : {}),
    };
    });
  });

/** «Другой текст» у сценарной заготовки: новые 3 абзаца и описание. */
export const regenerateScenarioDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), brief: briefSchema }).parse(d))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; draft: WorkshopDraft; usedPreparedStory?: boolean } | { ok: false; error: string }> => {
      const db = await admin();
      const { data: row } = await db
        .from("workshop_drafts")
        .select("hook_text, reel_style, status, caption")
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .is(NATIVE_REVIEW_COLUMN, null)
        .maybeSingle();
      const current = row as {
        hook_text?: string;
        reel_style?: string;
        status?: string;
        caption?: string;
      } | null;
      if (!current || current.reel_style !== "scenario" || current.status !== "draft") {
        return { ok: false, error: "Заготовка уже собирается или её нет." };
      }
      let item: SampleScenarioItem;
      let usedPreparedStory = false;
      try {
        const prepared = await scenarioBrief(context.userId, data.brief, db, [current.hook_text ?? ""]);
        if (!prepared.ok) return prepared;
        const result = await writeWorkshopStories(prepared, data.brief, 1, current.hook_text);
        item = result.items[0]!;
        usedPreparedStory = result.usedPreparedStory;
      } catch (e) {
        return workshopScenarioFailure(e, data.brief.lang);
      }
      const { data: updated, error } = await db
        .from("workshop_drafts")
        .update({
          hook_text: joinScenarioText(item.paragraphs),
          caption: item.caption,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .eq("status", "draft")
        .is(NATIVE_REVIEW_COLUMN, null)
        .select(DRAFT_COLUMNS)
        .maybeSingle();
      if (error || !updated) return { ok: false, error: "Не удалось сохранить. Попробуй ещё раз." };
      return { ok: true, draft: draftFromRow(updated as WorkshopDraftRow), ...(usedPreparedStory ? { usedPreparedStory: true } : {}) };
    },
  );

// ---------- админка ----------

async function requireAdmin(context: { supabase: unknown; userId: string }): Promise<boolean> {
  const features = await loadUserFeatures(context.supabase, context.userId);
  return features.admin;
}

export type ScenarioAdminSample = {
  code: string;
  url: string;
  status: string;
  paragraphs: number;
  lastError: string | null;
  collectedAt: string | null;
};

export type ScenarioAdminTrack = {
  id: string;
  title: string;
  actualFrom: string;
  actualUntil: string | null;
  enabled: boolean;
  current: boolean;
  size: number;
};

export type ScenarioAdminOverview =
  | {
      ok: true;
      samples: ScenarioAdminSample[];
      counts: Record<string, number>;
      usable: number;
      lastSyncAt: string | null;
      lastError: string | null;
      tracks: ScenarioAdminTrack[];
    }
  | { ok: false; error: string };

async function overview(db: SupabaseClient): Promise<ScenarioAdminOverview> {
  const { loadUsableSamples, moscowDate, trackIsCurrent } =
    await import("./scenario-samples.server");
  const [samples, tracks, state, usable] = await Promise.all([
    db
      .from("scenario_samples")
      .select("reel_code, url, status, paragraphs, last_error, collected_at, sheet_position")
      .order("sheet_position", { ascending: true, nullsFirst: false })
      .limit(500),
    db
      .from("scenario_music_tracks")
      .select("id, title, actual_from, actual_until, enabled, file_size, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    db.from("app_settings").select("value").eq("key", "scenario_samples").maybeSingle(),
    loadUsableSamples(db),
  ]);
  if (samples.error || tracks.error)
    return { ok: false, error: "Таблицы ещё обновляются. Попробуй через пару минут." };
  const list = (samples.data ?? []) as {
    reel_code: string;
    url: string;
    status: string;
    paragraphs: string[] | null;
    last_error: string | null;
    collected_at: string | null;
  }[];
  const counts: Record<string, number> = {};
  for (const s of list) counts[s.status] = (counts[s.status] ?? 0) + 1;
  const value = ((state.data as { value?: Record<string, unknown> } | null)?.value ?? {}) as {
    lastSyncAt?: string;
    lastError?: string | null;
  };
  const today = moscowDate();
  return {
    ok: true,
    samples: list.map((s) => ({
      code: s.reel_code,
      url: s.url,
      status: s.status,
      paragraphs: s.paragraphs?.length ?? 0,
      lastError: s.last_error,
      collectedAt: s.collected_at,
    })),
    counts,
    usable: usable.length,
    lastSyncAt: value.lastSyncAt ?? null,
    lastError: value.lastError ?? null,
    tracks: (
      (tracks.data ?? []) as {
        id: string;
        title: string;
        actual_from: string;
        actual_until: string | null;
        enabled: boolean;
        file_size: number;
      }[]
    ).map((t) => ({
      id: t.id,
      title: t.title,
      actualFrom: t.actual_from,
      actualUntil: t.actual_until,
      enabled: t.enabled,
      current: trackIsCurrent(t, today),
      size: Number(t.file_size) || 0,
    })),
  };
}

const DENIED = { ok: false as const, error: "Только для администратора." };

export const scenarioAdminOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ScenarioAdminOverview> => {
    if (!(await requireAdmin(context))) return DENIED;
    return overview(await admin());
  });

/** «Обновить сейчас»: таблица читается сразу, кадры и подписи новых ссылок соберёт сервер в течение 10 минут. */
export const scenarioAdminSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ScenarioAdminOverview & { sync?: string }> => {
    if (!(await requireAdmin(context))) return DENIED;
    const db = await admin();
    const { requestScenarioSync } = await import("./scenario-samples.server");
    const res = await requestScenarioSync(db);
    const view = await overview(db);
    const sync = res.ok
      ? `Ссылок в таблице: ${res.total}. Новых: ${res.added}, снова в работе: ${res.reactivated}, выключено: ${res.deactivated}.`
      : res.message;
    return view.ok ? { ...view, sync } : view;
  });

const AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
] as const;

/** Ссылка для загрузки трека в приватное хранилище подборки. */
export const scenarioAdminTrackUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().min(1).max(200),
        contentType: z.enum(AUDIO_TYPES),
        size: z
          .number()
          .int()
          .positive()
          .max(25 * 1024 * 1024),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }> => {
      if (!(await requireAdmin(context))) return DENIED;
      const ext = (/\.([a-z0-9]{2,4})$/i.exec(data.name)?.[1] ?? "mp3").toLowerCase();
      const path = `tracks/${crypto.randomUUID()}.${ext}`;
      const db = await admin();
      const { data: signed, error } = await db.storage
        .from("scenario-music")
        .createSignedUploadUrl(path);
      if (error || !signed) return { ok: false, error: "Не удалось подготовить загрузку." };
      return { ok: true, path, token: signed.token };
    },
  );

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const scenarioAdminAddTrack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        path: z.string().regex(/^tracks\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/),
        title: z.string().trim().min(1).max(200),
        contentType: z.enum(AUDIO_TYPES),
        size: z
          .number()
          .int()
          .positive()
          .max(25 * 1024 * 1024),
        actualFrom: dateSchema,
        actualUntil: dateSchema.nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ScenarioAdminOverview> => {
    if (!(await requireAdmin(context))) return DENIED;
    if (data.actualUntil && data.actualUntil < data.actualFrom)
      return { ok: false, error: "Дата окончания раньше начала." };
    const db = await admin();
    const { error } = await db.from("scenario_music_tracks").insert({
      title: data.title,
      object_path: data.path,
      content_type: data.contentType,
      file_size: data.size,
      actual_from: data.actualFrom,
      actual_until: data.actualUntil,
      created_by: context.userId,
    });
    if (error) return { ok: false, error: "Не удалось сохранить трек." };
    return overview(db);
  });

export const scenarioAdminUpdateTrack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        enabled: z.boolean().optional(),
        remove: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ScenarioAdminOverview> => {
    if (!(await requireAdmin(context))) return DENIED;
    const db = await admin();
    if (data.remove) {
      const { data: row } = await db
        .from("scenario_music_tracks")
        .select("object_path")
        .eq("id", data.id)
        .maybeSingle();
      await db.from("scenario_music_tracks").delete().eq("id", data.id);
      const path = (row as { object_path?: string } | null)?.object_path;
      if (path) await db.storage.from("scenario-music").remove([path]);
    } else if (data.enabled !== undefined) {
      await db.from("scenario_music_tracks").update({ enabled: data.enabled }).eq("id", data.id);
    }
    return overview(db);
  });
