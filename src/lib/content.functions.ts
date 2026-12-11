/**
 * «Мой контент» (1.367): список генераций, новая генерация (заглушка) и «Скрыть».
 * Таблица public.generated_content (миграция 0080): пользователь читает свои строки по RLS,
 * пишет только сервер. Нет таблицы (миграция ещё не применена) - отдаём пустой список.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONTENT_MODELS, contentModel, kindOfModel } from "./content-models";
import { CONTENT_GENERATION_LIVE, startGeneration } from "./kie-client.server";

export type ContentParams = Record<string, string | number | boolean | string[]>;

export type GeneratedItem = {
  id: string;
  kind: "image" | "carousel" | "video" | "avatar";
  model: string;
  prompt: string;
  params: ContentParams;
  status: "queued" | "processing" | "ready" | "failed";
  url: string | null;
  aspect: string | null;
  hidden: boolean;
  createdAt: string;
};

const COLS = "id, kind, model, prompt, params, status, file_path, aspect, hidden, created_at";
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
};

function toItem(r: Row): GeneratedItem {
  return {
    id: r.id,
    kind: (["image", "carousel", "video", "avatar"].includes(r.kind) ? r.kind : "image") as GeneratedItem["kind"],
    model: r.model,
    prompt: r.prompt,
    params: r.params && typeof r.params === "object" && !Array.isArray(r.params) ? (r.params as ContentParams) : {},
    status: (["queued", "processing", "ready", "failed"].includes(r.status) ? r.status : "queued") as GeneratedItem["status"],
    // TODO: подписанная ссылка на файл, когда генерация начнёт сохранять результат.
    url: null,
    aspect: r.aspect,
    hidden: r.hidden,
    createdAt: r.created_at,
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
    return { ok: true as const, items: (data ?? []).map((r) => toItem(r as Row)), live: CONTENT_GENERATION_LIVE };
  });

export const createGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        model: z.enum(MODEL_IDS),
        prompt: z.string().trim().min(1).max(4000),
        aspect: z.string().max(10),
        params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string()).max(10)])),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const model = contentModel(data.model);
    if (model.later) return { ok: false as const, error: "later" as const };
    const start = await startGeneration({ model: model.id, prompt: data.prompt, params: data.params });
    if (!start.ok) return { ok: false as const, error: "disabled" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
      })
      .select(COLS)
      .single();
    if (error || !row) {
      console.error("generated content insert failed", error?.message);
      return { ok: false as const, error: "save" as const };
    }
    return { ok: true as const, item: toItem(row as Row), stub: start.stub };
  });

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
