import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OverlaySourceCopy } from "./overlay-source-copy";

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

const copySchema = z.object({
  source: z.string().min(3).max(420),
  request: z.string().max(1200).default(""),
  mode: z.enum(["simple", "scenario"]),
  lang: z.enum(["ru", "en"]).default("ru"),
  delivery: z.enum(["niche", "anecdote", "thought"]).optional(),
  exclude: z.array(z.string().max(300)).max(12).optional(),
  hasTopic: z.boolean().default(false),
});

export type OverlaySourceCopyInput = z.input<typeof copySchema>;

/** Индивидуальные тексты по кадрам конкретного исходника. */
export const generateOverlaySourceCopy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => copySchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; copy: OverlaySourceCopy } | { ok: false; error: string }> => {
    const { generateSourceCopyFor } = await import("./overlay-source-copy.server");
    const copy = await generateSourceCopyFor({ db: await admin(), userId: context.userId, ...data }).catch(() => null);
    if (!copy) {
      return {
        ok: false,
        error: data.lang === "en" ? "Couldn't write the text for this clip. Try again." : "Не получилось написать текст под этот исходник. Попробуй ещё раз.",
      };
    }
    return { ok: true, copy };
  });

export type SavedOverlayDraft = {
  id: string;
  name: string;
  style: "simple" | "scenario";
  hookText: string;
  caption: string;
  videoUrl: string | null;
  updatedAt: string;
};

const saveSchema = z.object({
  id: z.string().uuid(),
  style: z.enum(["simple", "scenario"]),
  hookText: z.string().min(1).max(600),
  caption: z.string().max(2200),
});

/** Явно сохраняет заготовку в черновики без сборки. */
export const saveOverlayDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saveSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const db = await admin();
    const { cleanDraftPatch } = await import("./workshop-drafts");
    const { data: current } = await db
      .from("workshop_drafts")
      .select("text_style")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("status", "draft")
      .maybeSingle();
    if (!current) return { ok: false, error: "Черновик не найден или уже собирается." };
    const prev = (current as { text_style?: Record<string, unknown> | null }).text_style ?? {};
    const { error } = await db
      .from("workshop_drafts")
      .update({
        reel_style: data.style,
        ...cleanDraftPatch({ hookText: data.hookText, caption: data.caption }, data.style),
        autofill_done: true,
        text_style: { ...prev, savedDraft: true },
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("status", "draft");
    if (error) return { ok: false, error: "Не удалось сохранить черновик. Попробуй ещё раз." };
    return { ok: true };
  });

export const listSavedOverlayDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; items: SavedOverlayDraft[] }> => {
    const db = await admin();
    const { REACH_SOURCE_BUCKET } = await import("./reach-section");
    const { data } = await db
      .from("workshop_drafts")
      .select("id, object_path, file_name, reel_style, hook_text, caption, updated_at")
      .eq("user_id", context.userId)
      .eq("status", "draft")
      .eq("text_style->>savedDraft", "true")
      .order("updated_at", { ascending: false })
      .limit(30);
    const rows = (data ?? []) as {
      id: string; object_path: string; file_name: string; reel_style: string; hook_text: string; caption: string; updated_at: string;
    }[];
    const items = await Promise.all(
      rows.map(async (r): Promise<SavedOverlayDraft> => {
        const signed = await db.storage.from(REACH_SOURCE_BUCKET).createSignedUrl(r.object_path, 3600).catch(() => ({ data: null }));
        return {
          id: r.id,
          name: r.file_name,
          style: r.reel_style === "scenario" ? "scenario" : "simple",
          hookText: r.hook_text ?? "",
          caption: r.caption ?? "",
          videoUrl: signed.data?.signedUrl ?? null,
          updatedAt: r.updated_at,
        };
      }),
    );
    return { ok: true, items };
  });
