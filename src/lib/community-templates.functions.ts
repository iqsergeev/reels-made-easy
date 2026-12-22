/**
 * Серверные функции библиотеки шаблонов сообщества и модерации (пункты 1-3).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CommunityVideoTemplate, MyPublishedTemplateStatus } from "./community-templates";
import { MAX_TEMPLATE_TITLE_CHARS } from "./community-templates";
import {
  moderateCommunityTemplateCore,
  publishCommunityTemplateCore,
  type CommunityTemplateRow,
  type GenerationForTemplate,
} from "./community-templates.server";

const COLS =
  "id, author_user_id, source_generation_id, title, prompt, video_path, poster_path, model, aspect_ratio, duration_sec, category, status, remix_count, created_at, approved_at, approved_by";

async function hydrateTemplates(
  rows: readonly CommunityTemplateRow[],
  viewerUserId: string,
): Promise<CommunityVideoTemplate[]> {
  if (!rows.length) return [];
  const [{ signGenerated }, { signContentPosterUrl }] = await Promise.all([
    import("./content-generation.server"),
    import("./content-poster.server"),
  ]);
  const videoPaths = rows.map((r) => r.video_path).filter(Boolean);
  const signedVideos = videoPaths.length ? await signGenerated(videoPaths).catch(() => new Map<string, string>()) : new Map<string, string>();

  return rows.map((r) => ({
    id: r.id,
    authorUserId: r.author_user_id,
    sourceGenerationId: r.source_generation_id,
    title: r.title,
    prompt: r.prompt,
    videoUrl: signedVideos.get(r.video_path) ?? null,
    posterUrl: signContentPosterUrl({ kind: "gen", id: r.source_generation_id, userId: r.author_user_id }),
    model: r.model,
    aspectRatio: r.aspect_ratio || "9:16",
    durationSec: r.duration_sec,
    category: r.category || "community",
    status: r.status,
    remixCount: r.remix_count ?? 0,
    createdAt: r.created_at,
    approvedAt: r.approved_at,
    isOwn: r.author_user_id === viewerUserId,
  }));
}

/** Список одобренных шаблонов сообщества (+ очередь модерации для админа). */
export const listCommunityTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadUserFeatures } = await import("./user-features");
    const features = await loadUserFeatures(supabaseAdmin, context.userId);
    const isAdmin = Boolean(features.admin);

    const { data: approvedData, error: approvedErr } = await (supabaseAdmin as unknown as { from: (t: string) => any })
      .from("community_video_templates")
      .select(COLS)
      .eq("status", "approved")
      .order("remix_count", { ascending: false })
      .order("approved_at", { ascending: false })
      .limit(60);

    if (approvedErr) {
      console.error("list community templates failed", approvedErr.message);
      return { ok: true as const, templates: [] as CommunityVideoTemplate[], pending: [] as CommunityVideoTemplate[], isAdmin };
    }

    let pendingRows: CommunityTemplateRow[] = [];
    if (isAdmin) {
      const { data: pendingData, error: pendingErr } = await (supabaseAdmin as unknown as { from: (t: string) => any })
        .from("community_video_templates")
        .select(COLS)
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(50);
      if (!pendingErr && pendingData) pendingRows = pendingData as unknown as CommunityTemplateRow[];
    }

    const approvedRows = (approvedData ?? []) as unknown as CommunityTemplateRow[];
    const [templates, pending] = await Promise.all([
      hydrateTemplates(approvedRows, context.userId),
      hydrateTemplates(pendingRows, context.userId),
    ]);

    return { ok: true as const, templates, pending, isAdmin };
  });

/** Статусы публикаций текущего пользователя по source_generation_id (для «Моего контента»). */
export const listMyCommunityTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as unknown as { from: (t: string) => any })
      .from("community_video_templates")
      .select("id, source_generation_id, title, status, remix_count")
      .eq("author_user_id", context.userId)
      .limit(200);

    if (error) {
      console.error("list my community templates failed", error.message);
      return { ok: true as const, byGenerationId: {} as Record<string, MyPublishedTemplateStatus> };
    }

    const byGenerationId: Record<string, MyPublishedTemplateStatus> = {};
    for (const row of (data ?? []) as unknown as {
      id: string;
      source_generation_id: string;
      title: string;
      status: MyPublishedTemplateStatus["status"];
      remix_count: number;
    }[]) {
      byGenerationId[row.source_generation_id] = {
        id: row.id,
        sourceGenerationId: row.source_generation_id,
        title: row.title,
        status: row.status,
        remixCount: row.remix_count ?? 0,
      };
    }
    return { ok: true as const, byGenerationId };
  });

/** Разместить готовое сгенерированное видео в общей библиотеке шаблонов. */
export const publishCommunityTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        generationId: z.string().uuid(),
        title: z.string().trim().min(1).max(MAX_TEMPLATE_TITLE_CHARS),
        consent: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadUserFeatures } = await import("./user-features");

    const res = await publishCommunityTemplateCore(
      { userId: context.userId, generationId: data.generationId, title: data.title, consent: data.consent },
      {
        loadGeneration: async (generationId, userId) => {
          const { data: row, error } = await supabaseAdmin
            .from("generated_content")
            .select("id, user_id, kind, model, prompt, params, status, file_path, aspect, hidden")
            .eq("id", generationId)
            .eq("user_id", userId)
            .maybeSingle();
          if (error || !row) return null;
          return row as unknown as GenerationForTemplate;
        },
        isAdmin: async (userId) => Boolean((await loadUserFeatures(supabaseAdmin, userId)).admin),
        findExistingByGeneration: async (generationId) => {
          const { data: row, error } = await (supabaseAdmin as unknown as { from: (t: string) => any })
            .from("community_video_templates")
            .select(COLS)
            .eq("source_generation_id", generationId)
            .maybeSingle();
          if (error || !row) return null;
          return row as unknown as CommunityTemplateRow;
        },
        upsertTemplate: async (payload) => {
          const { data: row, error } = await (supabaseAdmin as unknown as { from: (t: string) => any })
            .from("community_video_templates")
            .upsert(payload as never, { onConflict: "source_generation_id" })
            .select(COLS)
            .single();
          if (error || !row) {
            if (error) console.error("publish community template failed", error.message);
            return null;
          }
          return row as unknown as CommunityTemplateRow;
        },
      },
    );

    if (!res.ok) return res;
    return {
      ok: true as const,
      template: {
        id: res.template.id,
        sourceGenerationId: res.template.source_generation_id,
        title: res.template.title,
        status: res.template.status,
        remixCount: res.template.remix_count ?? 0,
      } satisfies MyPublishedTemplateStatus,
    };
  });

/** Снять свой шаблон с публикации (удаляет заявку/шаблон из библиотеки). */
export const unpublishCommunityTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ generationId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: removed, error } = await (supabaseAdmin as unknown as { from: (t: string) => any })
      .from("community_video_templates")
      .delete()
      .eq("source_generation_id", data.generationId)
      .eq("author_user_id", context.userId)
      .select("id");
    if (error || !removed?.length) return { ok: false as const };
    return { ok: true as const };
  });

/** Модерация шаблона (только для админа): одобрить или отклонить. */
export const moderateCommunityTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        templateId: z.string().uuid(),
        decision: z.enum(["approved", "rejected"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadUserFeatures } = await import("./user-features");

    const res = await moderateCommunityTemplateCore(
      { actorUserId: context.userId, templateId: data.templateId, decision: data.decision },
      {
        isAdmin: async (userId) => Boolean((await loadUserFeatures(supabaseAdmin, userId)).admin),
        updateStatus: async ({ templateId, status, approvedAt, approvedBy }) => {
          const { data: row, error } = await (supabaseAdmin as unknown as { from: (t: string) => any })
            .from("community_video_templates")
            .update({ status, approved_at: approvedAt, approved_by: approvedBy } as never)
            .eq("id", templateId)
            .select(COLS)
            .maybeSingle();
          if (error || !row) return null;
          return row as unknown as CommunityTemplateRow;
        },
      },
    );

    if (!res.ok) return res;
    const [hydrated] = await hydrateTemplates([res.template], context.userId);
    return { ok: true as const, template: hydrated! };
  });
