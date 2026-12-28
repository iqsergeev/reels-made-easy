/**
 * Серверный CRUD динамических видеошаблонов (public.video_templates).
 * Поддерживает две ветки:
 *  - scope = 'global': создаёт/редактирует/публикует/скрывает только администратор (user_features.is_admin)
 *  - scope = 'user': личные шаблоны пользователя (видны только владельцу owner_user_id)
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ReferenceKeyframeSchema,
  TemplateInputFieldSchema,
  VisualBlueprintSchema,
  compileBlueprintToSpec,
  sanitizeTemplateCopy,
  slugifyTemplateTitle,
  validateDynamicSpecJson,
  type DynamicVideoTemplate,
} from "./dynamic";

export async function isUserAdmin(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_features")
    .select("is_admin")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean((data as { is_admin?: boolean } | null)?.is_admin);
}

export const CreateVideoTemplateInputSchema = z.object({
  scope: z.enum(["global", "user"]).default("user"),
  slug: z.string().min(2).max(80).optional(),
  title_ru: z.string().min(2).max(120),
  title_en: z.string().min(2).max(120).optional(),
  description_ru: z.string().max(600).default(""),
  description_en: z.string().max(600).optional(),
  category: z.string().max(40).default("content"),
  niche: z.enum(["real_estate", "business_marketing", "beauty", "content"]).default("content"),
  assembly_format: z.enum(["avatar_voice", "object_scenes", "hybrid"]).optional(),
  required_inputs: z.union([z.array(z.string().max(120)).max(8), z.object({ ru: z.string().max(240), en: z.string().max(240) })]).optional(),
  mode: z.enum(["video_montage", "photo_to_video_montage"]),
  preview_url: z.string().max(2000).optional().nullable(),
  preview_video_url: z.string().max(2000).optional().nullable(),
  poster_url: z.string().max(2000).optional().nullable(),
  source_video_url: z.string().max(2000).optional().nullable(),
  reference_keyframes_json: z.array(ReferenceKeyframeSchema).max(12).default([]),
  visual_blueprint_json: z.record(z.string(), z.unknown()).default({}),
  spec_json: z.unknown(),
  input_schema_json: z.array(TemplateInputFieldSchema).max(12).default([]),
  ai_prompt_template: z.string().max(4000).optional().nullable(),
  credits_cost: z.number().int().min(1).max(300).default(15),
  is_published: z.boolean().default(false),
});

export const UpdateVideoTemplateInputSchema = z.object({
  id: z.string().uuid(),
  title_ru: z.string().min(2).max(120).optional(),
  title_en: z.string().min(2).max(120).optional(),
  description_ru: z.string().max(600).optional(),
  description_en: z.string().max(600).optional(),
  category: z.string().max(40).optional(),
  niche: z.enum(["real_estate", "business_marketing", "beauty", "content"]).optional(),
  assembly_format: z.enum(["avatar_voice", "object_scenes", "hybrid"]).optional(),
  required_inputs: z.union([z.array(z.string().max(120)).max(8), z.object({ ru: z.string().max(240), en: z.string().max(240) })]).optional(),
  mode: z.enum(["video_montage", "photo_to_video_montage"]).optional(),
  preview_url: z.string().max(2000).optional().nullable(),
  preview_video_url: z.string().max(2000).optional().nullable(),
  poster_url: z.string().max(2000).optional().nullable(),
  ai_prompt_template: z.string().max(4000).optional().nullable(),
  input_schema_json: z.array(TemplateInputFieldSchema).max(12).optional(),
  visual_blueprint_json: z.record(z.string(), z.unknown()).optional(),
  spec_json: z.unknown().optional(),
  credits_cost: z.number().int().min(1).max(300).optional(),
  is_published: z.boolean().optional(),
});

function getDb(supabaseAdmin: unknown) {
  return supabaseAdmin as {
    from: (table: string) => any;
  };
}

export async function listAvailableVideoTemplates(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = getDb(supabaseAdmin);
  const admin = await isUserAdmin(userId);

  const [globalRes, userRes, adminDraftsRes] = await Promise.all([
    db
      .from("video_templates")
      .select("*")
      .eq("scope", "global")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("video_templates")
      .select("*")
      .eq("scope", "user")
      .eq("owner_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      ? db
          .from("video_templates")
          .select("*")
          .eq("scope", "global")
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (globalRes.error || userRes.error || adminDraftsRes.error) {
    throw new Error("Не удалось загрузить каталог шаблонов");
  }

  return {
    isAdmin: admin,
    globalTemplates: (globalRes.data ?? []) as DynamicVideoTemplate[],
    userTemplates: (userRes.data ?? []) as DynamicVideoTemplate[],
    adminGlobalTemplates: (adminDraftsRes.data ?? []) as DynamicVideoTemplate[],
  };
}

export async function findAccessibleDynamicTemplate(
  userId: string,
  slugOrId: string,
): Promise<DynamicVideoTemplate | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = getDb(supabaseAdmin);
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);

  const { data, error } = await db
    .from("video_templates")
    .select("*")
    .eq(isUuid ? "id" : "slug", slugOrId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as DynamicVideoTemplate;

  if (row.scope === "global" && row.is_published) return row;
  if (row.scope === "user" && row.owner_user_id === userId) return row;
  if (await isUserAdmin(userId)) return row;
  return null;
}

export async function createVideoTemplate(userId: string, rawInput: unknown) {
  const parsed = CreateVideoTemplateInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, status: 400, error: "Проверь заполнение полей шаблона" };
  }
  const input = parsed.data;
  const admin = await isUserAdmin(userId);
  if (input.scope === "global" && !admin) {
    return { ok: false as const, status: 403, error: "Публиковать общие шаблоны может только администратор" };
  }

  const titleRu = sanitizeTemplateCopy(input.title_ru);
  const titleEn = sanitizeTemplateCopy(input.title_en || input.title_ru);
  const descRu = sanitizeTemplateCopy(input.description_ru);
  const descEn = sanitizeTemplateCopy(input.description_en || input.description_ru);
  const slug = input.slug
    ? slugifyTemplateTitle(input.slug)
    : slugifyTemplateTitle(titleRu, randomUUID().slice(0, 6));

  let validatedSpec = validateDynamicSpecJson(input.spec_json);
  if (!validatedSpec.ok) {
    // Если передан валидный visual_blueprint_json, компилируем из него
    const bpParsed = VisualBlueprintSchema.safeParse(input.visual_blueprint_json);
    if (bpParsed.success) {
      const compiled = compileBlueprintToSpec(bpParsed.data, {
        templateId: slug,
        name: titleRu,
        description: descRu,
        category: input.category,
        inputFields: input.input_schema_json,
      });
      validatedSpec = { ok: true, spec: compiled };
    }
  }
  if (!validatedSpec.ok) {
    return { ok: false as const, status: 400, error: `Некорректная схема шаблона: ${validatedSpec.error}` };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = getDb(supabaseAdmin);

  const isPublished = input.scope === "user" ? true : Boolean(input.is_published);
  const { data, error } = await db
    .from("video_templates")
    .insert({
      slug,
      scope: input.scope,
      owner_user_id: input.scope === "user" ? userId : null,
      title_ru: titleRu,
      title_en: titleEn,
      description_ru: descRu,
      description_en: descEn,
      category: input.category || input.niche || "content",
      niche: input.niche || "content",
      assembly_format: input.assembly_format ?? (input.mode === "photo_to_video_montage" ? "object_scenes" : "avatar_voice"),
      required_inputs: input.required_inputs ?? [],
      mode: input.mode,
      preview_url: input.preview_url ?? null,
      preview_video_url: input.preview_video_url ?? null,
      poster_url: input.poster_url ?? input.preview_url ?? null,
      source_video_url: input.source_video_url ?? null,
      reference_keyframes_json: input.reference_keyframes_json,
      visual_blueprint_json: input.visual_blueprint_json,
      spec_json: validatedSpec.spec,
      input_schema_json: input.input_schema_json,
      ai_prompt_template: input.ai_prompt_template ? sanitizeTemplateCopy(input.ai_prompt_template) : null,
      credits_cost: input.credits_cost,
      is_published: isPublished,
      created_by: userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false as const, status: 500, error: "Не удалось сохранить шаблон" };
  }
  return { ok: true as const, template: data as DynamicVideoTemplate };
}

export async function updateVideoTemplate(userId: string, rawInput: unknown) {
  const parsed = UpdateVideoTemplateInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, status: 400, error: "Проверь параметры обновления шаблона" };
  }
  const input = parsed.data;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = getDb(supabaseAdmin);

  const { data: existing, error: findErr } = await db
    .from("video_templates")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  if (findErr || !existing) {
    return { ok: false as const, status: 404, error: "Шаблон не найден" };
  }
  const row = existing as DynamicVideoTemplate;
  const admin = await isUserAdmin(userId);

  if (row.scope === "global" && !admin) {
    return { ok: false as const, status: 403, error: "Нет прав на редактирование общего шаблона" };
  }
  if (row.scope === "user" && row.owner_user_id !== userId && !admin) {
    return { ok: false as const, status: 403, error: "Нет прав на редактирование чужого шаблона" };
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.title_ru !== undefined) patch["title_ru"] = sanitizeTemplateCopy(input.title_ru);
  if (input.title_en !== undefined) patch["title_en"] = sanitizeTemplateCopy(input.title_en);
  if (input.description_ru !== undefined) patch["description_ru"] = sanitizeTemplateCopy(input.description_ru);
  if (input.description_en !== undefined) patch["description_en"] = sanitizeTemplateCopy(input.description_en);
  if (input.category !== undefined) patch["category"] = input.category;
  if (input.niche !== undefined) patch["niche"] = input.niche;
  if (input.assembly_format !== undefined) patch["assembly_format"] = input.assembly_format;
  if (input.required_inputs !== undefined) patch["required_inputs"] = input.required_inputs;
  if (input.mode !== undefined) patch["mode"] = input.mode;
  if (input.preview_url !== undefined) patch["preview_url"] = input.preview_url;
  if (input.preview_video_url !== undefined) patch["preview_video_url"] = input.preview_video_url;
  if (input.poster_url !== undefined) patch["poster_url"] = input.poster_url;
  if (input.ai_prompt_template !== undefined) {
    patch["ai_prompt_template"] = input.ai_prompt_template ? sanitizeTemplateCopy(input.ai_prompt_template) : null;
  }
  if (input.input_schema_json !== undefined) patch["input_schema_json"] = input.input_schema_json;
  if (input.visual_blueprint_json !== undefined) patch["visual_blueprint_json"] = input.visual_blueprint_json;
  if (input.credits_cost !== undefined) patch["credits_cost"] = input.credits_cost;
  if (input.is_published !== undefined && row.scope === "global") {
    patch["is_published"] = input.is_published;
  }
  if (input.spec_json !== undefined) {
    const val = validateDynamicSpecJson(input.spec_json);
    if (!val.ok) {
      return { ok: false as const, status: 400, error: `Некорректная схема шаблона: ${val.error}` };
    }
    patch["spec_json"] = val.spec;
  }

  const { data: updated, error: updErr } = await db
    .from("video_templates")
    .update(patch)
    .eq("id", input.id)
    .select("*")
    .single();
  if (updErr || !updated) {
    return { ok: false as const, status: 500, error: "Не удалось обновить шаблон" };
  }
  return { ok: true as const, template: updated as DynamicVideoTemplate };
}

export async function deleteVideoTemplate(userId: string, id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { ok: false as const, status: 400, error: "Некорректный идентификатор шаблона" };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = getDb(supabaseAdmin);
  const { data: existing } = await db
    .from("video_templates")
    .select("id, scope, owner_user_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return { ok: false as const, status: 404, error: "Шаблон не найден" };
  }
  const admin = await isUserAdmin(userId);
  if (existing.scope === "global" && !admin) {
    return { ok: false as const, status: 403, error: "Нет прав на удаление общего шаблона" };
  }
  if (existing.scope === "user" && existing.owner_user_id !== userId && !admin) {
    return { ok: false as const, status: 403, error: "Нет прав на удаление чужого шаблона" };
  }

  const { error } = await db.from("video_templates").delete().eq("id", id);
  if (error) {
    return { ok: false as const, status: 500, error: "Не удалось удалить шаблон" };
  }
  return { ok: true as const };
}
