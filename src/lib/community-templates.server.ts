import {
  canPublishGenerationAsTemplate,
  normalizeTemplateTitle,
  resolveInitialTemplateStatus,
  type CommunityTemplateStatus,
} from "./community-templates";

export type GenerationForTemplate = {
  id: string;
  user_id: string;
  kind: string;
  model: string;
  prompt: string;
  params: unknown;
  status: string;
  file_path: string | null;
  aspect: string | null;
  hidden: boolean;
};

export type CommunityTemplateRow = {
  id: string;
  author_user_id: string;
  source_generation_id: string;
  title: string;
  prompt: string;
  video_path: string;
  poster_path: string | null;
  model: string;
  aspect_ratio: string;
  duration_sec: number | null;
  category: string;
  status: CommunityTemplateStatus;
  remix_count: number;
  created_at: string;
  approved_at: string | null;
  approved_by: string | null;
};

export type PublishTemplateDeps = {
  loadGeneration: (generationId: string, userId: string) => Promise<GenerationForTemplate | null>;
  isAdmin: (userId: string) => Promise<boolean>;
  findExistingByGeneration: (generationId: string) => Promise<CommunityTemplateRow | null>;
  upsertTemplate: (payload: {
    author_user_id: string;
    source_generation_id: string;
    title: string;
    prompt: string;
    video_path: string;
    poster_path: string | null;
    model: string;
    aspect_ratio: string;
    duration_sec: number | null;
    category: string;
    status: CommunityTemplateStatus;
    approved_at: string | null;
    approved_by: string | null;
  }) => Promise<CommunityTemplateRow | null>;
  nowIso?: () => string;
};

function extractDurationSec(params: unknown): number | null {
  if (!params || typeof params !== "object" || Array.isArray(params)) return null;
  const raw = (params as Record<string, unknown>)["duration"];
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

/** Публикует готовое сгенерированное видео пользователя в библиотеку шаблонов. */
export async function publishCommunityTemplateCore(
  input: { userId: string; generationId: string; title: string; consent: boolean },
  deps: PublishTemplateDeps,
): Promise<
  | { ok: true; template: CommunityTemplateRow; alreadyPublished?: boolean }
  | { ok: false; error: "consent" | "title" | "not_found" | "not_eligible" | "already_exists" | "save" }
> {
  if (!input.consent) return { ok: false, error: "consent" };
  const title = normalizeTemplateTitle(input.title);
  if (!title) return { ok: false, error: "title" };

  const gen = await deps.loadGeneration(input.generationId, input.userId);
  if (!gen) return { ok: false, error: "not_found" };
  if (!gen.file_path || !canPublishGenerationAsTemplate(gen)) {
    return { ok: false, error: "not_eligible" };
  }

  const existing = await deps.findExistingByGeneration(gen.id);
  if (existing && existing.status !== "rejected") {
    return { ok: false, error: "already_exists" };
  }

  const admin = await deps.isAdmin(input.userId);
  const status = resolveInitialTemplateStatus(admin);
  const now = (deps.nowIso ?? (() => new Date().toISOString()))();

  const saved = await deps.upsertTemplate({
    author_user_id: input.userId,
    source_generation_id: gen.id,
    title,
    prompt: gen.prompt.trim(),
    video_path: gen.file_path,
    poster_path: null,
    model: gen.model,
    aspect_ratio: gen.aspect || "9:16",
    duration_sec: extractDurationSec(gen.params),
    category: "community",
    status,
    approved_at: status === "approved" ? now : null,
    approved_by: status === "approved" ? input.userId : null,
  });

  if (!saved) return { ok: false, error: "save" };
  return { ok: true, template: saved };
}

export type ModerateTemplateDeps = {
  isAdmin: (userId: string) => Promise<boolean>;
  updateStatus: (input: {
    templateId: string;
    status: "approved" | "rejected";
    approvedAt: string | null;
    approvedBy: string | null;
  }) => Promise<CommunityTemplateRow | null>;
  nowIso?: () => string;
};

/** Модерация пользовательского шаблона (только админ). */
export async function moderateCommunityTemplateCore(
  input: { actorUserId: string; templateId: string; decision: "approved" | "rejected" },
  deps: ModerateTemplateDeps,
): Promise<
  | { ok: true; template: CommunityTemplateRow }
  | { ok: false; error: "forbidden" | "not_found" }
> {
  if (!(await deps.isAdmin(input.actorUserId))) {
    return { ok: false, error: "forbidden" };
  }
  const now = (deps.nowIso ?? (() => new Date().toISOString()))();
  const updated = await deps.updateStatus({
    templateId: input.templateId,
    status: input.decision,
    approvedAt: input.decision === "approved" ? now : null,
    approvedBy: input.decision === "approved" ? input.actorUserId : null,
  });
  if (!updated) return { ok: false, error: "not_found" };
  return { ok: true, template: updated };
}

export type RecordRemixDeps = {
  loadApprovedTemplate: (templateId: string) => Promise<{ id: string; author_user_id: string; remix_count: number } | null>;
  insertRemix: (row: {
    template_id: string;
    author_user_id: string;
    remix_user_id: string;
    generation_id: string;
  }) => Promise<boolean>;
  incrementRemixCount: (templateId: string, nextCount: number) => Promise<void>;
};

/**
 * Сохраняет связь «оригинал - ремикс» в template_remixes и увеличивает remix_count.
 * Идемпотентна по generation_id (повторная запись для той же генерации не накручивает счётчик).
 */
export async function recordTemplateRemixCore(
  input: { templateId: string; remixUserId: string; generationId: string },
  deps: RecordRemixDeps,
): Promise<{ recorded: boolean }> {
  const tpl = await deps.loadApprovedTemplate(input.templateId);
  if (!tpl) return { recorded: false };
  const inserted = await deps.insertRemix({
    template_id: tpl.id,
    author_user_id: tpl.author_user_id,
    remix_user_id: input.remixUserId,
    generation_id: input.generationId,
  });
  if (!inserted) return { recorded: false };
  await deps.incrementRemixCount(tpl.id, (tpl.remix_count ?? 0) + 1);
  return { recorded: true };
}

/** Реальная запись ремикса в БД (вызывается после успешного создания генерации). */
export async function recordTemplateRemix(input: {
  templateId: string;
  remixUserId: string;
  generationId: string;
}): Promise<{ recorded: boolean }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return await recordTemplateRemixCore(input, {
      loadApprovedTemplate: async (templateId) => {
        const { data, error } = await (supabaseAdmin as unknown as { from: (t: string) => any })
          .from("community_video_templates")
          .select("id, author_user_id, remix_count")
          .eq("id", templateId)
          .eq("status", "approved")
          .maybeSingle();
        if (error || !data) return null;
        return data as { id: string; author_user_id: string; remix_count: number };
      },
      insertRemix: async (row) => {
        const { error } = await (supabaseAdmin as unknown as { from: (t: string) => any }).from("template_remixes").insert(row as never);
        return !error;
      },
      incrementRemixCount: async (templateId, nextCount) => {
        const { count } = await (supabaseAdmin as unknown as { from: (t: string) => any })
          .from("template_remixes")
          .select("id", { count: "exact", head: true })
          .eq("template_id", templateId);
        const finalCount = typeof count === "number" && count >= nextCount ? count : nextCount;
        await (supabaseAdmin as unknown as { from: (t: string) => any })
          .from("community_video_templates")
          .update({ remix_count: finalCount } as never)
          .eq("id", templateId);
      },
    });
  } catch (e) {
    console.error("record template remix failed", e instanceof Error ? e.message : "unknown");
    return { recorded: false };
  }
}
